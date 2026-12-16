import { describe, expect, it } from 'vitest';
import {
  computeMonthlyStats,
  computeWeeklyStats,
  getMondayToSundayWindow,
} from '../weekly-stats';
import { computeTripEnergySplit } from '@/lib/server/vehicle-metrics';

describe('getMondayToSundayWindow', () => {
  it('computes Monday 00:00 to Sunday 23:59:59.999 in Asia/Manila (UTC+8)', () => {
    // 2026-12-16T11:41:00Z is Wednesday Dec 16, 2026 19:41 Asia/Manila
    const ref = new Date('2026-12-16T11:41:00.000Z');
    const win = getMondayToSundayWindow(ref, 0, 480);

    // Monday Dec 14 00:00 +08:00 == Dec 13 16:00:00Z
    expect(win.weekStart.toISOString()).toBe('2026-12-13T16:00:00.000Z');
    // Sunday Dec 20 23:59:59.999 +08:00 == Dec 20 15:59:59.999Z
    expect(win.weekEnd.toISOString()).toBe('2026-12-20T15:59:59.999Z');
    expect(win.weekLabel).toBe('Dec 14 – Dec 20, 2026');
  });

  it('handles Sunday correctly as the end of the current Mon–Sun week', () => {
    // Sunday Dec 20, 2026 20:00 +08:00 == Dec 20 12:00:00Z
    const ref = new Date('2026-12-20T12:00:00.000Z');
    const win = getMondayToSundayWindow(ref, 0, 480);
    expect(win.weekLabel).toBe('Dec 14 – Dec 20, 2026');
  });
});

describe('computeWeeklyStats', () => {
  it('aggregates distance, odometer range, driving time, fuel, and WoW delta from records', () => {
    const window = getMondayToSundayWindow(new Date('2026-12-16T11:41:00.000Z'), 0, 480);
    const stats = computeWeeklyStats({
      window,
      trips: [
        {
          startTime: new Date('2026-12-14T01:00:00.000Z'), // Mon 09:00 +08
          distanceKm: 30,
          evDistanceKm: 18,
          hevDistanceKm: 12,
          durationMinutes: 45,
          startOdometerKm: 1200,
          endOdometerKm: 1230,
          estimatedFuelLiters: 0.6,
          estimatedElectricityKwh: 2.43,
          estimatedCostPhp: 58.2,
        },
        {
          startTime: new Date('2026-12-16T05:00:00.000Z'), // Wed 13:00 +08
          distanceKm: 20,
          evDistanceKm: 20,
          hevDistanceKm: 0,
          durationMinutes: 30,
          startOdometerKm: 1230,
          endOdometerKm: 1250,
          estimatedFuelLiters: 0,
          estimatedElectricityKwh: 2.7,
          estimatedCostPhp: 32.4,
        },
        // Previous week trip
        {
          startTime: new Date('2026-12-09T05:00:00.000Z'),
          distanceKm: 40,
          evDistanceKm: 20,
          hevDistanceKm: 20,
          durationMinutes: 60,
          startOdometerKm: 1160,
          endOdometerKm: 1200,
          estimatedFuelLiters: 1.0,
          estimatedElectricityKwh: 2.7,
          estimatedCostPhp: 90,
        },
      ],
      fuelTransactions: [
        {
          transactionDate: new Date('2026-12-15T06:00:00.000Z'),
          liters: 40.491,
          amountPhp: 2350,
        },
      ],
      chargingSessions: [],
      expenses: [
        {
          expenseDate: new Date('2026-12-15T06:00:00.000Z'),
          amountPhp: 2350,
        },
      ],
    });

    expect(stats.tripCount).toBe(2);
    expect(stats.totalDistanceKm).toBe(50);
    expect(stats.evDistanceKm).toBe(38);
    expect(stats.hevDistanceKm).toBe(12);
    expect(stats.evSharePct).toBe(76);
    expect(stats.totalDrivingMinutes).toBe(75);
    expect(stats.startOdometerKm).toBe(1200);
    expect(stats.endOdometerKm).toBe(1250);
    expect(stats.estimatedFuelConsumedL).toBe(0.6);
    expect(stats.hevKmPerL).toBe(20);
    expect(stats.hevLPerKm).toBe(0.05);
    expect(stats.actualFuelPurchasedL).toBe(40.49);
    expect(stats.distanceDeltaPct).toBe(25);
    expect(stats.dailyBreakdown).toHaveLength(7);
    expect(stats.dailyBreakdown[0].dayLabel).toBe('Mon');
    expect(stats.dailyBreakdown[0].distanceKm).toBe(30);
    expect(stats.dailyBreakdown[2].dayLabel).toBe('Wed');
    expect(stats.dailyBreakdown[2].distanceKm).toBe(20);
  });
});

describe('computeMonthlyStats', () => {
  it('computes calendar month totals and month-over-month delta', () => {
    const monthly = computeMonthlyStats({
      referenceDate: new Date('2026-12-16T11:41:00.000Z'),
      monthOffset: 0,
      trips: [
        {
          startTime: new Date('2026-12-14T01:00:00.000Z'),
          distanceKm: 50,
          evDistanceKm: 30,
          hevDistanceKm: 20,
          durationMinutes: 60,
          startOdometerKm: 1200,
          endOdometerKm: 1250,
          estimatedFuelLiters: 1.0,
          estimatedElectricityKwh: 4.05,
          estimatedCostPhp: 100,
        },
        {
          startTime: new Date('2026-11-15T01:00:00.000Z'),
          distanceKm: 40,
          evDistanceKm: 20,
          hevDistanceKm: 20,
          durationMinutes: 50,
          startOdometerKm: 1160,
          endOdometerKm: 1200,
          estimatedFuelLiters: 1.0,
          estimatedElectricityKwh: 2.7,
          estimatedCostPhp: 90,
        },
      ],
      expenses: [
        {
          expenseDate: new Date('2026-12-14T01:00:00.000Z'),
          amountPhp: 200,
        },
      ],
    });

    expect(monthly.monthLabel).toBe('December 2026');
    expect(monthly.totalDistanceKm).toBe(50);
    expect(monthly.evSharePct).toBe(60);
    expect(monthly.distanceDeltaPct).toBe(25);
    expect(monthly.costPerKmPhp).toBe(4);
  });
});

describe('computeTripEnergySplit', () => {
  it('computes EV/HEV split using vehicle specs and calibrated HEV km/L', () => {
    const split = computeTripEnergySplit({
      distanceKm: 25,
      startSocPercent: 80,
      endSocPercent: 60,
      metrics: {
        tankCapacityLiters: 48,
        usableBatteryKwh: 6.6,
        evEfficiencyKwhPer100Km: 13.5,
        ratedFuelEconomyKmPerL: 26.3,
        calibratedHevKmPerL: 20,
        effectiveHevKmPerL: 20,
        fuelEconomySource: 'calibrated_refuels',
      },
      actualFuelPricePhp: 60,
      electricityRatePhp: 12,
    });

    expect(split.estimatedElectricityKwh).toBe(1.32);
    expect(split.evDistanceKm).toBe(9.78);
    expect(split.hevDistanceKm).toBe(15.22);
    expect(split.estimatedFuelLiters).toBe(0.761);
    expect(split.estimatedCostPhp).toBe(61.5);
  });
});
