import { and, asc, eq, gt, gte, lte } from 'drizzle-orm';
import { requireDb } from '@/db';
import { fuelTransactions, trips, vehicleSpecifications } from '@/db/schema';
import { toNumeric } from '@/lib/format';

export interface VehicleEffectiveMetrics {
  tankCapacityLiters: number | null;
  calibratedUsableTankLiters: number | null;
  effectiveTankCapacityLiters: number | null;
  usableBatteryKwh: number | null;
  evEfficiencyKwhPer100Km: number | null;
  ratedFuelEconomyKmPerL: number | null;
  calibratedHevKmPerL: number | null;
  effectiveHevKmPerL: number | null;
  fuelEconomySource: 'calibrated_refuels' | 'vehicle_specs' | 'unavailable';
}

export interface TripEnergySplit {
  evDistanceKm: number;
  hevDistanceKm: number;
  estimatedElectricityKwh: number;
  estimatedFuelLiters: number;
  estimatedCostPhp: number | null;
  costPerKmPhp: number | null;
}

/**
 * Pure computation of EV/HEV split, energy consumption, and cost from
 * vehicle specifications/calibrated metrics and actual fuel/electricity prices.
 */
export function computeTripEnergySplit(input: {
  distanceKm: number;
  startSocPercent: number | null;
  endSocPercent: number | null;
  drivingMode?: string | null;
  explicitEvDistanceKm?: number | null;
  explicitHevDistanceKm?: number | null;
  explicitFuelLiters?: number | null;
  metrics: VehicleEffectiveMetrics;
  actualFuelPricePhp: number | null;
  electricityRatePhp: number | null;
}): TripEnergySplit {
  const {
    distanceKm,
    startSocPercent,
    endSocPercent,
    drivingMode,
    explicitEvDistanceKm,
    explicitHevDistanceKm,
    explicitFuelLiters,
    metrics,
    actualFuelPricePhp,
    electricityRatePhp,
  } = input;

  let evDistanceKm = 0;
  let estimatedElectricityKwh = 0;

  if (
    explicitEvDistanceKm !== undefined &&
    explicitEvDistanceKm !== null &&
    explicitEvDistanceKm >= 0
  ) {
    evDistanceKm = Math.min(distanceKm, Number(explicitEvDistanceKm.toFixed(2)));
    if (
      evDistanceKm > 0 &&
      metrics.evEfficiencyKwhPer100Km !== null &&
      metrics.evEfficiencyKwhPer100Km > 0
    ) {
      estimatedElectricityKwh = Number(
        ((evDistanceKm / 100) * metrics.evEfficiencyKwhPer100Km).toFixed(3)
      );
    }
  } else if (
    distanceKm > 0 &&
    startSocPercent !== null &&
    endSocPercent !== null &&
    startSocPercent > endSocPercent &&
    metrics.usableBatteryKwh !== null &&
    metrics.usableBatteryKwh > 0
  ) {
    estimatedElectricityKwh = Number(
      (((startSocPercent - endSocPercent) / 100) * metrics.usableBatteryKwh).toFixed(3)
    );
    if (metrics.evEfficiencyKwhPer100Km !== null && metrics.evEfficiencyKwhPer100Km > 0) {
      evDistanceKm = Math.min(
        distanceKm,
        Number(((estimatedElectricityKwh / metrics.evEfficiencyKwhPer100Km) * 100).toFixed(2))
      );
    }
  } else if (
    distanceKm > 0 &&
    ((drivingMode?.toUpperCase() === 'EV') ||
      (distanceKm <= 5 &&
        startSocPercent !== null &&
        endSocPercent !== null &&
        startSocPercent === endSocPercent &&
        startSocPercent > 25)) &&
    metrics.evEfficiencyKwhPer100Km !== null &&
    metrics.evEfficiencyKwhPer100Km > 0
  ) {
    evDistanceKm = distanceKm;
    estimatedElectricityKwh = Number(
      ((distanceKm / 100) * metrics.evEfficiencyKwhPer100Km).toFixed(3)
    );
  }

  const hevDistanceKm =
    explicitHevDistanceKm !== undefined &&
    explicitHevDistanceKm !== null &&
    explicitHevDistanceKm >= 0
      ? Math.min(distanceKm, Number(explicitHevDistanceKm.toFixed(2)))
      : Math.max(0, Number((distanceKm - evDistanceKm).toFixed(2)));

  const estimatedFuelLiters =
    explicitFuelLiters !== undefined &&
    explicitFuelLiters !== null &&
    explicitFuelLiters >= 0
      ? Number(explicitFuelLiters.toFixed(3))
      : hevDistanceKm > 0 && metrics.effectiveHevKmPerL !== null && metrics.effectiveHevKmPerL > 0
        ? Number((hevDistanceKm / metrics.effectiveHevKmPerL).toFixed(3))
        : 0;

  const evCost =
    estimatedElectricityKwh > 0 && electricityRatePhp !== null && electricityRatePhp > 0
      ? estimatedElectricityKwh * electricityRatePhp
      : null;
  const fuelCost =
    estimatedFuelLiters > 0 && actualFuelPricePhp !== null && actualFuelPricePhp > 0
      ? estimatedFuelLiters * actualFuelPricePhp
      : null;

  let estimatedCostPhp: number | null = null;
  if (evCost !== null || fuelCost !== null) {
    estimatedCostPhp = Number(((evCost ?? 0) + (fuelCost ?? 0)).toFixed(2));
  }

  const costPerKmPhp =
    distanceKm > 0 && estimatedCostPhp !== null && estimatedCostPhp > 0
      ? Number((estimatedCostPhp / distanceKm).toFixed(4))
      : null;

  return {
    evDistanceKm,
    hevDistanceKm,
    estimatedElectricityKwh,
    estimatedFuelLiters,
    estimatedCostPhp,
    costPerKmPhp,
  };
}

