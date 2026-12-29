import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { and, asc, desc, eq, isNotNull } from 'drizzle-orm';
import { requireDb } from '@/db';
import {
  chargingSessions,
  expenses,
  fuelAccountingPeriods,
  fuelTransactions,
  integrationSyncLogs,
  trips,
  userSettings,
  vehicles,
  vehicleSnapshots,
  vehicleSpecifications,
} from '@/db/schema';
import { decryptSecret } from '@/lib/auth';
import { calculateChargingMetrics } from '@/lib/analytics/energy';
import { calculateFuelAttribution } from '@/lib/analytics/fuel-accounting';
import { analyzeTpms, classifyTripPowertrainMode } from '@/lib/analytics/intelligence';
import { maybeRecordAutoCharge } from '@/lib/server/auto-charge';
import { maybeRecordAutoRefuel } from '@/lib/server/auto-refuel';
import { fetchBydTelemetryForVehicle } from '@/lib/server/byd-sync';
import { reverseGeocodeLabel } from '@/lib/server/geocode';
import { getLatestActualFuelPricePhp, getUserElectricityRatePhp } from '@/lib/server/pricing';
import { backfillTripOdometerGaps } from '@/lib/server/trip-backfill';
import {
  formatDateTime,
  formatDuration,
  formatNumber,
  formatRelativeAge,
  formatTripName,
  toNumeric,
} from '@/lib/format';
import {
  answerTelegramCallback,
  editTelegramMessage,
  escapeTelegramHtml,
  findUserByTelegramChatId,
  getTelegramWebhookSecret,
  parseTelegramCommandArgs,
  sendTelegramMessage,
} from '@/lib/server/telegram';
import { formatWeeklyStatsTelegram, getVehicleWeeklyStats } from '@/lib/server/weekly-stats';

interface TelegramUpdate {
  message?: {
    chat?: { id?: number | string };
    text?: string;
  };
  callback_query?: {
    id: string;
    data?: string;
    from?: { id?: number | string };
    message?: { chat?: { id?: number | string }; message_id?: number };
  };
}

function verifySecretToken(request: Request): boolean {
  const provided = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
  const expected = getTelegramWebhookSecret();
  if (!provided || provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

async function getActiveVehicleForUser(userId: string) {
  const db = requireDb();
  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.userId, userId), eq(vehicles.isArchived, false)))
    .orderBy(desc(vehicles.isDefault), asc(vehicles.createdAt))
    .limit(1);
  return vehicle ?? null;
}

function formatTripTelegramCard(trip: typeof trips.$inferSelect): string {
  const distanceKm = toNumeric(trip.distanceKm);
  const evKm = trip.evDistanceKm !== null ? toNumeric(trip.evDistanceKm) : null;
  const hevKm = trip.hevDistanceKm !== null ? toNumeric(trip.hevDistanceKm) : null;
  const fuelL = toNumeric(trip.estimatedFuelLiters);
  const costPhp = toNumeric(trip.estimatedCostPhp);
  const costPerKm = toNumeric(trip.costPerKmPhp);
  const startOdo = trip.startOdometerKm ? toNumeric(trip.startOdometerKm) : null;
  const endOdo = trip.endOdometerKm ? toNumeric(trip.endOdometerKm) : null;

  const { mode, evSharePct } = classifyTripPowertrainMode({
    distanceKm,
    evDistanceKm: evKm,
    hevDistanceKm: hevKm,
    startSocPercent: trip.startSocPercent ? toNumeric(trip.startSocPercent) : null,
    endSocPercent: trip.endSocPercent ? toNumeric(trip.endSocPercent) : null,
  });

  const title = formatTripName(trip.startTime);
  const origin = escapeTelegramHtml(trip.startLocation || 'Origin');
  const dest = escapeTelegramHtml(trip.destination || 'Destination');
  const duration = formatDuration(trip.durationMinutes);

  const formatOdo = (odo: number) => formatNumber(odo, Number.isInteger(odo) ? 0 : 1);
  const odoLine =
    startOdo !== null || endOdo !== null
      ? `${startOdo !== null ? formatOdo(startOdo) : '—'} → ${endOdo !== null ? formatOdo(endOdo) : '—'} km`
      : '—';

  const modeBadge =
    mode === 'EV + HEV Mix' ? `${mode} (${evSharePct}% EV)` : mode;

  const splitLine =
    evKm !== null || hevKm !== null
      ? ` (EV ${formatNumber(evKm ?? 0, 1)} · HEV ${formatNumber(hevKm ?? 0, 1)} km)`
      : '';

  const fuelDist = hevKm !== null && hevKm > 0 ? hevKm : distanceKm;
  const fuelRateLine =
    fuelL > 0 && fuelDist > 0
      ? `${formatNumber(fuelL / fuelDist, 3)} L/km (${formatNumber(fuelDist / fuelL, 1)} km/L)`
      : mode === 'Pure EV'
        ? 'Pure EV (0 L)'
        : '—';

  const costLine =
    costPhp > 0
      ? `₱${formatNumber(costPhp, 2)}${costPerKm > 0 ? ` (₱${formatNumber(costPerKm, 2)}/km)` : ''}`
      : '— (add /fuel amount to price)';

  const socLine =
    trip.startSocPercent !== null && trip.endSocPercent !== null
      ? `${formatNumber(toNumeric(trip.startSocPercent), 0)}% → ${formatNumber(toNumeric(trip.endSocPercent), 0)}%`
      : '—';

  return [
    `<b>${escapeTelegramHtml(title)}</b>`,
    `${origin} → ${dest} • ${duration}`,
    '',
    `<b>Distance:</b> ${formatNumber(distanceKm, 1)} km${splitLine}`,
    `<b>Mode:</b> ${modeBadge}`,
    `<b>Odometer:</b> ${odoLine}`,
    `<b>SOC:</b> ${socLine}`,
    `<b>Fuel Rate:</b> ${fuelRateLine}`,
    `<b>Trip Cost:</b> ${costLine}`,
    `<b>Logged:</b> ${escapeTelegramHtml(formatDateTime(trip.startTime))}`,
  ].join('\n');
}

