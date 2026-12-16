'use client';

import React from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Fuel, Gauge, Route, Zap } from 'lucide-react';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import type { WeeklyStatsSummary } from '@/lib/analytics/weekly-stats';
import { formatCurrency, formatDuration, formatNumber } from '@/lib/format';

interface WeeklyStatsCardProps {
  stats: WeeklyStatsSummary;
  currency?: string;
  weekOffset?: number;
  onWeekOffsetChange?: (nextOffset: number) => void;
  loading?: boolean;
}

export function WeeklyStatsCard({
  stats,
  currency = 'PHP',
  weekOffset = 0,
  onWeekOffsetChange,
  loading = false,
}: WeeklyStatsCardProps) {
  const spendValue =
    stats.totalExpensesPhp > 0 ? stats.totalExpensesPhp : stats.totalTripEstimatedCostPhp;
  const spendLabel = stats.totalExpensesPhp > 0 ? 'Logged Spend' : 'Est. Trip Cost';

  return (
    <Card>
      <CardHeader
        title={`Weekly Stats (${weekOffset === 0 ? 'This Week' : weekOffset === -1 ? 'Last Week' : `${Math.abs(weekOffset)}w Ago`})`}
        subtitle={`Mon–Sun: ${stats.weekLabel}`}
        action={
          <div className="flex items-center gap-2">
            {stats.distanceDeltaPct !== null && (
              <Badge variant={stats.distanceDeltaPct >= 0 ? 'emerald' : 'amber'}>
                {stats.distanceDeltaPct >= 0 ? '+' : ''}
                {stats.distanceDeltaPct}% vs prev wk
              </Badge>
            )}
            {onWeekOffsetChange && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onWeekOffsetChange(weekOffset - 1)}
                  disabled={loading}
                  aria-label="Previous week"
                  className="rounded-md border border-slate-700 bg-[#080c14] p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onWeekOffsetChange(Math.min(0, weekOffset + 1))}
                  disabled={loading || weekOffset >= 0}
                  aria-label="Next week"
                  className="rounded-md border border-slate-700 bg-[#080c14] p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
        <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
          <div className="flex items-center justify-between text-slate-400">
            <span>Distance</span>
            <Route className="h-3.5 w-3.5 text-cyan-400" />
          </div>
          <p className="mt-1.5 text-base font-bold text-white">
            {formatNumber(stats.totalDistanceKm, 1, 'km')}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {stats.tripCount} {stats.tripCount === 1 ? 'trip' : 'trips'}
            {stats.avgTripDistanceKm !== null ? ` • avg ${stats.avgTripDistanceKm} km` : ''}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
          <div className="flex items-center justify-between text-slate-400">
            <span>Time Outside</span>
            <Clock className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="mt-1.5 text-base font-bold text-white">
            {stats.totalDrivingMinutes > 0 ? formatDuration(stats.totalDrivingMinutes) : '0m'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {stats.avgTripDurationMinutes !== null
              ? `Avg ${formatDuration(stats.avgTripDurationMinutes)}/trip`
              : 'No trips logged'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
          <div className="flex items-center justify-between text-slate-400">
            <span>Odometer</span>
            <Gauge className="h-3.5 w-3.5 text-slate-400" />
          </div>
          <p className="mt-1.5 text-base font-bold text-white">
            {stats.endOdometerKm !== null ? formatNumber(stats.endOdometerKm, 0, 'km') : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {stats.startOdometerKm !== null && stats.endOdometerKm !== null
              ? `${formatNumber(stats.startOdometerKm, 0)} → ${formatNumber(stats.endOdometerKm, 0)}`
              : 'No odo range'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
          <div className="flex items-center justify-between text-slate-400">
            <span>Fuel Consumed</span>
            <Fuel className="h-3.5 w-3.5 text-amber-400" />
          </div>
          <p className="mt-1.5 text-base font-bold text-white">
            {stats.estimatedFuelConsumedL > 0
              ? `${stats.estimatedFuelConsumedL.toFixed(2)} L`
              : '0 L'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {stats.hevKmPerL !== null
              ? `${stats.hevKmPerL.toFixed(1)} km/L (${stats.hevLPerKm?.toFixed(3)} L/km)`
              : stats.actualFuelPurchasedL > 0
                ? `Refueled ${stats.actualFuelPurchasedL.toFixed(1)} L`
                : 'No HEV fuel'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
          <div className="flex items-center justify-between text-slate-400">
            <span>EV / HEV Split</span>
            <Zap className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="mt-1.5 text-base font-bold text-emerald-400">
            {stats.evSharePct !== null ? `${stats.evSharePct}% EV` : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {formatNumber(stats.evDistanceKm, 1)} EV / {formatNumber(stats.hevDistanceKm, 1)} HEV km
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
          <div className="flex items-center justify-between text-slate-400">
            <span>{spendLabel}</span>
            <CalendarDays className="h-3.5 w-3.5 text-cyan-400" />
          </div>
          <p className="mt-1.5 text-base font-bold text-cyan-300">
            {formatCurrency(spendValue, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {stats.costPerKmPhp !== null
              ? `${formatCurrency(stats.costPerKmPhp, currency)}/km`
              : `${stats.estimatedElectricityKwh.toFixed(2)} kWh used`}
          </p>
        </div>
      </div>

      {stats.dailyBreakdown && stats.dailyBreakdown.length > 0 && (
        <div className="mt-4 pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2">
            <span>Mon–Sun Daily Distance (EV / HEV)</span>
            <span className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> EV
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> HEV
              </span>
            </span>
          </div>
          <div className="grid grid-cols-7 gap-2">
            {(() => {
              const maxDayKm = Math.max(1, ...stats.dailyBreakdown.map((d) => d.distanceKm));
              return stats.dailyBreakdown.map((d) => {
                const evPct = Math.round((d.evDistanceKm / maxDayKm) * 100);
                const hevPct = Math.round((d.hevDistanceKm / maxDayKm) * 100);
                return (
                  <div
                    key={d.dayLabel}
                    className="rounded-lg border border-slate-800/80 bg-[#080c14] p-2 text-center"
                    title={`${d.dayLabel} (${d.dateLabel}): ${d.distanceKm} km • ${d.tripCount} trips • ${formatDuration(d.drivingMinutes)}`}
                  >
                    <div className="h-12 flex flex-col justify-end gap-0.5 rounded bg-slate-900/70 p-1 overflow-hidden">
                      {d.hevDistanceKm > 0 && (
                        <div
                          className="w-full rounded-sm bg-amber-400/90"
                          style={{ height: `${Math.max(8, hevPct)}%` }}
                        />
                      )}
                      {d.evDistanceKm > 0 && (
                        <div
                          className="w-full rounded-sm bg-emerald-400/90"
                          style={{ height: `${Math.max(8, evPct)}%` }}
                        />
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] font-semibold text-slate-200">{d.dayLabel}</p>
                    <p className="text-[10px] text-slate-400">
                      {d.distanceKm > 0 ? `${d.distanceKm} km` : '—'}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {d.drivingMinutes > 0 ? formatDuration(d.drivingMinutes) : ''}
                    </p>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}
    </Card>
  );
}
