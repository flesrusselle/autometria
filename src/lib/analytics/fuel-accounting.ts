export interface FuelAttributionInput {
  tankCapacityLiters: number;
  ratedFuelEconomyKmPerL: number;
  litersPurchased: number;
  pricePerLiterPhp: number;
  refillType: 'full' | 'partial';
  fuelLevelBeforePct?: number | null;
  fuelLevelAfterPct?: number | null;
  startOdometerKm: number;
  currentOdometerKm: number;
  hevDistanceInPeriodKm?: number | null;
  evDistanceInPeriodKm?: number | null;
  measuredFuelConsumedL?: number | null;
  purchaseDate: Date;
  now?: Date;
}

export interface FuelAttributionResult {
  totalDistanceSincePurchaseKm: number;
  estimatedHevDistanceKm: number;
  estimatedEvDistanceKm: number;
  estimatedFuelConsumedL: number;
  estimatedRemainingFuelL: number;
  estimatedRemainingValuePhp: number;
  estimatedRemainingRangeKm: number;
  costPerKmTotalPhp: number | null;
  costPerKmFuelOnlyPhp: number | null;
  daysSinceRefueling: number;
  attributionMethod: 'full_to_full' | 'tank_delta_and_hev' | 'estimated';
  confidence: 'high' | 'medium' | 'low';
}

