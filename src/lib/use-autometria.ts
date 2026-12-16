'use client';

import { useCallback, useEffect, useState } from 'react';

import type { WeeklyStatsSummary } from '@/lib/analytics/weekly-stats';

export interface DashboardData {
  vehicle: {
    id: string;
    name: string;
    manufacturer: string;
    model: string;
    variant: string;
    modelYear: number;
    market: string;
    vehicleType: string;
    powertrain: string;
    primaryFuel: string;
    secondaryEnergy: string | null;
    plateNumber: string | null;
    vinLast4: string | null;
    isDefault: boolean;
  } | null;
  vehicles: Array<{
    id: string;
    name: string;
    manufacturer: string;
    model: string;
    variant: string;
    modelYear: number;
    isDefault: boolean;
  }>;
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
  settings: {
    timezone: string;
    currency: string;
    distanceUnit: string;
    timeFormat: '12h' | '24h';
    homeElectricityRate: string;
    publicElectricityRate: string;
    chargingLossFactor: string;
    staleThresholdHours: number;
  } | null;
  latestSnapshot: {
    id: string;
    odometerKm: string | null;
    fuelPercent: string | null;
    fuelRangeKm: string | null;
    batterySocPercent: string | null;
    evRangeKm: string | null;
    vehicleState: string | null;
    drivingMode: string | null;
    locationLabel: string | null;
    source: string;
    originalTimestamp: string;
    receivedTimestamp: string;
    dataQuality: string;
    confidence: string;
    isSimulated: boolean;
  } | null;
  isStale: boolean;
  hasSimulatedData: boolean;
  kpis: {
    totalDistanceKm: number;
    evDistanceKm: number;
    hevDistanceKm: number;
    evSharePercent: number;
    totalFuelLiters: number;
    totalElectricityKwh: number;
    totalFuelCostPhp: number;
    totalElectricityCostPhp: number;
    totalEnergyCostPhp: number;
    hevFuelEconomyKmPerL: number | null;
    evEfficiencyKwhPer100Km: number | null;
    energyCostPerKmPhp: number | null;
    monthlyDistanceKm: number;
    avgDailyDistanceKm: number;
    totalOwnershipCostPhp: number;
    totalOwnershipCostPerKmPhp: number | null;
    tripCount: number;
  };
  latestFuelAttribution: {
    totalDistanceSincePurchaseKm: number;
    estimatedHevDistanceKm: number;
    estimatedEvDistanceKm: number;
    estimatedFuelConsumedL: number;
    estimatedRemainingFuelL: number;
    estimatedRemainingValuePhp: number;
    estimatedRemainingRangeKm: number;
    costPerKmTotalPhp: number | null;
    daysSinceRefueling: number;
    attributionMethod: string;
    confidence: string;
  } | null;
  intelligence?: {
    dmiOptimizer: {
      evCostPerKmPhp: number | null;
      hevCostPerKmPhp: number | null;
      savingsPerKmPhp: number | null;
      lowSocTripCount: number;
      potentialMonthlySavingsPhp: number | null;
      recommendation: string;
    };
    rangeCalibration: {
      ratedEvRangeKm: number;
      calibratedEvRangeKm: number | null;
      evVariancePct: number | null;
      ratedFuelEconomyKmPerL: number;
      calibratedFuelEconomyKmPerL: number | null;
      fuelVariancePct: number | null;
    };
    tpmsAnalysis: {
      hasAlert: boolean;
      targetPsi: number;
      lowTires: string[];
      slightlyLowTires: string[];
      highTires: string[];
      imbalancePsi: number | null;
      summary: string;
      insight: string | null;
      pressures: Record<string, number> | null;
    };
    drivingPatterns: {
      weekdayTrips: number;
      weekdayDistanceKm: number;
      weekdayEvSharePct: number;
      weekendTrips: number;
      weekendDistanceKm: number;
      weekendEvSharePct: number;
      peakWindow: string;
    };
    maintenanceForecasts: Array<{
      reminderId: string;
      title: string;
      dueOdometerKm: number;
      daysRemaining: number | null;
    }>;
    fuelBurnForecast: {
      burnRateLPerDay: number | null;
      estimatedDaysToRefuel: number | null;
    };
    tripScores: Record<string, { score: number | null; isAnomaly: boolean; reason: string | null }>;
    mergeablePairs?: Array<{
      firstTripId: string;
      secondTripId: string;
      gapMinutes: number;
      combinedDistanceKm: number;
    }>;
    batteryHealthTrend?: Array<{
      month: string;
      sampleTrips: number;
      avgKmPer1PctSoc: number;
      estimatedFullEvRangeKm: number;
    }>;
  };
  expenseByCategory: Array<{ category: string; amountPhp: number }>;
  weeklyStats?: WeeklyStatsSummary;
  recentSnapshots: Array<Record<string, unknown>>;
  recentTrips: Array<Record<string, unknown>>;
  recentFuel: Array<Record<string, unknown>>;
  recentCharging: Array<Record<string, unknown>>;
  recentExpenses: Array<Record<string, unknown>>;
  maintenance: Array<Record<string, unknown>>;
  reminders: Array<Record<string, unknown>>;
  dataSources: Array<{
    id: string;
    providerKey: string;
    displayName: string;
    integrationLevel: number;
    isEnabled: boolean;
    status: string;
    statusReason: string | null;
  }>;
  bydAvailabilityMatrix: Array<{
    dataPoint: string;
    available: string;
    source: string;
    passive: string;
    confidence: string;
    notes: string;
  }>;
  insights: Array<{
    id: string;
    category: string;
    title: string;
    statement: string;
    traceSource: string;
    tone: 'neutral' | 'positive' | 'warning';
  }>;
}

export function useAutometria(initialVehicleId?: string, initialDays = 90) {
  const [vehicleId, setVehicleId] = useState<string | undefined>(initialVehicleId);
  const [days, setDays] = useState<number>(initialDays);
  const [data, setData] = useState<DashboardData | null>(null);
  const [user, setUser] = useState<{ id: string; name: string; email: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unauthenticated, setUnauthenticated] = useState(false);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const meRes = await fetch('/api/auth/me');
      const meJson = await meRes.json();
      if (!meJson.databaseConfigured) {
        setError('DATABASE_URL is not configured yet. Add your Neon PostgreSQL connection string to .env.local.');
        setLoading(false);
        return;
      }
      if (!meJson.user) {
        setUnauthenticated(true);
        setLoading(false);
        return;
      }
      setUser(meJson.user);
      setUnauthenticated(false);

      const params = new URLSearchParams({ days: String(days) });
      if (vehicleId) params.set('vehicleId', vehicleId);
      const res = await fetch(`/api/dashboard?${params.toString()}`);
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Failed to load dashboard');
      }
      const json = (await res.json()) as DashboardData;
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unexpected error');
    } finally {
      setLoading(false);
    }
  }, [vehicleId, days]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (active) await refresh();
    })();
    return () => {
      active = false;
    };
  }, [refresh]);

  return {
    data,
    user,
    loading,
    error,
    unauthenticated,
    vehicleId,
    setVehicleId,
    days,
    setDays,
    refresh,
  };
}
