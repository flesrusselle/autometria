import { describe, it, expect } from 'vitest';
import {
  calculateFuelAttribution,
  calculateFullToFullEconomy,
  detectAutomaticRefuel,
} from '../fuel-accounting';
import {
  calculateChargingMetrics,
  calculateHybridEfficiency,
  detectAutomaticCharge,
} from '../energy';
import {
  reconstructTripsFromSnapshots,
  mergeTwoTrips,
} from '../trip-reconstruction';
import {
  validateSnapshotQuality,
  validateTripQuality,
  validateFuelTransactionMath,
} from '../quality';
import { formatDateTime, formatTripName, formatDuration, maskIdentifier } from '../../format';
import {
  calculateDmiOptimizer,
  calibrateRealWorldRange,
  analyzeTpms,
  forecastDaysToMaintenance,
  calculateFuelBurnForecast,
  scoreTripEfficiency,
  analyzeDrivingPatterns,
  findShortStopMergeCandidates,
  analyzeBatteryHealthTrend,
  classifyTripPowertrainMode,
} from '../intelligence';
import { computeTripEnergySplit } from '../../server/vehicle-metrics';
import { isPlausibleBackfillDistance } from '../../server/trip-backfill';
import { parseTelegramCommandArgs } from '../../server/telegram';
import { parsePelco2ResidentialRateFromHtml } from '../../server/pelco2';
import {
  buildEfficiencyChartSeries,
  buildChargingChartSeries,
  buildSnapshotSocFuelSeries,
} from '../chart-series';

describe('Fuel Accounting & Attribution', () => {
  it('calculates full-to-full fuel economy separating EV distance', () => {
    const res = calculateFullToFullEconomy({
      previousFullOdometerKm: 10000,
      currentFullOdometerKm: 10850,
      litersRefueled: 25,
      evDistanceBetweenKm: 250,
    });
    expect(res.totalDistanceKm).toBe(850);
    expect(res.hevDistanceKm).toBe(600);
    expect(res.overallKmPerL).toBe(34);
    expect(res.hevKmPerL).toBe(24);
  });

  it('attributes PHEV fuel consumption only to HEV distance when split is available', () => {
    const res = calculateFuelAttribution({
      tankCapacityLiters: 48,
      ratedFuelEconomyKmPerL: 25,
      litersPurchased: 20,
      pricePerLiterPhp: 60,
      refillType: 'partial',
      fuelLevelBeforePct: 25, // 12L
      fuelLevelAfterPct: 66.67, // ~32L
      startOdometerKm: 12000,
      currentOdometerKm: 12450,
      hevDistanceInPeriodKm: 250,
      evDistanceInPeriodKm: 200,
      purchaseDate: new Date('2026-11-25T00:00:00Z'),
      now: new Date('2026-12-02T00:00:00Z'),
    });
    expect(res.totalDistanceSincePurchaseKm).toBe(450);
    expect(res.estimatedFuelConsumedL).toBe(10); // 250 / 25
    expect(res.estimatedRemainingFuelL).toBeCloseTo(22, 1);
    expect(res.estimatedRemainingValuePhp).toBeCloseTo(1320, 0);
    expect(res.daysSinceRefueling).toBe(7);
    expect(res.confidence).toBe('medium');
  });

  it('handles full tank refueling and calculates remaining range', () => {
    const res = calculateFuelAttribution({
      tankCapacityLiters: 48,
      ratedFuelEconomyKmPerL: 26,
      litersPurchased: 30,
      pricePerLiterPhp: 58,
      refillType: 'full',
      startOdometerKm: 5000,
      currentOdometerKm: 5260,
      hevDistanceInPeriodKm: 260,
      evDistanceInPeriodKm: 0,
      purchaseDate: new Date('2026-12-01T00:00:00Z'),
      now: new Date('2026-12-02T00:00:00Z'),
    });
    expect(res.estimatedFuelConsumedL).toBe(10);
    expect(res.estimatedRemainingFuelL).toBe(38);
    expect(res.estimatedRemainingRangeKm).toBe(988);
  });

  it('auto-detects refueling when fuel % jumps between snapshots', () => {
    const res = detectAutomaticRefuel({
      prevFuelPct: 32,
      currFuelPct: 98,
      prevFuelRangeKm: 340,
      currFuelRangeKm: 1050,
      tankCapacityLiters: 48,
    });
    expect(res.detected).toBe(true);
    expect(res.refillType).toBe('full');
    expect(res.fuelPctGained).toBe(66);
    expect(res.estimatedLitersAdded).toBeCloseTo(31.68, 1);

    const noRefuel = detectAutomaticRefuel({
      prevFuelPct: 60,
      currFuelPct: 58,
    });
    expect(noRefuel.detected).toBe(false);
  });
});

