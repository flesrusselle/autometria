export interface DmiOptimizerResult {
  evCostPerKmPhp: number | null;
  hevCostPerKmPhp: number | null;
  savingsPerKmPhp: number | null;
  lowSocTripCount: number;
  potentialMonthlySavingsPhp: number | null;
  recommendation: string;
}

function round(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function calculateDmiOptimizer(input: {
  evDistanceKm: number;
  hevDistanceKm: number;
  totalElectricityCostPhp: number;
  totalFuelCostPhp: number;
  lowSocTrips: number;
  totalTrips: number;
}): DmiOptimizerResult {
  const evCostPerKmPhp =
    input.evDistanceKm > 0 && input.totalElectricityCostPhp > 0
      ? round(input.totalElectricityCostPhp / input.evDistanceKm, 2)
      : null;

  const hevCostPerKmPhp =
    input.hevDistanceKm > 0 && input.totalFuelCostPhp > 0
      ? round(input.totalFuelCostPhp / input.hevDistanceKm, 2)
      : null;

  const savingsPerKmPhp =
    evCostPerKmPhp !== null && hevCostPerKmPhp !== null
      ? round(hevCostPerKmPhp - evCostPerKmPhp, 2)
      : null;

  // Estimate potential monthly savings if 25% of HEV km were shifted to EV
  const potentialMonthlySavingsPhp =
    savingsPerKmPhp !== null && savingsPerKmPhp > 0 && input.hevDistanceKm > 0
      ? round(input.hevDistanceKm * 0.25 * savingsPerKmPhp, 2)
      : null;

  let recommendation = 'Record more EV and HEV trips to unlock DM-i cost optimization.';
  if (savingsPerKmPhp !== null && savingsPerKmPhp > 0) {
    recommendation = `EV driving saves ₱${savingsPerKmPhp.toFixed(2)}/km vs HEV. Shifting 25% of HEV distance to EV saves ~₱${(potentialMonthlySavingsPhp ?? 0).toFixed(0)}/period.`;
  } else if (input.lowSocTrips > 0 && input.totalTrips > 0) {
    recommendation = `${input.lowSocTrips} of ${input.totalTrips} trips dropped below 25% SOC. Charging earlier keeps more kilometers in pure EV mode.`;
  }

  return {
    evCostPerKmPhp,
    hevCostPerKmPhp,
    savingsPerKmPhp,
    lowSocTripCount: input.lowSocTrips,
    potentialMonthlySavingsPhp,
    recommendation,
  };
}

export interface RangeCalibrationResult {
  ratedEvRangeKm: number;
  calibratedEvRangeKm: number | null;
  evVariancePct: number | null;
  ratedFuelEconomyKmPerL: number;
  calibratedFuelEconomyKmPerL: number | null;
  fuelVariancePct: number | null;
}

export function calibrateRealWorldRange(input: {
  ratedEvRangeKm: number;
  usableBatteryKwh: number;
  actualEvEfficiencyKwhPer100Km: number | null;
  ratedFuelEconomyKmPerL: number;
  actualHevKmPerL: number | null;
}): RangeCalibrationResult {
  const calibratedEvRangeKm =
    input.actualEvEfficiencyKwhPer100Km && input.actualEvEfficiencyKwhPer100Km > 0
      ? round((input.usableBatteryKwh / input.actualEvEfficiencyKwhPer100Km) * 100, 1)
      : null;

  const evVariancePct =
    calibratedEvRangeKm !== null && input.ratedEvRangeKm > 0
      ? round(((calibratedEvRangeKm - input.ratedEvRangeKm) / input.ratedEvRangeKm) * 100, 1)
      : null;

  const calibratedFuelEconomyKmPerL =
    input.actualHevKmPerL && input.actualHevKmPerL > 0 ? round(input.actualHevKmPerL, 2) : null;

  const fuelVariancePct =
    calibratedFuelEconomyKmPerL !== null && input.ratedFuelEconomyKmPerL > 0
      ? round(
          ((calibratedFuelEconomyKmPerL - input.ratedFuelEconomyKmPerL) /
            input.ratedFuelEconomyKmPerL) *
            100,
          1
        )
      : null;

  return {
    ratedEvRangeKm: input.ratedEvRangeKm,
    calibratedEvRangeKm,
    evVariancePct,
    ratedFuelEconomyKmPerL: input.ratedFuelEconomyKmPerL,
    calibratedFuelEconomyKmPerL,
    fuelVariancePct,
  };
}

export interface TpmsAlertResult {
  hasAlert: boolean;
  lowTires: string[];
  imbalancePsi: number | null;
  summary: string;
  pressures: Record<string, number> | null;
}

/**
 * Evaluates 4-wheel TPMS pressures (handles both PSI ~30-40 and kPa ~200-280).
 */
export function analyzeTpms(
  pressures: Record<string, number> | null | undefined,
  minPsi = 32
): TpmsAlertResult {
  if (!pressures || Object.keys(pressures).length === 0) {
    return {
      hasAlert: false,
      lowTires: [],
      imbalancePsi: null,
      summary: 'No TPMS readings recorded yet.',
      pressures: null,
    };
  }

  // Convert kPa (> 100) to PSI if BYD reports kPa
  const normalizedPsi: Record<string, number> = {};
  for (const [k, v] of Object.entries(pressures)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
    normalizedPsi[k] = v > 100 ? round(v * 0.145038, 1) : round(v, 1);
  }

  const entries = Object.entries(normalizedPsi);
  if (entries.length === 0) {
    return {
      hasAlert: false,
      lowTires: [],
      imbalancePsi: null,
      summary: 'No valid TPMS readings.',
      pressures: null,
    };
  }

  const lowTires = entries.filter(([, psi]) => psi < minPsi).map(([k]) => k.toUpperCase());
  const vals = entries.map(([, psi]) => psi);
  const imbalancePsi = round(Math.max(...vals) - Math.min(...vals), 1);
  const hasAlert = lowTires.length > 0 || imbalancePsi >= 4;

  const summary =
    lowTires.length > 0
      ? `Low tire pressure on ${lowTires.join(', ')} (< ${minPsi} PSI). Time to add air.`
      : imbalancePsi >= 4
        ? `Tire pressure imbalance detected (${imbalancePsi} PSI spread across tires).`
        : `All tires normal (${Math.min(...vals)}–${Math.max(...vals)} PSI).`;

  return {
    hasAlert,
    lowTires,
    imbalancePsi,
    summary,
    pressures: normalizedPsi,
  };
}

export function forecastDaysToMaintenance(input: {
  currentOdometerKm: number;
  dueOdometerKm: number;
  avgDailyDistanceKm: number;
}): number | null {
  if (input.avgDailyDistanceKm <= 0) return null;
  const remainingKm = Math.max(0, input.dueOdometerKm - input.currentOdometerKm);
  return Math.round(remainingKm / input.avgDailyDistanceKm);
}

export function calculateFuelBurnForecast(input: {
  estimatedRemainingFuelL: number;
  totalFuelConsumedL: number;
  windowDays: number;
}): {
  burnRateLPerDay: number | null;
  estimatedDaysToRefuel: number | null;
} {
  if (input.windowDays <= 0 || input.totalFuelConsumedL <= 0) {
    return { burnRateLPerDay: null, estimatedDaysToRefuel: null };
  }
  const burnRateLPerDay = round(input.totalFuelConsumedL / input.windowDays, 2);
  const estimatedDaysToRefuel =
    burnRateLPerDay > 0 ? Math.max(0, Math.round(input.estimatedRemainingFuelL / burnRateLPerDay)) : null;
  return { burnRateLPerDay, estimatedDaysToRefuel };
}

export interface TripScoreResult {
  score: number; // 0 - 100
  isAnomaly: boolean;
  reason: string | null;
}

export function scoreTripEfficiency(input: {
  costPerKmPhp: number | null;
  baselineCostPerKmPhp: number | null;
  evSharePct: number;
}): TripScoreResult {
  if (input.costPerKmPhp === null || input.costPerKmPhp <= 0) {
    return { score: Math.round(65 + input.evSharePct * 0.35), isAnomaly: false, reason: null };
  }

  let score = 80;
  let isAnomaly = false;
  let reason: string | null = null;

  if (input.baselineCostPerKmPhp && input.baselineCostPerKmPhp > 0) {
    const ratio = input.costPerKmPhp / input.baselineCostPerKmPhp;
    if (ratio >= 1.25) {
      isAnomaly = true;
      reason = `Cost/km was ${Math.round((ratio - 1) * 100)}% higher than your baseline.`;
      score = Math.max(35, Math.round(80 - (ratio - 1) * 60));
    } else if (ratio < 0.85) {
      score = Math.min(100, Math.round(88 + (1 - ratio) * 40));
    }
  }

  score = Math.min(100, Math.max(10, Math.round(score + (input.evSharePct - 50) * 0.2)));
  return { score, isAnomaly, reason };
}
