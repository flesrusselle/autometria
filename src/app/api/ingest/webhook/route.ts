import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq, and, desc, like, isNotNull } from 'drizzle-orm';
import { isDatabaseConfigured, requireDb } from '@/db';
import {
  applicationSettings,
  vehicles,
  vehicleEvents,
  vehicleSnapshots,
  trips,
  dataSources,
  reminders,
  integrationSyncLogs,
} from '@/db/schema';
import { hashWebhookToken, decryptSecret, checkRateLimit } from '@/lib/auth';
import { maybeRecordAutoRefuel } from '@/lib/server/auto-refuel';
import { maybeRecordAutoCharge } from '@/lib/server/auto-charge';
import { backfillTripOdometerGaps } from '@/lib/server/trip-backfill';
import { analyzeTpms, classifyTripPowertrainMode } from '@/lib/analytics/intelligence';
import { sendTelegramAlertForUser, getTelegramConfigForUser, escapeTelegramHtml } from '@/lib/server/telegram';
import { reverseGeocodeLabel } from '@/lib/server/geocode';
import { getLatestActualFuelPricePhp, getUserElectricityRatePhp } from '@/lib/server/pricing';
import { formatDuration, formatNumber, formatTripName, toNumeric } from '@/lib/format';

const webhookSchema = z.object({
  eventType: z.enum(['trip_start', 'trip_end', 'snapshot']),
  vehicleId: z.string().uuid().optional(),
  timestamp: z.string().datetime().optional(),
  source: z.string().max(40).optional().default('phone_shortcut'),
  odometerKm: z.number().nonnegative().nullable().optional(),
  distanceKm: z.number().nonnegative().nullable().optional(),
  batterySocPercent: z.number().min(0).max(100).nullable().optional(),
  fuelPercent: z.number().min(0).max(100).nullable().optional(),
  evRangeKm: z.number().nonnegative().nullable().optional(),
  fuelRangeKm: z.number().nonnegative().nullable().optional(),
  drivingMode: z.string().max(30).nullable().optional(),
  locationLabel: z.string().max(120).nullable().optional(),
  notes: z.string().max(400).nullable().optional(),
});

async function authenticateWebhookToken(request: Request): Promise<string | null> {
  const authHeader = request.headers.get('authorization');
  const altHeader = request.headers.get('x-autometria-token');
  const rawToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : altHeader?.trim();

  if (!rawToken) return null;
  const tokenHash = hashWebhookToken(rawToken);
  const db = requireDb();

  const rows = await db
    .select()
    .from(applicationSettings)
    .where(like(applicationSettings.key, 'ingest_token:%'));

  for (const row of rows) {
    const val = row.valueJson as { userId?: string; tokenHash?: string };
    if (val?.tokenHash && val.tokenHash === tokenHash && val.userId) {
      return val.userId;
    }
  }
  return null;
}