describe('Energy & Hybrid Efficiency', () => {
  it('separates measured wall kWh from estimated battery energy added', () => {
    const res = calculateChargingMetrics({
      kwhConsumed: 5.5,
      electricityPricePhp: 11.5,
      chargingLossFactor: 1.1,
      isMeasuredWallKwh: true,
    });
    expect(res.totalCostPhp).toBe(63.25);
    expect(res.estimatedGridKwh).toBe(5.5);
    expect(res.estimatedBatteryAddedKwh).toBe(5);
  });

  it('computes separate EV/HEV efficiencies and unified PHP/km', () => {
    const res = calculateHybridEfficiency({
      evDistanceKm: 400,
      hevDistanceKm: 600,
      totalFuelLiters: 24,
      totalElectricityKwh: 56,
      totalFuelCostPhp: 1440,
      totalElectricityCostPhp: 644,
    });
    expect(res.totalDistanceKm).toBe(1000);
    expect(res.evSharePercent).toBe(40);
    expect(res.hevFuelEconomyKmPerL).toBe(25);
    expect(res.evEfficiencyKwhPer100Km).toBe(14);
    expect(res.totalEnergyCostPhp).toBe(2084);
    expect(res.energyCostPerKmPhp).toBe(2.08);
  });

  it('auto-detects parked charging (>=10% when parked, >=20% across trip) and ignores driving regen', () => {
    const parkedCharge = detectAutomaticCharge({
      prevSocPct: 25,
      currSocPct: 100,
      prevOdometerKm: 3587,
      currOdometerKm: 3587,
      usableBatteryKwh: 6.6,
      chargingLossFactor: 1.1,
    });
    expect(parkedCharge.detected).toBe(true);
    expect(parkedCharge.socGainedPercent).toBe(75);
    expect(parkedCharge.estimatedBatteryAddedKwh).toBe(4.95);
    expect(parkedCharge.estimatedWallKwh).toBe(5.445);

    // Expressway HEV regen during trip_end should never log a plug-in charge
    const expresswayRegen = detectAutomaticCharge({
      prevSocPct: 20,
      currSocPct: 32,
      prevOdometerKm: 3587,
      currOdometerKm: 3630,
      isDrivingEnd: true,
    });
    expect(expresswayRegen.detected).toBe(false);

    // Small 10% jump when parked should be ignored (requires >= 15%)
    const smallParkedJump = detectAutomaticCharge({
      prevSocPct: 20,
      currSocPct: 30,
      prevOdometerKm: 3587,
      currOdometerKm: 3587,
      prevVehicleState: 'parked',
    });
    expect(smallParkedJump.detected).toBe(false);

    // Even a large 40% jump when odometer moved (e.g. missed trip_end on expressway) should be skipped
    const regenAcrossDrive = detectAutomaticCharge({
      prevSocPct: 20,
      currSocPct: 60,
      prevOdometerKm: 3587,
      currOdometerKm: 3635,
      prevVehicleState: 'driving',
    });
    expect(regenAcrossDrive.detected).toBe(false);

    // 57% jump (20% -> 77%) while parked should be detected
    const smClarkCharge = detectAutomaticCharge({
      prevSocPct: 20,
      currSocPct: 77,
      prevOdometerKm: 3587,
      currOdometerKm: 3587,
      prevVehicleState: 'parked',
    });
    expect(smClarkCharge.detected).toBe(true);
    expect(smClarkCharge.socGainedPercent).toBe(57);

    const noCharge = detectAutomaticCharge({ prevSocPct: 80, currSocPct: 72 });
    expect(noCharge.detected).toBe(false);
  });
});