/**
 * Computes effective vehicle specs and real-world calibrated HEV fuel economy
 * from stored vehicle specifications, full-tank refuelings, and trip logs.
 */
export async function getVehicleEffectiveMetrics(
  vehicleId: string
): Promise<VehicleEffectiveMetrics> {
  const db = requireDb();

  const [specs] = await db
    .select()
    .from(vehicleSpecifications)
    .where(eq(vehicleSpecifications.vehicleId, vehicleId))
    .limit(1);

  const tankCapacityLiters =
    specs?.fuelTankCapacityLiters !== null && specs?.fuelTankCapacityLiters !== undefined
      ? toNumeric(specs.fuelTankCapacityLiters)
      : null;
  const usableBatteryKwh =
    specs?.usableBatteryKwh !== null && specs?.usableBatteryKwh !== undefined
      ? toNumeric(specs.usableBatteryKwh)
      : specs?.batteryCapacityKwh !== null && specs?.batteryCapacityKwh !== undefined
        ? toNumeric(specs.batteryCapacityKwh)
        : null;
  const evEfficiencyKwhPer100Km =
    specs?.ratedEvEfficiencyKwhPer100Km !== null &&
    specs?.ratedEvEfficiencyKwhPer100Km !== undefined
      ? toNumeric(specs.ratedEvEfficiencyKwhPer100Km)
      : null;
  const ratedFuelEconomyKmPerL =
    specs?.ratedFuelEconomyKmPerL !== null && specs?.ratedFuelEconomyKmPerL !== undefined
      ? toNumeric(specs.ratedFuelEconomyKmPerL)
      : null;

  // Calibrate real-world HEV km/L from full-to-full refuels when >= 2 full refuels exist
  let calibratedHevKmPerL: number | null = null;
  const fullRefuels = await db
    .select()
    .from(fuelTransactions)
    .where(
      and(
        eq(fuelTransactions.vehicleId, vehicleId),
        eq(fuelTransactions.refillType, 'full'),
        gt(fuelTransactions.liters, '0')
      )
    )
    .orderBy(asc(fuelTransactions.transactionDate));

  if (fullRefuels.length >= 2) {
    const firstFull = fullRefuels[0];
    const lastFull = fullRefuels[fullRefuels.length - 1];
    const firstOdo = toNumeric(firstFull.odometerKm);
    const lastOdo = toNumeric(lastFull.odometerKm);

    if (
      lastFull.transactionDate > firstFull.transactionDate &&
      (lastOdo > firstOdo || firstOdo === 0 || lastOdo === 0)
    ) {
      const [windowFuelRows, windowTrips] = await Promise.all([
        db
          .select()
          .from(fuelTransactions)
          .where(
            and(
              eq(fuelTransactions.vehicleId, vehicleId),
              gt(fuelTransactions.transactionDate, firstFull.transactionDate),
              lte(fuelTransactions.transactionDate, lastFull.transactionDate)
            )
          ),
        db
          .select()
          .from(trips)
          .where(
            and(
              eq(trips.vehicleId, vehicleId),
              gte(trips.startTime, firstFull.transactionDate),
              lte(trips.startTime, lastFull.transactionDate)
            )
          ),
      ]);

      const litersConsumed = windowFuelRows.reduce((sum, tx) => sum + toNumeric(tx.liters), 0);
      const tripHevKm = windowTrips.reduce((sum, t) => sum + toNumeric(t.hevDistanceKm), 0);
      const tripEvKm = windowTrips.reduce((sum, t) => sum + toNumeric(t.evDistanceKm), 0);
      const odoDelta = lastOdo > firstOdo ? lastOdo - firstOdo : 0;
      const effectiveHevKm =
        tripHevKm > 0 ? tripHevKm : odoDelta > tripEvKm ? odoDelta - tripEvKm : 0;

      if (litersConsumed > 0 && effectiveHevKm > 0) {
        const computed = effectiveHevKm / litersConsumed;
        if (computed >= 5 && computed <= 60) {
          calibratedHevKmPerL = Number(computed.toFixed(2));
        }
      }
    }
  }

  // Calibrate usable tank capacity from priced refuels with known fuel % before/after
  const allPricedRefuels = await db
    .select()
    .from(fuelTransactions)
    .where(
      and(
        eq(fuelTransactions.vehicleId, vehicleId),
        gt(fuelTransactions.liters, '0'),
        gt(fuelTransactions.amountPhp, '0')
      )
    );

  const tankSamples: number[] = [];
  for (const tx of allPricedRefuels) {
    if (tx.fuelLevelBeforePct !== null && tx.fuelLevelAfterPct !== null) {
      const pctGain = toNumeric(tx.fuelLevelAfterPct) - toNumeric(tx.fuelLevelBeforePct);
      const txLiters = toNumeric(tx.liters);
      if (pctGain >= 10 && txLiters > 0) {
        const impliedTank = txLiters / (pctGain / 100);
        const upperBound = tankCapacityLiters ? tankCapacityLiters * 1.1 : 80;
        if (impliedTank >= 20 && impliedTank <= upperBound) {
          tankSamples.push(impliedTank);
        }
      }
    }
  }
  const calibratedUsableTankLiters =
    tankSamples.length > 0
      ? Number((tankSamples.reduce((s, v) => s + v, 0) / tankSamples.length).toFixed(2))
      : null;
  const effectiveTankCapacityLiters = calibratedUsableTankLiters ?? tankCapacityLiters;

  const effectiveHevKmPerL = calibratedHevKmPerL ?? ratedFuelEconomyKmPerL;
  const fuelEconomySource: VehicleEffectiveMetrics['fuelEconomySource'] =
    calibratedHevKmPerL !== null
      ? 'calibrated_refuels'
      : ratedFuelEconomyKmPerL !== null
        ? 'vehicle_specs'
        : 'unavailable';

  return {
    tankCapacityLiters,
    calibratedUsableTankLiters,
    effectiveTankCapacityLiters,
    usableBatteryKwh,
    evEfficiencyKwhPer100Km,
    ratedFuelEconomyKmPerL,
    calibratedHevKmPerL,
    effectiveHevKmPerL,
    fuelEconomySource,
  };
}