async function handleHelp(botToken: string, chatId: string) {
  await sendTelegramMessage(
    botToken,
    chatId,
    [
      '<b>AUTOMETRIA — Bot Commands</b>',
      '',
      '<b>/status</b> — Latest odometer, battery SOC, fuel &amp; TPMS',
      '<b>/sync</b> — Pull live BYD telemetry now &amp; backfill trips',
      '<b>/trip</b> — Latest trip summary, EV/HEV mode &amp; cost',
      '<b>/trips</b> — Pick from your 5 most recent trips',
      '<b>/reports</b> — Weekly Mon–Sun stats (or <code>/reports last</code>)',
      '<b>/fuel</b> — Check fuel balance &amp; latest refuel',
      '<b>/fuel 1800 "Shell Clark"</b> — Price latest refuel (or auto-calc liters)',
      '<b>/fuel 1800 30 "Petron"</b> — Log refuel (₱1,800, 30 L, station)',
      '<b>/charge</b> — Check latest charge &amp; live PELCO II rate',
      '<b>/charge 185.79 5.63 "WeCharge SM Clark"</b> — Log charge (use 0 for ₱ to use PELCO II rate)',
      '<b>/help</b> — Show this command list',
    ].join('\n')
  );
}

async function handleStatus(
  botToken: string,
  chatId: string,
  userId: string,
  minTirePsi: number
) {
  const vehicle = await getActiveVehicleForUser(userId);
  if (!vehicle) {
    await sendTelegramMessage(botToken, chatId, 'No active vehicle found for your account.');
    return;
  }

  const db = requireDb();
  const recentSnaps = await db
    .select()
    .from(vehicleSnapshots)
    .where(eq(vehicleSnapshots.vehicleId, vehicle.id))
    .orderBy(desc(vehicleSnapshots.originalTimestamp))
    .limit(30);

  const rawSnap = recentSnaps[0] ?? null;
  if (!rawSnap) {
    await sendTelegramMessage(
      botToken,
      chatId,
      `<b>${escapeTelegramHtml(vehicle.name)}</b>\nNo telemetry snapshots synced yet.`
    );
    return;
  }

  const snap = {
    ...rawSnap,
    odometerKm: rawSnap.odometerKm ?? recentSnaps.find((s) => s.odometerKm !== null)?.odometerKm ?? null,
    batterySocPercent:
      rawSnap.batterySocPercent ??
      recentSnaps.find((s) => s.batterySocPercent !== null)?.batterySocPercent ??
      null,
    evRangeKm: rawSnap.evRangeKm ?? recentSnaps.find((s) => s.evRangeKm !== null)?.evRangeKm ?? null,
    fuelPercent:
      rawSnap.fuelPercent ?? recentSnaps.find((s) => s.fuelPercent !== null)?.fuelPercent ?? null,
    fuelRangeKm:
      rawSnap.fuelRangeKm ?? recentSnaps.find((s) => s.fuelRangeKm !== null)?.fuelRangeKm ?? null,
    tirePressureJson:
      rawSnap.tirePressureJson ??
      recentSnaps.find((s) => s.tirePressureJson !== null)?.tirePressureJson ??
      null,
    locationLabel:
      rawSnap.locationLabel ?? recentSnaps.find((s) => s.locationLabel !== null)?.locationLabel ?? null,
  };

  const tpms = analyzeTpms(
    (snap.tirePressureJson as Record<string, number> | null) ?? null,
    minTirePsi
  );

  const stateLabel = snap.vehicleState
    ? snap.vehicleState.charAt(0).toUpperCase() + snap.vehicleState.slice(1)
    : 'Unknown';

  const lines = [
    `<b>${escapeTelegramHtml(vehicle.name)}</b> (${escapeTelegramHtml(stateLabel)})`,
    '',
    `<b>Odometer:</b> ${snap.odometerKm ? `${formatNumber(toNumeric(snap.odometerKm), 0)} km` : '—'}`,
    `<b>Battery SOC:</b> ${snap.batterySocPercent ? `${formatNumber(toNumeric(snap.batterySocPercent), 0)}%` : '—'}${snap.evRangeKm ? ` (${formatNumber(toNumeric(snap.evRangeKm), 0)} km EV)` : ''}`,
    `<b>Fuel Level:</b> ${snap.fuelPercent ? `${formatNumber(toNumeric(snap.fuelPercent), 0)}%` : '—'}${snap.fuelRangeKm ? ` (${formatNumber(toNumeric(snap.fuelRangeKm), 0)} km fuel)` : ''}`,
    `<b>TPMS (${minTirePsi} PSI std):</b> ${escapeTelegramHtml(tpms.summary)}`,
  ];

  if (snap.locationLabel) {
    lines.push(`<b>Location:</b> ${escapeTelegramHtml(snap.locationLabel)}`);
  }
  lines.push(
    `<b>Last Sync:</b> ${escapeTelegramHtml(formatRelativeAge(snap.originalTimestamp))} (${escapeTelegramHtml(formatDateTime(snap.originalTimestamp))})`
  );

  await sendTelegramMessage(botToken, chatId, lines.join('\n'));
}

