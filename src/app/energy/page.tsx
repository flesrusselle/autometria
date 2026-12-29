'use client';

import React, { useState } from 'react';
import { Zap } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { EnergyCharts } from '@/components/EnergyCharts';
import { useAutometria } from '@/lib/use-autometria';
import { formatCurrency, formatNumber, formatTripName, toNumeric } from '@/lib/format';

export default function EnergyPage() {
  const { data, user, refresh } = useAutometria();
  const [chargingSource, setChargingSource] = useState<'home' | 'public' | 'other'>('home');
  const [kwhConsumed, setKwhConsumed] = useState('5.5');
  const [totalCostPhp, setTotalCostPhp] = useState('');
  const [initialSoc, setInitialSoc] = useState('25');
  const [finalSoc, setFinalSoc] = useState('100');
  const [location, setLocation] = useState('Home Garage 3.3kW');
  const [busy, setBusy] = useState(false);

  const v = data?.vehicle;
  const tz = data?.settings?.timezone ?? 'Asia/Manila';
  const tf = data?.settings?.timeFormat ?? '12h';
  const cur = data?.settings?.currency ?? 'PHP';

  async function handleAddCharge(e: React.FormEvent) {
    e.preventDefault();
    if (!v) return;
    setBusy(true);
    const res = await fetch('/api/charging', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicleId: v.id,
        chargingSource,
        kwhConsumed: Number(kwhConsumed),
        ...(totalCostPhp ? { totalCostPhp: Number(totalCostPhp) } : {}),
        initialSocPercent: initialSoc ? Number(initialSoc) : null,
        finalSocPercent: finalSoc ? Number(finalSoc) : null,
        location,
        isMeasuredWallKwh: true,
      }),
    });
    if (res.ok) {
      await refresh();
    }
    setBusy(false);
  }

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Energy & Charging Intelligence</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Track wall-charger electricity (₱{data?.settings?.homeElectricityRate ?? '11.50'}/kWh home default)
            separately from estimated battery energy added.
          </p>
        </div>

        <EnergyCharts
          sessions={data?.recentCharging ?? []}
          timezone={tz}
          currency={cur}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card>
            <CardHeader
              title="Log Charging Session"
              subtitle="Accounts for charging losses"
              action={<Zap className="h-4 w-4 text-emerald-400" />}
            />
            <form onSubmit={handleAddCharge} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Charging Source</label>
                <select
                  value={chargingSource}
                  onChange={(e) =>
                    setChargingSource(e.target.value as 'home' | 'public' | 'other')
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                >
                  <option value="home">Home (₱{data?.settings?.homeElectricityRate ?? '11.50'}/kWh)</option>
                  <option value="public">Public (₱{data?.settings?.publicElectricityRate ?? '18.00'}/kWh)</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Wall Charger Energy (kWh)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={kwhConsumed}
                    onChange={(e) => setKwhConsumed(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Total Cost (₱, optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Auto from rate"
                    value={totalCostPhp}
                    onChange={(e) => setTotalCostPhp(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Initial SOC (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={initialSoc}
                    onChange={(e) => setInitialSoc(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Final SOC (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={finalSoc}
                    onChange={(e) => setFinalSoc(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Location</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !v}
                className="w-full rounded-lg bg-emerald-500 py-2 font-semibold text-slate-950 hover:bg-emerald-400"
              >
                {busy ? 'Saving...' : 'Save Charging Session'}
              </button>
            </form>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader title="Charging Sessions" subtitle="Measured grid kWh vs battery delta" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Session Name</th>
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2 pr-3">SOC</th>
                    <th className="py-2 pr-3">Wall kWh</th>
                    <th className="py-2 pr-3">Est. Battery</th>
                    <th className="py-2">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(data?.recentCharging ?? []).map((c) => {
                    const isAuto = c.isMeasuredWallKwh === false;
                    return (
                      <tr key={String(c.id)} className="text-slate-300">
                        <td className="py-2.5 pr-3 whitespace-nowrap font-mono text-[11px] text-emerald-300">
                          {formatTripName(String(c.sessionDate), tz, tf)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge variant={c.chargingSource === 'home' ? 'emerald' : 'cyan'}>
                            {isAuto ? `auto ${String(c.chargingSource)}` : String(c.chargingSource)}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3">
                          {String(c.initialSocPercent ?? '—')}% → {String(c.finalSocPercent ?? '—')}%
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-white">
                          {formatNumber(toNumeric(c.kwhConsumed as string), 2, 'kWh')}
                        </td>
                        <td className="py-2.5 pr-3 text-emerald-400">
                          {c.estimatedBatteryAddedKwh
                            ? formatNumber(toNumeric(c.estimatedBatteryAddedKwh as string), 2, 'kWh')
                            : '—'}
                        </td>
                        <td className="py-2.5 font-medium text-white">
                          {formatCurrency(c.totalCostPhp as string, cur)}
                        </td>
                      </tr>
                    );
                  })}
                  {(data?.recentCharging ?? []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-500">
                        No charging sessions recorded yet.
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
