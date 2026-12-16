import { and, eq, gte, lte } from 'drizzle-orm';
import { requireDb } from '@/db';
import {
  chargingSessions,
  expenses,
  fuelTransactions,
  reminders,
  trips,
} from '@/db/schema';
import {
  computeMonthlyStats,
  computeWeeklyStats,
  getCalendarMonthWindow,
  getMondayToSundayWindow,
  type MonthlyStatsSummary,
  type WeeklyStatsSummary,
} from '@/lib/analytics/weekly-stats';
import { formatDuration, formatNumber, toNumeric } from '@/lib/format';
import { escapeTelegramHtml } from '@/lib/server/telegram';

export interface VehicleWeeklyReport {
  stats: WeeklyStatsSummary;
  nextReminderTitle: string | null;
}

export async function getVehicleWeeklyStats(
  vehicleId: string,
  weekOffset = 0
): Promise<VehicleWeeklyReport> {
  const db = requireDb();
  const window = getMondayToSundayWindow(new Date(), weekOffset);

  const [tripRows, fuelRows, chargeRows, expenseRows, openRems] = await Promise.all([
    db
      .select()
      .from(trips)
      .where(
        and(
          eq(trips.vehicleId, vehicleId),
          gte(trips.startTime, window.prevWeekStart),
          lte(trips.startTime, window.weekEnd)
        )
      ),
    db
      .select()
      .from(fuelTransactions)
      .where(
        and(
          eq(fuelTransactions.vehicleId, vehicleId),
          gte(fuelTransactions.transactionDate, window.weekStart),
          lte(fuelTransactions.transactionDate, window.weekEnd)
        )
      ),
    db
      .select()
      .from(chargingSessions)
      .where(
        and(
          eq(chargingSessions.vehicleId, vehicleId),
          gte(chargingSessions.sessionDate, window.weekStart),
          lte(chargingSessions.sessionDate, window.weekEnd)
        )
      ),
    db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.vehicleId, vehicleId),
          gte(expenses.expenseDate, window.weekStart),
          lte(expenses.expenseDate, window.weekEnd)
        )
      ),
    db
      .select()
      .from(reminders)
      .where(and(eq(reminders.vehicleId, vehicleId), eq(reminders.status, 'upcoming'))),
  ]);

  const stats = computeWeeklyStats({
    window,
    trips: tripRows.map((t) => ({
      startTime: t.startTime,
      distanceKm: toNumeric(t.distanceKm),
      evDistanceKm: toNumeric(t.evDistanceKm),
      hevDistanceKm: toNumeric(t.hevDistanceKm),
      durationMinutes: t.durationMinutes,
      startOdometerKm: t.startOdometerKm !== null ? toNumeric(t.startOdometerKm) : null,
      endOdometerKm: t.endOdometerKm !== null ? toNumeric(t.endOdometerKm) : null,
      estimatedFuelLiters: toNumeric(t.estimatedFuelLiters),
      estimatedElectricityKwh: toNumeric(t.estimatedElectricityKwh),
      estimatedCostPhp: toNumeric(t.estimatedCostPhp),
    })),
    fuelTransactions: fuelRows.map((f) => ({
      transactionDate: f.transactionDate,
      liters: toNumeric(f.liters),
      amountPhp: toNumeric(f.amountPhp),
    })),
    chargingSessions: chargeRows.map((c) => ({
      sessionDate: c.sessionDate,
      kwhConsumed: toNumeric(c.kwhConsumed),
      totalCostPhp: toNumeric(c.totalCostPhp),
    })),
    expenses: expenseRows.map((e) => ({
      expenseDate: e.expenseDate,
      amountPhp: toNumeric(e.amountPhp),
    })),
  });

  return {
    stats,
    nextReminderTitle: openRems[0]?.title ?? null,
  };
}

export async function getVehicleMonthlyStats(
  vehicleId: string,
  monthOffset = 0
): Promise<MonthlyStatsSummary> {
  const db = requireDb();
  const win = getCalendarMonthWindow(new Date(), monthOffset);

  const [tripRows, expenseRows] = await Promise.all([
    db
      .select()
      .from(trips)
      .where(
        and(
          eq(trips.vehicleId, vehicleId),
          gte(trips.startTime, win.prevMonthStart),
          lte(trips.startTime, win.monthEnd)
        )
      ),
    db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.vehicleId, vehicleId),
          gte(expenses.expenseDate, win.monthStart),
          lte(expenses.expenseDate, win.monthEnd)
        )
      ),
  ]);

  return computeMonthlyStats({
    monthOffset,
    trips: tripRows.map((t) => ({
      startTime: t.startTime,
      distanceKm: toNumeric(t.distanceKm),
      evDistanceKm: toNumeric(t.evDistanceKm),
      hevDistanceKm: toNumeric(t.hevDistanceKm),
      durationMinutes: t.durationMinutes,
      startOdometerKm: t.startOdometerKm !== null ? toNumeric(t.startOdometerKm) : null,
      endOdometerKm: t.endOdometerKm !== null ? toNumeric(t.endOdometerKm) : null,
      estimatedFuelLiters: toNumeric(t.estimatedFuelLiters),
      estimatedElectricityKwh: toNumeric(t.estimatedElectricityKwh),
      estimatedCostPhp: toNumeric(t.estimatedCostPhp),
    })),
    expenses: expenseRows.map((e) => ({
      expenseDate: e.expenseDate,
      amountPhp: toNumeric(e.amountPhp),
    })),
  });
}

