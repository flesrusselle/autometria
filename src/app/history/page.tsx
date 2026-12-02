'use client';

import React, { useState } from 'react';
import { History, Upload, Plus } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { useAutometria } from '@/lib/use-autometria';
import { formatDateTime, formatNumber, toNumeric } from '@/lib/format';

export default function HistoryPage() {
  const { data, user, refresh } = useAutometria();
  const [odometerKm, setOdometerKm] = useState('');
  const [soc, setSoc] = useState('');
  const [fuelPct, setFuelPct] = useState('');
  const [evRange, setEvRange] = useState('');
  const [fuelRange, setFuelRange] = useState('');
  const [drivingMode, setDrivingMode] = useState('Auto');
  const [locationLabel, setLocationLabel] = useState('');
  const [importText, setImportText] = useState('');
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('csv');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const v = data?.vehicle;
  const tz = data?.settings?.timezone ?? 'Asia/Manila';
  const tf = data?.settings?.timeFormat ?? '12h';

  async function handleAddSnapshot(e: React.FormEvent) {
    e.preventDefault();
    if (!v) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/snapshots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicleId: v.id,
        odometerKm: odometerKm ? Number(odometerKm) : null,
        batterySocPercent: soc ? Number(soc) : null,
        fuelPercent: fuelPct ? Number(fuelPct) : null,
        evRangeKm: evRange ? Number(evRange) : null,
        fuelRangeKm: fuelRange ? Number(fuelRange) : null,
        drivingMode,
        locationLabel: locationLabel || null,
        source: 'manual',
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setMsg(
        json.warnings?.length
          ? `Snapshot saved with warning: ${json.warnings[0].message}`
          : 'Snapshot recorded.'
      );
      setOdometerKm('');
      await refresh();
    } else {
      setMsg(json.error || 'Failed to save snapshot.');
    }
    setBusy(false);
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    if (!v || !importText.trim()) return;
    setBusy(true);
    const res = await fetch('/api/import-export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicleId: v.id,
        format: importFormat,
        targetEntity: 'snapshots',
        content: importText,
      }),
    });
    const json = await res.json();
    setMsg(`Imported ${json.importedRows ?? 0} of ${json.totalRows ?? 0} snapshot row(s).`);
    setImportText('');
    await refresh();
    setBusy(false);
  }

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Vehicle History & Telemetry Snapshots</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Immutable passive telemetry log preserving original source, timestamp, and quality flags.
          </p>
        </div>

        {msg && (
          <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200">
            {msg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="space-y-5">
            <Card>
              <CardHeader
                title="Record Passive Snapshot"
                subtitle="Manual odometer & cluster reading"
                action={<History className="h-4 w-4 text-cyan-400" />}
              />
              <form onSubmit={handleAddSnapshot} className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Odometer (km)</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={odometerKm}
                    onChange={(e) => setOdometerKm(e.target.value)}
                    placeholder="12890"
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Battery SOC (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={soc}
                      onChange={(e) => setSoc(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">EV Range (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={evRange}
                      onChange={(e) => setEvRange(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Fuel Level (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={fuelPct}
                      onChange={(e) => setFuelPct(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Fuel Range (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={fuelRange}
                      onChange={(e) => setFuelRange(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Driving Mode</label>
                    <select
                      value={drivingMode}
                      onChange={(e) => setDrivingMode(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    >
                      <option value="EV">EV</option>
                      <option value="HEV">HEV</option>
                      <option value="Auto">Auto</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Location</label>
                    <input
                      type="text"
                      value={locationLabel}
                      onChange={(e) => setLocationLabel(e.target.value)}
                      placeholder="Makati"
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy || !v}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  <Plus className="h-4 w-4" />
                  Save Snapshot
                </button>
              </form>
            </Card>

            <Card>
              <CardHeader
                title="Passive CSV / JSON Import"
                subtitle="Bulk telemetry ingestion"
                action={<Upload className="h-4 w-4 text-emerald-400" />}
              />
              <form onSubmit={handleImport} className="space-y-3 text-xs">
                <select
                  value={importFormat}
                  onChange={(e) => setImportFormat(e.target.value as 'csv' | 'json')}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                >
                  <option value="csv">CSV (odometerKm,batterySocPercent,fuelPercent,timestamp)</option>
                  <option value="json">JSON Array</option>
                </select>
                <textarea
                  rows={4}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={
                    importFormat === 'csv'
                      ? 'odometerKm,batterySocPercent,fuelPercent,timestamp\n12900,80,60,2026-12-02T08:00:00Z'
                      : '[{"odometerKm":12900,"batterySocPercent":80,"fuelPercent":60}]'
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] p-2.5 font-mono text-[11px] text-white"
                />
                <button
                  type="submit"
                  disabled={busy || !v}
                  className="w-full rounded-lg border border-emerald-500/40 bg-emerald-500/15 py-2 font-semibold text-emerald-300 hover:bg-emerald-500/25"
                >
                  Import Snapshots
                </button>
              </form>
            </Card>
          </div>

          <Card className="lg:col-span-2">
            <CardHeader title="Telemetry Snapshot Timeline" subtitle="Ordered by original timestamp" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 pr-3">Odometer</th>
                    <th className="py-2 pr-3">SOC</th>
                    <th className="py-2 pr-3">Fuel</th>
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2">Quality</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(data?.recentSnapshots ?? []).map((s) => (
                    <tr key={String(s.id)} className="text-slate-300">
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        {formatDateTime(String(s.originalTimestamp), tz, tf)}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-white">
                        {s.odometerKm ? formatNumber(toNumeric(s.odometerKm as string), 0, 'km') : '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-emerald-400">
                        {s.batterySocPercent ? `${s.batterySocPercent}%` : '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-amber-300">
                        {s.fuelPercent ? `${s.fuelPercent}%` : '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-400">{String(s.source)}</td>
                      <td className="py-2.5">
                        <Badge variant={s.dataQuality === 'verified' ? 'emerald' : 'amber'}>
                          {String(s.dataQuality)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
