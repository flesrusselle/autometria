'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BatteryCharging,
  Clock,
  Gauge,
  Route,
  Sparkles,
  Wallet,
  Database,
  ShieldAlert,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AutometriaLogo } from '@/components/AutometriaLogo';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { DashboardCharts } from '@/components/DashboardCharts';
import { WeeklyStatsCard } from '@/components/WeeklyStatsCard';
import { useAutometria } from '@/lib/use-autometria';
import {
  formatCurrency,
  formatDateTime,
  formatNumber,
  formatRelativeAge,
  toNumeric,
} from '@/lib/format';

export default function OverviewPage() {
  const {
    data,
    user,
    loading,
    error,
    unauthenticated,
    days,
    setDays,
    refresh,
  } = useAutometria();
  const [simBusy, setSimBusy] = useState(false);

  async function toggleSimulated(action: 'seed_simulated' | 'purge_simulated') {
    if (!data?.vehicle) return;
    setSimBusy(true);
    await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, vehicleId: data.vehicle.id }),
    });
    await refresh();
    setSimBusy(false);
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#080c14] flex items-center justify-center text-sm text-slate-400">
        Loading Autometria telemetry...
      </div>
    );
  }

  if (unauthenticated) {
    return (
      <div className="min-h-screen bg-[#080c14] flex flex-col items-center justify-center px-4 text-center">
        <AutometriaLogo />
        <h1 className="mt-6 text-2xl font-bold text-white">
          Automotive Intelligence & Ownership Analytics
        </h1>
        <p className="mt-2 max-w-md text-sm text-slate-400">
          Track odometer snapshots, PHEV EV/HEV trips, fuel purchase attribution, charging
          sessions, and full ownership costs — with zero vehicle battery drain.
        </p>
        <div className="mt-6 flex gap-3">
          <Link
            href="/login"
            className="rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
          >
            Sign In
          </Link>
          <Link
            href="/register"
            className="rounded-lg border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
          >
            Create Account
          </Link>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#080c14] flex items-center justify-center p-6">
        <Card className="max-w-lg border-amber-500/30">
          <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
            <Database className="h-4 w-4" />
            <span>Environment Setup Required</span>
          </div>
          <p className="mt-2 text-xs text-slate-300 leading-relaxed">{error}</p>
        </Card>
      </div>
    );
  }

  const v = data?.vehicle;
  const tz = data?.settings?.timezone ?? 'Asia/Manila';
  const tf = data?.settings?.timeFormat ?? '12h';
  const cur = data?.settings?.currency ?? 'PHP';
  const snap = data?.latestSnapshot;

  return (
    <AppShell
      user={user}
      vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}
    >
      <div className="space-y-6">
        {/* Top bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-white">
              {v ? v.name : 'Vehicle Overview'}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {v
                ? `${v.modelYear} ${v.manufacturer} ${v.model} ${v.variant} • ${v.powertrain} • ${v.market}`
                : 'No vehicle configured yet'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[7, 30, 90, 365].map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium border transition-colors ${
                  days === d
                    ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                    : 'border-slate-800 bg-[#0d1320] text-slate-400 hover:text-white'
                }`}
              >
                {d}d
              </button>
            ))}
            {v && !data?.hasSimulatedData && (
              <button
                onClick={() => toggleSimulated('seed_simulated')}
                disabled={simBusy}
                className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-300 hover:bg-slate-800"
              >
                {simBusy ? 'Loading...' : 'Load Simulated Demo'}
              </button>
            )}
          </div>
        </div>

        {/* Simulated Data Banner */}
        {data?.hasSimulatedData && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                <strong>Simulated Demo Records Active:</strong> Clearly labeled sample telemetry is
                loaded for previewing analytics.
              </span>
            </div>
            <button
              onClick={() => toggleSimulated('purge_simulated')}
              disabled={simBusy}
              className="rounded-md border border-amber-400/40 bg-amber-500/20 px-3 py-1 font-medium text-amber-200 hover:bg-amber-500/30 shrink-0"
            >
              {simBusy ? 'Removing...' : 'Purge Simulated Data'}
            </button>
          </div>
        )}

        {/* Current Known Vehicle Readings */}
        <Card>
          <CardHeader
            title="Current Known Vehicle State"
            subtitle={
              snap
                ? `Source: ${snap.source} • Last received: ${formatDateTime(snap.originalTimestamp, tz, tf)}`
                : 'No telemetry snapshot recorded yet'
            }
            action={
              snap ? (
                data?.isStale ? (
                  <Badge variant="amber">
                    <AlertTriangle className="h-3 w-3" />
                    Stale ({formatRelativeAge(snap.originalTimestamp)})
                  </Badge>
                ) : (
                  <Badge variant="emerald">
                    <Clock className="h-3 w-3" />
                    Fresh ({formatRelativeAge(snap.originalTimestamp)})
                  </Badge>
                )
              ) : (
                <Badge variant="neutral">Awaiting Snapshot</Badge>
              )
            }
          />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <MetricTile
              label="Odometer"
              value={snap?.odometerKm ? formatNumber(snap.odometerKm, 0, 'km') : '—'}
              sub={snap ? `Source: ${snap.source}` : 'Record snapshot'}
              accent="cyan"
            />
            <MetricTile
              label="Battery SOC"
              value={snap?.batterySocPercent ? formatNumber(snap.batterySocPercent, 0, '%') : '—'}
              sub={snap?.evRangeKm ? `Est. ${formatNumber(snap.evRangeKm, 0, 'km')} EV` : 'Blade LFP'}
              accent="emerald"
            />
            <MetricTile
              label="Fuel Level"
              value={snap?.fuelPercent ? formatNumber(snap.fuelPercent, 0, '%') : '—'}
              sub={snap?.fuelRangeKm ? `Est. ${formatNumber(snap.fuelRangeKm, 0, 'km')}` : '48 L tank'}
              accent="amber"
            />
            <MetricTile
              label="Vehicle Status"
              value={snap?.vehicleState ? snap.vehicleState.toUpperCase() : 'UNKNOWN'}
              sub={snap?.drivingMode ? `Mode: ${snap.drivingMode}` : 'Passive read'}
              accent="neutral"
            />
            <MetricTile
              label="Fuel Attribution"
              value={
                data?.latestFuelAttribution
                  ? formatNumber(data.latestFuelAttribution.estimatedRemainingFuelL, 1, 'L')
                  : '—'
              }
              sub={
                data?.latestFuelAttribution
                  ? `${formatCurrency(data.latestFuelAttribution.estimatedRemainingValuePhp, cur)} est. left`
                  : 'No refuel logged'
              }
              accent="amber"
            />
            <MetricTile
              label="Data Policy"
              value="PASSIVE"
              sub="BYD polling disabled"
              accent="emerald"
            />
          </div>
        </Card>

        {/* Key Ownership Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Distance ({days}d)</span>
              <Route className="h-4 w-4 text-cyan-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {formatNumber(data?.kpis.totalDistanceKm ?? 0, 1, 'km')}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              This month: {formatNumber(data?.kpis.monthlyDistanceKm ?? 0, 1, 'km')} •{' '}
              {formatNumber(data?.kpis.avgDailyDistanceKm ?? 0, 1, 'km/day')}
            </p>
          </Card>

          <Card>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Energy & Ownership Spend</span>
              <Wallet className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {formatCurrency(data?.kpis.totalOwnershipCostPhp ?? 0, cur)}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Fuel: {formatCurrency(data?.kpis.totalFuelCostPhp ?? 0, cur)} • EV:{' '}
              {formatCurrency(data?.kpis.totalElectricityCostPhp ?? 0, cur)}
            </p>
          </Card>

          <Card>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Cost per Kilometer</span>
              <Gauge className="h-4 w-4 text-cyan-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-cyan-300">
              {data?.kpis.energyCostPerKmPhp !== null && data?.kpis.energyCostPerKmPhp !== undefined
                ? `${formatCurrency(data.kpis.energyCostPerKmPhp, cur)}/km`
                : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Energy cost/km • Total:{' '}
              {data?.kpis.totalOwnershipCostPerKmPhp
                ? `${formatCurrency(data.kpis.totalOwnershipCostPerKmPhp, cur)}/km`
                : '—'}
            </p>
          </Card>

          <Card>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Hybrid Efficiency</span>
              <BatteryCharging className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-400">
              {formatNumber(data?.kpis.evSharePercent ?? 0, 1, '% EV')}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              HEV:{' '}
              {data?.kpis.hevFuelEconomyKmPerL
                ? `${data.kpis.hevFuelEconomyKmPerL} km/L`
                : '—'}{' '}
              • EV:{' '}
              {data?.kpis.evEfficiencyKwhPer100Km
                ? `${data.kpis.evEfficiencyKwhPer100Km} kWh/100km`
                : '—'}
            </p>
          </Card>
        </div>

        {/* Monday–Sunday Weekly Stats */}
        {data?.weeklyStats && <WeeklyStatsCard stats={data.weeklyStats} currency={cur} />}

        {/* Charts */}
        <DashboardCharts
          trips={data?.recentTrips ?? []}
          snapshots={data?.recentSnapshots ?? []}
          expenses={data?.recentExpenses ?? []}
          timezone={tz}
        />

        {/* Insights & Recent Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card className="lg:col-span-1">
            <CardHeader
              title="Autometria Insights"
              subtitle="Traceable to stored records"
              action={<Sparkles className="h-4 w-4 text-cyan-400" />}
            />
            <div className="space-y-3">
              {(data?.insights ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  Add trips, fuel, or charging records to generate data-backed insights.
                </p>
              ) : (
                data?.insights.map((ins) => (
                  <div
                    key={ins.id}
                    className="rounded-lg border border-slate-800 bg-[#080c14] p-3"
                  >
                    <p className="text-xs font-semibold text-slate-200">{ins.title}</p>
                    <p className="mt-1 text-xs text-slate-300">{ins.statement}</p>
                    <p className="mt-1 text-[10px] text-slate-500">{ins.traceSource}</p>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader
              title="Recent Trips & Energy Events"
              subtitle="Latest recorded journeys and refuelings"
              action={
                <Link href="/trips" className="text-xs text-cyan-400 hover:underline">
                  View all →
                </Link>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Route</th>
                    <th className="py-2 pr-3">Distance</th>
                    <th className="py-2 pr-3">EV / HEV</th>
                    <th className="py-2 pr-3">Est. Cost</th>
                    <th className="py-2">Quality</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(data?.recentTrips ?? []).slice(0, 6).map((t) => (
                    <tr key={String(t.id)} className="text-slate-300">
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        {formatDateTime(String(t.startTime), tz, tf)}
                      </td>
                      <td className="py-2.5 pr-3">
                        {(t.startLocation as string) || 'Origin'} →{' '}
                        {(t.destination as string) || 'Destination'}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-white">
                        {formatNumber(toNumeric(t.distanceKm as string), 1, 'km')}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-400">
                        <span className="text-emerald-400">
                          {formatNumber(toNumeric(t.evDistanceKm as string), 0)}
                        </span>{' '}
                        /{' '}
                        <span className="text-amber-400">
                          {formatNumber(toNumeric(t.hevDistanceKm as string), 0)}
                        </span>{' '}
                        km
                      </td>
                      <td className="py-2.5 pr-3">
                        {formatCurrency(t.estimatedCostPhp as string, cur)}
                      </td>
                      <td className="py-2.5">
                        <Badge variant={t.dataCompleteness === 'complete' ? 'emerald' : 'neutral'}>
                          {String(t.dataCompleteness)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                  {(data?.recentTrips ?? []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-500">
                        No trips recorded in this date range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

function MetricTile({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent: 'cyan' | 'emerald' | 'amber' | 'neutral';
}) {
  const colors = {
    cyan: 'text-cyan-300',
    emerald: 'text-emerald-400',
    amber: 'text-amber-300',
    neutral: 'text-slate-100',
  };
  return (
    <div className="rounded-lg border border-slate-800/80 bg-[#080c14] p-3">
      <p className="text-[11px] font-medium text-slate-400">{label}</p>
      <p className={`mt-1 text-lg font-bold ${colors[accent]}`}>{value}</p>
      <p className="mt-0.5 text-[11px] text-slate-500 truncate">{sub}</p>
    </div>
  );
}
