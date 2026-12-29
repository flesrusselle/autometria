export interface ChargingCalculationInput {
  kwhConsumed: number; // Wall charger kWh or billed kWh
  electricityPricePhp: number;
  chargingLossFactor?: number; // e.g. 1.10 means 10% charging loss
  isMeasuredWallKwh?: boolean;
  initialSocPercent?: number | null;
  finalSocPercent?: number | null;
  usableBatteryKwh?: number | null;
}

export interface ChargingCalculationResult {
  totalCostPhp: number;
  estimatedBatteryAddedKwh: number | null;
  estimatedGridKwh: number;
}

function round(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

/**
 * Separates measured wall-charger electricity from estimated battery energy added.
 */
export function calculateChargingMetrics(
  input: ChargingCalculationInput
): ChargingCalculationResult {
  const lossFactor = input.chargingLossFactor && input.chargingLossFactor >= 1 ? input.chargingLossFactor : 1.1;
  const totalCostPhp = round(input.kwhConsumed * input.electricityPricePhp, 2);

  let estimatedBatteryAddedKwh: number | null = null;
  if (
    input.initialSocPercent !== null &&
    input.initialSocPercent !== undefined &&
    input.finalSocPercent !== null &&
    input.finalSocPercent !== undefined &&
    input.usableBatteryKwh &&
    input.finalSocPercent >= input.initialSocPercent
  ) {
    estimatedBatteryAddedKwh = round(
      ((input.finalSocPercent - input.initialSocPercent) / 100) * input.usableBatteryKwh,
      3
    );
  } else if (input.isMeasuredWallKwh !== false) {
    estimatedBatteryAddedKwh = round(input.kwhConsumed / lossFactor, 3);
  }

  return {
    totalCostPhp,
    estimatedBatteryAddedKwh,
    estimatedGridKwh: round(input.kwhConsumed, 3),
  };
}

export interface HybridEfficiencySummary {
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
}

/**
 * Computes separate EV & HEV efficiencies and a unified PHP/km ownership energy cost.
 * Never combines gasoline and electricity into a misleading km/L figure.
 */
export function calculateHybridEfficiency(input: {
  evDistanceKm: number;
  hevDistanceKm: number;
  totalDistanceKm?: number;
  totalFuelLiters: number;
  totalElectricityKwh: number;
  totalFuelCostPhp: number;
  totalElectricityCostPhp: number;
}): HybridEfficiencySummary {
  const totalDistanceKm =
    input.totalDistanceKm !== undefined
      ? Math.max(0, input.totalDistanceKm)
      : Math.max(0, input.evDistanceKm + input.hevDistanceKm);

  const evDistanceKm = Math.max(0, input.evDistanceKm);
  const hevDistanceKm = Math.max(0, input.hevDistanceKm);
  const evSharePercent = totalDistanceKm > 0 ? round((evDistanceKm / totalDistanceKm) * 100, 1) : 0;

  const hevFuelEconomyKmPerL =
    input.totalFuelLiters > 0 && hevDistanceKm > 0
      ? round(hevDistanceKm / input.totalFuelLiters, 2)
      : null;

  const evEfficiencyKwhPer100Km =
    input.totalElectricityKwh > 0 && evDistanceKm > 0
      ? round((input.totalElectricityKwh / evDistanceKm) * 100, 2)
      : null;

  const totalEnergyCostPhp = round(input.totalFuelCostPhp + input.totalElectricityCostPhp, 2);
  const energyCostPerKmPhp =
    totalDistanceKm > 0 ? round(totalEnergyCostPhp / totalDistanceKm, 2) : null;

  return {
    totalDistanceKm: round(totalDistanceKm, 2),
    evDistanceKm: round(evDistanceKm, 2),
    hevDistanceKm: round(hevDistanceKm, 2),
    evSharePercent,
    totalFuelLiters: round(input.totalFuelLiters, 2),
    totalElectricityKwh: round(input.totalElectricityKwh, 2),
    totalFuelCostPhp: round(input.totalFuelCostPhp, 2),
    totalElectricityCostPhp: round(input.totalElectricityCostPhp, 2),
    totalEnergyCostPhp,
    hevFuelEconomyKmPerL,
    evEfficiencyKwhPer100Km,
    energyCostPerKmPhp,
  };
}

export interface AutoChargeDetectionResult {
  detected: boolean;
  initialSocPercent: number | null;
  finalSocPercent: number | null;
  socGainedPercent: number;
  estimatedBatteryAddedKwh: number;
  estimatedWallKwh: number;
}

/**
 * Automatically detects a plug-in charging session without mistaking HEV
 * expressway regeneration or BMS balancing for wall charging:
 * - Never triggers during an active drive (isDrivingEnd = true).
 * - When parked (odometerDeltaKm <= 0.5 km and previous state is not 'driving'): requires >= 15% SOC gain.
 * - When odometer moved / unknown / previous state was 'driving' (e.g. missed trip_end): requires >= 30% SOC gain.
 */
export function detectAutomaticCharge(input: {
  prevSocPct?: number | null;
  currSocPct?: number | null;
  prevOdometerKm?: number | null;
  currOdometerKm?: number | null;
  prevVehicleState?: string | null;
  isDrivingEnd?: boolean;
  usableBatteryKwh?: number;
  chargingLossFactor?: number;
}): AutoChargeDetectionResult {
  const usableKwh = input.usableBatteryKwh ?? 6.6;
  const lossFactor =
    input.chargingLossFactor && input.chargingLossFactor >= 1
      ? input.chargingLossFactor
      : 1.1;

  const socDelta =
    input.prevSocPct !== null &&
    input.prevSocPct !== undefined &&
    input.currSocPct !== null &&
    input.currSocPct !== undefined
      ? input.currSocPct - input.prevSocPct
      : 0;

  if (input.isDrivingEnd) {
    return {
      detected: false,
      initialSocPercent: input.prevSocPct ?? null,
      finalSocPercent: input.currSocPct ?? null,
      socGainedPercent: 0,
      estimatedBatteryAddedKwh: 0,
      estimatedWallKwh: 0,
    };
  }

  const hasOdo =
    input.prevOdometerKm !== null &&
    input.prevOdometerKm !== undefined &&
    input.currOdometerKm !== null &&
    input.currOdometerKm !== undefined;

  const odoDelta = hasOdo ? Math.abs(input.currOdometerKm! - input.prevOdometerKm!) : null;
  const isParkedBetweenReadings =
    odoDelta !== null && odoDelta <= 0.5 && input.prevVehicleState !== 'driving';
  const minSocGain = isParkedBetweenReadings ? 15 : 30;

  if (socDelta < minSocGain) {
    return {
      detected: false,
      initialSocPercent: input.prevSocPct ?? null,
      finalSocPercent: input.currSocPct ?? null,
      socGainedPercent: 0,
      estimatedBatteryAddedKwh: 0,
      estimatedWallKwh: 0,
    };
  }

  const estimatedBatteryAddedKwh = round((socDelta / 100) * usableKwh, 3);
  const estimatedWallKwh = round(estimatedBatteryAddedKwh * lossFactor, 3);

  return {
    detected: true,
    initialSocPercent: input.prevSocPct ?? null,
    finalSocPercent: input.currSocPct ?? null,
    socGainedPercent: round(socDelta, 2),
    estimatedBatteryAddedKwh,
    estimatedWallKwh,
  };
}