export function formatWeeklyStatsTelegram(
  vehicleName: string,
  report: VehicleWeeklyReport
): string {
  const { stats, nextReminderTitle } = report;

  const deltaPart =
    stats.distanceDeltaPct !== null
      ? ` (${stats.distanceDeltaPct >= 0 ? '+' : ''}${stats.distanceDeltaPct}% vs prev wk)`
      : '';

  const odoLine =
    stats.startOdometerKm !== null && stats.endOdometerKm !== null
      ? `${formatNumber(stats.startOdometerKm, 0)} → ${formatNumber(stats.endOdometerKm, 0)} km`
      : '—';

  const evShareStr = stats.evSharePct !== null ? `${stats.evSharePct}% EV` : '—';
  const drivingTimeStr =
    stats.totalDrivingMinutes > 0 ? formatDuration(stats.totalDrivingMinutes) : '0m';
  const avgTripStr =
    stats.avgTripDurationMinutes !== null && stats.avgTripDistanceKm !== null
      ? ` (avg ${stats.avgTripDistanceKm.toFixed(1)} km / ${formatDuration(stats.avgTripDurationMinutes)})`
      : '';

  const fuelUsedStr =
    stats.estimatedFuelConsumedL > 0
      ? `${stats.estimatedFuelConsumedL.toFixed(2)} L`
      : '0 L';
  const fuelEconStr =
    stats.hevKmPerL !== null && stats.hevLPerKm !== null
      ? ` (${stats.hevKmPerL.toFixed(1)} km/L · ${stats.hevLPerKm.toFixed(3)} L/km)`
      : '';
  const kwhStr =
    stats.estimatedElectricityKwh > 0
      ? `${stats.estimatedElectricityKwh.toFixed(2)} kWh`
      : '0 kWh';

  const spendVal =
    stats.totalExpensesPhp > 0 ? stats.totalExpensesPhp : stats.totalTripEstimatedCostPhp;
  const spendLabel = stats.totalExpensesPhp > 0 ? 'Logged Spend' : 'Est. Trip Cost';
  const costPerKmStr =
    stats.costPerKmPhp !== null ? ` (₱${formatNumber(stats.costPerKmPhp, 2)}/km)` : '';

  const lines = [
    `📊 <b>AUTOMETRIA Weekly Stats (${escapeTelegramHtml(vehicleName)})</b>`,
    `<i>Mon–Sun: ${escapeTelegramHtml(stats.weekLabel)}</i>`,
    '',
    `<b>Trips:</b> ${stats.tripCount}${avgTripStr}`,
    `<b>Distance:</b> ${formatNumber(stats.totalDistanceKm, 1)} km${deltaPart}`,
    `<b>EV / HEV:</b> ${formatNumber(stats.evDistanceKm, 1)} km / ${formatNumber(stats.hevDistanceKm, 1)} km (${evShareStr})`,
    `<b>Odometer:</b> ${odoLine}`,
    `<b>Time Outside:</b> ${drivingTimeStr}`,
    `<b>Fuel Consumed:</b> ${fuelUsedStr}${fuelEconStr}`,
    `<b>Electricity Used:</b> ${kwhStr}`,
  ];

  if (stats.actualFuelPurchasedL > 0) {
    lines.push(
      `<b>Refueled:</b> ${stats.actualFuelPurchasedL.toFixed(2)} L (₱${formatNumber(stats.actualFuelSpendPhp, 2)})`
    );
  }
  if (stats.actualChargedKwh > 0) {
    lines.push(
      `<b>Charged:</b> ${stats.actualChargedKwh.toFixed(2)} kWh (₱${formatNumber(stats.actualChargingSpendPhp, 2)})`
    );
  }

  lines.push(`<b>${spendLabel}:</b> ₱${formatNumber(spendVal, 2)}${costPerKmStr}`);

  if (nextReminderTitle) {
    lines.push(`<b>Next Service:</b> ${escapeTelegramHtml(nextReminderTitle)}`);
  }

  return lines.join('\n');
}