describe('Trip Reconstruction & Merging', () => {
  it('reconstructs trips from ordered snapshots and classifies completeness', () => {
    const drafts = reconstructTripsFromSnapshots([
      {
        id: 's1',
        originalTimestamp: new Date('2026-12-02T00:00:00Z'),
        odometerKm: 12800,
        batterySocPercent: 90,
        evRangeKm: 50,
        fuelPercent: 75,
        fuelRangeKm: 800,
        vehicleState: 'driving',
        drivingMode: 'EV',
        locationLabel: 'Makati',
      },
      {
        id: 's2',
        originalTimestamp: new Date('2026-12-02T00:35:00Z'),
        odometerKm: 12822,
        batterySocPercent: 45,
        evRangeKm: 25,
        fuelPercent: 75,
        fuelRangeKm: 800,
        vehicleState: 'parked',
        drivingMode: 'EV',
        locationLabel: 'BGC',
      },
    ]);

    expect(drafts).toHaveLength(1);
    expect(drafts[0].distanceKm).toBe(22);
    expect(drafts[0].durationMinutes).toBe(35);
    expect(drafts[0].dataCompleteness).toBe('complete');
    expect(drafts[0].evDistanceKm).toBe(22);
    expect(drafts[0].hevDistanceKm).toBe(0);
  });

  it('merges two consecutive trips accurately', () => {
    const merged = mergeTwoTrips(
      {
        startTime: new Date('2026-12-02T00:00:00Z'),
        endTime: new Date('2026-12-02T00:20:00Z'),
        startOdometerKm: 100,
        endOdometerKm: 110,
        distanceKm: 10,
        evDistanceKm: 10,
        hevDistanceKm: 0,
        estimatedFuelLiters: 0,
        estimatedElectricityKwh: 1.4,
        estimatedCostPhp: 16.1,
        startLocation: 'Home',
        destination: 'Stop 1',
      },
      {
        startTime: new Date('2026-12-02T00:25:00Z'),
        endTime: new Date('2026-12-02T00:45:00Z'),
        startOdometerKm: 110,
        endOdometerKm: 125,
        distanceKm: 15,
        evDistanceKm: 5,
        hevDistanceKm: 10,
        estimatedFuelLiters: 0.4,
        estimatedElectricityKwh: 0.7,
        estimatedCostPhp: 32.05,
        startLocation: 'Stop 1',
        destination: 'Office',
      }
    );
    expect(merged.distanceKm).toBe(25);
    expect(merged.durationMinutes).toBe(45);
    expect(merged.startLocation).toBe('Home');
    expect(merged.destination).toBe('Office');
  });
});

describe('Data Quality & Timezone Checks', () => {
  it('flags odometer regression and implausible SOC', () => {
    const issues = validateSnapshotQuality({
      odometerKm: 9500,
      previousOdometerKm: 10000,
      batterySocPercent: 115,
      fuelPercent: -5,
      timestamp: new Date('2026-12-02T00:00:00Z'),
    });
    expect(issues.map((i) => i.code)).toEqual([
      'odometer_regression',
      'implausible_soc',
      'implausible_fuel_pct',
    ]);
  });

  it('detects impossible timestamps and duplicate trips', () => {
    const start = new Date('2026-12-02T01:00:00Z');
    const end = new Date('2026-12-02T00:30:00Z');
    const issues = validateTripQuality({
      startTime: start,
      endTime: end,
      distanceKm: -3,
    });
    expect(issues.map((i) => i.code)).toContain('impossible_timestamps');
    expect(issues.map((i) => i.code)).toContain('negative_distance');

    const dupIssues = validateTripQuality({
      startTime: new Date('2026-12-02T00:00:00Z'),
      endTime: new Date('2026-12-02T00:30:00Z'),
      distanceKm: 12.5,
      existingTrips: [
        {
          startTime: new Date('2026-12-02T00:00:20Z'),
          endTime: new Date('2026-12-02T00:30:10Z'),
          distanceKm: 12.5,
        },
      ],
    });
    expect(dupIssues.map((i) => i.code)).toContain('duplicate_trip');
  });

  it('validates fuel math mismatch', () => {
    const issues = validateFuelTransactionMath({
      amountPhp: 1500,
      liters: 10,
      pricePerLiterPhp: 60,
    });
    expect(issues[0].code).toBe('fuel_math_mismatch');
  });

  it('formats UTC timestamp in Asia/Manila as DD MMM YYYY, 12-hour', () => {
    const formatted = formatDateTime('2026-12-02T02:30:00Z', 'Asia/Manila', '12h');
    expect(formatted).toContain('02 Dec 2026');
    expect(formatted).toContain('10:30 AM');
  });

  it('formats trip name as YYYYMMDD · hh:mm AM/PM and duration', () => {
    const name = formatTripName('2026-12-02T09:20:00Z', 'Asia/Manila', '12h');
    expect(name).toBe('20261202 · 05:20 PM');
    expect(formatDuration(95)).toBe('1h 35m');
    expect(formatDuration(35)).toBe('35m');
    expect(maskIdentifier('owner12345@gmail.com')).toBe('own*****45@gmail.com');
    expect(maskIdentifier('123456789')).toBe('123****89');
  });
});

