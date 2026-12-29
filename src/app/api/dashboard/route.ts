import { NextResponse } from 'next/server';
import { eq, desc, gte, and } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import {
  vehicles,
  vehicleSpecifications,
  vehicleSnapshots,
  vehicleEvents,
  trips,
  fuelTransactions,
  fuelAccountingPeriods,
  chargingSessions,
  expenses,
  maintenanceRecords,
  reminders,
  dataSources,
  userSettings,
} from '@/db/schema';
import { calculateHybridEfficiency } from '@/lib/analytics/energy';
import { calculateFuelAttribution } from '@/lib/analytics/fuel-accounting';
import { generateInsights } from '@/lib/analytics/insights';
import {
  calculateDmiOptimizer,
  calibrateRealWorldRange,
  analyzeTpms,
  forecastDaysToMaintenance,
  calculateFuelBurnForecast,
  scoreTripEfficiency,
  analyzeDrivingPatterns,
  findShortStopMergeCandidates,
  analyzeBatteryHealthTrend,
} from '@/lib/analytics/intelligence';
import { BYD_DATA_AVAILABILITY_MATRIX } from '@/lib/providers/byd-passive';
import { getVehicleEffectiveMetrics } from '@/lib/server/vehicle-metrics';
import { getVehicleWeeklyStats } from '@/lib/server/weekly-stats';
import { toNumeric, isStaleTimestamp } from '@/lib/format';

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const requestedVehicleId = searchParams.get('vehicleId');
  const daysParam = Number(searchParams.get('days') ?? '90');
  const days = Number.isFinite(daysParam) && daysParam > 0 ? daysParam : 90;

  const db = requireDb();
  const [settings] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, user.id))
    .limit(1);

  const userVehicles = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.userId, user.id))
    .orderBy(desc(vehicles.isDefault), desc(vehicles.createdAt));

  if (userVehicles.length === 0) {
    return NextResponse.json({
      vehicle: null,
      vehicles: [],
      settings: settings ?? null,
    });
  }

  const activeVehicle =
    (requestedVehicleId && userVehicles.find((v) => v.id === requestedVehicleId)) ||
    userVehicles[0];

  const sinceDate = new Date(Date.now() - days * 86_400_000);

  const [specs, vehicleMetrics] = await Promise.all([
    db
      .select()
      .from(vehicleSpecifications)
      .where(eq(vehicleSpecifications.vehicleId, activeVehicle.id))
      .limit(1)
      .then((r) => r[0] ?? null),
    getVehicleEffectiveMetrics(activeVehicle.id),
  ]);

  const [snapRows, tripRows, fuelRows, periodRows, chargeRows, expRows, maintRows, remRows, sourceRows] =
    await Promise.all([
      db
        .select()
        .from(vehicleSnapshots)
        .where(eq(vehicleSnapshots.vehicleId, activeVehicle.id))
        .orderBy(desc(vehicleSnapshots.originalTimestamp))
        .limit(100),
      db
        .select()
        .from(trips)
        .where(and(eq(trips.vehicleId, activeVehicle.id), gte(trips.startTime, sinceDate)))
        .orderBy(desc(trips.startTime)),
      db
        .select()
        .from(fuelTransactions)
        .where(eq(fuelTransactions.vehicleId, activeVehicle.id))
        .orderBy(desc(fuelTransactions.transactionDate)),
      db
        .select()
        .from(fuelAccountingPeriods)
        .where(eq(fuelAccountingPeriods.vehicleId, activeVehicle.id))
        .orderBy(desc(fuelAccountingPeriods.periodStart)),
      db
        .select()
        .from(chargingSessions)
        .where(and(eq(chargingSessions.vehicleId, activeVehicle.id), gte(chargingSessions.sessionDate, sinceDate)))
        .orderBy(desc(chargingSessions.sessionDate)),
      db
        .select()
        .from(expenses)
        .where(and(eq(expenses.vehicleId, activeVehicle.id), gte(expenses.expenseDate, sinceDate)))
        .orderBy(desc(expenses.expenseDate)),
      db
        .select()
        .from(maintenanceRecords)
        .where(eq(maintenanceRecords.vehicleId, activeVehicle.id))
        .orderBy(desc(maintenanceRecords.serviceDate))
        .limit(10),
      db
        .select()
        .from(reminders)
        .where(eq(reminders.vehicleId, activeVehicle.id)),
      db
        .select()
        .from(dataSources)
        .where(eq(dataSources.vehicleId, activeVehicle.id)),
    ]);

  const [latestEvent] = await db
    .select()
    .from(vehicleEvents)
    .where(eq(vehicleEvents.vehicleId, activeVehicle.id))
    .orderBy(desc(vehicleEvents.eventTimestamp))
    .limit(1);

  const rawLatestSnapshot = snapRows[0] ?? null;
  const latestWithOdo = snapRows.find((s) => s.odometerKm !== null);
  const latestWithSoc = snapRows.find((s) => s.batterySocPercent !== null);
  const latestWithFuel = snapRows.find((s) => s.fuelPercent !== null);
  const latestWithLoc = snapRows.find((s) => s.locationLabel !== null);

  const mergedLatestSnapshot = rawLatestSnapshot
    ? {
        ...rawLatestSnapshot,
        odometerKm: rawLatestSnapshot.odometerKm ?? latestWithOdo?.odometerKm ?? null,
        batterySocPercent:
          rawLatestSnapshot.batterySocPercent ?? latestWithSoc?.batterySocPercent ?? null,
        evRangeKm: rawLatestSnapshot.evRangeKm ?? latestWithSoc?.evRangeKm ?? null,
        fuelPercent: rawLatestSnapshot.fuelPercent ?? latestWithFuel?.fuelPercent ?? null,
        fuelRangeKm: rawLatestSnapshot.fuelRangeKm ?? latestWithFuel?.fuelRangeKm ?? null,
        locationLabel: rawLatestSnapshot.locationLabel ?? latestWithLoc?.locationLabel ?? null,
      }
    : null;

  const latestSnapshot =
    mergedLatestSnapshot &&
    latestEvent?.eventType === 'ignition_off' &&
    latestEvent.eventTimestamp >= mergedLatestSnapshot.originalTimestamp
      ? { ...mergedLatestSnapshot, vehicleState: 'parked' }
      : mergedLatestSnapshot;
  const staleThresholdHours = settings?.staleThresholdHours ?? 24;
  const isStale = latestSnapshot
    ? isStaleTimestamp(latestSnapshot.originalTimestamp, staleThresholdHours)
    : true;

  const totalDistanceKm = tripRows.reduce((s, t) => s + toNumeric(t.distanceKm), 0);
  const evDistanceKm = tripRows.reduce((s, t) => s + toNumeric(t.evDistanceKm), 0);
  const hevDistanceKm = tripRows.reduce((s, t) => s + toNumeric(t.hevDistanceKm), 0);
  const totalFuelLiters = fuelRows
    .filter((f) => f.transactionDate >= sinceDate)
    .reduce((s, f) => s + toNumeric(f.liters), 0);
  const totalFuelCostPhp = fuelRows
    .filter((f) => f.transactionDate >= sinceDate)
    .reduce((s, f) => s + toNumeric(f.amountPhp), 0);
  const totalElectricityKwh = chargeRows.reduce((s, c) => s + toNumeric(c.kwhConsumed), 0);
  const totalElectricityCostPhp = chargeRows.reduce((s, c) => s + toNumeric(c.totalCostPhp), 0);
  const totalOwnershipCostPhp = expRows.reduce((s, e) => s + toNumeric(e.amountPhp), 0);

  const hybrid = calculateHybridEfficiency({
    evDistanceKm,
    hevDistanceKm,
    totalDistanceKm,
    totalFuelLiters,
    totalElectricityKwh,
    totalFuelCostPhp,
    totalElectricityCostPhp,
  });

  // Current month metrics
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const prevMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));

  const monthlyDistanceKm = tripRows
    .filter((t) => t.startTime >= monthStart)
    .reduce((s, t) => s + toNumeric(t.distanceKm), 0);

  const currentMonthFuelCostPhp = fuelRows
    .filter((f) => f.transactionDate >= monthStart)
    .reduce((s, f) => s + toNumeric(f.amountPhp), 0);

  const previousMonthFuelCostPhp = fuelRows
    .filter((f) => f.transactionDate >= prevMonthStart && f.transactionDate < monthStart)
    .reduce((s, f) => s + toNumeric(f.amountPhp), 0);

  const monthlyOwnershipCostPhp = expRows
    .filter((e) => e.expenseDate >= monthStart)
    .reduce((s, e) => s + toNumeric(e.amountPhp), 0);

  // Latest refueling live attribution
  const latestFuel = fuelRows[0] ?? null;
  const activePeriod = periodRows.find((p) => p.status === 'active') ?? periodRows[0] ?? null;
  let latestFuelAttribution = null;
  if (latestFuel) {
    const currentOdo = latestSnapshot?.odometerKm
      ? toNumeric(latestSnapshot.odometerKm)
      : toNumeric(latestFuel.odometerKm);
    const tripsAfterRefuel = tripRows.filter((t) => t.startTime >= latestFuel.transactionDate);
    const evAfter = tripsAfterRefuel.reduce((s, t) => s + toNumeric(t.evDistanceKm), 0);
    const hevAfter = tripsAfterRefuel.reduce((s, t) => s + toNumeric(t.hevDistanceKm), 0);
    const tankCap = vehicleMetrics.effectiveTankCapacityLiters ?? 48;
    const fuelAfterPct =
      latestFuel.fuelLevelAfterPct !== null
        ? toNumeric(latestFuel.fuelLevelAfterPct)
        : latestFuel.refillType === 'full'
          ? 100
          : null;
    const currentFuelPct =
      latestSnapshot?.fuelPercent !== null &&
      latestSnapshot?.fuelPercent !== undefined &&
      latestSnapshot.originalTimestamp >= latestFuel.transactionDate
        ? toNumeric(latestSnapshot.fuelPercent)
        : null;
    const measuredFuelConsumedL =
      fuelAfterPct !== null &&
      currentFuelPct !== null &&
      fuelAfterPct >= currentFuelPct
        ? Number((((fuelAfterPct - currentFuelPct) / 100) * tankCap).toFixed(3))
        : null;

    latestFuelAttribution = calculateFuelAttribution({
      tankCapacityLiters: tankCap,
      ratedFuelEconomyKmPerL: vehicleMetrics.effectiveHevKmPerL ?? 26.3,
      litersPurchased: toNumeric(latestFuel.liters),
      pricePerLiterPhp: toNumeric(latestFuel.pricePerLiterPhp),
      refillType: latestFuel.refillType === 'partial' ? 'partial' : 'full',
      fuelLevelBeforePct: latestFuel.fuelLevelBeforePct
        ? toNumeric(latestFuel.fuelLevelBeforePct)
        : null,
      fuelLevelAfterPct: latestFuel.fuelLevelAfterPct
        ? toNumeric(latestFuel.fuelLevelAfterPct)
        : null,
      startOdometerKm: toNumeric(latestFuel.odometerKm),
      currentOdometerKm: Math.max(currentOdo, toNumeric(latestFuel.odometerKm)),
      hevDistanceInPeriodKm: activePeriod?.hevDistanceKm
        ? Math.max(hevAfter, toNumeric(activePeriod.hevDistanceKm))
        : hevAfter || null,
      evDistanceInPeriodKm: activePeriod?.evDistanceKm
        ? Math.max(evAfter, toNumeric(activePeriod.evDistanceKm))
        : evAfter || null,
      measuredFuelConsumedL,
      purchaseDate: latestFuel.transactionDate,
    });
  }

  // Expense category grouping
  const catTotals = new Map<string, number>();
  for (const e of expRows) {
    catTotals.set(e.category, (catTotals.get(e.category) ?? 0) + toNumeric(e.amountPhp));
  }
  const expenseByCategory = Array.from(catTotals.entries())
    .map(([category, amountPhp]) => ({ category, amountPhp }))
    .sort((a, b) => b.amountPhp - a.amountPhp);

  const avgTripDistanceKm =
    tripRows.length > 0 ? totalDistanceKm / tripRows.length : null;
  const avgElectricityCostPerKmPhp =
    evDistanceKm > 0 && totalElectricityCostPhp > 0
      ? totalElectricityCostPhp / evDistanceKm
      : null;
  const avgDailyDistanceKm = totalDistanceKm > 0 ? totalDistanceKm / Math.min(days, 30) : null;

  const insights = generateInsights({
    monthlyDistanceKm,
    previousMonthFuelCostPhp,
    currentMonthFuelCostPhp,
    avgElectricityCostPerKmPhp,
    avgTripDistanceKm,
    latestRefuelSupportedKm: latestFuelAttribution?.totalDistanceSincePurchaseKm ?? null,
    latestRefuelRemainingRangeKm: latestFuelAttribution?.estimatedRemainingRangeKm ?? null,
    evSharePercent: hybrid.evSharePercent,
    monthlyOwnershipCostPhp,
    topExpenseCategory: expenseByCategory[0] ?? null,
    avgDailyDistanceKm,
    currency: settings?.currency ?? 'PHP',
  });

  const hasSimulatedData =
    snapRows.some((s) => s.isSimulated) ||
    tripRows.some((t) => t.isSimulated) ||
    fuelRows.some((f) => f.isSimulated);

  const lowSocTrips = tripRows.filter(
    (t) => t.endSocPercent !== null && toNumeric(t.endSocPercent) <= 25
  ).length;

  const dmiOptimizer = calculateDmiOptimizer({
    evDistanceKm,
    hevDistanceKm,
    totalElectricityCostPhp,
    totalFuelCostPhp,
    lowSocTrips,
    totalTrips: tripRows.length,
  });

  const rangeCalibration = calibrateRealWorldRange({
    ratedEvRangeKm: specs?.ratedEvRangeKm ? toNumeric(specs.ratedEvRangeKm) : 55,
    usableBatteryKwh: specs?.usableBatteryKwh ? toNumeric(specs.usableBatteryKwh) : 6.6,
    actualEvEfficiencyKwhPer100Km: hybrid.evEfficiencyKwhPer100Km,
    ratedFuelEconomyKmPerL: specs?.ratedFuelEconomyKmPerL
      ? toNumeric(specs.ratedFuelEconomyKmPerL)
      : 26.3,
    actualHevKmPerL: hybrid.hevFuelEconomyKmPerL,
  });

  const latestTpmsSnap = snapRows.find((s) => s.tirePressureJson !== null);
  const tpmsAnalysis = analyzeTpms(
    (latestTpmsSnap?.tirePressureJson as Record<string, number> | null) ?? null,
    35
  );

  if (tpmsAnalysis.insight) {
    insights.push({
      id: 'tpms-insight',
      category: 'efficiency',
      title: 'Tire Pressure (35 PSI Spec)',
      statement: tpmsAnalysis.insight,
      traceSource: 'Latest TPMS snapshot vs 35 PSI door-placard spec',
      tone: tpmsAnalysis.hasAlert ? 'warning' : 'neutral',
    });
  }

  const drivingPatterns = analyzeDrivingPatterns(
    tripRows.map((t) => ({
      startTime: t.startTime,
      distanceKm: toNumeric(t.distanceKm),
      evDistanceKm: toNumeric(t.evDistanceKm),
    })),
    settings?.timezone ?? 'Asia/Manila'
  );

  const currentOdoNum = latestSnapshot?.odometerKm ? toNumeric(latestSnapshot.odometerKm) : 0;
  const maintenanceForecasts = remRows
    .filter((r) => r.status !== 'completed' && r.dueOdometerKm)
    .map((r) => ({
      reminderId: r.id,
      title: r.title,
      dueOdometerKm: toNumeric(r.dueOdometerKm),
      daysRemaining: forecastDaysToMaintenance({
        currentOdometerKm: currentOdoNum,
        dueOdometerKm: toNumeric(r.dueOdometerKm),
        avgDailyDistanceKm: avgDailyDistanceKm ?? 0,
      }),
    }));

  const fuelBurnForecast = calculateFuelBurnForecast({
    estimatedRemainingFuelL: latestFuelAttribution?.estimatedRemainingFuelL ?? 0,
    totalFuelConsumedL: latestFuelAttribution?.estimatedFuelConsumedL ?? totalFuelLiters,
    windowDays: latestFuelAttribution
      ? Math.max(1, latestFuelAttribution.daysSinceRefueling)
      : days,
  });

  const baselineCostPerKm = hybrid.energyCostPerKmPhp;
  const tripScores: Record<string, { score: number | null; isAnomaly: boolean; reason: string | null }> =
    {};
  for (const t of tripRows.slice(0, 20)) {
    const dist = toNumeric(t.distanceKm);
    const evD = toNumeric(t.evDistanceKm);
    const evShare = dist > 0 ? (evD / dist) * 100 : 0;
    tripScores[t.id] = scoreTripEfficiency({
      distanceKm: dist,
      costPerKmPhp: t.costPerKmPhp ? toNumeric(t.costPerKmPhp) : null,
      baselineCostPerKmPhp: baselineCostPerKm,
      evSharePct: evShare,
    });
  }

  const mergeablePairs = findShortStopMergeCandidates(
    tripRows.slice(0, 30).map((t) => ({
      id: t.id,
      startTime: t.startTime,
      endTime: t.endTime,
      distanceKm: toNumeric(t.distanceKm),
    })),
    30
  );

  const batteryHealthTrend = analyzeBatteryHealthTrend(
    tripRows.map((t) => ({
      startTime: t.startTime,
      distanceKm: toNumeric(t.distanceKm),
      evDistanceKm: toNumeric(t.evDistanceKm),
      startSocPercent: t.startSocPercent !== null ? toNumeric(t.startSocPercent) : null,
      endSocPercent: t.endSocPercent !== null ? toNumeric(t.endSocPercent) : null,
    }))
  );

  const weeklyReport = await getVehicleWeeklyStats(activeVehicle.id, 0);

  return NextResponse.json({
    vehicle: activeVehicle,
    vehicles: userVehicles,
    specs: specs ?? null,
    settings: settings ?? null,
    latestSnapshot,
    isStale,
    hasSimulatedData,
    kpis: {
      ...hybrid,
      monthlyDistanceKm,
      avgDailyDistanceKm: avgDailyDistanceKm ?? 0,
      totalOwnershipCostPhp,
      totalOwnershipCostPerKmPhp:
        totalDistanceKm > 0 ? totalOwnershipCostPhp / totalDistanceKm : null,
      tripCount: tripRows.length,
    },
    latestFuelAttribution,
    intelligence: {
      dmiOptimizer,
      rangeCalibration,
      tpmsAnalysis,
      drivingPatterns,
      maintenanceForecasts,
      fuelBurnForecast,
      tripScores,
      mergeablePairs,
      batteryHealthTrend,
    },
    expenseByCategory,
    weeklyStats: weeklyReport.stats,
    recentSnapshots: snapRows.slice(0, 15),
    recentTrips: tripRows.slice(0, 20),
    recentFuel: fuelRows.slice(0, 10),
    recentCharging: chargeRows.slice(0, 10),
    recentExpenses: expRows.slice(0, 15),
    maintenance: maintRows,
    reminders: remRows,
    dataSources: sourceRows,
    bydAvailabilityMatrix: BYD_DATA_AVAILABILITY_MATRIX,
    insights,
  });
}
