export interface QualityIssue {
  code:
    | 'negative_distance'
    | 'impossible_timestamps'
    | 'odometer_regression'
    | 'implausible_soc'
    | 'implausible_fuel_pct'
    | 'duplicate_trip'
    | 'fuel_math_mismatch';
  severity: 'error' | 'warning';
  message: string;
}

export function validateSnapshotQuality(input: {
  odometerKm?: number | null;
  previousOdometerKm?: number | null;
  batterySocPercent?: number | null;
  fuelPercent?: number | null;
  timestamp: Date;
}): QualityIssue[] {
  const issues: QualityIssue[] = [];

  if (input.odometerKm !== null && input.odometerKm !== undefined) {
    if (input.odometerKm < 0) {
      issues.push({
        code: 'negative_distance',
        severity: 'error',
        message: `Odometer cannot be negative (${input.odometerKm} km).`,
      });
    }
    if (
      input.previousOdometerKm !== null &&
      input.previousOdometerKm !== undefined &&
      input.odometerKm < input.previousOdometerKm
    ) {
      issues.push({
        code: 'odometer_regression',
        severity: 'warning',
        message: `Odometer (${input.odometerKm} km) is lower than previous reading (${input.previousOdometerKm} km).`,
      });
    }
  }

  if (
    input.batterySocPercent !== null &&
    input.batterySocPercent !== undefined &&
    (input.batterySocPercent < 0 || input.batterySocPercent > 100)
  ) {
    issues.push({
      code: 'implausible_soc',
      severity: 'error',
      message: `Battery SOC (${input.batterySocPercent}%) must be between 0% and 100%.`,
    });
  }

  if (
    input.fuelPercent !== null &&
    input.fuelPercent !== undefined &&
    (input.fuelPercent < 0 || input.fuelPercent > 100)
  ) {
    issues.push({
      code: 'implausible_fuel_pct',
      severity: 'error',
      message: `Fuel level (${input.fuelPercent}%) must be between 0% and 100%.`,
    });
  }

  if (Number.isNaN(input.timestamp.getTime())) {
    issues.push({
      code: 'impossible_timestamps',
      severity: 'error',
      message: 'Snapshot timestamp is invalid.',
    });
  }

  return issues;
}

export function validateTripQuality(input: {
  startTime: Date;
  endTime: Date;
  distanceKm: number;
  startOdometerKm?: number | null;
  endOdometerKm?: number | null;
  existingTrips?: Array<{ startTime: Date; endTime: Date; distanceKm: number }>;
}): QualityIssue[] {
  const issues: QualityIssue[] = [];

  if (input.endTime.getTime() < input.startTime.getTime()) {
    issues.push({
      code: 'impossible_timestamps',
      severity: 'error',
      message: 'Trip end time cannot be earlier than start time.',
    });
  }

  if (input.distanceKm < 0) {
    issues.push({
      code: 'negative_distance',
      severity: 'error',
      message: `Trip distance cannot be negative (${input.distanceKm} km).`,
    });
  }

  if (
    input.startOdometerKm !== null &&
    input.startOdometerKm !== undefined &&
    input.endOdometerKm !== null &&
    input.endOdometerKm !== undefined &&
    input.endOdometerKm < input.startOdometerKm
  ) {
    issues.push({
      code: 'odometer_regression',
      severity: 'error',
      message: `Ending odometer (${input.endOdometerKm} km) is less than starting odometer (${input.startOdometerKm} km).`,
    });
  }

  if (input.existingTrips?.length) {
    const duplicate = input.existingTrips.some(
      (t) =>
        Math.abs(t.startTime.getTime() - input.startTime.getTime()) < 60_000 &&
        Math.abs(t.endTime.getTime() - input.endTime.getTime()) < 60_000 &&
        Math.abs(t.distanceKm - input.distanceKm) < 0.2
    );
    if (duplicate) {
      issues.push({
        code: 'duplicate_trip',
        severity: 'warning',
        message: 'A trip with matching timestamps and distance already exists.',
      });
    }
  }

  return issues;
}

export function validateFuelTransactionMath(input: {
  amountPhp: number;
  liters: number;
  pricePerLiterPhp: number;
}): QualityIssue[] {
  const issues: QualityIssue[] = [];
  if (input.liters <= 0 || input.amountPhp < 0 || input.pricePerLiterPhp <= 0) {
    issues.push({
      code: 'fuel_math_mismatch',
      severity: 'error',
      message: 'Fuel liters, price per liter, and amount must be positive.',
    });
    return issues;
  }
  const expected = input.liters * input.pricePerLiterPhp;
  if (Math.abs(expected - input.amountPhp) > Math.max(2, input.amountPhp * 0.03)) {
    issues.push({
      code: 'fuel_math_mismatch',
      severity: 'warning',
      message: `Entered amount (₱${input.amountPhp.toFixed(2)}) differs from liters × price (₱${expected.toFixed(2)}).`,
    });
  }
  return issues;
}
