'use client';

import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { formatDateOnly, toNumeric } from '@/lib/format';
import { Card, CardHeader } from './ui/Card';

interface ChartsProps {
  trips: Array<Record<string, unknown>>;
  snapshots: Array<Record<string, unknown>>;
  expenses: Array<Record<string, unknown>>;
  timezone?: string;
}

export function DashboardCharts({
  trips,
  snapshots,
  expenses,
  timezone = 'Asia/Manila',
}: ChartsProps) {
  const tripSeries = [...trips]
    .reverse()
    .map((t) => ({
      date: formatDateOnly(String(t.startTime), timezone),
      evKm: toNumeric(t.evDistanceKm as string),
      hevKm: toNumeric(t.hevDistanceKm as string),
      costPerKm: toNumeric(t.costPerKmPhp as string),
      totalKm: toNumeric(t.distanceKm as string),
    }));

  const socSeries = [...snapshots]
    .reverse()
    .map((s) => ({
      date: formatDateOnly(String(s.originalTimestamp), timezone),
      soc: toNumeric(s.batterySocPercent as string),
      fuel: toNumeric(s.fuelPercent as string),
    }));

  const expenseMap = new Map<string, { label: string; energy: number; other: number }>();
  for (const e of expenses) {
    const label = formatDateOnly(String(e.expenseDate), timezone);
    const cur = expenseMap.get(label) ?? { label, energy: 0, other: 0 };
    const amt = toNumeric(e.amountPhp as string);
    if (
      e.category === 'gasoline' ||
      e.category === 'home_charging' ||
      e.category === 'public_charging'
    ) {
      cur.energy += amt;
    } else {
      cur.other += amt;
    }
    expenseMap.set(label, cur);
  }
  const expenseSeries = Array.from(expenseMap.values()).reverse();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <Card>
        <CardHeader
          title="EV vs HEV Distance"
          subtitle="Kilometers driven per recorded trip"
        />
        <div className="h-60 w-full">
          {tripSeries.length === 0 ? (
            <EmptyChart message="Record trips or load simulated data to view EV vs HEV split." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tripSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="evKm" name="EV (km)" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                <Bar dataKey="hevKm" name="HEV (km)" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Battery SOC & Fuel Level History"
          subtitle="From passive snapshots (%)"
        />
        <div className="h-60 w-full">
          {socSeries.length === 0 ? (
            <EmptyChart message="Record vehicle snapshots to track SOC and fuel trends." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={socSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="soc"
                  name="Battery SOC (%)"
                  stroke="#10b981"
                  fill="#10b981"
                  fillOpacity={0.18}
                />
                <Area
                  type="monotone"
                  dataKey="fuel"
                  name="Fuel (%)"
                  stroke="#f59e0b"
                  fill="#f59e0b"
                  fillOpacity={0.12}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Cost per Kilometer Trend"
          subtitle="Estimated PHP/km across trips"
        />
        <div className="h-56 w-full">
          {tripSeries.length === 0 ? (
            <EmptyChart message="No trip cost data in selected range." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={tripSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="costPerKm"
                  name="PHP / km"
                  stroke="#06b6d4"
                  fill="#06b6d4"
                  fillOpacity={0.2}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Energy vs Non-Energy Expenses"
          subtitle="Ownership spending breakdown (PHP)"
        />
        <div className="h-56 w-full">
          {expenseSeries.length === 0 ? (
            <EmptyChart message="No expenses recorded in selected range." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={expenseSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="energy" name="Energy (Fuel + EV)" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                <Bar dataKey="other" name="Non-Energy" fill="#64748b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>
    </div>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-500 px-4 text-center">
      {message}
    </div>
  );
}
