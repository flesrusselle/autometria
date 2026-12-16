'use client';

import React, { useEffect, useState } from 'react';
import { Download, Send } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader } from '@/components/ui/Card';
import { WeeklyStatsCard } from '@/components/WeeklyStatsCard';
import type { WeeklyStatsSummary } from '@/lib/analytics/weekly-stats';
import { useAutometria } from '@/lib/use-autometria';
import { formatCurrency, formatNumber } from '@/lib/format';

export default function ReportsPage() {
  const { data, user } = useAutometria();
  const [digestBusy, setDigestBusy] = useState(false);
  const [digestMsg, setDigestMsg] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [weeklyStats, setWeeklyStats] = useState<WeeklyStatsSummary | null>(null);
  const [weeklyLoading, setWeeklyLoading] = useState(false);
  const v = data?.vehicle;
  const cur = data?.settings?.currency ?? 'PHP';

  useEffect(() => {
    if (!v?.id) return;
    let active = true;
    setWeeklyLoading(true);
    fetch(`/api/reports/weekly?vehicleId=${encodeURIComponent(v.id)}&weekOffset=${weekOffset}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((j) => {
        if (active && j?.stats) setWeeklyStats(j.stats as WeeklyStatsSummary);
      })
      .finally(() => {
        if (active) setWeeklyLoading(false);
      });
    return () => {
      active = false;
    };
  }, [v?.id, weekOffset]);

  async function sendDigest() {
    setDigestBusy(true);
    setDigestMsg(null);
    const res = await fetch(`/api/reports/weekly-digest?weekOffset=${weekOffset}`, { method: 'POST' });
    const j = await res.json().catch(() => ({}));
    setDigestMsg(
      res.ok
        ? 'Weekly digest sent to your Telegram!'
        : j.error || 'Could not send digest. Configure Telegram in Settings first.'
    );
    setDigestBusy(false);
  }

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Ownership Reports & Data Export</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Download complete vehicle history in CSV or JSON format at any time.
            </p>
          </div>
          {v && (
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                onClick={sendDigest}
                disabled={digestBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                <Send className="h-3.5 w-3.5" />
                {digestBusy ? 'Sending...' : 'Send Weekly Digest'}
              </button>
              <a
                href={`/api/import-export?vehicleId=${v.id}&format=json`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <Download className="h-3.5 w-3.5" />
                Export Full JSON
              </a>
              {['snapshots', 'trips', 'fuel', 'charging', 'expenses'].map((ent) => (
                <a
                  key={ent}
                  href={`/api/import-export?vehicleId=${v.id}&format=csv&entity=${ent}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d1320] px-3 py-1.5 text-slate-200 hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  {ent}.csv
                </a>
              ))}
            </div>
          )}
        </div>

        {digestMsg && (
          <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200">
            {digestMsg}
          </div>
        )}

        {(weeklyStats ?? data?.weeklyStats) && (
          <WeeklyStatsCard
            stats={(weeklyStats ?? data?.weeklyStats)!}
            currency={cur}
            weekOffset={weekOffset}
            onWeekOffsetChange={setWeekOffset}
            loading={weeklyLoading}
          />
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader title="Expense Breakdown by Category" subtitle="Selected reporting window" />
            <div className="space-y-2.5 text-xs">
              {(data?.expenseByCategory ?? []).map((item) => (
                <div
                  key={item.category}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080c14] px-3 py-2"
                >
                  <span className="capitalize text-slate-300">
                    {item.category.replace(/_/g, ' ')}
                  </span>
                  <span className="font-semibold text-white">
                    {formatCurrency(item.amountPhp, cur)}
                  </span>
                </div>
              ))}
              {(data?.expenseByCategory ?? []).length === 0 && (
                <p className="text-slate-500">No expenses recorded in this window.</p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Key Lifecycle Summary" subtitle="Calculated from stored records" />
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-800">
                <dt className="text-slate-400">Total Distance Recorded</dt>
                <dd className="font-semibold text-white">
                  {formatNumber(data?.kpis.totalDistanceKm ?? 0, 1, 'km')}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <dt className="text-slate-400">Total Energy Spend (Fuel + EV)</dt>
                <dd className="font-semibold text-cyan-300">
                  {formatCurrency(data?.kpis.totalEnergyCostPhp ?? 0, cur)}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <dt className="text-slate-400">Total Ownership Spend</dt>
                <dd className="font-semibold text-white">
                  {formatCurrency(data?.kpis.totalOwnershipCostPhp ?? 0, cur)}
                </dd>
              </div>
              <div className="flex justify-between py-1">
                <dt className="text-slate-400">Total Ownership Cost / km</dt>
                <dd className="font-semibold text-amber-300">
                  {data?.kpis.totalOwnershipCostPerKmPhp
                    ? `${formatCurrency(data.kpis.totalOwnershipCostPerKmPhp, cur)}/km`
                    : '—'}
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
