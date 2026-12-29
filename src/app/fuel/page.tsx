'use client';

import React, { useState } from 'react';
import { Fuel, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { useAutometria } from '@/lib/use-autometria';
import { formatCurrency, formatNumber, formatTripName, toNumeric } from '@/lib/format';

export default function FuelPage() {
  const { data, user, refresh } = useAutometria();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [amountPhp, setAmountPhp] = useState('1000');
  const [liters, setLiters] = useState('16.67');
  const [pricePerLiter, setPricePerLiter] = useState('60.00');
  const [station, setStation] = useState('Petron');
  const [odometerKm, setOdometerKm] = useState('');
  const [refillType, setRefillType] = useState<'full' | 'partial'>('partial');
  const [fuelBefore, setFuelBefore] = useState('');
  const [fuelAfter, setFuelAfter] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [editingFuelId, setEditingFuelId] = useState<string | null>(null);
  const [editAmountPhp, setEditAmountPhp] = useState('');

  async function saveFuelAmount(fuelId: string) {
    if (!editAmountPhp) return;
    setBusy(true);
    const res = await fetch(`/api/fuel/${fuelId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountPhp: Number(editAmountPhp) }),
    });
    if (res.ok) {
      setEditingFuelId(null);
      setEditAmountPhp('');
      setMsg('Refuel amount saved and ₱/L updated.');
      await refresh();
    }
    setBusy(false);
  }

  const v = data?.vehicle;
  const snap = data?.latestSnapshot;
  const tz = data?.settings?.timezone ?? 'Asia/Manila';
  const tf = data?.settings?.timeFormat ?? '12h';
  const cur = data?.settings?.currency ?? 'PHP';

  function startWorkflow() {
    if (snap?.odometerKm && !odometerKm) setOdometerKm(snap.odometerKm);
    if (snap?.fuelPercent && !fuelBefore) setFuelBefore(snap.fuelPercent);
    setStep(2);
  }

  async function completeRefueling(e: React.FormEvent) {
    e.preventDefault();
    if (!v) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/fuel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicleId: v.id,
        amountPhp: Number(amountPhp),
        liters: Number(liters),
        pricePerLiterPhp: Number(pricePerLiter),
        station,
        odometerKm: Number(odometerKm || snap?.odometerKm || 0),
        refillType,
        preSnapshotId: snap?.id ?? null,
        fuelLevelBeforePct: fuelBefore ? Number(fuelBefore) : null,
        fuelLevelAfterPct: fuelAfter ? Number(fuelAfter) : refillType === 'full' ? 100 : null,
        socAtRefuelPct: snap?.batterySocPercent ? Number(snap.batterySocPercent) : null,
      }),
    });
    if (res.ok) {
      setMsg('Refueling recorded, post-refuel snapshot saved, and Fuel Accounting Period created.');
      setStep(1);
      await refresh();
    }
    setBusy(false);
  }

  const attr = data?.latestFuelAttribution;

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Fuel Intelligence & Ledger</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            PHEV-aware fuel purchase attribution separating EV kilometers from gasoline consumption.
          </p>
        </div>

        {msg && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
            {msg}
          </div>
        )}

        {/* Latest Fuel Attribution */}
        {attr && (() => {
          const methodLabels: Record<string, { label: string; detail: string }> = {
            full_to_full: {
              label: 'Full-Tank Verified',
              detail: 'Measured from full-tank refuel & live tank/trip telemetry',
            },
            tank_delta_and_hev: {
              label: 'Tank Gauge + HEV Split',
              detail: 'Separates EV km from HEV km using tank % & odometer',
            },
            estimated: {
              label: 'Rated Economy Estimate',
              detail: 'Estimated from odometer & rated fuel economy',
            },
          };
          const methodInfo = methodLabels[attr.attributionMethod] ?? {
            label: attr.attributionMethod,
            detail: 'Fuel attribution calculation',
          };
          const confVariant =
            attr.confidence === 'high'
              ? 'emerald'
              : attr.confidence === 'medium'
                ? 'cyan'
                : 'amber';

          return (
          <Card className="border-amber-500/25">
            <CardHeader
              title="Active Fuel Purchase Attribution"
              subtitle={`${methodInfo.label} — ${methodInfo.detail}`}
              action={
                <div className="flex items-center gap-2">
                  <Badge variant={confVariant}>
                    {attr.confidence.toUpperCase()} CONFIDENCE
                  </Badge>
                  <Badge variant="amber">{attr.daysSinceRefueling}d ago</Badge>
                </div>
              }
            />
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
              <div>
                <span className="text-slate-400">Total Distance Since Purchase</span>
                <p className="mt-1 text-base font-bold text-white">
                  {formatNumber(attr.totalDistanceSincePurchaseKm, 1, 'km')}
                </p>
                <span className="text-[11px] text-slate-500">
                  EV: {formatNumber(attr.estimatedEvDistanceKm, 0)} km • HEV:{' '}
                  {formatNumber(attr.estimatedHevDistanceKm, 0)} km
                </span>
              </div>
              <div>
                <span className="text-slate-400">Est. Fuel Consumed</span>
                <p className="mt-1 text-base font-bold text-amber-300">
                  {formatNumber(attr.estimatedFuelConsumedL, 2, 'L')}
                </p>
              </div>
              <div>
                <span className="text-slate-400">Est. Remaining Fuel</span>
                <p className="mt-1 text-base font-bold text-emerald-400">
                  {formatNumber(attr.estimatedRemainingFuelL, 1, 'L')}
                </p>
              </div>
              <div>
                <span className="text-slate-400">Est. Remaining Value</span>
                <p className="mt-1 text-base font-bold text-white">
                  {formatCurrency(attr.estimatedRemainingValuePhp, cur)}
                </p>
              </div>
              <div>
                <span className="text-slate-400">Est. Remaining Range</span>
                <p className="mt-1 text-base font-bold text-cyan-300">
                  {formatNumber(attr.estimatedRemainingRangeKm, 0, 'km')}
                </p>
                {data?.intelligence?.fuelBurnForecast.estimatedDaysToRefuel !== null &&
                  data?.intelligence?.fuelBurnForecast.estimatedDaysToRefuel !== undefined && (
                    <span className="text-[11px] text-slate-500">
                      ~{data.intelligence.fuelBurnForecast.estimatedDaysToRefuel}d to refuel (
                      {data.intelligence.fuelBurnForecast.burnRateLPerDay} L/day)
                    </span>
                  )}
              </div>
            </div>
          </Card>
          );
        })()}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* 4-Step Start Refueling Workflow */}
          <Card>
            <CardHeader
              title="Start Refueling Workflow"
              subtitle={`Step ${step} of 3`}
              action={<Fuel className="h-4 w-4 text-amber-400" />}
            />

            {step === 1 && (
              <div className="space-y-4 text-xs">
                <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3 space-y-1.5">
                  <p className="font-semibold text-slate-200">Step 1: Pre-Refueling Snapshot</p>
                  <p className="text-slate-400">
                    Latest Odometer: {snap?.odometerKm ? `${snap.odometerKm} km` : 'Manual entry'}
                  </p>
                  <p className="text-slate-400">
                    Fuel Level: {snap?.fuelPercent ? `${snap.fuelPercent}%` : 'Manual entry'} • SOC:{' '}
                    {snap?.batterySocPercent ? `${snap.batterySocPercent}%` : '—'}
                  </p>
                </div>
                <button
                  onClick={startWorkflow}
                  disabled={!v}
                  className="w-full rounded-lg bg-amber-500 py-2 font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Capture Snapshot & Continue →
                </button>
              </div>
            )}

            {step >= 2 && (
              <form onSubmit={completeRefueling} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Amount Paid (₱)</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={amountPhp}
                      onChange={(e) => {
                        setAmountPhp(e.target.value);
                        const p = Number(pricePerLiter);
                        if (p > 0) setLiters((Number(e.target.value) / p).toFixed(2));
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Price / Liter (₱)</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={pricePerLiter}
                      onChange={(e) => {
                        setPricePerLiter(e.target.value);
                        const p = Number(e.target.value);
                        if (p > 0) setLiters((Number(amountPhp) / p).toFixed(2));
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Liters</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={liters}
                      onChange={(e) => setLiters(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Odometer (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={odometerKm}
                      onChange={(e) => setOdometerKm(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Station</label>
                    <input
                      type="text"
                      value={station}
                      onChange={(e) => setStation(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Refill Type</label>
                    <select
                      value={refillType}
                      onChange={(e) => setRefillType(e.target.value as 'full' | 'partial')}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    >
                      <option value="full">Full Tank</option>
                      <option value="partial">Partial Refill</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Fuel Before (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={fuelBefore}
                      onChange={(e) => setFuelBefore(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Fuel After (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={fuelAfter}
                      onChange={(e) => setFuelAfter(e.target.value)}
                      placeholder={refillType === 'full' ? '100' : 'Optional'}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="rounded-lg border border-slate-700 px-3 py-2 text-slate-300"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2 font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {busy ? 'Saving...' : 'Complete Refueling'}
                  </button>
                </div>
              </form>
            )}
          </Card>

          {/* Fuel Ledger */}
          <Card className="lg:col-span-2">
            <CardHeader title="Fuel Ledger" subtitle="Complete gasoline purchase history" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Refuel Name</th>
                    <th className="py-2 pr-3">Odometer</th>
                    <th className="py-2 pr-3">Before → After</th>
                    <th className="py-2 pr-3">Used Since Prev</th>
                    <th className="py-2 pr-3">Liters</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2">Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(data?.recentFuel ?? []).map((f, idx, arr) => {
                    const prevOlder = arr[idx + 1];
                    const odoCur = toNumeric(f.odometerKm as string);
                    const odoPrev = prevOlder ? toNumeric(prevOlder.odometerKm as string) : null;
                    const distDelta = odoPrev !== null && odoCur >= odoPrev ? odoCur - odoPrev : null;
                    const prevAfterPct =
                      prevOlder?.fuelLevelAfterPct !== null &&
                      prevOlder?.fuelLevelAfterPct !== undefined
                        ? toNumeric(prevOlder.fuelLevelAfterPct as string)
                        : null;
                    const curBeforePct =
                      f.fuelLevelBeforePct !== null && f.fuelLevelBeforePct !== undefined
                        ? toNumeric(f.fuelLevelBeforePct as string)
                        : null;
                    const pctUsed =
                      prevAfterPct !== null && curBeforePct !== null && prevAfterPct >= curBeforePct
                        ? prevAfterPct - curBeforePct
                        : null;
                    const isAuto = toNumeric(f.amountPhp as string) === 0;

                    return (
                      <tr key={String(f.id)} className="text-slate-300">
                        <td className="py-2.5 pr-3 whitespace-nowrap font-mono text-[11px] text-amber-300">
                          {formatTripName(String(f.transactionDate), tz, tf)}
                        </td>
                        <td className="py-2.5 pr-3">
                          {formatNumber(odoCur, 0, 'km')}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {String(f.fuelLevelBeforePct ?? '—')}% → {String(f.fuelLevelAfterPct ?? '—')}%
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap text-slate-400">
                          {pctUsed !== null ? (
                            <span className="text-amber-300 font-medium">
                              -{pctUsed.toFixed(0)}%
                            </span>
                          ) : (
                            '—'
                          )}
                          {distDelta !== null ? ` (${formatNumber(distDelta, 0, 'km')})` : ''}
                        </td>
                        <td className="py-2.5 pr-3 text-amber-300">
                          {formatNumber(toNumeric(f.liters as string), 2, 'L')}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-white">
                          {editingFuelId === String(f.id) ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.01"
                                value={editAmountPhp}
                                onChange={(e) => setEditAmountPhp(e.target.value)}
                                placeholder="₱"
                                className="w-20 rounded border border-slate-700 bg-[#080c14] px-1.5 py-1 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => saveFuelAmount(String(f.id))}
                                disabled={busy}
                                className="rounded bg-amber-500 px-2 py-1 text-[10px] font-semibold text-slate-950"
                              >
                                Save
                              </button>
                            </div>
                          ) : isAuto ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFuelId(String(f.id));
                                setEditAmountPhp('');
                              }}
                              className="text-amber-300 hover:underline text-[11px]"
                            >
                              + Add ₱
                            </button>
                          ) : (
                            formatCurrency(f.amountPhp as string, cur)
                          )}
                        </td>
                        <td className="py-2.5">
                          <Badge variant={f.refillType === 'full' ? 'amber' : 'neutral'}>
                            {isAuto ? `auto ${String(f.refillType)}` : String(f.refillType)}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                  {(data?.recentFuel ?? []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        No fuel purchases logged yet.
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
