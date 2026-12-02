'use client';

import React from 'react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader } from '@/components/ui/Card';
import { useAutometria } from '@/lib/use-autometria';
import { formatCurrency, formatNumber } from '@/lib/format';

export default function EfficiencyPage() {
  const { data, user } = useAutometria();
  const v = data?.vehicle;
  const k = data?.kpis;
  const cur = data?.settings?.currency ?? 'PHP';

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Hybrid & EV Efficiency Analytics</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Separate gasoline and electric efficiency metrics — never blended into a misleading km/L.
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
      </div>
    </AppShell>
  );
}