async function handleTrip(
  botToken: string,
  chatId: string,
  userId: string,
  tripId?: string
) {
  const vehicle = await getActiveVehicleForUser(userId);
  if (!vehicle) {
    await sendTelegramMessage(botToken, chatId, 'No active vehicle found.');
    return;
  }

  const db = requireDb();
  const [trip] = tripId
    ? await db
        .select()
        .from(trips)
        .where(and(eq(trips.id, tripId), eq(trips.vehicleId, vehicle.id)))
        .limit(1)
    : await db
        .select()
        .from(trips)
        .where(eq(trips.vehicleId, vehicle.id))
        .orderBy(desc(trips.startTime))
        .limit(1);

  if (!trip) {
    await sendTelegramMessage(botToken, chatId, 'No trips recorded yet.');
    return;
  }

  await sendTelegramMessage(botToken, chatId, formatTripTelegramCard(trip));
}

async function handleTripsList(botToken: string, chatId: string, userId: string) {
  const vehicle = await getActiveVehicleForUser(userId);
  if (!vehicle) {
    await sendTelegramMessage(botToken, chatId, 'No active vehicle found.');
    return;
  }

  const db = requireDb();
  const recent = await db
    .select()
    .from(trips)
    .where(eq(trips.vehicleId, vehicle.id))
    .orderBy(desc(trips.startTime))
    .limit(5);

  if (recent.length === 0) {
    await sendTelegramMessage(botToken, chatId, 'No trips recorded yet.');
    return;
  }

  const keyboard = recent.map((t) => {
    const dist = toNumeric(t.distanceKm);
    const { mode } = classifyTripPowertrainMode({
      distanceKm: dist,
      evDistanceKm: t.evDistanceKm !== null ? toNumeric(t.evDistanceKm) : null,
      hevDistanceKm: t.hevDistanceKm !== null ? toNumeric(t.hevDistanceKm) : null,
      startSocPercent: t.startSocPercent !== null ? toNumeric(t.startSocPercent) : null,
      endSocPercent: t.endSocPercent !== null ? toNumeric(t.endSocPercent) : null,
    });
    const label = `${formatTripName(t.startTime)} · ${formatNumber(dist, 1)} km (${mode})`;
    return [{ text: label, callback_data: `trip:${t.id}` }];
  });

  await sendTelegramMessage(
    botToken,
    chatId,
    '<b>Recent Trips</b>\nTap a trip below to inspect its full details:',
    { reply_markup: { inline_keyboard: keyboard } }
  );
}

function parsePositiveAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[₱,]/g, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

