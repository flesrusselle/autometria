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
  allSlightlyLow: boolean;
  targetPsi: number;
  lowTires: string[];
  slightlyLowTires: string[];
  highTires: string[];
  imbalancePsi: number | null;
  summary: string;
  insight: string | null;
  pressures: Record<string, number> | null;
}

/**
 * Evaluates 4-wheel TPMS pressures against the 35 PSI door-placard standard
 * (handles both PSI ~30-45 and kPa ~200-300).
 */
export function analyzeTpms(
  pressures: Record<string, number> | null | undefined,
  targetPsi = 35
): TpmsAlertResult {
  if (!pressures || Object.keys(pressures).length === 0) {
    return {
      hasAlert: false,
      allSlightlyLow: false,
      targetPsi,
      lowTires: [],
      slightlyLowTires: [],
      highTires: [],
      imbalancePsi: null,
      summary: 'No TPMS readings recorded yet.',
      insight: null,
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
      allSlightlyLow: false,
      targetPsi,
      lowTires: [],
      slightlyLowTires: [],
      highTires: [],
      imbalancePsi: null,
      summary: 'No valid TPMS readings.',
      insight: null,
      pressures: null,
    };
  }

  const lowThreshold = targetPsi - 2; // e.g. < 33 PSI when target is 35 PSI
  const highThreshold = targetPsi + 5; // e.g. > 40 PSI (warm/overinflated)

  const lowTires = entries.filter(([, psi]) => psi < lowThreshold).map(([k]) => k.toUpperCase());
  const slightlyLowTires = entries
    .filter(([, psi]) => psi >= lowThreshold && psi < targetPsi)
    .map(([k]) => k.toUpperCase());
  const highTires = entries.filter(([, psi]) => psi > highThreshold).map(([k]) => k.toUpperCase());

  const vals = entries.map(([, psi]) => psi);
  const minPsi = Math.min(...vals);
  const maxPsi = Math.max(...vals);
  const rangeStr = minPsi === maxPsi ? `${minPsi} PSI` : `${minPsi}–${maxPsi} PSI`;
  const imbalancePsi = round(maxPsi - minPsi, 1);
  const allSlightlyLow = entries.length > 0 && slightlyLowTires.length === entries.length;
  const hasAlert = lowTires.length > 0 || highTires.length > 0 || imbalancePsi >= 4 || allSlightlyLow;

  let summary = `All tires normal (${rangeStr} • Target ${targetPsi} PSI).`;
  let insight: string | null = null;

  if (lowTires.length > 0) {
    summary = `Low tire pressure on ${lowTires.join(', ')} (< ${lowThreshold} PSI vs ${targetPsi} PSI spec). Time to add air.`;
    insight = `Underinflated tires (${lowTires.join(', ')}) increase rolling resistance and reduce EV range.`;
  } else if (highTires.length > 0) {
    summary = `High tire pressure on ${highTires.join(', ')} (> ${highThreshold} PSI vs ${targetPsi} PSI cold spec).`;
    insight = `Pressure above ${highThreshold} PSI can be normal when tires are hot from highway driving; re-check cold at ${targetPsi} PSI.`;
  } else if (imbalancePsi >= 4) {
    summary = `Tire pressure imbalance detected (${imbalancePsi} PSI spread across tires).`;
    insight = `Equalize all 4 tires to ${targetPsi} PSI cold for even tread wear and braking stability.`;
  } else if (allSlightlyLow) {
    summary = `All tires at ${rangeStr} (below ${targetPsi} PSI spec).`;
    insight = `Consider topping up all 4 tires (${slightlyLowTires.join(', ')}) to ${targetPsi} PSI cold.`;
  } else if (slightlyLowTires.length > 0) {
    summary = `Slightly below ${targetPsi} PSI spec on ${slightlyLowTires.join(', ')} (${rangeStr}).`;
    insight = `Consider topping up ${slightlyLowTires.join(', ')} to ${targetPsi} PSI cold.`;
  }

  return {
    hasAlert,
    allSlightlyLow,
    targetPsi,
    lowTires,
    slightlyLowTires,
    highTires,
    imbalancePsi,
    summary,
    insight,
    pressures: normalizedPsi,
  };
}

