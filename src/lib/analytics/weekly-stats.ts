export interface WeeklyWindow {
  weekStart: Date;
  weekEnd: Date;
  prevWeekStart: Date;
  prevWeekEnd: Date;
  weekLabel: string;
}

export interface WeeklyTripInput {
  startTime: Date;
  distanceKm: number;
  evDistanceKm: number;
  hevDistanceKm: number;
  durationMinutes: number;
  startOdometerKm: number | null;
  endOdometerKm: number | null;
  estimatedFuelLiters: number;
  estimatedElectricityKwh: number;
  estimatedCostPhp: number;
}

export interface WeeklyFuelInput {
  transactionDate: Date;
  liters: number;
  amountPhp: number;
}

export interface WeeklyChargingInput {
  sessionDate: Date;
  kwhConsumed: number;
  totalCostPhp: number;
}

export interface WeeklyExpenseInput {
  expenseDate: Date;
  amountPhp: number;
}

export interface WeeklyStatsSummary {
  weekStartIso: string;
  weekEndIso: string;
  weekLabel: string;
  tripCount: number;
  totalDistanceKm: number;
  evDistanceKm: number;
  hevDistanceKm: number;
  evSharePct: number | null;
  totalDrivingMinutes: number;
  avgTripDurationMinutes: number | null;
  avgTripDistanceKm: number | null;
  startOdometerKm: number | null;
  endOdometerKm: number | null;
  estimatedFuelConsumedL: number;
  actualFuelPurchasedL: number;
  actualFuelSpendPhp: number;
  estimatedElectricityKwh: number;
  actualChargedKwh: number;
  actualChargingSpendPhp: number;
  hevKmPerL: number | null;
  hevLPerKm: number | null;
  totalTripEstimatedCostPhp: number;
  totalExpensesPhp: number;
  costPerKmPhp: number | null;
  prevWeekDistanceKm: number;
  distanceDeltaPct: number | null;
  prevWeekDrivingMinutes: number;
}

const MANILA_OFFSET_MINUTES = 480;

/**
 * Computes Monday 00:00:00.000 -> Sunday 23:59:59.999 in the given timezone offset
 * (defaults to Asia/Manila UTC+8). weekOffset = 0 is current week, -1 is last week.
 */
export function getMondayToSundayWindow(
  referenceDate: Date = new Date(),
  weekOffset = 0,
  timezoneOffsetMinutes = MANILA_OFFSET_MINUTES
): WeeklyWindow {
  const offsetMs = timezoneOffsetMinutes * 60_000;
  const localRef = new Date(referenceDate.getTime() + offsetMs);
  const day = localRef.getUTCDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
  const daysSinceMonday = day === 0 ? 6 : day - 1;

  const localMondayUtcMs = Date.UTC(
    localRef.getUTCFullYear(),
    localRef.getUTCMonth(),
    localRef.getUTCDate() - daysSinceMonday + weekOffset * 7,
    0,
    0,
    0,
    0
  );

  const weekStart = new Date(localMondayUtcMs - offsetMs);
  const weekEnd = new Date(localMondayUtcMs + 7 * 86_400_000 - 1 - offsetMs);
  const prevWeekStart = new Date(weekStart.getTime() - 7 * 86_400_000);
  const prevWeekEnd = new Date(weekStart.getTime() - 1);

  const localStart = new Date(weekStart.getTime() + offsetMs);
  const localEnd = new Date(weekEnd.getTime() + offsetMs);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const startStr = `${months[localStart.getUTCMonth()]} ${localStart.getUTCDate()}`;
  const endStr = `${months[localEnd.getUTCMonth()]} ${localEnd.getUTCDate()}, ${localEnd.getUTCFullYear()}`;

  return {
    weekStart,
    weekEnd,
    prevWeekStart,
    prevWeekEnd,
    weekLabel: `${startStr} – ${endStr}`,
  };
}

/**
 * Aggregates Monday–Sunday vehicle telemetry & ownership records into factual weekly KPIs.
 */
