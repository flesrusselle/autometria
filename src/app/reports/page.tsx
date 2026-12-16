'use client';

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, RefreshCw, Send } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { WeeklyStatsCard } from '@/components/WeeklyStatsCard';
import type { MonthlyStatsSummary, WeeklyStatsSummary } from '@/lib/analytics/weekly-stats';
import { useAutometria } from '@/lib/use-autometria';
import { formatCurrency, formatDuration, formatNumber } from '@/lib/format';

export default function ReportsPage() {
  const { data, user, refresh } = useAutometria();
  const [digestBusy, setDigestBusy] = useState(false);
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [digestMsg, setDigestMsg] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);
  const [weeklyStats, setWeeklyStats] = useState<WeeklyStatsSummary | null>(null);
  const [monthlyStats, setMonthlyStats] = useState<MonthlyStatsSummary | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const v = data?.vehicle;
  const cur = data?.settings?.currency ?? 'PHP';
  const currentKey = v?.id ? `${v.id}:${weekOffset}:${monthOffset}` : null;
  const weeklyLoading = Boolean(currentKey && loadedKey !== currentKey);

  useEffect(() => {
    if (!v?.id || !currentKey) return;
    let active = true;
    fetch(
      `/api/reports/weekly?vehicleId=${encodeURIComponent(v.id)}&weekOffset=${weekOffset}&monthOffset=${monthOffset}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((j) => {
        if (active) {
          if (j?.stats) setWeeklyStats(j.stats as WeeklyStatsSummary);
          if (j?.monthly) setMonthlyStats(j.monthly as MonthlyStatsSummary);
          setLoadedKey(currentKey);
        }
      })
      .catch(() => {
        if (active) setLoadedKey(currentKey);
      });
    return () => {
      active = false;
    };
  }, [v?.id, weekOffset, monthOffset, currentKey]);

  async function recalculatePastTrips() {
    if (!v?.id) return;
    setRecalcBusy(true);
    setDigestMsg(null);
    const res = await fetch('/api/trips/recalculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vehicleId: v.id }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) {
      setDigestMsg(
        `Recalculated ${j.updatedCount ?? 0} trips using ${
          j.effectiveHevKmPerL ? `${j.effectiveHevKmPerL} km/L` : 'vehicle specs'
        } (${j.fuelEconomySource === 'calibrated_refuels' ? 'calibrated from full refuels' : 'vehicle specs'}).`
      );
      await refresh();
      setWeekOffset((w) => w);
    } else {
      setDigestMsg(j.error || 'Failed to recalculate trips.');
    }
    setRecalcBusy(false);
  }

  async function sendDigest() {
    setDigestBusy(true);
    setDigestMsg(null);
    const res = await fetch(`/api/reports/weekly-digest?weekOffset=${weekOffset}`, { method: 'POST' });
    const j = await res.json().catch(() => ({}));
    setDigestMsg(
      res.ok
        ? 'Weekly digest sent to your Telegram!'
        : j.error || 'Could not send digest. Configure Telegram in Settings first.'
    );
    setDigestBusy(false);
  }

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Ownership Reports & Data Export</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Download complete vehicle history in CSV or JSON format at any time.
            </p>
          </div>
          {v && (
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                onClick={sendDigest}
                disabled={digestBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                <Send className="h-3.5 w-3.5" />
                {digestBusy ? 'Sending...' : 'Send Weekly Digest'}
              </button>
              <button
                onClick={recalculatePastTrips}
                disabled={recalcBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-300 hover:bg-amber-500/25"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${recalcBusy ? 'animate-spin' : ''}`} />
                {recalcBusy ? 'Recalculating...' : 'Recalculate Past Trips'}
              </button>
              <a
                href={`/api/import-export?vehicleId=${v.id}&format=json`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <Download className="h-3.5 w-3.5" />
                Export Full JSON
              </a>
              {['snapshots', 'trips', 'fuel', 'charging', 'expenses'].map((ent) => (
                <a
                  key={ent}
                  href={`/api/import-export?vehicleId=${v.id}&format=csv&entity=${ent}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d1320] px-3 py-1.5 text-slate-200 hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  {ent}.csv
                </a>
              ))}
            </div>
          )}
        </div>

        {digestMsg && (
          <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200">
            {digestMsg}
          </div>
        )}

        {(weeklyStats ?? data?.weeklyStats) && (
          <WeeklyStatsCard
            stats={(weeklyStats ?? data?.weeklyStats)!}
            currency={cur}
            weekOffset={weekOffset}
            onWeekOffsetChange={setWeekOffset}
            loading={weeklyLoading}
          />
        )}

        {monthlyStats && (
          <Card>
            <CardHeader
              title={`Monthly Stats (${monthlyStats.monthLabel})`}
              subtitle="Calendar month telemetry & ownership totals"
              action={
                <div className="flex items-center gap-2">
                  {monthlyStats.distanceDeltaPct !== null && (
                    <Badge variant={monthlyStats.distanceDeltaPct >= 0 ? 'emerald' : 'amber'}>
                      {monthlyStats.distanceDeltaPct >= 0 ? '+' : ''}
                      {monthlyStats.distanceDeltaPct}% vs prev mo
                    </Badge>
                  )}
                  <button
                    type="button"
                    onClick={() => setMonthOffset((m) => m - 1)}
                    disabled={weeklyLoading}
                    aria-label="Previous month"
                    className="rounded-md border border-slate-700 bg-[#080c14] p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMonthOffset((m) => Math.min(0, m + 1))}
                    disabled={weeklyLoading || monthOffset >= 0}
                    aria-label="Next month"
                    className="rounded-md border border-slate-700 bg-[#080c14] p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              }
            />
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <p className="text-slate-400">Distance</p>
                <p className="mt-1 text-base font-bold text-white">
                  {formatNumber(monthlyStats.totalDistanceKm, 1, 'km')}
                </p>
                <p className="text-[11px] text-slate-400">{monthlyStats.tripCount} trips</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <p className="text-slate-400">Time Outside</p>
                <p className="mt-1 text-base font-bold text-white">
                  {monthlyStats.totalDrivingMinutes > 0
                    ? formatDuration(monthlyStats.totalDrivingMinutes)
                    : '0m'}
                </p>
                <p className="text-[11px] text-slate-400">Total drive time</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <p className="text-slate-400">Odometer</p>
                <p className="mt-1 text-base font-bold text-white">
                  {monthlyStats.endOdometerKm !== null
                    ? formatNumber(monthlyStats.endOdometerKm, 0, 'km')
                    : '—'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {monthlyStats.startOdometerKm !== null && monthlyStats.endOdometerKm !== null
                    ? `${formatNumber(monthlyStats.startOdometerKm, 0)} → ${formatNumber(monthlyStats.endOdometerKm, 0)}`
                    : 'No odo range'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <p className="text-slate-400">Fuel Consumed</p>
                <p className="mt-1 text-base font-bold text-white">
                  {monthlyStats.estimatedFuelConsumedL > 0
                    ? `${monthlyStats.estimatedFuelConsumedL.toFixed(2)} L`
                    : '0 L'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {monthlyStats.hevKmPerL !== null ? `${monthlyStats.hevKmPerL} km/L HEV` : 'No HEV fuel'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <p className="text-slate-400">EV Share</p>
                <p className="mt-1 text-base font-bold text-emerald-400">
                  {monthlyStats.evSharePct !== null ? `${monthlyStats.evSharePct}% EV` : '—'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {formatNumber(monthlyStats.evDistanceKm, 1)} / {formatNumber(monthlyStats.hevDistanceKm, 1)} km
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <p className="text-slate-400">
                  {monthlyStats.totalExpensesPhp > 0 ? 'Logged Spend' : 'Est. Trip Cost'}
                </p>
                <p className="mt-1 text-base font-bold text-cyan-300">
                  {formatCurrency(
                    monthlyStats.totalExpensesPhp > 0
                      ? monthlyStats.totalExpensesPhp
                      : monthlyStats.totalTripEstimatedCostPhp,
                    cur
                  )}
                </p>
                <p className="text-[11px] text-slate-400">
                  {monthlyStats.costPerKmPhp !== null
                    ? `${formatCurrency(monthlyStats.costPerKmPhp, cur)}/km`
                    : `${monthlyStats.estimatedElectricityKwh.toFixed(2)} kWh`}
                </p>
              </div>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader title="Expense Breakdown by Category" subtitle="Selected reporting window" />
            <div className="space-y-2.5 text-xs">
              {(data?.expenseByCategory ?? []).map((item) => (
                <div
                  key={item.category}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080c14] px-3 py-2"
                >
                  <span className="capitalize text-slate-300">
                    {item.category.replace(/_/g, ' ')}
                  </span>
                  <span className="font-semibold text-white">
                    {formatCurrency(item.amountPhp, cur)}
                  </span>
                </div>
              ))}
              {(data?.expenseByCategory ?? []).length === 0 && (
                <p className="text-slate-500">No expenses recorded in this window.</p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Key Lifecycle Summary" subtitle="Calculated from stored records" />
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-800">
                <dt className="text-slate-400">Total Distance Recorded</dt>
                <dd className="font-semibold text-white">
                  {formatNumber(data?.kpis.totalDistanceKm ?? 0, 1, 'km')}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <dt className="text-slate-400">Total Energy Spend (Fuel + EV)</dt>
                <dd className="font-semibold text-cyan-300">
                  {formatCurrency(data?.kpis.totalEnergyCostPhp ?? 0, cur)}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <dt className="text-slate-400">Total Ownership Spend</dt>
                <dd className="font-semibold text-white">
                  {formatCurrency(data?.kpis.totalOwnershipCostPhp ?? 0, cur)}
                </dd>
              </div>
              <div className="flex justify-between py-1">
                <dt className="text-slate-400">Total Ownership Cost / km</dt>
                <dd className="font-semibold text-amber-300">
                  {data?.kpis.totalOwnershipCostPerKmPhp
                    ? `${formatCurrency(data.kpis.totalOwnershipCostPerKmPhp, cur)}/km`
                    : '—'}
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