async function handleFuel(
  botToken: string,
  chatId: string,
  userId: string,
  args: string[]
) {
  const vehicle = await getActiveVehicleForUser(userId);
  if (!vehicle) {
    await sendTelegramMessage(botToken, chatId, 'No active vehicle found.');
    return;
  }

  const db = requireDb();

  // /fuel (no args): show fuel balance + latest refuel
  if (args.length === 0) {
    const [latestTx] = await db
      .select()
      .from(fuelTransactions)
      .where(eq(fuelTransactions.vehicleId, vehicle.id))
      .orderBy(desc(fuelTransactions.transactionDate))
      .limit(1);

    const [activePeriod] = await db
      .select()
      .from(fuelAccountingPeriods)
      .where(
        and(
          eq(fuelAccountingPeriods.vehicleId, vehicle.id),
          eq(fuelAccountingPeriods.status, 'active')
        )
      )
      .orderBy(desc(fuelAccountingPeriods.periodStart))
      .limit(1);

    const [snap] = await db
      .select()
      .from(vehicleSnapshots)
      .where(eq(vehicleSnapshots.vehicleId, vehicle.id))
      .orderBy(desc(vehicleSnapshots.originalTimestamp))
      .limit(1);

    const lines = [`<b>${escapeTelegramHtml(vehicle.name)} — Fuel Status</b>`, ''];
    if (snap) {
      lines.push(
        `<b>Tank Gauge:</b> ${snap.fuelPercent ? `${formatNumber(toNumeric(snap.fuelPercent), 0)}%` : '—'}${snap.fuelRangeKm ? ` (~${formatNumber(toNumeric(snap.fuelRangeKm), 0)} km range)` : ''}`
      );
    }
    if (activePeriod) {
      lines.push(
        `<b>Est. Remaining Fuel:</b> ${formatNumber(toNumeric(activePeriod.estimatedRemainingFuelL), 1)} L (${formatNumber(toNumeric(activePeriod.estimatedRemainingRangeKm), 0)} km)`
      );
      if (toNumeric(activePeriod.estimatedRemainingValuePhp) > 0) {
        lines.push(
          `<b>Remaining Value:</b> ₱${formatNumber(toNumeric(activePeriod.estimatedRemainingValuePhp), 0)}`
        );
      }
    }
    if (latestTx) {
      const amt = toNumeric(latestTx.amountPhp);
      const liters = toNumeric(latestTx.liters);
      const ppl = toNumeric(latestTx.pricePerLiterPhp);
      lines.push('');
      lines.push(
        `<b>Latest Refuel (${escapeTelegramHtml(formatDateTime(latestTx.transactionDate))}):</b>`
      );
      lines.push(
        amt > 0
          ? `₱${formatNumber(amt, 2)} · ${formatNumber(liters, 2)} L (₱${formatNumber(ppl, 2)}/L)`
          : `Unpriced auto-refuel · ~${formatNumber(liters, 2)} L — send <code>/fuel 1800</code> to add total ₱`
      );
    }
    lines.push('');
    lines.push(
      '<i>Tip:</i> <code>/fuel 1800</code> prices your latest ₱0 refuel, or <code>/fuel 1800 30</code> logs a new ₱1,800 / 30 L fill-up.'
    );
    await sendTelegramMessage(botToken, chatId, lines.join('\n'));
    return;
  }

  const amountPhp = parsePositiveAmount(args[0]);
  if (amountPhp === null) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Invalid amount. Example: <code>/fuel 1800 "Shell Clark"</code> or <code>/fuel 1800 30 "Petron"</code>.'
    );
    return;
  }

  let explicitLiters: number | null = null;
  let stationNote: string | null = null;
  if (args[1]) {
    const maybeLiters = parsePositiveAmount(args[1]);
    if (maybeLiters !== null) {
      explicitLiters = maybeLiters;
      stationNote = args[2]?.trim() || null;
    } else {
      stationNote = args.slice(1).join(' ').trim() || null;
    }
  }

  const recentTx = await db
    .select()
    .from(fuelTransactions)
    .where(eq(fuelTransactions.vehicleId, vehicle.id))
    .orderBy(desc(fuelTransactions.transactionDate))
    .limit(10);

  const pendingTx = recentTx.find((t) => toNumeric(t.amountPhp) === 0);

  // Case 1: Update latest ₱0 auto-detected refuel (with optional corrected pump liters & station/note)
  if (pendingTx) {
    const liters = explicitLiters ?? toNumeric(pendingTx.liters);
    const pricePerLiter = liters > 0 ? amountPhp / liters : 0;
    const resolvedStation = stationNote ?? pendingTx.station ?? 'Gasoline Station';

    await db
      .update(fuelTransactions)
      .set({
        amountPhp: amountPhp.toFixed(2),
        liters: liters.toFixed(4),
        pricePerLiterPhp: pricePerLiter.toFixed(4),
        ...(stationNote ? { station: stationNote, notes: stationNote } : {}),
        updatedAt: new Date(),
      })
      .where(eq(fuelTransactions.id, pendingTx.id));

    await db
      .update(fuelAccountingPeriods)
      .set({
        estimatedRemainingValuePhp: amountPhp.toFixed(2),
        updatedAt: new Date(),
      })
      .where(eq(fuelAccountingPeriods.fuelTransactionId, pendingTx.id));

    const [existingExp] = await db
      .select()
      .from(expenses)
      .where(eq(expenses.linkedFuelTxId, pendingTx.id))
      .limit(1);

    if (existingExp) {
      await db
        .update(expenses)
        .set({
          amountPhp: amountPhp.toFixed(2),
          description: `Gasoline refill (${liters.toFixed(2)} L @ ₱${pricePerLiter.toFixed(2)}/L)`,
          vendor: resolvedStation,
        })
        .where(eq(expenses.id, existingExp.id));
    } else {
      await db.insert(expenses).values({
        vehicleId: vehicle.id,
        expenseDate: pendingTx.transactionDate,
        category: 'gasoline',
        amountPhp: amountPhp.toFixed(2),
        description: `Gasoline refill (${liters.toFixed(2)} L @ ₱${pricePerLiter.toFixed(2)}/L)`,
        vendor: resolvedStation,
        odometerKm: pendingTx.odometerKm,
        linkedFuelTxId: pendingTx.id,
      });
    }

    await sendTelegramMessage(
      botToken,
      chatId,
      [
        '<b>Refuel Updated</b>',
        `<b>Total:</b> ₱${formatNumber(amountPhp, 2)}`,
        `<b>Volume:</b> ${formatNumber(liters, 3)} L`,
        `<b>Calculated Price:</b> ₱${formatNumber(pricePerLiter, 2)}/L`,
        `<b>Station / Note:</b> ${escapeTelegramHtml(resolvedStation)}`,
        `<b>Date:</b> ${escapeTelegramHtml(formatDateTime(pendingTx.transactionDate))}`,
      ].join('\n')
    );
    return;
  }

  // If liters omitted and no pending ₱0 refuel, estimate liters from last known ₱/L price
  let liters = explicitLiters;
  let estimatedFromLastPrice = false;
  if (liters === null) {
    const lastPricePerLiter = await getLatestActualFuelPricePhp(vehicle.id);
    if (lastPricePerLiter && lastPricePerLiter > 0) {
      liters = Number((amountPhp / lastPricePerLiter).toFixed(3));
      estimatedFromLastPrice = true;
    } else {
      await sendTelegramMessage(
        botToken,
        chatId,
        'No unpriced (₱0) auto-detected refuel or previous fuel price found. Include liters:\n<code>/fuel 1800 30 "Shell Clark"</code>'
      );
      return;
    }
  }

  // Case 2: Log a new fuel transaction at latest odometer
  const pricePerLiter = amountPhp / liters;
  const now = new Date();
  const resolvedStation = stationNote ?? 'Logged via Telegram';

  const [latestSnap] = await db
    .select()
    .from(vehicleSnapshots)
    .where(eq(vehicleSnapshots.vehicleId, vehicle.id))
    .orderBy(desc(vehicleSnapshots.originalTimestamp))
    .limit(1);

  const odoKm = latestSnap?.odometerKm ? toNumeric(latestSnap.odometerKm) : 0;

  await db
    .update(fuelAccountingPeriods)
    .set({
      status: 'closed',
      periodEnd: now,
      endOdometerKm: odoKm.toFixed(2),
      updatedAt: now,
    })
    .where(
      and(
        eq(fuelAccountingPeriods.vehicleId, vehicle.id),
        eq(fuelAccountingPeriods.status, 'active')
      )
    );

  const [tx] = await db
    .insert(fuelTransactions)
    .values({
      vehicleId: vehicle.id,
      transactionDate: now,
      amountPhp: amountPhp.toFixed(2),
      liters: liters.toFixed(4),
      pricePerLiterPhp: pricePerLiter.toFixed(4),
      station: resolvedStation,
      fuelGrade: 'Unleaded 95',
      odometerKm: odoKm.toFixed(2),
      refillType: 'partial',
      notes: stationNote ?? 'Logged via Telegram /fuel command',
    })
    .returning();

  const [specs] = await db
    .select()
    .from(vehicleSpecifications)
    .where(eq(vehicleSpecifications.vehicleId, vehicle.id))
    .limit(1);

  const attribution = calculateFuelAttribution({
    tankCapacityLiters: specs?.fuelTankCapacityLiters
      ? toNumeric(specs.fuelTankCapacityLiters)
      : 48,
    ratedFuelEconomyKmPerL: specs?.ratedFuelEconomyKmPerL
      ? toNumeric(specs.ratedFuelEconomyKmPerL)
      : 26.3,
    litersPurchased: liters,
    pricePerLiterPhp: pricePerLiter,
    refillType: 'partial',
    fuelLevelBeforePct: latestSnap?.fuelPercent ? toNumeric(latestSnap.fuelPercent) : null,
    fuelLevelAfterPct: null,
    startOdometerKm: odoKm,
    currentOdometerKm: odoKm,
    purchaseDate: now,
  });

  await db.insert(fuelAccountingPeriods).values({
    vehicleId: vehicle.id,
    fuelTransactionId: tx.id,
    periodStart: now,
    startOdometerKm: odoKm.toFixed(2),
    endOdometerKm: odoKm.toFixed(2),
    totalDistanceKm: '0',
    hevDistanceKm: '0',
    evDistanceKm: '0',
    estimatedFuelConsumedL: '0',
    estimatedRemainingFuelL: attribution.estimatedRemainingFuelL.toString(),
    estimatedRemainingValuePhp: attribution.estimatedRemainingValuePhp.toFixed(2),
    estimatedRemainingRangeKm: attribution.estimatedRemainingRangeKm.toString(),
    attributionMethod: attribution.attributionMethod,
    confidence: attribution.confidence,
    status: 'active',
  });

  await db.insert(expenses).values({
    vehicleId: vehicle.id,
    expenseDate: now,
    category: 'gasoline',
    amountPhp: amountPhp.toFixed(2),
    description: `Gasoline refill (${liters.toFixed(2)} L @ ₱${pricePerLiter.toFixed(2)}/L)`,
    vendor: stationNote ?? 'Gasoline Station',
    odometerKm: odoKm.toFixed(2),
    linkedFuelTxId: tx.id,
  });

  await sendTelegramMessage(
    botToken,
    chatId,
    [
      '<b>Refuel Logged</b>',
      `<b>Total:</b> ₱${formatNumber(amountPhp, 2)}`,
      `<b>Volume:</b> ${formatNumber(liters, 2)} L${estimatedFromLastPrice ? ' (est. from last ₱/L)' : ''}`,
      `<b>Calculated Price:</b> ₱${formatNumber(pricePerLiter, 2)}/L`,
      `<b>Station / Note:</b> ${escapeTelegramHtml(resolvedStation)}`,
      `<b>Odometer:</b> ${formatNumber(odoKm, 0)} km`,
    ].join('\n')
  );
}

