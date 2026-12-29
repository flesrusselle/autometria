'use client';

import React, { useState } from 'react';
import { Wrench, Bell, Check, Pencil, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { useAutometria } from '@/lib/use-autometria';
import { formatCurrency, formatDateOnly } from '@/lib/format';

export default function MaintenancePage() {
  const { data, user, refresh } = useAutometria();
  const [title, setTitle] = useState('');
  const [serviceDate, setServiceDate] = useState('');
  const [serviceType, setServiceType] = useState('pms');
  const [costPhp, setCostPhp] = useState('0');
  const [odometerKm, setOdometerKm] = useState('');
  const [provider, setProvider] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editType, setEditType] = useState('pms');
  const [editCost, setEditCost] = useState('0');
  const [editOdo, setEditOdo] = useState('');
  const [editProvider, setEditProvider] = useState('');
  const [remTitle, setRemTitle] = useState('');
  const [remDueOdo, setRemDueOdo] = useState('');
  const [busy, setBusy] = useState(false);

  const v = data?.vehicle;
  const tz = data?.settings?.timezone ?? 'Asia/Manila';
  const cur = data?.settings?.currency ?? 'PHP';

  async function addRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!v) return;
    setBusy(true);
    await fetch('/api/maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'record',
        vehicleId: v.id,
        ...(serviceDate ? { serviceDate } : {}),
        title,
        serviceType,
        costPhp: Number(costPhp || 0),
        odometerKm: odometerKm ? Number(odometerKm) : null,
        provider: provider || null,
      }),
    });
    setTitle('');
    setServiceDate('');
    setCostPhp('0');
    setOdometerKm('');
    setProvider('');
    await refresh();
    setBusy(false);
  }

  function startEditRecord(m: Record<string, unknown>) {
    setEditingId(String(m.id));
    setEditTitle(String(m.title ?? ''));
    const iso = m.serviceDate ? new Date(String(m.serviceDate)).toISOString().slice(0, 10) : '';
    setEditDate(iso);
    setEditType(String(m.serviceType ?? 'pms'));
    setEditCost(String(m.costPhp ?? '0'));
    setEditOdo(m.odometerKm ? String(m.odometerKm) : '');
    setEditProvider((m.provider as string) ?? '');
  }

  async function saveEditRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!v || !editingId) return;
    setBusy(true);
    await fetch('/api/maintenance', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: editingId,
        vehicleId: v.id,
        ...(editDate ? { serviceDate: editDate } : {}),
        title: editTitle,
        serviceType: editType,
        costPhp: Number(editCost || 0),
        odometerKm: editOdo ? Number(editOdo) : null,
        provider: editProvider || null,
      }),
    });
    setEditingId(null);
    await refresh();
    setBusy(false);
  }

  async function addReminder(e: React.FormEvent) {
    e.preventDefault();
    if (!v) return;
    setBusy(true);
    await fetch('/api/maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'reminder',
        vehicleId: v.id,
        title: remTitle,
        category: 'maintenance',
        reminderType: 'odometer',
        dueOdometerKm: remDueOdo ? Number(remDueOdo) : null,
      }),
    });
    setRemTitle('');
    setRemDueOdo('');
    await refresh();
    setBusy(false);
  }

  async function completeReminder(reminderId: string) {
    if (!v) return;
    await fetch('/api/maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'complete_reminder', vehicleId: v.id, reminderId }),
    });
    await refresh();
  }

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Maintenance, TPMS & Reminders</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Predictive service countdowns from your driving pace, 4-wheel TPMS monitor, and service history.
          </p>
        </div>

        {/* TPMS & Predictive Maintenance Forecasts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className={data?.intelligence?.tpmsAnalysis.hasAlert ? 'border-rose-500/40' : ''}>
            <CardHeader
              title="TPMS Tire Pressure Monitor"
              subtitle={data?.intelligence?.tpmsAnalysis.summary ?? 'No TPMS readings yet'}
              action={
                data?.intelligence?.tpmsAnalysis.hasAlert ? (
                  <Badge variant="rose">Add Air / Check Tires</Badge>
                ) : (
                  <Badge variant="emerald">Normal</Badge>
                )
              }
            />
            {data?.intelligence?.tpmsAnalysis.pressures ? (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-3 text-xs">
                  {Object.entries(data.intelligence.tpmsAnalysis.pressures).map(([wheel, psi]) => (
                    <div
                      key={wheel}
                      className="rounded-lg border border-slate-800 bg-[#080c14] p-3 text-center"
                    >
                      <span className="uppercase text-slate-400">{wheel}</span>
                      <p
                        className={`mt-1 text-base font-bold ${
                          psi < 33
                            ? 'text-rose-400'
                            : psi > 40
                              ? 'text-amber-300'
                              : psi < 35
                                ? 'text-amber-200'
                                : 'text-emerald-400'
                        }`}
                      >
                        {psi} PSI
                      </p>
                    </div>
                  ))}
                </div>
                {data.intelligence.tpmsAnalysis.insight && (
                  <p className="text-xs text-slate-300">
                    {data.intelligence.tpmsAnalysis.insight}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                TPMS pressures populate automatically from your CarPlay BYD sync or manual snapshots.
              </p>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Predictive Maintenance Countdowns"
              subtitle="Estimated from your rolling km/day pace"
            />
            <div className="space-y-2 text-xs">
              {(data?.intelligence?.maintenanceForecasts ?? []).map((mf) => (
                <div
                  key={mf.reminderId}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080c14] px-3 py-2"
                >
                  <span className="font-medium text-slate-200">{mf.title}</span>
                  <span className="text-cyan-300 font-semibold">
                    {mf.daysRemaining !== null ? `~${mf.daysRemaining} days left` : `At ${mf.dueOdometerKm.toLocaleString()} km`}
                  </span>
                </div>
              ))}
              {(data?.intelligence?.maintenanceForecasts ?? []).length === 0 && (
                <p className="text-slate-500">Add an odometer-based reminder below to see forecasts.</p>
              )}
            </div>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader
              title="Log Service Record"
              subtitle="Automatically links to expenses"
              action={<Wrench className="h-4 w-4 text-cyan-400" />}
            />
            <form onSubmit={addRecord} className="space-y-3 text-xs mb-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="15,000 km PMS or Windshield Tint"
                  className="rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white sm:col-span-2"
                />
                <select
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                >
                  <option value="pms">PMS</option>
                  <option value="oil_change">Oil / Fluid</option>
                  <option value="tire_rotation">Tire Rotation</option>
                  <option value="brake_inspection">Brake Inspection</option>
                  <option value="general_repair">General Repair / Accessory</option>
                </select>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input
                  type="date"
                  value={serviceDate}
                  onChange={(e) => setServiceDate(e.target.value)}
                  title="Service Date (optional, defaults to today)"
                  className="rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
                <input
                  type="number"
                  step="0.01"
                  value={costPhp}
                  onChange={(e) => setCostPhp(e.target.value)}
                  placeholder="Cost (₱)"
                  className="rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
                <input
                  type="number"
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                  placeholder="Odometer"
                  className="rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
                <input
                  type="text"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  placeholder="Service Center"
                  className="rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !v}
                className="w-full rounded-lg bg-cyan-500 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Save Service Record
              </button>
            </form>

            <div className="space-y-2">
              {(data?.maintenance ?? []).map((m) => {
                const id = String(m.id);
                if (editingId === id) {
                  return (
                    <form
                      key={id}
                      onSubmit={saveEditRecord}
                      className="rounded-lg border border-cyan-500/40 bg-[#080c14] p-3 text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-cyan-300">Edit Service Record</span>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="text-slate-400 hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="rounded-lg border border-slate-700 bg-[#0b101b] px-2.5 py-1.5 text-white"
                        />
                        <input
                          type="date"
                          required
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="rounded-lg border border-slate-700 bg-[#0b101b] px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="number"
                          step="0.01"
                          value={editCost}
                          onChange={(e) => setEditCost(e.target.value)}
                          placeholder="Cost (₱)"
                          className="rounded-lg border border-slate-700 bg-[#0b101b] px-2.5 py-1.5 text-white"
                        />
                        <input
                          type="number"
                          value={editOdo}
                          onChange={(e) => setEditOdo(e.target.value)}
                          placeholder="Odometer"
                          className="rounded-lg border border-slate-700 bg-[#0b101b] px-2.5 py-1.5 text-white"
                        />
                        <input
                          type="text"
                          value={editProvider}
                          onChange={(e) => setEditProvider(e.target.value)}
                          placeholder="Provider"
                          className="rounded-lg border border-slate-700 bg-[#0b101b] px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-md bg-cyan-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-cyan-400"
                      >
                        {busy ? 'Saving...' : 'Save Changes'}
                      </button>
                    </form>
                  );
                }

                return (
                  <div
                    key={id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#080c14] p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-200 truncate">{String(m.title)}</p>
                      <p className="text-slate-400 truncate">
                        {formatDateOnly(String(m.serviceDate), tz)} • {(m.provider as string) || '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-white">
                        {formatCurrency(m.costPhp as string, cur)}
                      </span>
                      <button
                        type="button"
                        onClick={() => startEditRecord(m)}
                        title="Edit service record"
                        className="rounded-md border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-300"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Reminders"
              subtitle="Odometer & date-based alerts"
              action={<Bell className="h-4 w-4 text-amber-400" />}
            />
            <form onSubmit={addReminder} className="space-y-3 text-xs mb-5">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="Tire Rotation (20,000 km)"
                  className="rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
                <input
                  type="number"
                  value={remDueOdo}
                  onChange={(e) => setRemDueOdo(e.target.value)}
                  placeholder="Due Odometer (km)"
                  className="rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !v}
                className="w-full rounded-lg border border-amber-500/40 bg-amber-500/15 py-2 font-semibold text-amber-300 hover:bg-amber-500/25"
              >
                Add Reminder
              </button>
            </form>

            <div className="space-y-2">
              {(data?.reminders ?? []).map((r) => (
                <div
                  key={String(r.id)}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080c14] p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-200">{String(r.title)}</p>
                    <p className="text-slate-400">
                      {r.dueOdometerKm ? `Due at ${r.dueOdometerKm} km` : ''}{' '}
                      {r.dueDate ? `• ${formatDateOnly(String(r.dueDate), tz)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={r.status === 'completed' ? 'emerald' : 'amber'}>
                      {String(r.status)}
                    </Badge>
                    {r.status !== 'completed' && (
                      <button
                        onClick={() => completeReminder(String(r.id))}
                        title="Mark completed"
                        className="rounded p-1 text-emerald-400 hover:bg-slate-800"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