export async function POST(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const ip = request.headers.get('x-forwarded-for') ?? 'webhook';
  if (!checkRateLimit(`webhook:${ip}`, 60, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const userId = await authenticateWebhookToken(request);
  if (!userId) {
    return NextResponse.json({ error: 'Invalid or missing webhook token' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid webhook payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const db = requireDb();

  const userVehicles = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.userId, userId))
    .orderBy(desc(vehicles.isDefault), desc(vehicles.createdAt));

  const targetVehicle = d.vehicleId
    ? userVehicles.find((v) => v.id === d.vehicleId)
    : userVehicles[0];

  if (!targetVehicle) {
    return NextResponse.json({ error: 'No matching vehicle found for user' }, { status: 404 });
  }

  const ts = d.timestamp ? new Date(d.timestamp) : new Date();

  // CarPlay / Bluetooth-triggered BYD Cloud enrichment (ONLY on trip_start / trip_end, never on a parked timer)
  let bydData: {
    odometerKm?: number | null;
    batterySocPercent?: number | null;
    evRangeKm?: number | null;
    fuelPercent?: number | null;
    fuelRangeKm?: number | null;
    latitude?: number | null;
    longitude?: number | null;
    tirePressure?: Record<string, number> | null;
  } | null = null;

  if (
    (d.eventType === 'trip_start' || d.eventType === 'trip_end') &&
    d.odometerKm === undefined &&
    process.env.AUTH_SECRET
  ) {
    try {
      const [bydSrc] = await db
        .select()
        .from(dataSources)
        .where(
          and(
            eq(dataSources.vehicleId, targetVehicle.id),
            eq(dataSources.providerKey, 'byd_cloud'),
            eq(dataSources.isEnabled, true)
          )
        )
        .limit(1);

      const cfg = (bydSrc?.configJson ?? {}) as {
        username?: string;
        encryptedPassword?: string;
        baseUrl?: string;
        countryCode?: string;
        timeZone?: string;
      };

      const decryptedPass = cfg.encryptedPassword
        ? decryptSecret(cfg.encryptedPassword)
        : null;

      const credsPayload =
        cfg.username && decryptedPass
          ? {
              username: cfg.username,
              password: decryptedPass,
              baseUrl: cfg.baseUrl ?? 'https://dilinkappoversea-sg.byd.auto',
              countryCode: cfg.countryCode ?? 'PH',
              timeZone: cfg.timeZone ?? 'Asia/Manila',
            }
          : process.env.BYD_USERNAME && process.env.BYD_PASSWORD
            ? {}
            : null;

      if (credsPayload !== null) {
        const origin = new URL(request.url).origin;
        const syncRes = await fetch(`${origin}/api/byd_sync`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-sync-secret': process.env.AUTH_SECRET,
          },
          body: JSON.stringify(credsPayload),
          signal: AbortSignal.timeout(26_000),
        });
        if (syncRes.ok) {
          const syncJson = await syncRes.json();
          if (syncJson?.ok) {
            bydData = syncJson;
          }
        }
      }
    } catch {
      // Graceful fallback: still record trip_start/trip_end timestamps
    }
  }

  const effectiveOdo = d.odometerKm ?? bydData?.odometerKm ?? undefined;
  const effectiveSoc = d.batterySocPercent ?? bydData?.batterySocPercent ?? undefined;
  const effectiveFuelPct = d.fuelPercent ?? bydData?.fuelPercent ?? undefined;
  const effectiveEvRange = d.evRangeKm ?? bydData?.evRangeKm ?? undefined;
  const effectiveFuelRange = d.fuelRangeKm ?? bydData?.fuelRangeKm ?? undefined;
  const effectiveLat = bydData?.latitude ?? null;
  const effectiveLon = bydData?.longitude ?? null;
  const effectiveLocation =
    d.locationLabel ?? (await reverseGeocodeLabel(effectiveLat, effectiveLon)) ?? undefined;
  const effectiveSource = bydData ? 'byd_cloud_carplay' : d.source;

  const hasTelemetry =
    effectiveOdo !== undefined ||
    effectiveSoc !== undefined ||
    effectiveFuelPct !== undefined ||
    effectiveEvRange !== undefined ||
    effectiveFuelRange !== undefined ||
    effectiveLocation !== undefined;

  let snapshotId: string | null = null;
  let autoRefuel = null;
  let autoCharge = null;
  if (hasTelemetry) {
    const [prevFuelSnap] = await db
      .select()
      .from(vehicleSnapshots)
      .where(
        and(
          eq(vehicleSnapshots.vehicleId, targetVehicle.id),
          isNotNull(vehicleSnapshots.fuelPercent)
        )
      )
      .orderBy(desc(vehicleSnapshots.originalTimestamp))
      .limit(1);

    const [prevSocSnap] = await db
      .select()
      .from(vehicleSnapshots)
      .where(
        and(
          eq(vehicleSnapshots.vehicleId, targetVehicle.id),
          isNotNull(vehicleSnapshots.batterySocPercent)
        )
      )
      .orderBy(desc(vehicleSnapshots.originalTimestamp))
      .limit(1);

    const [snap] = await db
      .insert(vehicleSnapshots)
      .values({
        vehicleId: targetVehicle.id,
        odometerKm: effectiveOdo !== undefined ? effectiveOdo.toString() : null,
        batterySocPercent: effectiveSoc !== undefined ? effectiveSoc.toString() : null,
        fuelPercent: effectiveFuelPct !== undefined ? effectiveFuelPct.toString() : null,
        evRangeKm: effectiveEvRange !== undefined ? effectiveEvRange.toString() : null,
        fuelRangeKm: effectiveFuelRange !== undefined ? effectiveFuelRange.toString() : null,
        tirePressureJson: bydData?.tirePressure ?? null,
        latitude: effectiveLat !== null ? effectiveLat.toString() : null,
        longitude: effectiveLon !== null ? effectiveLon.toString() : null,
        drivingMode: d.drivingMode ?? null,
        locationLabel: effectiveLocation ?? null,
        vehicleState: d.eventType === 'trip_start' ? 'driving' : 'parked',
        source: effectiveSource,
        originalTimestamp: ts,
        dataQuality: 'verified',
        confidence: effectiveOdo !== undefined ? 'high' : 'medium',
        rawPayload: bydData ? { webhook: d, byd: bydData } : d,
        notes: d.notes ?? `Passive webhook (${d.eventType})`,
      })
      .returning();
    snapshotId = snap.id;

    autoRefuel = await maybeRecordAutoRefuel({
      vehicleId: targetVehicle.id,
      prevSnapshot: prevFuelSnap ?? null,
      currSnapshot: snap,
    });

    autoCharge = await maybeRecordAutoCharge({
      vehicleId: targetVehicle.id,
      isDrivingEnd: d.eventType === 'trip_end',
      prevSnapshot: prevSocSnap ?? null,
      currSnapshot: snap,
    });
  } else if (d.eventType === 'trip_end') {
    await db.insert(vehicleSnapshots).values({
      vehicleId: targetVehicle.id,
      vehicleState: 'parked',
      source: d.source,
      originalTimestamp: ts,
      dataQuality: 'partial',
      confidence: 'medium',
      rawPayload: d,
      notes: 'Passive webhook (trip_end — parked, no BYD telemetry)',
    });
  }

  let createdTrip = null;
  let backfilledTrip: {
    id: string;
    startTime: Date;
    startLocation: string | null;
    destination: string | null;
    startOdo: number;
    endOdo: number;
    distanceKm: number;
    durationMinutes: number;
    mode: string;
    lPerKm: string;
    kmPerL: string;
    costPhp: number;
  } | null = null;

  // If this event has a valid odometer reading, backfill the most recent incomplete trip (endOdometerKm is null)
  if (effectiveOdo !== undefined && d.eventType !== 'trip_end') {
    const [lastTrip] = await db
      .select()
      .from(trips)
      .where(eq(trips.vehicleId, targetVehicle.id))
      .orderBy(desc(trips.startTime))
      .limit(1);

    if (
      lastTrip &&
      lastTrip.endOdometerKm === null &&
      toNumeric(lastTrip.distanceKm) === 0 &&
      lastTrip.startOdometerKm !== null &&
      effectiveOdo >= toNumeric(lastTrip.startOdometerKm)
    ) {
      const startOdo = toNumeric(lastTrip.startOdometerKm);
      const dist = Number((effectiveOdo - startOdo).toFixed(2));
      const estFuel = dist > 0 ? Number((dist / 26.3).toFixed(3)) : 0;
      const actualFuelPrice = await getLatestActualFuelPricePhp(targetVehicle.id);
      const estCost =
        actualFuelPrice !== null && estFuel > 0
          ? Number((estFuel * actualFuelPrice).toFixed(2))
          : null;
      await db
        .update(trips)
        .set({
          endOdometerKm: effectiveOdo.toString(),
          distanceKm: dist.toString(),
          hevDistanceKm: dist > 0 ? dist.toString() : null,
          evDistanceKm: dist > 0 ? '0' : null,
          estimatedFuelLiters: estFuel > 0 ? estFuel.toString() : null,
          estimatedCostPhp: estCost !== null && estCost > 0 ? estCost.toString() : null,
          costPerKmPhp:
            dist > 0 && estCost !== null && estCost > 0 ? (estCost / dist).toFixed(4) : null,
          ...(effectiveLocation && !lastTrip.destination ? { destination: effectiveLocation } : {}),
          dataCompleteness: 'partial',
          notes: 'Backfilled end odometer from next startup reading.',
          updatedAt: new Date(),
        })
        .where(eq(trips.id, lastTrip.id));
      const resolvedDest =
        effectiveLocation && !lastTrip.destination ? effectiveLocation : lastTrip.destination;
      const modeInfo = classifyTripPowertrainMode({
        distanceKm: dist,
        evDistanceKm: dist > 0 ? 0 : null,
        hevDistanceKm: dist > 0 ? dist : null,
        startSocPercent: lastTrip.startSocPercent ? toNumeric(lastTrip.startSocPercent) : null,
        endSocPercent: lastTrip.endSocPercent ? toNumeric(lastTrip.endSocPercent) : null,
      });
      backfilledTrip = {
        id: lastTrip.id,
        startTime: lastTrip.startTime,
        startLocation: lastTrip.startLocation,
        destination: resolvedDest,
        startOdo,
        endOdo: effectiveOdo,
        distanceKm: dist,
        durationMinutes: lastTrip.durationMinutes,
        mode: modeInfo.mode,
        lPerKm: dist > 0 && estFuel > 0 ? `${(estFuel / dist).toFixed(3)} L/km` : '—',
        kmPerL: dist > 0 && estFuel > 0 ? `${(dist / estFuel).toFixed(1)} km/L` : '—',
        costPhp: estCost ?? 0,
      };
    }
  }

  if (d.eventType === 'trip_start') {
    await db.insert(vehicleEvents).values({
      vehicleId: targetVehicle.id,
      eventType: 'ignition_on',
      eventTimestamp: ts,
      source: effectiveSource,
      payloadJson: {
        ...d,
        odometerKm: effectiveOdo ?? null,
        batterySocPercent: effectiveSoc ?? null,
        fuelPercent: effectiveFuelPct ?? null,
        locationLabel: effectiveLocation ?? null,
        snapshotId,
      },
      processedForTrip: false,
    });
  } else if (d.eventType === 'trip_end') {
    const [endEvent] = await db
      .insert(vehicleEvents)
      .values({
        vehicleId: targetVehicle.id,
        eventType: 'ignition_off',
        eventTimestamp: ts,
        source: effectiveSource,
        payloadJson: {
          ...d,
          odometerKm: effectiveOdo ?? null,
          batterySocPercent: effectiveSoc ?? null,
          fuelPercent: effectiveFuelPct ?? null,
          snapshotId,
        },
        processedForTrip: false,
      })
      .returning();

    const [openStart] = await db
      .select()
      .from(vehicleEvents)
      .where(
        and(
          eq(vehicleEvents.vehicleId, targetVehicle.id),
          eq(vehicleEvents.eventType, 'ignition_on'),
          eq(vehicleEvents.processedForTrip, false)
        )
      )
      .orderBy(desc(vehicleEvents.eventTimestamp))
      .limit(1);

    if (openStart && ts.getTime() >= openStart.eventTimestamp.getTime()) {
      const startPayload = (openStart.payloadJson ?? {}) as {
        odometerKm?: number | null;
        batterySocPercent?: number | null;
        fuelPercent?: number | null;
        locationLabel?: string | null;
      };

      const startOdo = startPayload.odometerKm ?? null;
      const endOdo = effectiveOdo ?? null;
      const computedDist =
        d.distanceKm !== undefined && d.distanceKm !== null
          ? d.distanceKm
          : startOdo !== null && endOdo !== null && endOdo >= startOdo
            ? Number((endOdo - startOdo).toFixed(2))
            : 0;

      const durationMinutes = Math.max(
        1,
        Math.round((ts.getTime() - openStart.eventTimestamp.getTime()) / 60_000)
      );

      const startSoc = startPayload.batterySocPercent ?? null;
      const endSoc = effectiveSoc ?? null;
      let evDistanceKm = 0;
      let estimatedElectricityKwh = 0;
      if (startSoc !== null && endSoc !== null && startSoc > endSoc && computedDist > 0) {
        estimatedElectricityKwh = Number((((startSoc - endSoc) / 100) * 6.6).toFixed(3));
        evDistanceKm = Math.min(
          computedDist,
          Number(((estimatedElectricityKwh / 13.5) * 100).toFixed(2))
        );
      }
      const hevDistanceKm = Math.max(0, Number((computedDist - evDistanceKm).toFixed(2)));
      const estimatedFuelLiters =
        hevDistanceKm > 0 ? Number((hevDistanceKm / 26.3).toFixed(3)) : 0;
      const [actualFuelPrice, elecRate] = await Promise.all([
        getLatestActualFuelPricePhp(targetVehicle.id),
        getUserElectricityRatePhp(userId),
      ]);
      const evCost = estimatedElectricityKwh * elecRate;
      const fuelCost =
        actualFuelPrice !== null && estimatedFuelLiters > 0
          ? estimatedFuelLiters * actualFuelPrice
          : null;
      const estimatedCostPhp =
        estimatedFuelLiters > 0 && fuelCost === null
          ? evCost > 0
            ? Number(evCost.toFixed(2))
            : null
          : Number((evCost + (fuelCost ?? 0)).toFixed(2));

      const completeness =
        startOdo !== null && endOdo !== null && endSoc !== null
          ? 'complete'
          : computedDist > 0
            ? 'partial'
            : 'estimated';

      const [trip] = await db
        .insert(trips)
        .values({
          vehicleId: targetVehicle.id,
          startTime: openStart.eventTimestamp,
          endTime: ts,
          durationMinutes,
          startOdometerKm: startOdo !== null ? startOdo.toString() : null,
          endOdometerKm: endOdo !== null ? endOdo.toString() : null,
          distanceKm: computedDist.toString(),
          startSocPercent: startSoc !== null ? startSoc.toString() : null,
          endSocPercent: endSoc !== null ? endSoc.toString() : null,
          startFuelPercent:
            startPayload.fuelPercent !== undefined && startPayload.fuelPercent !== null
              ? startPayload.fuelPercent.toString()
              : null,
          endFuelPercent: effectiveFuelPct !== undefined ? effectiveFuelPct.toString() : null,
          evDistanceKm: computedDist > 0 ? evDistanceKm.toString() : null,
          hevDistanceKm: computedDist > 0 ? hevDistanceKm.toString() : null,
          estimatedElectricityKwh:
            estimatedElectricityKwh > 0 ? estimatedElectricityKwh.toString() : null,
          estimatedFuelLiters: estimatedFuelLiters > 0 ? estimatedFuelLiters.toString() : null,
          estimatedCostPhp:
            estimatedCostPhp !== null && estimatedCostPhp > 0 ? estimatedCostPhp.toString() : null,
          costPerKmPhp:
            computedDist > 0 && estimatedCostPhp !== null && estimatedCostPhp > 0
              ? (estimatedCostPhp / computedDist).toFixed(4)
              : null,
          startLocation: startPayload.locationLabel ?? null,
          destination: effectiveLocation ?? null,
          dataCompleteness: completeness,
          source: effectiveSource,
          notes:
            computedDist === 0
              ? 'Auto-logged from start/end event; add odometer or distance to complete.'
              : 'Auto-created from passive start/end events.',
        })
        .returning();

      createdTrip = trip;

      await db
        .update(vehicleEvents)
        .set({ processedForTrip: true })
        .where(eq(vehicleEvents.id, openStart.id));
      await db
        .update(vehicleEvents)
        .set({ processedForTrip: true })
        .where(eq(vehicleEvents.id, endEvent.id));

      await backfillTripOdometerGaps(targetVehicle.id);
    }
  }

  await db.insert(integrationSyncLogs).values({
    vehicleId: targetVehicle.id,
    providerKey: d.source,
    action: d.eventType,
    status: 'success',
    recordsProcessed: createdTrip ? 2 : 1,
    message: createdTrip
      ? `Auto-created trip (${toNumeric(createdTrip.distanceKm)} km, ${createdTrip.durationMinutes} min)`
      : `Recorded passive ${d.eventType}`,
  });

  // Fire-and-forget Telegram notifications (never blocks webhook response)
  try {
    const tgCfg = await getTelegramConfigForUser(userId);
    if (tgCfg?.enabled) {
      if (bydData?.tirePressure) {
        const tpms = analyzeTpms(bydData.tirePressure, tgCfg.minTirePsi ?? 35);
        if (tpms.hasAlert) {
          await sendTelegramAlertForUser(
            userId,
            'tpms',
            `⚠️ <b>AUTOMETRIA TPMS Alert (${targetVehicle.name})</b>\n${tpms.summary}${tpms.insight ? `\n${tpms.insight}` : ''}`
          );
        }
      }

      if (backfilledTrip && backfilledTrip.distanceKm > 0) {
        const tripTitle = formatTripName(backfilledTrip.startTime);
        const routePart =
          backfilledTrip.startLocation || backfilledTrip.destination
            ? `${escapeTelegramHtml(backfilledTrip.startLocation ?? 'Origin')} → ${escapeTelegramHtml(backfilledTrip.destination ?? 'Destination')} • `
            : '';
        const costPart =
          backfilledTrip.costPhp > 0 ? ` • Est. ₱${formatNumber(backfilledTrip.costPhp, 2)}` : '';
        const fuelPart =
          backfilledTrip.lPerKm !== '—'
            ? ` • ${backfilledTrip.lPerKm} (${backfilledTrip.kmPerL})`
            : '';

        await sendTelegramAlertForUser(
          userId,
          'trip',
          `✅ <b>Completed Trip (${escapeTelegramHtml(targetVehicle.name)})</b>\n<b>${escapeTelegramHtml(tripTitle)}</b>\n${routePart}${formatDuration(backfilledTrip.durationMinutes)}\nDistance: <b>${backfilledTrip.distanceKm.toFixed(1)} km</b> (${formatNumber(backfilledTrip.startOdo, 0)} → ${formatNumber(backfilledTrip.endOdo, 0)} km)\nMode: <b>${backfilledTrip.mode}</b>${fuelPart}${costPart}`
        );
      }

      if (createdTrip && toNumeric(createdTrip.distanceKm) > 0) {
        const dist = toNumeric(createdTrip.distanceKm);
        const fuelL = createdTrip.estimatedFuelLiters ? toNumeric(createdTrip.estimatedFuelLiters) : 0;
        const costPhp = createdTrip.estimatedCostPhp ? toNumeric(createdTrip.estimatedCostPhp) : 0;
        const modeInfo = classifyTripPowertrainMode({
          distanceKm: dist,
          evDistanceKm: createdTrip.evDistanceKm !== null ? toNumeric(createdTrip.evDistanceKm) : null,
          hevDistanceKm: createdTrip.hevDistanceKm !== null ? toNumeric(createdTrip.hevDistanceKm) : null,
          startSocPercent: createdTrip.startSocPercent !== null ? toNumeric(createdTrip.startSocPercent) : null,
          endSocPercent: createdTrip.endSocPercent !== null ? toNumeric(createdTrip.endSocPercent) : null,
        });
        const routeLine =
          createdTrip.startLocation || createdTrip.destination
            ? `\n${escapeTelegramHtml(createdTrip.startLocation ?? 'Origin')} → ${escapeTelegramHtml(createdTrip.destination ?? 'Dest')} • `
            : '\n';
        const fuelPart = fuelL > 0 ? ` • ${(fuelL / dist).toFixed(3)} L/km (${(dist / fuelL).toFixed(1)} km/L)` : '';
        const costPart = costPhp > 0 ? ` • Est. ₱${formatNumber(costPhp, 2)}` : '';

        await sendTelegramAlertForUser(
          userId,
          'trip',
          `🚗 <b>Trip Completed (${escapeTelegramHtml(targetVehicle.name)})</b>${routeLine}${formatDuration(createdTrip.durationMinutes)}\nDistance: <b>${dist.toFixed(1)} km</b>\nMode: <b>${modeInfo.mode}</b>${fuelPart}${costPart}`
        );
      }

      if (autoRefuel) {
        await sendTelegramAlertForUser(
          userId,
          'refuel_charge',
          `⛽ <b>Refuel Auto-Detected (${targetVehicle.name})</b>\n${autoRefuel.fuelLevelBeforePct ?? '—'}% → ${autoRefuel.fuelLevelAfterPct ?? '—'}% (~${toNumeric(autoRefuel.liters).toFixed(1)} L)`
        );
      }

      if (autoCharge) {
        await sendTelegramAlertForUser(
          userId,
          'refuel_charge',
          `⚡ <b>Charging Auto-Detected (${targetVehicle.name})</b>\n${autoCharge.initialSocPercent ?? '—'}% → ${autoCharge.finalSocPercent ?? '—'}% (~${toNumeric(autoCharge.kwhConsumed).toFixed(2)} kWh)`
        );
      }

      if (effectiveOdo !== undefined) {
        const openRems = await db
          .select()
          .from(reminders)
          .where(and(eq(reminders.vehicleId, targetVehicle.id), eq(reminders.status, 'upcoming')));
        for (const rem of openRems) {
          if (rem.dueOdometerKm && toNumeric(rem.dueOdometerKm) - effectiveOdo <= 500) {
            const left = Math.max(0, Math.round(toNumeric(rem.dueOdometerKm) - effectiveOdo));
            await sendTelegramAlertForUser(
              userId,
              'maintenance',
              `🔧 <b>Maintenance Due Soon (${targetVehicle.name})</b>\n${rem.title} in <b>${left} km</b> (at ${toNumeric(rem.dueOdometerKm).toLocaleString()} km)`
            );
          }
        }
      }
    }
  } catch {
    // Never fail webhook ingestion on notification errors
  }

  return NextResponse.json(
    {
      ok: true,
      eventType: d.eventType,
      vehicleId: targetVehicle.id,
      snapshotId,
      autoRefuel,
      autoCharge,
      backfilledTripId: backfilledTrip?.id ?? null,
      trip: createdTrip,
    },
    { status: 201 }
  );
}