async function handleCharge(
  botToken: string,
  chatId: string,
  userId: string,
  args: string[]
) {
  const vehicle = await getActiveVehicleForUser(userId);
  if (!vehicle) {
    await sendTelegramMessage(botToken, chatId, 'No active vehicle found.');
    return;
  }

  const db = requireDb();

  // /charge (no args): show latest charge + live PELCO II home rate
  if (args.length === 0) {
    const [latest] = await db
      .select()
      .from(chargingSessions)
      .where(eq(chargingSessions.vehicleId, vehicle.id))
      .orderBy(desc(chargingSessions.sessionDate))
      .limit(1);

    const liveHomeRate = await getUserElectricityRatePhp(userId);
    const lines = [
      `<b>${escapeTelegramHtml(vehicle.name)} — Charging</b>`,
      '',
      `<b>PELCO II Home Rate:</b> ₱${formatNumber(liveHomeRate, 4)}/kWh`,
    ];
    if (latest) {
      lines.push(
        `<b>Latest Charge (${escapeTelegramHtml(formatDateTime(latest.sessionDate))}):</b>`,
        `₱${formatNumber(toNumeric(latest.totalCostPhp), 2)} · ${formatNumber(toNumeric(latest.kwhConsumed), 2)} kWh (₱${formatNumber(toNumeric(latest.electricityPricePhp), 2)}/kWh) · ${escapeTelegramHtml(latest.location ?? 'Charger')}`
      );
    }
    lines.push(
      '',
      '<i>Log format:</i> <code>/charge &lt;amount_php&gt; &lt;kwh&gt; ["location/note"]</code>',
      '<i>Example:</i> <code>/charge 185.79 5.63 "WeCharge SM Clark"</code>',
      '<i>Home (auto PELCO II rate):</i> <code>/charge 0 5.5 "Home 3.3kW"</code>'
    );
    await sendTelegramMessage(botToken, chatId, lines.join('\n'));
    return;
  }

  const rawAmt = Number((args[0] ?? '').replace(/[₱,]/g, '').trim());
  const kwh = parsePositiveAmount(args[1]);
  if (!Number.isFinite(rawAmt) || rawAmt < 0 || kwh === null) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Invalid format. Example:\n<code>/charge 185.79 5.63 "WeCharge SM Clark"</code>\nor <code>/charge 0 5.5 "Home"</code>'
    );
    return;
  }

  const locationNote = args.slice(2).join(' ').trim() || null;
  const isHome = rawAmt === 0 || (locationNote ? /home/i.test(locationNote) : false);
  const chargingSource: 'home' | 'public' = isHome ? 'home' : 'public';

  const [settings] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  const [specs] = await db
    .select()
    .from(vehicleSpecifications)
    .where(eq(vehicleSpecifications.vehicleId, vehicle.id))
    .limit(1);
  const [latestSnap] = await db
    .select()
    .from(vehicleSnapshots)
    .where(eq(vehicleSnapshots.vehicleId, vehicle.id))
    .orderBy(desc(vehicleSnapshots.originalTimestamp))
    .limit(1);

  const liveHomeRate = isHome ? await getUserElectricityRatePhp(userId) : 0;
  const rate = rawAmt > 0 ? Number((rawAmt / kwh).toFixed(4)) : liveHomeRate;
  const lossFactor = settings?.chargingLossFactor ? toNumeric(settings.chargingLossFactor) : 1.1;

  const calc = calculateChargingMetrics({
    kwhConsumed: kwh,
    electricityPricePhp: rate,
    chargingLossFactor: lossFactor,
    isMeasuredWallKwh: true,
    usableBatteryKwh: specs?.usableBatteryKwh ? toNumeric(specs.usableBatteryKwh) : 6.6,
  });
  const totalCostPhp = rawAmt > 0 ? Number(rawAmt.toFixed(2)) : calc.totalCostPhp;
  const resolvedLocation = locationNote ?? (isHome ? 'Home (PELCO II)' : 'Public Charger');
  const odoKm = latestSnap?.odometerKm ? toNumeric(latestSnap.odometerKm) : null;
  const now = new Date();

  const [session] = await db
    .insert(chargingSessions)
    .values({
      vehicleId: vehicle.id,
      sessionDate: now,
      startTime: now,
      kwhConsumed: kwh.toFixed(4),
      estimatedBatteryAddedKwh: calc.estimatedBatteryAddedKwh?.toFixed(4) ?? null,
      isMeasuredWallKwh: true,
      electricityPricePhp: rate.toFixed(4),
      totalCostPhp: totalCostPhp.toFixed(2),
      location: resolvedLocation,
      chargingSource,
      odometerKm: odoKm !== null ? odoKm.toFixed(2) : null,
      notes: locationNote ?? 'Logged via Telegram /charge command',
    })
    .returning();

  await db.insert(expenses).values({
    vehicleId: vehicle.id,
    expenseDate: now,
    category: chargingSource === 'public' ? 'public_charging' : 'home_charging',
    amountPhp: totalCostPhp.toFixed(2),
    description: `${chargingSource === 'public' ? 'Public' : 'Home'} charging (${kwh.toFixed(2)} kWh)`,
    vendor: resolvedLocation,
    odometerKm: odoKm !== null ? odoKm.toFixed(2) : null,
    linkedChargingId: session.id,
  });

  await sendTelegramMessage(
    botToken,
    chatId,
    [
      '<b>Charging Logged</b>',
      `<b>Total:</b> ₱${formatNumber(totalCostPhp, 2)}`,
      `<b>Energy:</b> ${formatNumber(kwh, 2)} kWh`,
      `<b>Rate:</b> ₱${formatNumber(rate, 2)}/kWh${rawAmt === 0 ? ' (PELCO II live)' : ''}`,
      `<b>Location / Note:</b> ${escapeTelegramHtml(resolvedLocation)}`,
    ].join('\n')
  );
}