describe('Intelligence Engine (DM-i, Range, TPMS, Burn, Scoring)', () => {
  it('computes DM-i EV vs HEV savings and real-world range calibration', () => {
    const opt = calculateDmiOptimizer({
      evDistanceKm: 300,
      hevDistanceKm: 400,
      totalElectricityCostPhp: 450,
      totalFuelCostPhp: 1000,
      lowSocTrips: 2,
      totalTrips: 10,
    });
    expect(opt.evCostPerKmPhp).toBe(1.5);
    expect(opt.hevCostPerKmPhp).toBe(2.5);
    expect(opt.savingsPerKmPhp).toBe(1);
    expect(opt.potentialMonthlySavingsPhp).toBe(100);

    const cal = calibrateRealWorldRange({
      ratedEvRangeKm: 55,
      usableBatteryKwh: 6.6,
      actualEvEfficiencyKwhPer100Km: 15,
      ratedFuelEconomyKmPerL: 26.3,
      actualHevKmPerL: 24.0,
    });
    expect(cal.calibratedEvRangeKm).toBe(44);
    expect(cal.evVariancePct).toBe(-20);
  });

  it('detects low/high TPMS pressure (35 PSI standard) and forecasts maintenance/refuel', () => {
    const tpms = analyzeTpms({ fl: 242, fr: 242, rl: 205, rr: 242 }, 35);
    expect(tpms.hasAlert).toBe(true);
    expect(tpms.lowTires).toContain('RL');

    const highTpms = analyzeTpms({ fl: 42, fr: 36, rl: 36, rr: 36 }, 35);
    expect(highTpms.hasAlert).toBe(true);
    expect(highTpms.highTires).toContain('FL');

    const all34Tpms = analyzeTpms({ fl: 34, fr: 34, rl: 34, rr: 34 }, 35);
    expect(all34Tpms.hasAlert).toBe(true);
    expect(all34Tpms.allSlightlyLow).toBe(true);
    expect(all34Tpms.slightlyLowTires).toEqual(['FL', 'FR', 'RL', 'RR']);
    expect(all34Tpms.summary).toContain('34 PSI');

    const all35Tpms = analyzeTpms({ fl: 35, fr: 35, rl: 35, rr: 35 }, 35);
    expect(all35Tpms.hasAlert).toBe(false);
    expect(all35Tpms.allSlightlyLow).toBe(false);

    const patterns = analyzeDrivingPatterns([
      { startTime: new Date('2026-12-02T01:00:00Z'), distanceKm: 20, evDistanceKm: 20 }, // Wed 9am PH
      { startTime: new Date('2026-12-05T02:00:00Z'), distanceKm: 80, evDistanceKm: 20 }, // Sat 10am PH
    ]);
    expect(patterns.weekdayTrips).toBe(1);
    expect(patterns.weekendTrips).toBe(1);
    expect(patterns.weekdayEvSharePct).toBe(100);
    expect(patterns.weekendEvSharePct).toBe(25);
    expect(patterns.peakWindow).toBe('Morning');

    expect(
      forecastDaysToMaintenance({
        currentOdometerKm: 14400,
        dueOdometerKm: 15000,
        avgDailyDistanceKm: 30,
      })
    ).toBe(20);

    const burn = calculateFuelBurnForecast({
      estimatedRemainingFuelL: 30,
      totalFuelConsumedL: 15,
      windowDays: 10,
    });
    expect(burn.burnRateLPerDay).toBe(1.5);
    expect(burn.estimatedDaysToRefuel).toBe(20);
  });

  it('scores trip efficiency and flags high-cost anomalies', () => {
    const pending = scoreTripEfficiency({
      distanceKm: 0,
      costPerKmPhp: null,
      baselineCostPerKmPhp: 1.6,
      evSharePct: 0,
    });
    expect(pending.score).toBeNull();

    const normal = scoreTripEfficiency({
      distanceKm: 20,
      costPerKmPhp: 1.5,
      baselineCostPerKmPhp: 1.6,
      evSharePct: 80,
    });
    expect(normal.isAnomaly).toBe(false);
    expect(normal.score).toBeGreaterThan(80);

    const anomaly = scoreTripEfficiency({
      distanceKm: 20,
      costPerKmPhp: 2.8,
      baselineCostPerKmPhp: 1.6,
      evSharePct: 10,
    });
    expect(anomaly.isAnomaly).toBe(true);
    expect(anomaly.score).toBeLessThan(60);

    const mergePairs = findShortStopMergeCandidates([
      {
        id: 't2',
        startTime: new Date('2026-12-03T02:35:00Z'),
        endTime: new Date('2026-12-03T02:50:00Z'),
        distanceKm: 8,
      },
      {
        id: 't1',
        startTime: new Date('2026-12-03T02:00:00Z'),
        endTime: new Date('2026-12-03T02:28:00Z'),
        distanceKm: 12,
      },
    ]);
    expect(mergePairs).toHaveLength(1);
    expect(mergePairs[0].gapMinutes).toBe(7);
    expect(mergePairs[0].combinedDistanceKm).toBe(20);

    const health = analyzeBatteryHealthTrend([
      {
        startTime: new Date('2026-12-03T02:00:00Z'),
        distanceKm: 20,
        evDistanceKm: 20,
        startSocPercent: 90,
        endSocPercent: 50,
      },
    ]);
    expect(health).toHaveLength(1);
    expect(health[0].avgKmPer1PctSoc).toBe(0.5);
    expect(health[0].estimatedFullEvRangeKm).toBe(50);

    expect(
      classifyTripPowertrainMode({ distanceKm: 15, evDistanceKm: 15, hevDistanceKm: 0 }).mode
    ).toBe('Pure EV');
    expect(
      classifyTripPowertrainMode({ distanceKm: 15, evDistanceKm: 0, hevDistanceKm: 15 }).mode
    ).toBe('Pure HEV');
    expect(
      classifyTripPowertrainMode({ distanceKm: 20, evDistanceKm: 12, hevDistanceKm: 8 }).mode
    ).toBe('EV + HEV Mix');
    expect(
      classifyTripPowertrainMode({ distanceKm: 0.5, evDistanceKm: 0.25, hevDistanceKm: 0.25 }).mode
    ).toBe('EV + HEV Mix');

    const mixSplit = computeTripEnergySplit({
      distanceKm: 20,
      startSocPercent: 80,
      endSocPercent: 60,
      metrics: {
        tankCapacityLiters: 48,
        calibratedUsableTankLiters: null,
        effectiveTankCapacityLiters: 48,
        usableBatteryKwh: 6.6,
        evEfficiencyKwhPer100Km: 13.5,
        ratedFuelEconomyKmPerL: 26.3,
        calibratedHevKmPerL: null,
        effectiveHevKmPerL: 26.3,
        fuelEconomySource: 'vehicle_specs',
      },
      actualFuelPricePhp: 60,
      electricityRatePhp: 11.5,
    });
    expect(mixSplit.estimatedElectricityKwh).toBe(1.32);
    expect(mixSplit.evDistanceKm).toBe(9.78);
    expect(mixSplit.hevDistanceKm).toBe(10.22);
    expect(mixSplit.estimatedFuelLiters).toBe(0.389);
    expect(mixSplit.estimatedCostPhp).toBe(38.52);
    expect(mixSplit.hevDistanceKm / mixSplit.estimatedFuelLiters).toBeCloseTo(26.3, 0);
  });

  it('parses Telegram quoted command args and PELCO II residential rate HTML', () => {
    expect(parseTelegramCommandArgs('/fuel 1800 "shell clark"')).toEqual({
      cmd: '/fuel',
      args: ['1800', 'shell clark'],
    });
    expect(parseTelegramCommandArgs('/charge 185.79 5.63 "WeCharge SM Clark"')).toEqual({
      cmd: '/charge',
      args: ['185.79', '5.63', 'WeCharge SM Clark'],
    });

    const sampleHtml = `
      <table>
        <tr><td>RESIDENTIAL</td><td>NOVEMBER 2026</td><td>DECEMBER 2026</td></tr>
        <tr><td>RESIDENTIAL</td><td>: 11.3821</td><td>: 10.9119</td></tr>
      </table>
    `;
    const pelco = parsePelco2ResidentialRateFromHtml(sampleHtml);
    expect(pelco).not.toBeNull();
    expect(pelco?.ratePhpPerKwh).toBe(10.9119);
    expect(pelco?.periodLabel).toBe('DECEMBER 2026');

    const effSeries = buildEfficiencyChartSeries([
      {
        startTime: '2026-12-28T02:00:00Z',
        startLocation: 'Home',
        destination: 'SM Clark',
        distanceKm: '20',
        evDistanceKm: '10',
        hevDistanceKm: '10',
        estimatedFuelLiters: '0.38',
        estimatedElectricityKwh: '1.35',
        costPerKmPhp: '1.92',
      },
      {
        startTime: '2026-12-29T02:00:00Z',
        distanceKm: '0',
      },
    ]);
    expect(effSeries).toHaveLength(1);
    expect(effSeries[0].hevKmPerL).toBeCloseTo(26.32, 1);
    expect(effSeries[0].evKwhPer100Km).toBe(13.5);

    const chgSeries = buildChargingChartSeries([
      {
        sessionDate: '2026-12-29T04:00:00Z',
        location: 'WeCharge SM Clark',
        chargingSource: 'public',
        kwhConsumed: '5.63',
        totalCostPhp: '185.79',
        electricityPricePhp: '33.00',
      },
    ]);
    expect(chgSeries).toHaveLength(1);
    expect(chgSeries[0].ratePhpPerKwh).toBe(33);

    const socSeries = buildSnapshotSocFuelSeries([
      { originalTimestamp: '2026-12-29T01:00:00Z', batterySocPercent: '77', fuelPercent: null },
    ]);
    expect(socSeries[0].soc).toBe(77);
    expect(socSeries[0].fuel).toBeNull();

    // Short 1.2 km EV trip with 0% integer SOC drop (77% -> 77%) stays Pure EV
    const shortEv = computeTripEnergySplit({
      distanceKm: 1.2,
      startSocPercent: 77,
      endSocPercent: 77,
      metrics: {
        tankCapacityLiters: 48,
        calibratedUsableTankLiters: null,
        effectiveTankCapacityLiters: 48,
        usableBatteryKwh: 6.6,
        evEfficiencyKwhPer100Km: 13.5,
        ratedFuelEconomyKmPerL: 26.3,
        calibratedHevKmPerL: null,
        effectiveHevKmPerL: 26.3,
        fuelEconomySource: 'vehicle_specs',
      },
      actualFuelPricePhp: 60,
      electricityRatePhp: 10.91,
    });
    expect(shortEv.evDistanceKm).toBe(1.2);
    expect(shortEv.hevDistanceKm).toBe(0);
    expect(shortEv.estimatedFuelLiters).toBe(0);

    // Backfill guard rejects multi-trip 15km gap on a 5-min trip or >3h gap
    expect(
      isPlausibleBackfillDistance({ distanceKm: 15, tripDurationMinutes: 5, gapSinceEndMinutes: 10 })
    ).toBe(false);
    expect(
      isPlausibleBackfillDistance({ distanceKm: 2, tripDurationMinutes: 5, gapSinceEndMinutes: 240 })
    ).toBe(false);
    expect(
      isPlausibleBackfillDistance({ distanceKm: 2, tripDurationMinutes: 5, gapSinceEndMinutes: 15 })
    ).toBe(true);
  });
});
