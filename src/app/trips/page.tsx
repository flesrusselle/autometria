'use client';

import React, { useState } from 'react';
import { GitMerge, Sparkles, Plus } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { useAutometria } from '@/lib/use-autometria';
import { formatCurrency, formatDateTime, formatNumber, toNumeric } from '@/lib/format';

export default function TripsPage() {
  const { data, user, refresh } = useAutometria();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [startLocation, setStartLocation] = useState('');
  const [destination, setDestination] = useState('');
  const [distanceKm, setDistanceKm] = useState('');
  const [evDistanceKm, setEvDistanceKm] = useState('');
  const [hevDistanceKm, setHevDistanceKm] = useState('');
  const [durationMins, setDurationMins] = useState('35');
  const [drivingContext, setDrivingContext] = useState<'city' | 'highway' | 'mixed'>('mixed');

  const v = data?.vehicle;
  const tz = data?.settings?.timezone ?? 'Asia/Manila';
  const tf = data?.settings?.timeFormat ?? '12h';
  const cur = data?.settings?.currency ?? 'PHP';

  async function handleCreateTrip(e: React.FormEvent) {
    e.preventDefault();
    if (!v) return;
    setBusy(true);
    setStatusMsg(null);
    const end = new Date();
    const start = new Date(end.getTime() - Number(durationMins || 30) * 60_000);
    const dist = Number(distanceKm);
    const ev = evDistanceKm ? Number(evDistanceKm) : dist;
    const hev = hevDistanceKm ? Number(hevDistanceKm) : Math.max(0, dist - ev);

    const res = await fetch('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicleId: v.id,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        distanceKm: dist,
        evDistanceKm: ev,
        hevDistanceKm: hev,
        estimatedElectricityKwh: Number(((ev / 100) * 13.5).toFixed(3)),
        estimatedFuelLiters: Number((hev / 26.3).toFixed(3)),
        estimatedCostPhp: Number((((ev / 100) * 13.5) * 11.5 + (hev / 26.3) * 60).toFixed(2)),
        startLocation: startLocation || 'Origin',
        destination: destination || 'Destination',
        drivingContext,
        dataCompleteness: 'manual',
      }),
    });
    if (res.ok) {
      setDistanceKm('');
      setEvDistanceKm('');
      setHevDistanceKm('');
      setStartLocation('');
      setDestination('');
      setStatusMsg('Trip logged.');
      await refresh();
    }
    setBusy(false);
  }

  async function handleReconstruct() {
    if (!v) return;
    setBusy(true);
    setStatusMsg(null);
    const res = await fetch('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reconstruct', vehicleId: v.id }),
    });
    const json = await res.json();
    setStatusMsg(`Reconstructed ${json.reconstructedCount ?? 0} trip(s) from passive snapshots.`);
    await refresh();
    setBusy(false);
  }

  async function handleMerge() {
    if (!v || selectedIds.length !== 2) return;
    setBusy(true);
    const res = await fetch('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'merge', vehicleId: v.id, tripIds: selectedIds }),
    });
    if (res.ok) {
      setSelectedIds([]);
      setStatusMsg('Merged 2 trips into a combined journey.');
      await refresh();
    }
    setBusy(false);
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id]
    );
  }

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Trip Intelligence</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Automatic snapshot-to-trip reconstruction, manual entry, and EV/HEV breakdown.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleReconstruct}
              disabled={busy || !v}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Reconstruct from Snapshots
            </button>
            {selectedIds.length === 2 && (
              <button
                onClick={handleMerge}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300"
              >
                <GitMerge className="h-3.5 w-3.5" />
                Merge Selected (2)
              </button>
            )}
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200">
            {statusMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card>
            <CardHeader title="Log Manual Trip" subtitle="First-class passive entry" />
            <form onSubmit={handleCreateTrip} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Origin</label>
                  <input
                    type="text"
                    value={startLocation}
                    onChange={(e) => setStartLocation(e.target.value)}
                    placeholder="Makati"
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Destination</label>
                  <input
                    type="text"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="BGC"
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Total Distance (km)</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={distanceKm}
                    onChange={(e) => setDistanceKm(e.target.value)}
                    placeholder="22.5"
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Duration (mins)</label>
                  <input
                    type="number"
                    value={durationMins}
                    onChange={(e) => setDurationMins(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">EV Distance (km)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={evDistanceKm}
                    onChange={(e) => setEvDistanceKm(e.target.value)}
                    placeholder="Auto"
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">HEV Distance (km)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={hevDistanceKm}
                    onChange={(e) => setHevDistanceKm(e.target.value)}
                    placeholder="Auto"
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Driving Context</label>
                <select
                  value={drivingContext}
                  onChange={(e) =>
                    setDrivingContext(e.target.value as 'city' | 'highway' | 'mixed')
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                >
                  <option value="city">City</option>
                  <option value="highway">Highway</option>
                  <option value="mixed">Mixed</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busy || !v}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <Plus className="h-4 w-4" />
                Save Trip
              </button>
            </form>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader
              title="Recorded Trips"
              subtitle="Select any 2 trips to merge"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-2">Sel</th>
                    <th className="py-2 pr-3">Start</th>
                    <th className="py-2 pr-3">Route</th>
                    <th className="py-2 pr-3">Distance</th>
                    <th className="py-2 pr-3">EV / HEV</th>
                    <th className="py-2 pr-3">Cost</th>
                    <th className="py-2">Completeness</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(data?.recentTrips ?? []).map((t) => {
                    const id = String(t.id);
                    const checked = selectedIds.includes(id);
                    return (
                      <tr key={id} className="text-slate-300">
                        <td className="py-2.5 pr-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(id)}
                            className="rounded border-slate-600 bg-slate-900"
                          />
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {formatDateTime(String(t.startTime), tz, tf)}
                        </td>
                        <td className="py-2.5 pr-3">
                          {(t.startLocation as string) || 'Origin'} →{' '}
                          {(t.destination as string) || 'Dest'}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-white">
                          {formatNumber(toNumeric(t.distanceKm as string), 1, 'km')}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="text-emerald-400">
                            {formatNumber(toNumeric(t.evDistanceKm as string), 1)}
                          </span>{' '}
                          /{' '}
                          <span className="text-amber-400">
                            {formatNumber(toNumeric(t.hevDistanceKm as string), 1)}
                          </span>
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