async function handleSync(
  botToken: string,
  chatId: string,
  userId: string,
  origin: string,
  minTirePsi: number
) {
  const vehicle = await getActiveVehicleForUser(userId);
  if (!vehicle) {
    await sendTelegramMessage(botToken, chatId, 'No active vehicle found for your account.');
    return;
  }

  const syncResult = await fetchBydTelemetryForVehicle({
    vehicleId: vehicle.id,
    origin,
    retries: 1,
  });

  if (!syncResult.ok) {
    const db = requireDb();
    await db.insert(integrationSyncLogs).values({
      vehicleId: vehicle.id,
      providerKey: 'byd_cloud',
      action: 'byd_sync_error',
      status: 'error',
      recordsProcessed: 0,
      message: syncResult.error.slice(0, 500),
    });
    await sendTelegramMessage(
      botToken,
      chatId,
      `❌ <b>BYD Sync Failed (${escapeTelegramHtml(vehicle.name)})</b>\n${escapeTelegramHtml(syncResult.error)}`
    );
    return;
  }

  const d = syncResult.data;
  const db = requireDb();
  const [prevFuelSnap] = await db
    .select()
    .from(vehicleSnapshots)
    .where(and(eq(vehicleSnapshots.vehicleId, vehicle.id), isNotNull(vehicleSnapshots.fuelPercent)))
    .orderBy(desc(vehicleSnapshots.originalTimestamp))
    .limit(1);

  const [prevSocSnap] = await db
    .select()
    .from(vehicleSnapshots)
    .where(and(eq(vehicleSnapshots.vehicleId, vehicle.id), isNotNull(vehicleSnapshots.batterySocPercent)))
    .orderBy(desc(vehicleSnapshots.originalTimestamp))
    .limit(1);

  const locationLabel = await reverseGeocodeLabel(d.latitude ?? null, d.longitude ?? null);
  const now = new Date();

  const [snap] = await db
    .insert(vehicleSnapshots)
    .values({
      vehicleId: vehicle.id,
      odometerKm: d.odometerKm !== undefined && d.odometerKm !== null ? d.odometerKm.toString() : null,
      batterySocPercent:
        d.batterySocPercent !== undefined && d.batterySocPercent !== null
          ? d.batterySocPercent.toString()
          : null,
      fuelPercent: d.fuelPercent !== undefined && d.fuelPercent !== null ? d.fuelPercent.toString() : null,
      evRangeKm: d.evRangeKm !== undefined && d.evRangeKm !== null ? d.evRangeKm.toString() : null,
      fuelRangeKm:
        d.fuelRangeKm !== undefined && d.fuelRangeKm !== null ? d.fuelRangeKm.toString() : null,
      tirePressureJson: d.tirePressure ?? null,
      latitude: d.latitude !== undefined && d.latitude !== null ? d.latitude.toString() : null,
      longitude: d.longitude !== undefined && d.longitude !== null ? d.longitude.toString() : null,
      locationLabel: locationLabel ?? null,
      vehicleState: 'parked',
      source: 'byd_cloud_telegram',
      originalTimestamp: now,
      dataQuality: 'verified',
      confidence: d.odometerKm !== undefined && d.odometerKm !== null ? 'high' : 'medium',
      rawPayload: d,
      notes: 'On-demand sync via Telegram /sync',
    })
    .returning();

  const [autoRefuel, autoCharge, backfilledCount] = await Promise.all([
    maybeRecordAutoRefuel({ vehicleId: vehicle.id, prevSnapshot: prevFuelSnap ?? null, currSnapshot: snap }),
    maybeRecordAutoCharge({ vehicleId: vehicle.id, isDrivingEnd: false, prevSnapshot: prevSocSnap ?? null, currSnapshot: snap }),
    backfillTripOdometerGaps(vehicle.id, userId),
  ]);

  await db.insert(integrationSyncLogs).values({
    vehicleId: vehicle.id,
    providerKey: 'byd_cloud',
    action: 'telegram_sync',
    status: 'success',
    recordsProcessed: 1,
    message: `On-demand Telegram /sync (backfilled ${backfilledCount} trip(s))`,
  });

  const tpms = analyzeTpms(d.tirePressure ?? null, minTirePsi);
  const lines = [
    `✅ <b>Live BYD Sync (${escapeTelegramHtml(vehicle.name)})</b>`,
    '',
    `<b>Odometer:</b> ${d.odometerKm !== undefined && d.odometerKm !== null ? `${formatNumber(d.odometerKm, 0)} km` : '—'}`,
    `<b>Battery SOC:</b> ${d.batterySocPercent !== undefined && d.batterySocPercent !== null ? `${formatNumber(d.batterySocPercent, 0)}%` : '—'}${d.evRangeKm ? ` (${formatNumber(d.evRangeKm, 0)} km EV)` : ''}`,
    `<b>Fuel Level:</b> ${d.fuelPercent !== undefined && d.fuelPercent !== null ? `${formatNumber(d.fuelPercent, 0)}%` : '—'}${d.fuelRangeKm ? ` (${formatNumber(d.fuelRangeKm, 0)} km fuel)` : ''}`,
    `<b>TPMS:</b> ${escapeTelegramHtml(tpms.summary)}`,
  ];
  if (locationLabel) lines.push(`<b>Location:</b> ${escapeTelegramHtml(locationLabel)}`);
  if (autoCharge) lines.push(`⚡ <b>Auto-Charge Logged:</b> ${autoCharge.initialSocPercent}% → ${autoCharge.finalSocPercent}%`);
  if (autoRefuel) lines.push(`⛽ <b>Auto-Refuel Logged:</b> ~${toNumeric(autoRefuel.liters).toFixed(1)} L`);
  if (backfilledCount > 0) lines.push(`🔧 <b>Backfilled Trips:</b> ${backfilledCount}`);

  await sendTelegramMessage(botToken, chatId, lines.join('\n'));
}

