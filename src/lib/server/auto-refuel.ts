import { eq, and } from 'drizzle-orm';
import { requireDb } from '@/db';
import {
  vehicleSpecifications,
  fuelTransactions,
  fuelAccountingPeriods,
} from '@/db/schema';
import { detectAutomaticRefuel } from '@/lib/analytics/fuel-accounting';
import { getVehicleEffectiveMetrics } from '@/lib/server/vehicle-metrics';
import { toNumeric } from '@/lib/format';

export async function maybeRecordAutoRefuel(input: {
  vehicleId: string;
  prevSnapshot: {
    id: string;
    odometerKm: string | null;
    fuelPercent: string | null;
    fuelRangeKm: string | null;
  } | null;
  currSnapshot: {
    id: string;
    odometerKm: string | null;
    fuelPercent: string | null;
    fuelRangeKm: string | null;
    batterySocPercent: string | null;
    originalTimestamp: Date;
    locationLabel: string | null;
  };
}) {
  if (!input.prevSnapshot) return null;

  const db = requireDb();
  const [specs] = await db
    .select()
    .from(vehicleSpecifications)
    .where(eq(vehicleSpecifications.vehicleId, input.vehicleId))
    .limit(1);
  const metrics = await getVehicleEffectiveMetrics(input.vehicleId);

  const detection = detectAutomaticRefuel({
    prevFuelPct: input.prevSnapshot.fuelPercent
      ? toNumeric(input.prevSnapshot.fuelPercent)
      : null,
    currFuelPct: input.currSnapshot.fuelPercent
      ? toNumeric(input.currSnapshot.fuelPercent)
      : null,
    prevFuelRangeKm: input.prevSnapshot.fuelRangeKm
      ? toNumeric(input.prevSnapshot.fuelRangeKm)
      : null,
    currFuelRangeKm: input.currSnapshot.fuelRangeKm
      ? toNumeric(input.currSnapshot.fuelRangeKm)
      : null,
    tankCapacityLiters:
      metrics.effectiveTankCapacityLiters ??
      (specs?.fuelTankCapacityLiters ? toNumeric(specs.fuelTankCapacityLiters) : undefined),
    ratedFuelEconomyKmPerL:
      metrics.effectiveHevKmPerL ??
      (specs?.ratedFuelEconomyKmPerL ? toNumeric(specs.ratedFuelEconomyKmPerL) : undefined),
  });

  if (!detection.detected) return null;

  const odoKm = input.currSnapshot.odometerKm
    ? toNumeric(input.currSnapshot.odometerKm)
    : input.prevSnapshot.odometerKm
      ? toNumeric(input.prevSnapshot.odometerKm)
      : 0;

  const [activePeriod] = await db
    .select()
    .from(fuelAccountingPeriods)
    .where(
      and(
        eq(fuelAccountingPeriods.vehicleId, input.vehicleId),
        eq(fuelAccountingPeriods.status, 'active')
      )
    )
    .limit(1);

  if (activePeriod) {
    const startOdo = toNumeric(activePeriod.startOdometerKm);
    const totalDist = odoKm >= startOdo ? odoKm - startOdo : toNumeric(activePeriod.totalDistanceKm);
    await db
      .update(fuelAccountingPeriods)
      .set({
        status: 'closed',
        periodEnd: input.currSnapshot.originalTimestamp,
        endOdometerKm: odoKm.toFixed(2),
        totalDistanceKm: totalDist.toFixed(2),
        updatedAt: new Date(),
      })
      .where(eq(fuelAccountingPeriods.id, activePeriod.id));
  }

  const [tx] = await db
    .insert(fuelTransactions)
    .values({
      vehicleId: input.vehicleId,
      transactionDate: input.currSnapshot.originalTimestamp,
      amountPhp: '0.00',
      liters: detection.estimatedLitersAdded.toFixed(4),
      pricePerLiterPhp: '0.0000',
      station: input.currSnapshot.locationLabel ?? 'Auto-Detected',
      odometerKm: odoKm.toFixed(2),
      refillType: detection.refillType,
      preSnapshotId: input.prevSnapshot.id,
      postSnapshotId: input.currSnapshot.id,
      fuelLevelBeforePct: detection.fuelLevelBeforePct?.toString() ?? null,
      fuelLevelAfterPct: detection.fuelLevelAfterPct?.toString() ?? null,
      fuelRangeBeforeKm: detection.fuelRangeBeforeKm?.toString() ?? null,
      fuelRangeAfterKm: detection.fuelRangeAfterKm?.toString() ?? null,
      socAtRefuelPct: input.currSnapshot.batterySocPercent,
      notes: `Auto-detected refuel (+${detection.fuelPctGained}% fuel jump). Add cost/price anytime if desired.`,
    })
    .returning();

  const tankL = specs?.fuelTankCapacityLiters ? toNumeric(specs.fuelTankCapacityLiters) : 48;
  const estRemainingL =
    detection.fuelLevelAfterPct !== null
      ? (detection.fuelLevelAfterPct / 100) * tankL
      : detection.estimatedLitersAdded;

  await db.insert(fuelAccountingPeriods).values({
    vehicleId: input.vehicleId,
    fuelTransactionId: tx.id,
    periodStart: input.currSnapshot.originalTimestamp,
    startOdometerKm: odoKm.toFixed(2),
    endOdometerKm: odoKm.toFixed(2),
    totalDistanceKm: '0',
    estimatedFuelConsumedL: '0',
    estimatedRemainingFuelL: estRemainingL.toFixed(4),
    estimatedRemainingValuePhp: '0.00',
    estimatedRemainingRangeKm:
      detection.fuelRangeAfterKm !== null ? detection.fuelRangeAfterKm.toFixed(2) : null,
    attributionMethod: 'tank_delta_and_hev',
    confidence: 'medium',
    status: 'active',
  });

  return tx;
}