export interface DrivingPatternsResult {
  weekdayTrips: number;
  weekdayDistanceKm: number;
  weekdayEvSharePct: number;
  weekendTrips: number;
  weekendDistanceKm: number;
  weekendEvSharePct: number;
  peakWindow: string;
}

export function analyzeDrivingPatterns(
  trips: Array<{
    startTime: Date;
    distanceKm: number;
    evDistanceKm: number;
  }>,
  timezone = 'Asia/Manila'
): DrivingPatternsResult {
  let weekdayTrips = 0;
  let weekdayDist = 0;
  let weekdayEv = 0;
  let weekendTrips = 0;
  let weekendDist = 0;
  let weekendEv = 0;
  const buckets = { Morning: 0, Afternoon: 0, Evening: 0, Night: 0 };

  for (const t of trips) {
    const dayStr = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
    }).format(t.startTime);
    const hour = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour: '2-digit',
        hour12: false,
      }).format(t.startTime)
    );

    const isWeekend = dayStr === 'Sat' || dayStr === 'Sun';
    if (isWeekend) {
      weekendTrips += 1;
      weekendDist += t.distanceKm;
      weekendEv += t.evDistanceKm;
    } else {
      weekdayTrips += 1;
      weekdayDist += t.distanceKm;
      weekdayEv += t.evDistanceKm;
    }

    if (hour >= 5 && hour < 12) buckets.Morning += 1;
    else if (hour >= 12 && hour < 17) buckets.Afternoon += 1;
    else if (hour >= 17 && hour < 22) buckets.Evening += 1;
    else buckets.Night += 1;
  }

  const peakWindow =
    trips.length > 0
      ? Object.entries(buckets).sort((a, b) => b[1] - a[1])[0][0]
      : '—';

  return {
    weekdayTrips,
    weekdayDistanceKm: round(weekdayDist, 1),
    weekdayEvSharePct: weekdayDist > 0 ? round((weekdayEv / weekdayDist) * 100, 1) : 0,
    weekendTrips,
    weekendDistanceKm: round(weekendDist, 1),
    weekendEvSharePct: weekendDist > 0 ? round((weekendEv / weekendDist) * 100, 1) : 0,
    peakWindow,
  };
}

export interface ShortStopCandidate {
  firstTripId: string;
  secondTripId: string;
  gapMinutes: number;
  combinedDistanceKm: number;
}

export function findShortStopMergeCandidates(
  orderedDescTrips: Array<{
    id: string;
    startTime: Date;
    endTime: Date;
    distanceKm: number;
  }>,
  maxGapMinutes = 10
): ShortStopCandidate[] {
  const candidates: ShortStopCandidate[] = [];
  // orderedDescTrips is newest first
  for (let i = 0; i < orderedDescTrips.length - 1; i += 1) {
    const newer = orderedDescTrips[i];
    const older = orderedDescTrips[i + 1];
    const gapMins = Math.round(
      (newer.startTime.getTime() - older.endTime.getTime()) / 60_000
    );
    if (gapMins >= 0 && gapMins <= maxGapMinutes) {
      candidates.push({
        firstTripId: older.id,
        secondTripId: newer.id,
        gapMinutes: gapMins,
        combinedDistanceKm: round(older.distanceKm + newer.distanceKm, 2),
      });
    }
  }
  return candidates;
}

export interface BatteryHealthPoint {
  month: string; // YYYY-MM
  sampleTrips: number;
  avgKmPer1PctSoc: number;
  estimatedFullEvRangeKm: number;
}