async function handleReports(
  botToken: string,
  chatId: string,
  userId: string,
  args: string[],
  editMessageId?: number
) {
  const vehicle = await getActiveVehicleForUser(userId);
  if (!vehicle) {
    await sendTelegramMessage(botToken, chatId, 'No active vehicle found for your account.');
    return;
  }

  const arg0 = (args[0] ?? '').toLowerCase();
  const parsedNum = Number(arg0);
  const weekOffset =
    arg0 === 'last' || arg0 === 'prev'
      ? -1
      : Number.isInteger(parsedNum) && parsedNum <= 0 && parsedNum >= -52
        ? parsedNum
        : 0;

  const report = await getVehicleWeeklyStats(vehicle.id, weekOffset);
  const text = formatWeeklyStatsTelegram(vehicle.name, report);
  const navRow = [
    { text: '⬅️ Prev Week', callback_data: `reports:${weekOffset - 1}` },
    ...(weekOffset < 0
      ? [{ text: 'Next Week ➡️', callback_data: `reports:${weekOffset + 1}` }]
      : []),
  ];
  const replyMarkup = { inline_keyboard: [navRow] };

  if (editMessageId) {
    await editTelegramMessage(botToken, chatId, editMessageId, text, { reply_markup: replyMarkup });
  } else {
    await sendTelegramMessage(botToken, chatId, text, { reply_markup: replyMarkup });
  }
}

