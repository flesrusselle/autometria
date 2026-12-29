'use client';

import React from 'react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { EfficiencyCharts } from '@/components/EfficiencyCharts';
import { useAutometria } from '@/lib/use-autometria';
import { formatCurrency, formatNumber, toNumeric } from '@/lib/format';

export default function EfficiencyPage() {
  const { data, user } = useAutometria();
  const v = data?.vehicle;
  const k = data?.kpis;
  const intel = data?.intelligence;
  const cur = data?.settings?.currency ?? 'PHP';

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Hybrid & EV Efficiency Analytics</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Separate gasoline and electric efficiency metrics, DM-i savings optimizer, and real-world range calibration.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardHeader title="HEV Fuel Economy" subtitle="Gasoline mode only" />
            <p className="text-2xl font-bold text-amber-300">
              {k?.hevFuelEconomyKmPerL ? `${k.hevFuelEconomyKmPerL} km/L` : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {formatNumber(k?.hevDistanceKm ?? 0, 1, 'km')} HEV •{' '}
              {formatNumber(k?.totalFuelLiters ?? 0, 2, 'L')}
            </p>
          </Card>
          <Card>
            <CardHeader title="EV Electric Efficiency" subtitle="Battery mode only" />
            <p className="text-2xl font-bold text-emerald-400">
              {k?.evEfficiencyKwhPer100Km ? `${k.evEfficiencyKwhPer100Km} kWh/100km` : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {formatNumber(k?.evDistanceKm ?? 0, 1, 'km')} EV •{' '}
              {formatNumber(k?.totalElectricityKwh ?? 0, 2, 'kWh')}
            </p>
          </Card>
          <Card>
            <CardHeader title="Unified Energy Cost" subtitle="Fuel + Electricity / Total km" />
            <p className="text-2xl font-bold text-cyan-300">
              {k?.energyCostPerKmPhp !== null && k?.energyCostPerKmPhp !== undefined
                ? `${formatCurrency(k.energyCostPerKmPhp, cur)}/km`
                : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Total energy: {formatCurrency(k?.totalEnergyCostPhp ?? 0, cur)}
            </p>
          </Card>
          <Card>
            <CardHeader title="EV Distance Share" subtitle="DM-i electric utilization" />
            <p className="text-2xl font-bold text-white">
              {formatNumber(k?.evSharePercent ?? 0, 1, '%')}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {k?.tripCount ?? 0} trips analyzed
            </p>
          </Card>
        </div>

        {/* Efficiency Line Charts */}
        <EfficiencyCharts
          trips={data?.recentTrips ?? []}
          batteryHealthTrend={intel?.batteryHealthTrend ?? []}
          ratedFuelEconomyKmPerL={
            data?.specs?.ratedFuelEconomyKmPerL
              ? toNumeric(data.specs.ratedFuelEconomyKmPerL)
              : 26.3
          }
          ratedEvEfficiencyKwhPer100Km={
            data?.specs?.ratedEvEfficiencyKwhPer100Km
              ? toNumeric(data.specs.ratedEvEfficiencyKwhPer100Km)
              : 13.5
          }
          ratedEvRangeKm={
            data?.specs?.ratedEvRangeKm ? toNumeric(data.specs.ratedEvRangeKm) : 55
          }
          timezone={data?.settings?.timezone ?? 'Asia/Manila'}
        />

        {/* DM-i Optimizer & Range Calibration */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="border-emerald-500/25">
            <CardHeader
              title="DM-i EV vs. HEV Cost Optimizer"
              subtitle="Based on your actual recorded trips & tariffs"
              action={
                intel?.dmiOptimizer.savingsPerKmPhp ? (
                  <Badge variant="emerald">
                    Saves {formatCurrency(intel.dmiOptimizer.savingsPerKmPhp, cur)}/km in EV
                  </Badge>
                ) : null
              }
            />
            <div className="grid grid-cols-3 gap-3 text-xs mb-3">
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <span className="text-slate-400">EV Cost / km</span>
                <p className="mt-1 text-base font-bold text-emerald-400">
                  {intel?.dmiOptimizer.evCostPerKmPhp !== null &&
                  intel?.dmiOptimizer.evCostPerKmPhp !== undefined
                    ? formatCurrency(intel.dmiOptimizer.evCostPerKmPhp, cur)
                    : '—'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <span className="text-slate-400">HEV Cost / km</span>
                <p className="mt-1 text-base font-bold text-amber-300">
                  {intel?.dmiOptimizer.hevCostPerKmPhp !== null &&
                  intel?.dmiOptimizer.hevCostPerKmPhp !== undefined
                    ? formatCurrency(intel.dmiOptimizer.hevCostPerKmPhp, cur)
                    : '—'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <span className="text-slate-400">Low-SOC Trips (≤25%)</span>
                <p className="mt-1 text-base font-bold text-white">
                  {intel?.dmiOptimizer.lowSocTripCount ?? 0}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-300">{intel?.dmiOptimizer.recommendation}</p>
          </Card>

          <Card className="border-cyan-500/25">
            <CardHeader
              title="Real-World Range Calibration"
              subtitle="Factory NEDC spec vs. your actual driving"
            />
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <span className="text-slate-400">Pure EV Range</span>
                <p className="mt-1 text-base font-bold text-emerald-400">
                  {intel?.rangeCalibration.calibratedEvRangeKm
                    ? `${intel.rangeCalibration.calibratedEvRangeKm} km`
                    : 'Awaiting EV data'}
                </p>
                <span className="text-[11px] text-slate-500">
                  Rated: {intel?.rangeCalibration.ratedEvRangeKm ?? 55} km
                  {intel?.rangeCalibration.evVariancePct !== null &&
                  intel?.rangeCalibration.evVariancePct !== undefined
                    ? ` (${intel.rangeCalibration.evVariancePct > 0 ? '+' : ''}${intel.rangeCalibration.evVariancePct}%)`
                    : ''}
                </span>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <span className="text-slate-400">HEV Fuel Economy</span>
                <p className="mt-1 text-base font-bold text-amber-300">
                  {intel?.rangeCalibration.calibratedFuelEconomyKmPerL
                    ? `${intel.rangeCalibration.calibratedFuelEconomyKmPerL} km/L`
                    : 'Awaiting HEV data'}
                </p>
                <span className="text-[11px] text-slate-500">
                  Rated: {intel?.rangeCalibration.ratedFuelEconomyKmPerL ?? 26.3} km/L
                  {intel?.rangeCalibration.fuelVariancePct !== null &&
                  intel?.rangeCalibration.fuelVariancePct !== undefined
                    ? ` (${intel.rangeCalibration.fuelVariancePct > 0 ? '+' : ''}${intel.rangeCalibration.fuelVariancePct}%)`
                    : ''}
                </span>
              </div>
            </div>
          </Card>
        </div>

        {/* Driving Patterns: Weekday vs Weekend & Peak Window */}
        <Card>
          <CardHeader
            title="Driving Patterns (Weekday vs. Weekend)"
            subtitle={`Peak driving window: ${intel?.drivingPatterns.peakWindow ?? '—'}`}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
              <span className="text-slate-400">Weekday Driving</span>
              <p className="mt-1 text-base font-bold text-white">
                {formatNumber(intel?.drivingPatterns.weekdayDistanceKm ?? 0, 1, 'km')}
              </p>
              <span className="text-[11px] text-slate-500">
                {intel?.drivingPatterns.weekdayTrips ?? 0} trips •{' '}
                {intel?.drivingPatterns.weekdayEvSharePct ?? 0}% EV
              </span>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
              <span className="text-slate-400">Weekend Driving</span>
              <p className="mt-1 text-base font-bold text-white">
                {formatNumber(intel?.drivingPatterns.weekendDistanceKm ?? 0, 1, 'km')}
              </p>
              <span className="text-[11px] text-slate-500">
                {intel?.drivingPatterns.weekendTrips ?? 0} trips •{' '}
                {intel?.drivingPatterns.weekendEvSharePct ?? 0}% EV
              </span>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
              <span className="text-slate-400">Most Active Window</span>
              <p className="mt-1 text-base font-bold text-cyan-300">
                {intel?.drivingPatterns.peakWindow ?? '—'}
              </p>
              <span className="text-[11px] text-slate-500">Based on trip start times</span>
            </div>
          </div>
        </Card>

        {/* Blade Battery Health & Range Trend */}
        <Card>
          <CardHeader
            title="Blade Battery Health & EV Range Trend"
            subtitle="Monthly real-world km per 1% SOC & estimated 100% EV range"
          />
          {(intel?.batteryHealthTrend ?? []).length === 0 ? (
            <p className="text-xs text-slate-500">
              Record EV trips with start/end SOC % to track long-term battery health trends.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              {intel!.batteryHealthTrend!.map((pt) => (
                <div
                  key={pt.month}
                  className="rounded-lg border border-slate-800 bg-[#080c14] p-3"
                >
                  <span className="font-mono text-slate-400">{pt.month}</span>
                  <p className="mt-1 text-base font-bold text-emerald-400">
                    {pt.estimatedFullEvRangeKm} km est. 100% EV
                  </p>
                  <span className="text-[11px] text-slate-500">
                    {pt.avgKmPer1PctSoc} km / 1% SOC ({pt.sampleTrips} EV trips)
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