export function analyzeBatteryHealthTrend(
  trips: Array<{
    startTime: Date;
    distanceKm: number;
    evDistanceKm: number;
    startSocPercent: number | null;
    endSocPercent: number | null;
  }>
): BatteryHealthPoint[] {
  const byMonth = new Map<string, { kmPerPctSum: number; count: number }>();

  for (const t of trips) {
    if (t.startSocPercent === null || t.endSocPercent === null) continue;
    const socDrop = t.startSocPercent - t.endSocPercent;
    const evDist = t.evDistanceKm > 0 ? t.evDistanceKm : t.distanceKm;
    if (socDrop < 5 || evDist <= 0) continue;

    const kmPerPct = evDist / socDrop;
    if (kmPerPct < 0.1 || kmPerPct > 1.5) continue; // filter out HEV-heavy trips

    const month = t.startTime.toISOString().slice(0, 7);
    const cur = byMonth.get(month) ?? { kmPerPctSum: 0, count: 0 };
    cur.kmPerPctSum += kmPerPct;
    cur.count += 1;
    byMonth.set(month, cur);
  }

  return Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => {
      const avg = round(v.kmPerPctSum / v.count, 3);
      return {
        month,
        sampleTrips: v.count,
        avgKmPer1PctSoc: avg,
        estimatedFullEvRangeKm: round(avg * 100, 1),
      };
    });
}

export type TripPowertrainMode = 'Pure EV' | 'Pure HEV' | 'EV + HEV Mix' | 'Unknown';

export function classifyTripPowertrainMode(input: {
  distanceKm: number;
  evDistanceKm?: number | null;
  hevDistanceKm?: number | null;
  startSocPercent?: number | null;
  endSocPercent?: number | null;
}): { mode: TripPowertrainMode; evSharePct: number } {
  if (input.distanceKm <= 0) {
    return { mode: 'Unknown', evSharePct: 0 };
  }

  const ev = input.evDistanceKm ?? 0;
  const hev = input.hevDistanceKm ?? 0;
  const hasSplit = input.evDistanceKm !== null && input.evDistanceKm !== undefined;

  if (!hasSplit) {
    if (
      input.startSocPercent !== null &&
      input.startSocPercent !== undefined &&
      input.endSocPercent !== null &&
      input.endSocPercent !== undefined
    ) {
      if (input.startSocPercent <= 25 && input.endSocPercent <= 25) {
        return { mode: 'Pure HEV', evSharePct: 0 };
      }
      if (input.startSocPercent - input.endSocPercent >= 5) {
        return { mode: 'EV + HEV Mix', evSharePct: 50 };
      }
    }
    return { mode: 'Unknown', evSharePct: 0 };
  }

  const evSharePct = round(Math.min(100, Math.max(0, (ev / input.distanceKm) * 100)), 0);
  const tol = Math.min(0.3, input.distanceKm * 0.05);
  if (hev <= tol && ev > 0) return { mode: 'Pure EV', evSharePct: 100 };
  if (ev <= tol && hev > 0) return { mode: 'Pure HEV', evSharePct: 0 };
  if (ev > tol && hev > tol) return { mode: 'EV + HEV Mix', evSharePct };
  return { mode: 'Unknown', evSharePct: 0 };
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
  score: number | null; // 0 - 100, or null when trip has no distance/cost yet
  isAnomaly: boolean;
  reason: string | null;
}

export function scoreTripEfficiency(input: {
  distanceKm?: number;
  costPerKmPhp: number | null;
  baselineCostPerKmPhp: number | null;
  evSharePct: number;
}): TripScoreResult {
  if (input.distanceKm !== undefined && input.distanceKm <= 0) {
    return { score: null, isAnomaly: false, reason: null };
  }
  if (input.costPerKmPhp === null || input.costPerKmPhp <= 0) {
    if (input.evSharePct <= 0) {
      return { score: null, isAnomaly: false, reason: null };
    }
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
