'use client';

import React, { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, Save, KeyRound, Copy, Trash2, Car, Send } from 'lucide-react';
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
  const [tokenInfo, setTokenInfo] = useState<{
    hasToken: boolean;
    prefix: string | null;
    createdAt: string | null;
  } | null>(null);
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [bydStatus, setBydStatus] = useState<{
    configured: boolean;
    isEnabled: boolean;
    maskedUsername: string | null;
    baseUrl: string;
    countryCode: string;
  } | null>(null);
  const [bydEmail, setBydEmail] = useState('');
  const [bydPassword, setBydPassword] = useState('');
  const [bydBaseUrl, setBydBaseUrl] = useState('https://dilinkappoversea-sg.byd.auto');
  const [bydCountry, setBydCountry] = useState('PH');

  const [tgConfigured, setTgConfigured] = useState(false);
  const [tgEnabled, setTgEnabled] = useState(true);
  const [tgBotToken, setTgBotToken] = useState('');
  const [tgChatId, setTgChatId] = useState('');
  const [tgMaskedChatId, setTgMaskedChatId] = useState('');
  const [tgMinPsi, setTgMinPsi] = useState('35');
  const [tgTpms, setTgTpms] = useState(true);
  const [tgTrip, setTgTrip] = useState(true);
  const [tgRefuelCharge, setTgRefuelCharge] = useState(true);
  const [tgMaint, setTgMaint] = useState(true);
  const [tgMsg, setTgMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/settings/token')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && j) setTokenInfo(j);
      });
    fetch('/api/settings/telegram')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && j) {
          setTgConfigured(Boolean(j.configured));
          setTgEnabled(Boolean(j.enabled));
          if (j.maskedChatId) setTgMaskedChatId(j.maskedChatId);
          if (j.minTirePsi) setTgMinPsi(String(j.minTirePsi));
          setTgTpms(Boolean(j.notifyTpms));
          setTgTrip(Boolean(j.notifyTrip));
          setTgRefuelCharge(Boolean(j.notifyRefuelCharge));
          setTgMaint(Boolean(j.notifyMaintenance));
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveTelegram(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/settings/telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(tgBotToken.trim() ? { botToken: tgBotToken.trim() } : {}),
        chatId: tgChatId.trim(),
        enabled: tgEnabled,
        minTirePsi: Number(tgMinPsi || 32),
        notifyTpms: tgTpms,
        notifyTrip: tgTrip,
        notifyRefuelCharge: tgRefuelCharge,
        notifyMaintenance: tgMaint,
      }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) {
      setTgBotToken('');
      setTgChatId('');
      setTgConfigured(true);
      setMsg(
        j.webhookRegistered
          ? 'Telegram settings saved & interactive bot commands registered!'
          : 'Telegram notification settings saved.'
      );
    } else {
      setMsg(j.error || 'Failed to save Telegram settings.');
    }
    setBusy(false);
  }

  async function testTelegram() {
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/settings/telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'test' }),
    });
    const j = await res.json().catch(() => ({}));
    setMsg(res.ok ? 'Test Telegram message sent! Check your Telegram app.' : j.error || 'Telegram test failed.');
    setBusy(false);
  }

  async function detectTelegramChatId() {
    setBusy(true);
    setMsg(null);
    setTgMsg('Checking Telegram for recent messages...');
    const res = await fetch('/api/settings/telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'detect_chat_id', botToken: tgBotToken.trim() || undefined }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.chatId) {
      setTgChatId(j.chatId);
      const okText = `Detected Chat ID: ${j.chatId}${j.username ? ` (@${j.username})` : ''}. Click Save Telegram Settings.`;
      setMsg(okText);
      setTgMsg(okText);
    } else {
      const errText = j.error || 'Could not detect Chat ID.';
      setMsg(errText);
      setTgMsg(errText);
    }
    setBusy(false);
  }

  async function disconnectTelegram() {
    setBusy(true);
    await fetch('/api/settings/telegram', { method: 'DELETE' });
    setTgConfigured(false);
    setTgBotToken('');
    setMsg('Telegram notifications disconnected.');
    setBusy(false);
  }

  useEffect(() => {
    if (!data?.vehicle?.id) return;
    let active = true;
    fetch(`/api/settings/byd?vehicleId=${data.vehicle.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && j) {
          setBydStatus(j);
          if (j.baseUrl) setBydBaseUrl(j.baseUrl);
          if (j.countryCode) setBydCountry(j.countryCode);
        }
      });
    return () => {
      active = false;
    };
  }, [data?.vehicle?.id]);

  async function saveBydConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.vehicle) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/settings/byd', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicleId: data.vehicle.id,
        username: bydEmail,
        password: bydPassword,
        baseUrl: bydBaseUrl,
        countryCode: bydCountry,
        timeZone: effectiveTimezone,
      }),
    });
    if (res.ok) {
      setBydPassword('');
      setBydEmail('');
      setBydStatus({
        configured: true,
        isEnabled: true,
        maskedUsername: bydEmail,
        baseUrl: bydBaseUrl,
        countryCode: bydCountry,
      });
      setMsg('BYD CarPlay-triggered sync configured and encrypted.');
      await refresh();
    } else {
      const j = await res.json().catch(() => ({}));
      setMsg(j.error || 'Failed to save BYD configuration.');
    }
    setBusy(false);
  }

  async function disconnectByd() {
    if (!data?.vehicle) return;
    setBusy(true);
    const res = await fetch(`/api/settings/byd?vehicleId=${data.vehicle.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setBydStatus({
        configured: false,
        isEnabled: false,
        maskedUsername: null,
        baseUrl: 'https://dilinkappoversea-sg.byd.auto',
        countryCode: 'PH',
      });
      setBydPassword('');
      setMsg('BYD credentials wiped and disconnected.');
      await refresh();
    }
    setBusy(false);
  }

  async function generateToken() {
    setBusy(true);
    const res = await fetch('/api/settings/token', { method: 'POST' });
    if (res.ok) {
      const json = await res.json();
      setNewRawToken(json.token);
      setTokenInfo({ hasToken: true, prefix: json.prefix, createdAt: json.createdAt });
      setMsg('New passive webhook token generated. Copy it now — it will not be shown again.');
    }
    setBusy(false);
  }

  async function revokeToken() {
    setBusy(true);
    const res = await fetch('/api/settings/token', { method: 'DELETE' });
    if (res.ok) {
      setNewRawToken(null);
      setTokenInfo({ hasToken: false, prefix: null, createdAt: null });
      setMsg('Webhook token revoked.');
    }
    setBusy(false);
  }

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

        {/* Passive Webhook & Phone Automation */}
        <Card>
          <CardHeader
            title="Passive Webhook & Phone Automation (Zero Car Battery Drain)"
            subtitle="Auto-log trips when CarPlay / Android Auto / Bluetooth connects & disconnects"
            action={<KeyRound className="h-4 w-4 text-cyan-400" />}
          />
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#080c14] p-3">
              <div>
                <p className="font-semibold text-slate-200">
                  Personal Ingest Token:{' '}
                  {tokenInfo?.hasToken ? (
                    <span className="text-emerald-400 font-mono">{tokenInfo.prefix}••••••••</span>
                  ) : (
                    <span className="text-slate-500">Not generated</span>
                  )}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Uses your phone&apos;s connection event — never wakes the car&apos;s T-Box or uses car mobile data.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={generateToken}
                  disabled={busy}
                  className="rounded-lg bg-cyan-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  {tokenInfo?.hasToken ? 'Rotate Token' : 'Generate Token'}
                </button>
                {tokenInfo?.hasToken && (
                  <button
                    type="button"
                    onClick={revokeToken}
                    disabled={busy}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Revoke
                  </button>
                )}
              </div>
            </div>

            {newRawToken && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3">
                <code className="font-mono text-emerald-200 break-all">{newRawToken}</code>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(newRawToken)}
                  className="inline-flex items-center gap-1 rounded border border-emerald-500/40 px-2.5 py-1 text-emerald-200 hover:bg-emerald-500/20 shrink-0"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <p className="font-semibold text-cyan-300 mb-1">
                  1. Trip Start (CarPlay / Bluetooth Connects)
                </p>
                <p className="text-[11px] text-slate-400 mb-2">
                  POST <code className="text-slate-200">/api/ingest/webhook</code> with{' '}
                  <code className="text-slate-200">Authorization: Bearer &lt;token&gt;</code>
                </p>
                <pre className="overflow-x-auto rounded bg-slate-950 p-2 font-mono text-[11px] text-slate-300">
{`{
  "eventType": "trip_start",
  "source": "phone_shortcut",
  "odometerKm": 12850,
  "batterySocPercent": 85
}`}
                </pre>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <p className="font-semibold text-emerald-300 mb-1">
                  2. Trip End (CarPlay / Bluetooth Disconnects)
                </p>
                <p className="text-[11px] text-slate-400 mb-2">
                  Automatically pairs with open start event and creates the trip:
                </p>
                <pre className="overflow-x-auto rounded bg-slate-950 p-2 font-mono text-[11px] text-slate-300">
{`{
  "eventType": "trip_end",
  "source": "phone_shortcut",
  "odometerKm": 12872,
  "batterySocPercent": 45
}`}
                </pre>
              </div>
            </div>
          </div>
        </Card>

        {/* Per-User BYD Cloud (CarPlay-Triggered Only) */}
        <Card>
          <CardHeader
            title="BYD Cloud Account (CarPlay-Triggered Only)"
            subtitle="Encrypted per-user with AES-256-GCM • Runs only on trip_start / trip_end (zero parked polling)"
            action={<Car className="h-4 w-4 text-cyan-400" />}
          />
          <form onSubmit={saveBydConfig} className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#080c14] p-3">
              <div>
                <p className="font-semibold text-slate-200">
                  Status:{' '}
                  {bydStatus?.configured && bydStatus?.isEnabled ? (
                    <span className="text-emerald-400">
                      Connected ({bydStatus.maskedUsername})
                    </span>
                  ) : (
                    <span className="text-slate-400">Not configured</span>
                  )}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Use a secondary authorized BYD account (Vehicle Authorisations in BYD App) so your main app stays signed in.
                </p>
              </div>
              {bydStatus?.configured && (
                <button
                  type="button"
                  onClick={disconnectByd}
                  disabled={busy}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-rose-300 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Disconnect & Wipe
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Secondary BYD Email</label>
                <input
                  type="email"
                  required
                  value={bydEmail}
                  onChange={(e) => setBydEmail(e.target.value)}
                  placeholder={bydStatus?.maskedUsername ?? 'secondary-byd@example.com'}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Secondary BYD Password</label>
                <input
                  type="password"
                  required
                  value={bydPassword}
                  onChange={(e) => setBydPassword(e.target.value)}
                  placeholder={bydStatus?.configured ? '•••••••• (enter to update)' : '••••••••'}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">BYD Region Server</label>
                <select
                  value={bydBaseUrl}
                  onChange={(e) => setBydBaseUrl(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                >
                  <option value="https://dilinkappoversea-sg.byd.auto">
                    Southeast Asia / Philippines (-sg)
                  </option>
                  <option value="https://dilinkappoversea-au.byd.auto">Australia (-au)</option>
                  <option value="https://dilinkappoversea-eu.byd.auto">Europe (-eu)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Country Code</label>
                <input
                  type="text"
                  maxLength={4}
                  value={bydCountry}
                  onChange={(e) => setBydCountry(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy || !v}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <Save className="h-4 w-4" />
              Save Encrypted BYD Credentials
            </button>
          </form>
        </Card>

        {/* Telegram Notifications & Step-by-Step Setup Guide */}
        <Card>
          <CardHeader
            title="Telegram Notifications (TPMS, Trips, Refuel/Charge, Maintenance)"
            subtitle="Free ₱0/month alerts via your own Telegram Bot"
            action={<Send className="h-4 w-4 text-cyan-400" />}
          />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <form onSubmit={saveTelegram} className="space-y-3">
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <span className="font-semibold text-slate-200">
                  Status:{' '}
                  {tgConfigured ? (
                    <span className="text-emerald-400">Configured (Chat {tgMaskedChatId})</span>
                  ) : (
                    <span className="text-slate-400">Not configured</span>
                  )}
                </span>
                {tgConfigured && (
                  <button
                    type="button"
                    onClick={disconnectTelegram}
                    disabled={busy}
                    className="text-rose-400 hover:underline"
                  >
                    Disconnect
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Telegram Bot Token</label>
                  <input
                    type="password"
                    required={!tgConfigured}
                    value={tgBotToken}
                    onChange={(e) => setTgBotToken(e.target.value)}
                    placeholder={tgConfigured ? '•••••••• (enter to update)' : '123456:ABC-DEF...'}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Your Chat ID</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required={!tgConfigured}
                      value={tgChatId}
                      onChange={(e) => setTgChatId(e.target.value)}
                      placeholder={tgMaskedChatId || 'e.g. 123456789'}
                      className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                    />
                    <button
                      type="button"
                      onClick={detectTelegramChatId}
                      disabled={busy}
                      className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-2 font-medium text-cyan-300 hover:bg-cyan-500/20 shrink-0"
                    >
                      Auto-Detect
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Target Tire Pressure (PSI)</label>
                  <input
                    type="number"
                    min="20"
                    max="50"
                    value={tgMinPsi}
                    onChange={(e) => setTgMinPsi(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                  />
                </div>
                <label className="flex items-center gap-2 pt-5 text-slate-200">
                  <input
                    type="checkbox"
                    checked={tgEnabled}
                    onChange={(e) => setTgEnabled(e.target.checked)}
                  />
                  Enable Telegram Alerts
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-[#080c14] p-3">
                <label className="flex items-center gap-2 text-slate-300">
                  <input type="checkbox" checked={tgTpms} onChange={(e) => setTgTpms(e.target.checked)} />
                  TPMS Tire Air Alerts
                </label>
                <label className="flex items-center gap-2 text-slate-300">
                  <input type="checkbox" checked={tgTrip} onChange={(e) => setTgTrip(e.target.checked)} />
                  Trip Completed Summaries
                </label>
                <label className="flex items-center gap-2 text-slate-300">
                  <input
                    type="checkbox"
                    checked={tgRefuelCharge}
                    onChange={(e) => setTgRefuelCharge(e.target.checked)}
                  />
                  Auto Refuel & Charge
                </label>
                <label className="flex items-center gap-2 text-slate-300">
                  <input type="checkbox" checked={tgMaint} onChange={(e) => setTgMaint(e.target.checked)} />
                  Maintenance Due Soon
                </label>
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  <Save className="h-4 w-4" />
                  Save Telegram Settings
                </button>
                {tgConfigured && (
                  <button
                    type="button"
                    onClick={testTelegram}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 font-semibold text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send Test Message
                  </button>
                )}
              </div>
              {tgMsg && (
                <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-200">
                  {tgMsg}
                </div>
              )}
            </form>

            <div className="rounded-lg border border-slate-800 bg-[#080c14] p-4 space-y-2.5">
              <p className="font-semibold text-cyan-300">Step-by-Step Telegram Bot Setup (2 Minutes)</p>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-300 leading-relaxed">
                <li>
                  Open Telegram and search for <code className="text-cyan-300">@BotFather</code>, then send{' '}
                  <code className="text-slate-100">/newbot</code>.
                </li>
                <li>
                  Give your bot a name (e.g. <em>Autometria Seal 5</em>) and username (ending in{' '}
                  <code>bot</code>, e.g. <code>autometria_seal5_bot</code>).
                </li>
                <li>
                  Copy the <strong>HTTP API Token</strong> <code>@BotFather</code> gives you and paste it into{' '}
                  <strong>Telegram Bot Token</strong> on the left.
                </li>
                <li>
                  Open a chat with your new bot in Telegram and tap <strong>Start</strong> (so it can message you).
                </li>
                <li>
                  Search for <code className="text-cyan-300">@userinfobot</code> in Telegram and send{' '}
                  <code>/start</code> — copy your numeric <strong>Id</strong> into <strong>Your Chat ID</strong>.
                </li>
                <li>
                  Click <strong>Save Telegram Settings</strong>, then click <strong>Send Test Message</strong> to confirm!
                </li>
              </ol>
              <div className="pt-2 border-t border-slate-800 space-y-1">
                <p className="font-semibold text-emerald-300">Interactive Bot Commands (Zero-Wake DB Queries)</p>
                <p className="text-xs text-slate-400">
                  Once saved on HTTPS, message your bot anytime: <code className="text-slate-200">/status</code>,{' '}
                  <code className="text-slate-200">/trip</code>, <code className="text-slate-200">/trips</code> (interactive picker),{' '}
                  <code className="text-slate-200">/fuel 1800</code> (price latest refuel),{' '}
                  <code className="text-slate-200">/fuel 1800 30</code> (log new refuel), or{' '}
                  <code className="text-slate-200">/help</code>.
                </p>
              </div>
            </div>
          </div>
        </Card>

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
