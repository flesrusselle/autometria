'use client';

import React, { useState } from 'react';
import { GitMerge, Sparkles, Plus, X, Pencil } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { useAutometria } from '@/lib/use-autometria';
import {
  formatCurrency,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatTripName,
  toNumeric,
} from '@/lib/format';
import { classifyTripPowertrainMode } from '@/lib/analytics/intelligence';

export default function TripsPage() {
  const { data, user, refresh } = useAutometria();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeTrip, setActiveTrip] = useState<Record<string, unknown> | null>(null);
  const [editingActive, setEditingActive] = useState(false);
  const [editStartOdo, setEditStartOdo] = useState('');
  const [editEndOdo, setEditEndOdo] = useState('');
  const [editDist, setEditDist] = useState('');
  const [editEvDist, setEditEvDist] = useState('');
  const [editHevDist, setEditHevDist] = useState('');
  const [editFuelL, setEditFuelL] = useState('');
  const [editOrigin, setEditOrigin] = useState('');
  const [editDest, setEditDest] = useState('');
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

  function openTripDetail(t: Record<string, unknown>) {
    setActiveTrip(t);
    setEditingActive(false);
    setEditStartOdo(t.startOdometerKm ? String(t.startOdometerKm) : '');
    setEditEndOdo(t.endOdometerKm ? String(t.endOdometerKm) : '');
    setEditDist(t.distanceKm ? String(t.distanceKm) : '');
    setEditEvDist(t.evDistanceKm ? String(t.evDistanceKm) : '');
    setEditHevDist(t.hevDistanceKm ? String(t.hevDistanceKm) : '');
    setEditFuelL(t.estimatedFuelLiters ? String(t.estimatedFuelLiters) : '');
    setEditOrigin((t.startLocation as string) ?? '');
    setEditDest((t.destination as string) ?? '');
  }

  async function handleSaveTripEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTrip) return;
    setBusy(true);
    const startOdo = editStartOdo ? Number(editStartOdo) : null;
    const endOdo = editEndOdo ? Number(editEndOdo) : null;
    const dist =
      editDist
        ? Number(editDist)
        : startOdo !== null && endOdo !== null && endOdo >= startOdo
          ? Number((endOdo - startOdo).toFixed(2))
          : 0;
    const ev = editEvDist ? Number(editEvDist) : null;
    const hev = editHevDist ? Number(editHevDist) : null;
    const fuel = editFuelL ? Number(editFuelL) : hev ? Number((hev / 26.3).toFixed(3)) : null;
    const kwh = ev ? Number(((ev / 100) * 13.5).toFixed(3)) : null;
    const estCost = Number((((kwh ?? 0) * 11.5) + ((fuel ?? 0) * 60)).toFixed(2));

    const res = await fetch(`/api/trips/${String(activeTrip.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        startOdometerKm: startOdo,
        endOdometerKm: endOdo,
        distanceKm: dist,
        evDistanceKm: ev,
        hevDistanceKm: hev,
        estimatedFuelLiters: fuel,
        estimatedElectricityKwh: kwh,
        estimatedCostPhp: estCost > 0 ? estCost : null,
        startLocation: editOrigin || null,
        destination: editDest || null,
        dataCompleteness: startOdo !== null && endOdo !== null ? 'complete' : 'partial',
      }),
    });
    if (res.ok) {
      const json = await res.json();
      setActiveTrip(json.trip);
      setEditingActive(false);
      setStatusMsg('Trip details updated.');
      await refresh();
    }
    setBusy(false);
  }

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
              Click any trip for full summary, odometer from/to, duration, efficiency, and km/L.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={async () => {
                if (!v) return;
                setBusy(true);
                const res = await fetch('/api/trips', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'backfill_gaps', vehicleId: v.id }),
                });
                const j = await res.json();
                setStatusMsg(`Backfilled ${j.updatedCount ?? 0} trip(s) from adjacent odometer readings.`);
                await refresh();
                setBusy(false);
              }}
              disabled={busy || !v}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
            >
              Fill Odo Gaps
            </button>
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

        {(data?.intelligence?.mergeablePairs ?? []).length > 0 && v && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs">
            <span className="text-amber-200">
              <strong>Short-Stop Detected:</strong> Two consecutive trips are only{' '}
              {data!.intelligence!.mergeablePairs![0].gapMinutes} min apart (combined{' '}
              {data!.intelligence!.mergeablePairs![0].combinedDistanceKm} km).
            </span>
            <button
              disabled={busy}
              onClick={async () => {
                const pair = data!.intelligence!.mergeablePairs![0];
                setBusy(true);
                const res = await fetch('/api/trips/merge', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    firstTripId: pair.firstTripId,
                    secondTripId: pair.secondTripId,
                  }),
                });
                if (res.ok) {
                  setStatusMsg('Merged short-stop legs into one continuous trip.');
                  await refresh();
                }
                setBusy(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-400"
            >
              <GitMerge className="h-3.5 w-3.5" />
              Merge Short-Stop Legs
            </button>
          </div>
        )}

        {/* Selected Trip Detail Panel */}
        {activeTrip && (
          <Card className="border-cyan-500/30">
            <CardHeader
              title={`Trip ${formatTripName(String(activeTrip.startTime), tz, tf)}`}
              subtitle={`${(activeTrip.startLocation as string) || 'Origin'} → ${(activeTrip.destination as string) || 'Destination'} • ${formatDuration(Number(activeTrip.durationMinutes ?? 0))}`}
              action={
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setEditingActive((p) => !p)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <Pencil className="h-3 w-3" /> {editingActive ? 'Cancel' : 'Edit'}
                  </button>
                  <button
                    onClick={() => setActiveTrip(null)}
                    className="rounded-md p-1 text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              }
            />

            {editingActive ? (
              <form onSubmit={handleSaveTripEdit} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Odo From (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editStartOdo}
                      onChange={(e) => setEditStartOdo(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Odo To (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editEndOdo}
                      onChange={(e) => setEditEndOdo(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Distance (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editDist}
                      onChange={(e) => setEditDist(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Fuel Used (L)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editFuelL}
                      onChange={(e) => setEditFuelL(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-1.5 text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">EV Distance (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editEvDist}
                      onChange={(e) => setEditEvDist(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">HEV Distance (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editHevDist}
                      onChange={(e) => setEditHevDist(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Origin</label>
                    <input
                      type="text"
                      value={editOrigin}
                      onChange={(e) => setEditOrigin(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Destination</label>
                    <input
                      type="text"
                      value={editDest}
                      onChange={(e) => setEditDest(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-1.5 text-white"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-cyan-500 px-4 py-1.5 font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  {busy ? 'Saving...' : 'Save Trip Details'}
                </button>
              </form>
            ) : (
              (() => {
                const dist = toNumeric(activeTrip.distanceKm as string);
                const mins = Number(activeTrip.durationMinutes ?? 0);
                const fuelL = toNumeric(activeTrip.estimatedFuelLiters as string);
                const kwh = toNumeric(activeTrip.estimatedElectricityKwh as string);
                const evDist = toNumeric(activeTrip.evDistanceKm as string);
                const hevDist = toNumeric(activeTrip.hevDistanceKm as string);
                const avgSpeed = mins > 0 && dist > 0 ? (dist / (mins / 60)).toFixed(1) : null;
                const denomDist = hevDist > 0 ? hevDist : dist;
                const kmPerL = fuelL > 0 && denomDist > 0 ? (denomDist / fuelL).toFixed(2) : null;
                const lPerKm = fuelL > 0 && denomDist > 0 ? (fuelL / denomDist).toFixed(3) : null;
                const lPer100Km = fuelL > 0 && denomDist > 0 ? ((fuelL / denomDist) * 100).toFixed(1) : null;
                const kwhPer100 = kwh > 0 && evDist > 0 ? ((kwh / evDist) * 100).toFixed(2) : null;

                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 text-xs">
                    <div>
                      <span className="text-slate-400">Distance</span>
                      <p className="mt-1 text-sm font-bold text-white">
                        {formatNumber(dist, 1, 'km')}
                      </p>
                      <span className="text-[11px] text-slate-500">
                        EV {formatNumber(evDist, 1)} • HEV {formatNumber(hevDist, 1)} km
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Odometer From → To</span>
                      <p className="mt-1 text-sm font-semibold text-slate-200">
                        {activeTrip.startOdometerKm
                          ? (() => {
                              const v = toNumeric(activeTrip.startOdometerKm as string);
                              return formatNumber(v, Number.isInteger(v) ? 0 : 1);
                            })()
                          : '—'}{' '}
                        →{' '}
                        {activeTrip.endOdometerKm
                          ? (() => {
                              const v = toNumeric(activeTrip.endOdometerKm as string);
                              return formatNumber(v, Number.isInteger(v) ? 0 : 1);
                            })()
                          : '—'}
                      </p>
                      <span className="text-[11px] text-slate-500">km</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Time & Duration</span>
                      <p className="mt-1 text-sm font-semibold text-slate-200">
                        {formatDuration(mins)}
                      </p>
                      <span className="text-[11px] text-slate-500">
                        {formatDateTime(String(activeTrip.startTime), tz, tf)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Fuel Rate (L/km & km/L)</span>
                      <p className="mt-1 text-sm font-bold text-amber-300">
                        {lPerKm ? `${lPerKm} L/km` : '—'}
                      </p>
                      <span className="text-[11px] text-slate-500">
                        {kmPerL ? `${kmPerL} km/L • ${lPer100Km} L/100km` : 'Pure EV / N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">EV Efficiency & Speed</span>
                      <p className="mt-1 text-sm font-bold text-emerald-400">
                        {kwhPer100 ? `${kwhPer100} kWh/100km` : '—'}
                      </p>
                      <span className="text-[11px] text-slate-500">
                        {avgSpeed ? `Avg ${avgSpeed} km/h` : 'Speed N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Trip Cost</span>
                      <p className="mt-1 text-sm font-bold text-cyan-300">
                        {formatCurrency(activeTrip.estimatedCostPhp as string, cur)}
                      </p>
                      <span className="text-[11px] text-slate-500">
                        {activeTrip.costPerKmPhp
                          ? `${formatCurrency(activeTrip.costPerKmPhp as string, cur)}/km`
                          : 'Cost/km N/A'}
                      </span>
                    </div>
                  </div>
                );
              })()
            )}
          </Card>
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
              subtitle="Click a row to inspect details • Select 2 to merge"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-2">Sel</th>
                    <th className="py-2 pr-3">Trip Name</th>
                    <th className="py-2 pr-3">Route</th>
                    <th className="py-2 pr-3">Duration</th>
                    <th className="py-2 pr-3">Distance</th>
                    <th className="py-2 pr-3">Mode</th>
                    <th className="py-2 pr-3">Cost</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2">Quality</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(data?.recentTrips ?? []).map((t) => {
                    const id = String(t.id);
                    const checked = selectedIds.includes(id);
                    const isSelected = activeTrip?.id === id;
                    const scoreObj = data?.intelligence?.tripScores?.[id];
                    return (
                      <tr
                        key={id}
                        onClick={() => openTripDetail(t)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-cyan-500/10 text-white'
                            : 'text-slate-300 hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 pr-2" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(id)}
                            className="rounded border-slate-600 bg-slate-900"
                          />
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap font-mono text-[11px] text-cyan-300">
                          {formatTripName(String(t.startTime), tz, tf)}
                        </td>
                        <td className="py-2.5 pr-3">
                          {(t.startLocation as string) || 'Origin'} →{' '}
                          {(t.destination as string) || 'Dest'}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap text-slate-400">
                          {formatDuration(Number(t.durationMinutes ?? 0))}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-white">
                          {formatNumber(toNumeric(t.distanceKm as string), 1, 'km')}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {(() => {
                            const m = classifyTripPowertrainMode({
                              distanceKm: toNumeric(t.distanceKm as string),
                              evDistanceKm: t.evDistanceKm !== null ? toNumeric(t.evDistanceKm as string) : null,
                              hevDistanceKm: t.hevDistanceKm !== null ? toNumeric(t.hevDistanceKm as string) : null,
                              startSocPercent: t.startSocPercent !== null ? toNumeric(t.startSocPercent as string) : null,
                              endSocPercent: t.endSocPercent !== null ? toNumeric(t.endSocPercent as string) : null,
                            });
                            const variant =
                              m.mode === 'Pure EV'
                                ? 'emerald'
                                : m.mode === 'Pure HEV'
                                  ? 'amber'
                                  : m.mode === 'EV + HEV Mix'
                                    ? 'cyan'
                                    : 'neutral';
                            return <Badge variant={variant}>{m.mode}</Badge>;
                          })()}
                        </td>
                        <td className="py-2.5 pr-3">
                          {formatCurrency(t.estimatedCostPhp as string, cur)}
                        </td>
                        <td className="py-2.5 pr-3">
                          {scoreObj && scoreObj.score !== null ? (
                            <Badge variant={scoreObj.isAnomaly ? 'rose' : scoreObj.score >= 80 ? 'emerald' : 'neutral'}>
                              {scoreObj.score}/100{scoreObj.isAnomaly ? ' !' : ''}
                            </Badge>
                          ) : (
                            '—'
                          )}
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