function round(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

/**
 * Calculates fuel consumption, remaining fuel, remaining value, and PHEV attribution
 * without falsely attributing EV kilometers to gasoline consumption.
 */
export function calculateFuelAttribution(input: FuelAttributionInput): FuelAttributionResult {
  const now = input.now ?? new Date();
  const totalDistanceSincePurchaseKm = Math.max(
    0,
    round(input.currentOdometerKm - input.startOdometerKm, 2)
  );
  const daysSinceRefueling = Math.max(
    0,
    Math.floor((now.getTime() - input.purchaseDate.getTime()) / (1000 * 60 * 60 * 24))
  );

  // Determine starting fuel in tank (liters)
  let startingFuelL = input.litersPurchased;
  if (input.refillType === 'full') {
    startingFuelL = input.tankCapacityLiters;
  } else if (
    input.fuelLevelAfterPct !== null &&
    input.fuelLevelAfterPct !== undefined &&
    input.fuelLevelAfterPct > 0
  ) {
    startingFuelL = (input.fuelLevelAfterPct / 100) * input.tankCapacityLiters;
  } else if (
    input.fuelLevelBeforePct !== null &&
    input.fuelLevelBeforePct !== undefined
  ) {
    startingFuelL = Math.min(
      input.tankCapacityLiters,
      (input.fuelLevelBeforePct / 100) * input.tankCapacityLiters + input.litersPurchased
    );
  }

  const hasSplitDistances =
    input.hevDistanceInPeriodKm !== null &&
    input.hevDistanceInPeriodKm !== undefined &&
    input.evDistanceInPeriodKm !== null &&
    input.evDistanceInPeriodKm !== undefined;

  const estimatedHevDistanceKm = hasSplitDistances
    ? Math.max(0, round(input.hevDistanceInPeriodKm!, 2))
    : totalDistanceSincePurchaseKm;
  const estimatedEvDistanceKm = hasSplitDistances
    ? Math.max(0, round(input.evDistanceInPeriodKm!, 2))
    : 0;

  let estimatedFuelConsumedL = 0;
  let attributionMethod: FuelAttributionResult['attributionMethod'] = 'estimated';
  let confidence: FuelAttributionResult['confidence'] = 'low';

  if (
    input.measuredFuelConsumedL !== null &&
    input.measuredFuelConsumedL !== undefined &&
    input.measuredFuelConsumedL >= 0
  ) {
    estimatedFuelConsumedL = round(input.measuredFuelConsumedL, 3);
    attributionMethod = input.refillType === 'full' ? 'full_to_full' : 'tank_delta_and_hev';
    confidence = 'high';
  } else if (hasSplitDistances && input.ratedFuelEconomyKmPerL > 0) {
    estimatedFuelConsumedL = round(estimatedHevDistanceKm / input.ratedFuelEconomyKmPerL, 3);
    attributionMethod = 'tank_delta_and_hev';
    confidence = 'medium';
  } else if (input.ratedFuelEconomyKmPerL > 0) {
    estimatedFuelConsumedL = round(
      totalDistanceSincePurchaseKm / input.ratedFuelEconomyKmPerL,
      3
    );
    attributionMethod = 'estimated';
    confidence = 'low';
  }

  const estimatedRemainingFuelL = Math.max(
    0,
    round(startingFuelL - estimatedFuelConsumedL, 2)
  );
  const estimatedRemainingValuePhp = round(
    estimatedRemainingFuelL * input.pricePerLiterPhp,
    2
  );
  const estimatedRemainingRangeKm =
    input.ratedFuelEconomyKmPerL > 0
      ? round(estimatedRemainingFuelL * input.ratedFuelEconomyKmPerL, 1)
      : 0;

  const consumedCostPhp = estimatedFuelConsumedL * input.pricePerLiterPhp;
  const costPerKmTotalPhp =
    totalDistanceSincePurchaseKm > 0
      ? round(consumedCostPhp / totalDistanceSincePurchaseKm, 2)
      : null;
  const costPerKmFuelOnlyPhp =
    estimatedHevDistanceKm > 0
      ? round(consumedCostPhp / estimatedHevDistanceKm, 2)
      : null;

  return {
    totalDistanceSincePurchaseKm,
    estimatedHevDistanceKm,
    estimatedEvDistanceKm,
    estimatedFuelConsumedL,
    estimatedRemainingFuelL,
    estimatedRemainingValuePhp,
    estimatedRemainingRangeKm,
    costPerKmTotalPhp,
    costPerKmFuelOnlyPhp,
    daysSinceRefueling,
    attributionMethod,
    confidence,
  };
}

/**
 * Computes full-to-full fuel economy (km/L) between two full-tank refuelings.
 */
export function calculateFullToFullEconomy(input: {
  previousFullOdometerKm: number;
  currentFullOdometerKm: number;
  litersRefueled: number;
  evDistanceBetweenKm?: number;
}): {
  totalDistanceKm: number;
  hevDistanceKm: number;
  overallKmPerL: number | null;
  hevKmPerL: number | null;
} {
  const totalDistanceKm = Math.max(0, input.currentFullOdometerKm - input.previousFullOdometerKm);
  const evDist = Math.max(0, input.evDistanceBetweenKm ?? 0);
  const hevDistanceKm = Math.max(0, totalDistanceKm - evDist);
  if (input.litersRefueled <= 0 || totalDistanceKm <= 0) {
    return { totalDistanceKm, hevDistanceKm, overallKmPerL: null, hevKmPerL: null };
  }
  return {
    totalDistanceKm: round(totalDistanceKm, 2),
    hevDistanceKm: round(hevDistanceKm, 2),
    overallKmPerL: round(totalDistanceKm / input.litersRefueled, 2),
    hevKmPerL: hevDistanceKm > 0 ? round(hevDistanceKm / input.litersRefueled, 2) : null,
  };
}

export interface AutoRefuelDetectionResult {
  detected: boolean;
  fuelLevelBeforePct: number | null;
  fuelLevelAfterPct: number | null;
  fuelRangeBeforeKm: number | null;
  fuelRangeAfterKm: number | null;
  estimatedLitersAdded: number;
  refillType: 'full' | 'partial';
  fuelPctGained: number;
}

/**
 * Automatically detects a refueling event when fuel % jumps by >= 5%
 * or estimated fuel range jumps by >= 50 km between consecutive snapshots.
 */
export function detectAutomaticRefuel(input: {
  prevFuelPct?: number | null;
  currFuelPct?: number | null;
  prevFuelRangeKm?: number | null;
  currFuelRangeKm?: number | null;
  tankCapacityLiters?: number;
  ratedFuelEconomyKmPerL?: number;
}): AutoRefuelDetectionResult {
  const tankL = input.tankCapacityLiters ?? 48;
  const ratedKmPerL = input.ratedFuelEconomyKmPerL ?? 26.3;

  const pctDelta =
    input.prevFuelPct !== null &&
    input.prevFuelPct !== undefined &&
    input.currFuelPct !== null &&
    input.currFuelPct !== undefined
      ? input.currFuelPct - input.prevFuelPct
      : 0;

  const rangeDelta =
    input.prevFuelRangeKm !== null &&
    input.prevFuelRangeKm !== undefined &&
    input.currFuelRangeKm !== null &&
    input.currFuelRangeKm !== undefined
      ? input.currFuelRangeKm - input.prevFuelRangeKm
      : 0;

  if (pctDelta < 5 && rangeDelta < 50) {
    return {
      detected: false,
      fuelLevelBeforePct: input.prevFuelPct ?? null,
      fuelLevelAfterPct: input.currFuelPct ?? null,
      fuelRangeBeforeKm: input.prevFuelRangeKm ?? null,
      fuelRangeAfterKm: input.currFuelRangeKm ?? null,
      estimatedLitersAdded: 0,
      refillType: 'partial',
      fuelPctGained: 0,
    };
  }

  const estimatedLitersAdded =
    pctDelta >= 5
      ? round((pctDelta / 100) * tankL, 2)
      : round(rangeDelta / ratedKmPerL, 2);

  const refillType: 'full' | 'partial' =
    input.currFuelPct !== null && input.currFuelPct !== undefined && input.currFuelPct >= 95
      ? 'full'
      : 'partial';

  return {
    detected: true,
    fuelLevelBeforePct: input.prevFuelPct ?? null,
    fuelLevelAfterPct: input.currFuelPct ?? null,
    fuelRangeBeforeKm: input.prevFuelRangeKm ?? null,
    fuelRangeAfterKm: input.currFuelRangeKm ?? null,
    estimatedLitersAdded,
    refillType,
    fuelPctGained: round(pctDelta, 2),
  };
}