export async function POST(request: Request) {
  if (!verifySecretToken(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  // Handle inline button taps (e.g. selecting a trip from /trips)
  if (update.callback_query) {
    const cq = update.callback_query;
    const rawChatId = cq.message?.chat?.id ?? cq.from?.id;
    if (rawChatId === undefined) return NextResponse.json({ ok: true });

    const match = await findUserByTelegramChatId(String(rawChatId));
    if (!match) return NextResponse.json({ ok: true });

    const botToken = decryptSecret(match.config.encryptedBotToken);
    if (!botToken) return NextResponse.json({ ok: true });

    await answerTelegramCallback(botToken, cq.id);

    const data = cq.data ?? '';
    if (data.startsWith('trip:')) {
      const tripId = data.slice('trip:'.length);
      await handleTrip(botToken, String(rawChatId), match.userId, tripId);
    } else if (data.startsWith('reports:')) {
      const offsetStr = data.slice('reports:'.length);
      await handleReports(
        botToken,
        String(rawChatId),
        match.userId,
        [offsetStr],
        cq.message?.message_id
      );
    }
    return NextResponse.json({ ok: true });
  }

  // Handle incoming text commands
  const text = update.message?.text?.trim();
  const rawChatId = update.message?.chat?.id;
  if (!text || rawChatId === undefined) {
    return NextResponse.json({ ok: true });
  }

  const chatId = String(rawChatId);
  const match = await findUserByTelegramChatId(chatId);
  if (!match) {
    // Unknown chatId — return 200 so Telegram doesn't retry endlessly
    return NextResponse.json({ ok: true });
  }

  const botToken = decryptSecret(match.config.encryptedBotToken);
  if (!botToken) {
    return NextResponse.json({ ok: true });
  }

  const { cmd, args } = parseTelegramCommandArgs(text);

  switch (cmd) {
    case '/start':
    case '/help':
      await handleHelp(botToken, chatId);
      break;
    case '/status':
    case '/car':
      await handleStatus(botToken, chatId, match.userId, match.config.minTirePsi ?? 35);
      break;
    case '/sync':
      await handleSync(
        botToken,
        chatId,
        match.userId,
        new URL(request.url).origin,
        match.config.minTirePsi ?? 35
      );
      break;
    case '/trip':
      await handleTrip(botToken, chatId, match.userId);
      break;
    case '/trips':
      await handleTripsList(botToken, chatId, match.userId);
      break;
    case '/reports':
    case '/report':
    case '/weekly':
      await handleReports(botToken, chatId, match.userId, args);
      break;
    case '/fuel':
      await handleFuel(botToken, chatId, match.userId, args);
      break;
    case '/charge':
      await handleCharge(botToken, chatId, match.userId, args);
      break;
    default:
      if (cmd.startsWith('/')) {
        await handleHelp(botToken, chatId);
      }
      break;
  }

  return NextResponse.json({ ok: true });
}
