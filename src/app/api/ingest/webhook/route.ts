import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq, and, desc, like } from 'drizzle-orm';
import { isDatabaseConfigured, requireDb } from '@/db';
import {
  applicationSettings,
  vehicles,
  vehicleEvents,
  vehicleSnapshots,
  trips,
  integrationSyncLogs,
} from '@/db/schema';
import { hashWebhookToken, checkRateLimit } from '@/lib/auth';
import { maybeRecordAutoRefuel } from '@/lib/server/auto-refuel';
import { maybeRecordAutoCharge } from '@/lib/server/auto-charge';
import { toNumeric } from '@/lib/format';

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
  const hasTelemetry =
    d.odometerKm !== undefined ||
    d.batterySocPercent !== undefined ||
    d.fuelPercent !== undefined ||
    d.evRangeKm !== undefined ||
    d.fuelRangeKm !== undefined ||
    d.locationLabel !== undefined;

  let snapshotId: string | null = null;
  let autoRefuel = null;
  let autoCharge = null;
  if (hasTelemetry) {
    const [prevSnap] = await db
      .select()
      .from(vehicleSnapshots)
      .where(eq(vehicleSnapshots.vehicleId, targetVehicle.id))
      .orderBy(desc(vehicleSnapshots.originalTimestamp))
      .limit(1);

    const [snap] = await db
      .insert(vehicleSnapshots)
      .values({
        vehicleId: targetVehicle.id,
        odometerKm: d.odometerKm?.toString() ?? null,
        batterySocPercent: d.batterySocPercent?.toString() ?? null,
        fuelPercent: d.fuelPercent?.toString() ?? null,
        evRangeKm: d.evRangeKm?.toString() ?? null,
        fuelRangeKm: d.fuelRangeKm?.toString() ?? null,
        drivingMode: d.drivingMode ?? null,
        locationLabel: d.locationLabel ?? null,
        vehicleState: d.eventType === 'trip_start' ? 'driving' : 'parked',
        source: d.source,
        originalTimestamp: ts,
        dataQuality: 'verified',
        confidence: d.odometerKm !== undefined ? 'high' : 'medium',
        rawPayload: d,
        notes: d.notes ?? `Passive webhook (${d.eventType})`,
      })
      .returning();
    snapshotId = snap.id;

    autoRefuel = await maybeRecordAutoRefuel({
      vehicleId: targetVehicle.id,
      prevSnapshot: prevSnap ?? null,
      currSnapshot: snap,
    });

    autoCharge = await maybeRecordAutoCharge({
      vehicleId: targetVehicle.id,
      prevSnapshot: prevSnap ?? null,
      currSnapshot: snap,
    });
  }

  let createdTrip = null;

  if (d.eventType === 'trip_start') {
    await db.insert(vehicleEvents).values({
      vehicleId: targetVehicle.id,
      eventType: 'ignition_on',
      eventTimestamp: ts,
      source: d.source,
      payloadJson: { ...d, snapshotId },
      processedForTrip: false,
    });
  } else if (d.eventType === 'trip_end') {
    const [endEvent] = await db
      .insert(vehicleEvents)
      .values({
        vehicleId: targetVehicle.id,
        eventType: 'ignition_off',
        eventTimestamp: ts,
        source: d.source,
        payloadJson: { ...d, snapshotId },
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
      const endOdo = d.odometerKm ?? null;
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

      const completeness =
        startOdo !== null && endOdo !== null && d.batterySocPercent !== undefined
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
          startSocPercent:
            startPayload.batterySocPercent !== undefined && startPayload.batterySocPercent !== null
              ? startPayload.batterySocPercent.toString()
              : null,
          endSocPercent:
            d.batterySocPercent !== undefined && d.batterySocPercent !== null
              ? d.batterySocPercent.toString()
              : null,
          startFuelPercent:
            startPayload.fuelPercent !== undefined && startPayload.fuelPercent !== null
              ? startPayload.fuelPercent.toString()
              : null,
          endFuelPercent:
            d.fuelPercent !== undefined && d.fuelPercent !== null
              ? d.fuelPercent.toString()
              : null,
          startLocation: startPayload.locationLabel ?? null,
          destination: d.locationLabel ?? null,
          dataCompleteness: completeness,
          source: d.source,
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

  return NextResponse.json(
    {
      ok: true,
      eventType: d.eventType,
      vehicleId: targetVehicle.id,
      snapshotId,
      autoRefuel,
      autoCharge,
      trip: createdTrip,
    },
    { status: 201 }
  );
}
