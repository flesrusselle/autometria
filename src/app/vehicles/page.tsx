'use client';

import React, { useEffect, useState } from 'react';
import { Car, Plus, CheckCircle2, Pencil, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { VEHICLE_PRESETS } from '@/lib/vehicles/presets';

interface VehicleRow {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  variant: string;
  modelYear: number;
  market: string;
  vehicleType: string;
  powertrain: string;
  plateNumber: string | null;
  vinLast4: string | null;
  isDefault: boolean;
  specs: {
    batteryCapacityKwh: string | null;
    usableBatteryKwh: string | null;
    fuelTankCapacityLiters: string | null;
    maxAcChargeKw: string | null;
    ratedEvRangeKm: string | null;
    ratedCombinedRangeKm: string | null;
    ratedFuelEconomyKmPerL: string | null;
    ratedEvEfficiencyKwhPer100Km: string | null;
    specNotes: string | null;
  } | null;
}

export default function VehiclesPage() {
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [presetKey, setPresetKey] = useState(VEHICLE_PRESETS[0].key);
  const [customName, setCustomName] = useState('');
  const [plate, setPlate] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPlate, setEditPlate] = useState('');
  const [editVin4, setEditVin4] = useState('');
  const [editTankL, setEditTankL] = useState('');
  const [editBatteryKwh, setEditBatteryKwh] = useState('');
  const [editEvRange, setEditEvRange] = useState('');
  const [editFuelEcon, setEditFuelEcon] = useState('');
  const [editNotes, setEditNotes] = useState('');

  async function load() {
    const res = await fetch('/api/vehicles');
    if (res.ok) {
      const json = await res.json();
      setVehicles(json.vehicles ?? []);
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/vehicles')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json) setVehicles(json.vehicles ?? []);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const res = await fetch('/api/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        presetKey,
        name: customName || undefined,
        plateNumber: plate || undefined,
        isDefault: vehicles.length === 0,
      }),
    });
    if (res.ok) {
      setCustomName('');
      setPlate('');
      setMsg('Vehicle added with verified specifications.');
      await load();
    }
    setSaving(false);
  }

  async function setDefaultVehicle(id: string) {
    await fetch(`/api/vehicles/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isDefault: true }),
    });
    await load();
  }

  function startEdit(v: VehicleRow) {
    setEditingId(v.id);
    setEditName(v.name);
    setEditPlate(v.plateNumber ?? '');
    setEditVin4(v.vinLast4 ?? '');
    setEditTankL(v.specs?.fuelTankCapacityLiters ?? '');
    setEditBatteryKwh(v.specs?.batteryCapacityKwh ?? '');
    setEditEvRange(v.specs?.ratedEvRangeKm ?? '');
    setEditFuelEcon(v.specs?.ratedFuelEconomyKmPerL ?? '');
    setEditNotes(v.specs?.specNotes ?? '');
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId) return;
    setSaving(true);
    setMsg(null);
    const res = await fetch(`/api/vehicles/${editingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: editName.trim(),
        plateNumber: editPlate.trim() || null,
        vinLast4: editVin4.trim() || null,
        specs: {
          fuelTankCapacityLiters: editTankL ? Number(editTankL) : null,
          batteryCapacityKwh: editBatteryKwh ? Number(editBatteryKwh) : null,
          ratedEvRangeKm: editEvRange ? Number(editEvRange) : null,
          ratedFuelEconomyKmPerL: editFuelEcon ? Number(editFuelEcon) : null,
          specNotes: editNotes.trim() || null,
        },
      }),
    });
    if (res.ok) {
      setEditingId(null);
      setMsg('Vehicle details & specifications updated.');
      await load();
    }
    setSaving(false);
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Vehicles & Specifications</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage multiple vehicles, nicknames, plate numbers, and configurable powertrain specifications.
          </p>
        </div>

        {msg && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
            {msg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card className="lg:col-span-2">
            <CardHeader title="Configured Garage" subtitle={`${vehicles.length} vehicle(s)`} />
            <div className="space-y-4">
              {vehicles.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                  No vehicles in your garage yet. Use the form on the right to add your vehicle.
                </div>
              )}
              {vehicles.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-slate-800 bg-[#080c14] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Car className="h-5 w-5 text-cyan-400" />
                      <div>
                        <h3 className="text-sm font-semibold text-white">{v.name}</h3>
                        <p className="text-xs text-slate-400">
                          {v.modelYear} {v.manufacturer} {v.model} {v.variant} • {v.powertrain} •{' '}
                          {v.market}
                          {v.vinLast4 ? ` • VIN *${v.vinLast4}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {v.plateNumber && <Badge variant="neutral">{v.plateNumber}</Badge>}
                      {v.isDefault ? (
                        <Badge variant="cyan">
                          <CheckCircle2 className="h-3 w-3" /> Default
                        </Badge>
                      ) : (
                        <button
                          onClick={() => setDefaultVehicle(v.id)}
                          className="text-xs text-cyan-400 hover:underline"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        onClick={() => (editingId === v.id ? setEditingId(null) : startEdit(v))}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                      >
                        {editingId === v.id ? (
                          <>
                            <X className="h-3 w-3" /> Cancel
                          </>
                        ) : (
                          <>
                            <Pencil className="h-3 w-3" /> Edit
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {editingId === v.id ? (
                    <form
                      onSubmit={handleSaveEdit}
                      className="space-y-3 pt-3 border-t border-slate-800 text-xs"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-slate-400 mb-1">Nickname</label>
                          <input
                            type="text"
                            required
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Plate Number</label>
                          <input
                            type="text"
                            value={editPlate}
                            onChange={(e) => setEditPlate(e.target.value)}
                            placeholder="ABC 1234"
                            className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">VIN Last 4</label>
                          <input
                            type="text"
                            maxLength={4}
                            value={editVin4}
                            onChange={(e) => setEditVin4(e.target.value)}
                            placeholder="1234"
                            className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 text-white"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <label className="block text-slate-400 mb-1">Battery (kWh)</label>
                          <input
                            type="number"
                            step="0.01"
                            value={editBatteryKwh}
                            onChange={(e) => setEditBatteryKwh(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Fuel Tank (L)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={editTankL}
                            onChange={(e) => setEditTankL(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Rated EV (km)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={editEvRange}
                            onChange={(e) => setEditEvRange(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Rated km/L</label>
                          <input
                            type="number"
                            step="0.1"
                            value={editFuelEcon}
                            onChange={(e) => setEditFuelEcon(e.target.value)}
                            className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 text-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Notes</label>
                        <input
                          type="text"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-lg bg-cyan-500 px-4 py-1.5 font-semibold text-slate-950 hover:bg-cyan-400"
                      >
                        {saving ? 'Saving...' : 'Save Changes'}
                      </button>
                    </form>
                  ) : (
                    <>
                      {v.specs && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80 text-xs">
                          <div>
                            <span className="text-slate-500">Battery</span>
                            <p className="font-medium text-slate-200">
                              {v.specs.batteryCapacityKwh ?? '—'} kWh (Usable:{' '}
                              {v.specs.usableBatteryKwh ?? '—'})
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-500">Fuel Tank</span>
                            <p className="font-medium text-slate-200">
                              {v.specs.fuelTankCapacityLiters ?? '—'} L
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-500">Rated EV Range</span>
                            <p className="font-medium text-emerald-400">
                              {v.specs.ratedEvRangeKm ?? '—'} km
                            </p>
                          </div>
                          <div>
                            <span className="text-slate-500">AC Charging</span>
                            <p className="font-medium text-cyan-300">
                              {v.specs.maxAcChargeKw ?? '—'} kW
                            </p>
                          </div>
                        </div>
                      )}
                      {v.specs?.specNotes && (
                        <p className="text-[11px] text-slate-500">{v.specs.specNotes}</p>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Add Vehicle" subtitle="From verified preset" />
            <form onSubmit={handleAdd} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Vehicle Preset</label>
                <select
                  value={presetKey}
                  onChange={(e) => setPresetKey(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-3 py-2 text-xs text-white"
                >
                  {VEHICLE_PRESETS.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.modelYear} {p.name} ({p.market})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Custom Nickname</label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g. Daily Seal 5 DM-i"
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Plate Number (Optional)</label>
                <input
                  type="text"
                  value={plate}
                  onChange={(e) => setPlate(e.target.value)}
                  placeholder="ABC 1234"
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-3 py-2 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <Plus className="h-4 w-4" />
                {saving ? 'Adding...' : 'Add Vehicle'}
              </button>
            </form>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
