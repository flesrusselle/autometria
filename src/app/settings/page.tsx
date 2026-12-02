'use client';

import React, { useState } from 'react';
import { ShieldCheck, ShieldAlert, Save } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { useAutometria } from '@/lib/use-autometria';

export default function SettingsPage() {
  const { data, user, refresh } = useAutometria();
  const [homeRate, setHomeRate] = useState<string | null>(null);
  const [publicRate, setPublicRate] = useState<string | null>(null);
  const [lossFactor, setLossFactor] = useState<string | null>(null);
  const [staleHours, setStaleHours] = useState<string | null>(null);
  const [timezone, setTimezone] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const effectiveHomeRate =
    homeRate ??
    (data?.settings ? String(Number(data.settings.homeElectricityRate).toFixed(2)) : '11.50');
  const effectivePublicRate =
    publicRate ??
    (data?.settings ? String(Number(data.settings.publicElectricityRate).toFixed(2)) : '18.00');
  const effectiveLossFactor =
    lossFactor ??
    (data?.settings ? String(Number(data.settings.chargingLossFactor).toFixed(2)) : '1.10');
  const effectiveStaleHours =
    staleHours ?? (data?.settings ? String(data.settings.staleThresholdHours) : '24');
  const effectiveTimezone = timezone ?? data?.settings?.timezone ?? 'Asia/Manila';

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        timezone: effectiveTimezone,
        homeElectricityRate: Number(effectiveHomeRate),
        publicElectricityRate: Number(effectivePublicRate),
        chargingLossFactor: Number(effectiveLossFactor),
        staleThresholdHours: Number(effectiveStaleHours),
      }),
    });
    if (res.ok) {
      setMsg('Settings updated.');
      await refresh();
    }
    setBusy(false);
  }

  const v = data?.vehicle;

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Settings & Integration Health</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure electricity tariffs, display preferences, and review passive data provider policy.
          </p>
        </div>

        {msg && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
            {msg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader title="Tariffs & Display Preferences" subtitle="Defaults for Philippines (PHP)" />
            <form onSubmit={saveSettings} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Timezone</label>
                <input
                  type="text"
                  value={effectiveTimezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Home Electricity (₱/kWh)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={effectiveHomeRate}
                    onChange={(e) => setHomeRate(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Public Electricity (₱/kWh)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={effectivePublicRate}
                    onChange={(e) => setPublicRate(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Charging Loss Factor</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    max="1.5"
                    value={effectiveLossFactor}
                    onChange={(e) => setLossFactor(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Stale Telemetry Threshold (hrs)</label>
                  <input
                    type="number"
                    min="1"
                    value={effectiveStaleHours}
                    onChange={(e) => setStaleHours(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <Save className="h-4 w-4" />
                Save Preferences
              </button>
            </form>
          </Card>

          <Card>
            <CardHeader
              title="Data Source Health & Passive Policy"
              subtitle="Level 1 Passive Allowed • Level 3 Active Polling Prohibited"
            />
            <div className="space-y-3 text-xs">
              {(data?.dataSources ?? []).map((src) => (
                <div
                  key={src.id}
                  className="rounded-lg border border-slate-800 bg-[#080c14] p-3 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-200">{src.displayName}</span>
                    {src.isEnabled ? (
                      <Badge variant="emerald">
                        <ShieldCheck className="h-3 w-3" /> Level {src.integrationLevel} Active
                      </Badge>
                    ) : (
                      <Badge variant="rose">
                        <ShieldAlert className="h-3 w-3" /> Disabled by Policy
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">{src.statusReason}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Verified BYD Data Availability Matrix */}
        <Card>
          <CardHeader
            title="BYD Seal 5 Dynamic DM-i — Verified Data Availability Matrix"
            subtitle="Research verification under Section 4 Passive Data Collection Policy"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Available?</th>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 pr-3">Passive?</th>
                  <th className="py-2 pr-3">Confidence</th>
                  <th className="py-2">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(data?.bydAvailabilityMatrix ?? []).map((row) => (
                  <tr key={row.dataPoint} className="text-slate-300">
                    <td className="py-2.5 pr-3 font-medium text-white">{row.dataPoint}</td>
                    <td className="py-2.5 pr-3">{row.available}</td>
                    <td className="py-2.5 pr-3 text-slate-400">{row.source}</td>
                    <td className="py-2.5 pr-3">{row.passive}</td>
                    <td className="py-2.5 pr-3">{row.confidence}</td>
                    <td className="py-2.5 text-slate-400">{row.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