export function computeWeeklyStats(input: {
  window: WeeklyWindow;
  trips: WeeklyTripInput[];
  fuelTransactions: WeeklyFuelInput[];
  chargingSessions: WeeklyChargingInput[];
  expenses: WeeklyExpenseInput[];
}): WeeklyStatsSummary {
  const { window } = input;
  const inWindow = (d: Date) =>
    d.getTime() >= window.weekStart.getTime() && d.getTime() <= window.weekEnd.getTime();
  const inPrevWindow = (d: Date) =>
    d.getTime() >= window.prevWeekStart.getTime() && d.getTime() <= window.prevWeekEnd.getTime();

  const weekTrips = input.trips
    .filter((t) => inWindow(t.startTime))
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
  const prevTrips = input.trips.filter((t) => inPrevWindow(t.startTime));

  const tripCount = weekTrips.length;
  const totalDistanceKm = Number(
    weekTrips.reduce((s, t) => s + t.distanceKm, 0).toFixed(1)
  );
  const evDistanceKm = Number(
    weekTrips.reduce((s, t) => s + t.evDistanceKm, 0).toFixed(1)
  );
  const hevDistanceKm = Number(
    weekTrips.reduce((s, t) => s + t.hevDistanceKm, 0).toFixed(1)
  );
  const evSharePct =
    totalDistanceKm > 0 ? Math.round((evDistanceKm / totalDistanceKm) * 100) : null;

  const totalDrivingMinutes = weekTrips.reduce((s, t) => s + Math.max(0, t.durationMinutes), 0);
  const avgTripDurationMinutes =
    tripCount > 0 ? Math.round(totalDrivingMinutes / tripCount) : null;
  const avgTripDistanceKm =
    tripCount > 0 ? Number((totalDistanceKm / tripCount).toFixed(1)) : null;

  const odoPoints: number[] = [];
  for (const t of weekTrips) {
    if (t.startOdometerKm !== null && t.startOdometerKm > 0) odoPoints.push(t.startOdometerKm);
    if (t.endOdometerKm !== null && t.endOdometerKm > 0) odoPoints.push(t.endOdometerKm);
  }
  const startOdometerKm = odoPoints.length > 0 ? Math.min(...odoPoints) : null;
  const endOdometerKm = odoPoints.length > 0 ? Math.max(...odoPoints) : null;

  const estimatedFuelConsumedL = Number(
    weekTrips.reduce((s, t) => s + t.estimatedFuelLiters, 0).toFixed(3)
  );
  const estimatedElectricityKwh = Number(
    weekTrips.reduce((s, t) => s + t.estimatedElectricityKwh, 0).toFixed(2)
  );
  const totalTripEstimatedCostPhp = Number(
    weekTrips.reduce((s, t) => s + t.estimatedCostPhp, 0).toFixed(2)
  );

  const hevKmPerL =
    hevDistanceKm > 0 && estimatedFuelConsumedL > 0
      ? Number((hevDistanceKm / estimatedFuelConsumedL).toFixed(1))
      : null;
  const hevLPerKm =
    hevDistanceKm > 0 && estimatedFuelConsumedL > 0
      ? Number((estimatedFuelConsumedL / hevDistanceKm).toFixed(3))
      : null;

  const weekFuel = input.fuelTransactions.filter((f) => inWindow(f.transactionDate));
  const actualFuelPurchasedL = Number(
    weekFuel.reduce((s, f) => s + f.liters, 0).toFixed(2)
  );
  const actualFuelSpendPhp = Number(
    weekFuel.reduce((s, f) => s + f.amountPhp, 0).toFixed(2)
  );

  const weekCharging = input.chargingSessions.filter((c) => inWindow(c.sessionDate));
  const actualChargedKwh = Number(
    weekCharging.reduce((s, c) => s + c.kwhConsumed, 0).toFixed(2)
  );
  const actualChargingSpendPhp = Number(
    weekCharging.reduce((s, c) => s + c.totalCostPhp, 0).toFixed(2)
  );

  const weekExpenses = input.expenses.filter((e) => inWindow(e.expenseDate));
  const totalExpensesPhp = Number(
    weekExpenses.reduce((s, e) => s + e.amountPhp, 0).toFixed(2)
  );

  const effectiveSpendForCostPerKm =
    totalExpensesPhp > 0 ? totalExpensesPhp : totalTripEstimatedCostPhp;
  const costPerKmPhp =
    totalDistanceKm > 0 && effectiveSpendForCostPerKm > 0
      ? Number((effectiveSpendForCostPerKm / totalDistanceKm).toFixed(2))
      : null;

  const prevWeekDistanceKm = Number(
    prevTrips.reduce((s, t) => s + t.distanceKm, 0).toFixed(1)
  );
  const distanceDeltaPct =
    prevWeekDistanceKm > 0
      ? Math.round(((totalDistanceKm - prevWeekDistanceKm) / prevWeekDistanceKm) * 100)
      : null;
  const prevWeekDrivingMinutes = prevTrips.reduce(
    (s, t) => s + Math.max(0, t.durationMinutes),
    0
  );

  return {
    weekStartIso: window.weekStart.toISOString(),
    weekEndIso: window.weekEnd.toISOString(),
    weekLabel: window.weekLabel,
    tripCount,
    totalDistanceKm,
    evDistanceKm,
    hevDistanceKm,
    evSharePct,
    totalDrivingMinutes,
    avgTripDurationMinutes,
    avgTripDistanceKm,
    startOdometerKm,
    endOdometerKm,
    estimatedFuelConsumedL,
    actualFuelPurchasedL,
    actualFuelSpendPhp,
    estimatedElectricityKwh,
    actualChargedKwh,
    actualChargingSpendPhp,
    hevKmPerL,
    hevLPerKm,
    totalTripEstimatedCostPhp,
    totalExpensesPhp,
    costPerKmPhp,
    prevWeekDistanceKm,
    distanceDeltaPct,
    prevWeekDrivingMinutes,
  };
}
