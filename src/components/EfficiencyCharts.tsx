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
  ReferenceLine,
} from 'recharts';
import { Card, CardHeader } from '@/components/ui/Card';
import { buildEfficiencyChartSeries } from '@/lib/analytics/chart-series';

interface EfficiencyChartsProps {
  trips: Array<Record<string, unknown>>;
  batteryHealthTrend: Array<{
    month: string;
    sampleTrips: number;
    avgKmPer1PctSoc: number;
    estimatedFullEvRangeKm: number;
  }>;
  ratedFuelEconomyKmPerL?: number;
  ratedEvEfficiencyKwhPer100Km?: number;
  ratedEvRangeKm?: number;
  timezone?: string;
}

export function EfficiencyCharts({
  trips,
  batteryHealthTrend,
  ratedFuelEconomyKmPerL = 26.3,
  ratedEvEfficiencyKwhPer100Km = 13.5,
  ratedEvRangeKm = 55,
  timezone = 'Asia/Manila',
}: EfficiencyChartsProps) {
  const series = buildEfficiencyChartSeries(trips, timezone);
  const hevPoints = series.filter((p) => p.hevKmPerL !== null);
  const evPoints = series.filter((p) => p.evKwhPer100Km !== null);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader
            title="HEV Fuel Economy Trend (km/L)"
            subtitle={`Gasoline legs vs. ${ratedFuelEconomyKmPerL} km/L rated spec`}
          />
          <div className="h-64 w-full">
            {hevPoints.length === 0 ? (
              <EmptyChart message="Record HEV trips to view fuel economy trends." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={hevPoints}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as (typeof hevPoints)[number];
                      return (
                        <div className="rounded-lg border border-slate-700 bg-slate-900/95 px-3 py-2 text-xs shadow-lg">
                          <p className="font-semibold text-white">{pt.label}</p>
                          <p className="text-slate-400 mb-1">{pt.route}</p>
                          <p className="text-amber-300 font-semibold">
                            {pt.hevKmPerL} km/L ({pt.hevLPerKm} L/km)
                          </p>
                          <p className="text-slate-300">HEV Distance: {pt.hevDistanceKm} km</p>
                        </div>
                      );
                    }}
                  />
                  <ReferenceLine
                    y={ratedFuelEconomyKmPerL}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                    strokeOpacity={0.6}
                  />
                  <Line
                    type="monotone"
                    dataKey="hevKmPerL"
                    name="HEV (km/L)"
                    stroke="#fbbf24"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#fbbf24' }}
                    activeDot={{ r: 6 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="EV Electric Efficiency Trend (kWh/100km)"
            subtitle={`Lower is better • Rated ${ratedEvEfficiencyKwhPer100Km} kWh/100km`}
          />
          <div className="h-64 w-full">
            {evPoints.length === 0 ? (
              <EmptyChart message="Record EV trips to view battery efficiency trends." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={evPoints}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as (typeof evPoints)[number];
                      return (
                        <div className="rounded-lg border border-slate-700 bg-slate-900/95 px-3 py-2 text-xs shadow-lg">
                          <p className="font-semibold text-white">{pt.label}</p>
                          <p className="text-slate-400 mb-1">{pt.route}</p>
                          <p className="text-emerald-400 font-semibold">
                            {pt.evKwhPer100Km} kWh/100km
                          </p>
                          <p className="text-slate-300">
                            EV Distance: {pt.evDistanceKm} km ({pt.evSharePct}% EV)
                          </p>
                        </div>
                      );
                    }}
                  />
                  <ReferenceLine
                    y={ratedEvEfficiencyKwhPer100Km}
                    stroke="#10b981"
                    strokeDasharray="4 4"
                    strokeOpacity={0.6}
                  />
                  <Line
                    type="monotone"
                    dataKey="evKwhPer100Km"
                    name="EV (kWh/100km)"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#10b981' }}
                    activeDot={{ r: 6 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      {batteryHealthTrend.length > 0 && (
        <Card>
          <CardHeader
            title="Estimated 100% EV Range Trend (km)"
            subtitle={`Monthly real-world Blade LFP range vs. ${ratedEvRangeKm} km NEDC spec`}
          />
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={batteryHealthTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="month" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} domain={['auto', 'auto']} />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const pt = payload[0].payload as (typeof batteryHealthTrend)[number];
                    return (
                      <div className="rounded-lg border border-slate-700 bg-slate-900/95 px-3 py-2 text-xs shadow-lg">
                        <p className="font-semibold text-white">{pt.month}</p>
                        <p className="text-cyan-300 font-semibold">
                          Est. Range: {pt.estimatedFullEvRangeKm} km
                        </p>
                        <p className="text-slate-300">
                          {pt.avgKmPer1PctSoc} km / 1% SOC ({pt.sampleTrips} trips)
                        </p>
                      </div>
                    );
                  }}
                />
                <ReferenceLine
                  y={ratedEvRangeKm}
                  stroke="#06b6d4"
                  strokeDasharray="4 4"
                  strokeOpacity={0.6}
                />
                <Line
                  type="monotone"
                  dataKey="estimatedFullEvRangeKm"
                  name="Est. 100% EV Range (km)"
                  stroke="#22d3ee"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#22d3ee' }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </div>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-lg p-4 text-center">
      {message}
    </div>
  );
}
