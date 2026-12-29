'use client';

import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Card, CardHeader } from '@/components/ui/Card';
import { buildChargingChartSeries } from '@/lib/analytics/chart-series';
import { formatCurrency } from '@/lib/format';

interface EnergyChartsProps {
  sessions: Array<Record<string, unknown>>;
  timezone?: string;
  currency?: string;
}

export function EnergyCharts({
  sessions,
  timezone = 'Asia/Manila',
  currency = 'PHP',
}: EnergyChartsProps) {
  const series = buildChargingChartSeries(sessions, timezone);

  return (
    <Card>
      <CardHeader
        title="Charging Energy & Effective Rate Trend"
        subtitle="Wall energy added (kWh) vs. effective rate (₱/kWh) across sessions"
      />
      <div className="h-64 w-full">
        {series.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-lg p-4 text-center">
            Log charging sessions to view kWh and rate trends.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
              <YAxis yAxisId="left" stroke="#10b981" fontSize={11} />
              <YAxis yAxisId="right" orientation="right" stroke="#22d3ee" fontSize={11} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const pt = payload[0].payload as (typeof series)[number];
                  return (
                    <div className="rounded-lg border border-slate-700 bg-slate-900/95 px-3 py-2 text-xs shadow-lg">
                      <p className="font-semibold text-white">
                        {pt.label} · {pt.source}
                      </p>
                      <p className="text-slate-400 mb-1">{pt.location}</p>
                      <p className="text-emerald-400 font-semibold">{pt.kwhConsumed} kWh</p>
                      <p className="text-cyan-300">
                        Rate: {formatCurrency(pt.ratePhpPerKwh, currency)}/kWh
                      </p>
                      <p className="text-slate-300">
                        Total: {formatCurrency(pt.totalCostPhp, currency)}
                      </p>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="kwhConsumed"
                name="Energy (kWh)"
                stroke="#10b981"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#10b981' }}
                activeDot={{ r: 6 }}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="ratePhpPerKwh"
                name="Rate (₱/kWh)"
                stroke="#22d3ee"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#22d3ee' }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}
