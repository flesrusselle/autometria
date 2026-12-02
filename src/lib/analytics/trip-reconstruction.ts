export interface SnapshotForTrip {
  id: string;
  originalTimestamp: Date;
  odometerKm: number | null;
  batterySocPercent: number | null;
  evRangeKm: number | null;
  fuelPercent: number | null;
  fuelRangeKm: number | null;
  vehicleState: string | null;
  drivingMode: string | null;
  locationLabel: string | null;
}

export interface ReconstructedTripDraft {
  startTime: Date;
  endTime: Date;
  durationMinutes: number;
  startOdometerKm: number | null;
  endOdometerKm: number | null;
  distanceKm: number;
  startSocPercent: number | null;
  endSocPercent: number | null;
  startEvRangeKm: number | null;
  endEvRangeKm: number | null;
  startFuelPercent: number | null;
  endFuelPercent: number | null;
  evDistanceKm: number;
  hevDistanceKm: number;
  estimatedElectricityKwh: number;
  estimatedFuelLiters: number;
  startLocation: string | null;
  destination: string | null;
  dataCompleteness: 'complete' | 'partial' | 'estimated' | 'manual';
  sourceSnapshotIds: string[];
}

function round(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

/**
 * Reconstructs trips from ordered vehicle snapshots without assuming missing updates
 * mean the vehicle was turned off.
 */
export function reconstructTripsFromSnapshots(
  snapshots: SnapshotForTrip[],
  options: {
    usableBatteryKwh?: number;
    ratedEvEfficiencyKwhPer100Km?: number;
    ratedFuelEconomyKmPerL?: number;
    minDistanceKm?: number;
  } = {}
): ReconstructedTripDraft[] {
  if (snapshots.length < 2) return [];

  const sorted = [...snapshots].sort(
    (a, b) => a.originalTimestamp.getTime() - b.originalTimestamp.getTime()
  );

  const usableBatteryKwh = options.usableBatteryKwh ?? 6.6;
  const evEff = options.ratedEvEfficiencyKwhPer100Km ?? 13.5;
  const fuelEcon = options.ratedFuelEconomyKmPerL ?? 26.3;
  const minDistance = options.minDistanceKm ?? 0.2;

  const drafts: ReconstructedTripDraft[] = [];

  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];

    if (prev.odometerKm === null || curr.odometerKm === null) continue;
    const distanceKm = round(curr.odometerKm - prev.odometerKm, 2);
    if (distanceKm < minDistance) continue;

    const durationMinutes = Math.max(
      1,
      Math.round(
        (curr.originalTimestamp.getTime() - prev.originalTimestamp.getTime()) / 60_000
      )
    );

    let estimatedElectricityKwh = 0;
    let evDistanceKm = 0;
    if (
      prev.batterySocPercent !== null &&
      curr.batterySocPercent !== null &&
      prev.batterySocPercent > curr.batterySocPercent
    ) {
      const socDrop = prev.batterySocPercent - curr.batterySocPercent;
      estimatedElectricityKwh = round((socDrop / 100) * usableBatteryKwh, 3);
      evDistanceKm = Math.min(distanceKm, round((estimatedElectricityKwh / evEff) * 100, 2));
    } else if (curr.drivingMode === 'EV' || prev.drivingMode === 'EV') {
      evDistanceKm = distanceKm;
      estimatedElectricityKwh = round((evDistanceKm / 100) * evEff, 3);
    }

    const hevDistanceKm = Math.max(0, round(distanceKm - evDistanceKm, 2));
    const estimatedFuelLiters =
      hevDistanceKm > 0 && fuelEcon > 0 ? round(hevDistanceKm / fuelEcon, 3) : 0;

    const hasAllTelemetry =
      prev.batterySocPercent !== null &&
      curr.batterySocPercent !== null &&
      prev.fuelPercent !== null &&
      curr.fuelPercent !== null;

    const dataCompleteness: ReconstructedTripDraft['dataCompleteness'] = hasAllTelemetry
      ? 'complete'
      : prev.batterySocPercent !== null || curr.batterySocPercent !== null
        ? 'partial'
        : 'estimated';

    drafts.push({
      startTime: prev.originalTimestamp,
      endTime: curr.originalTimestamp,
      durationMinutes,
      startOdometerKm: prev.odometerKm,
      endOdometerKm: curr.odometerKm,
      distanceKm,
      startSocPercent: prev.batterySocPercent,
      endSocPercent: curr.batterySocPercent,
      startEvRangeKm: prev.evRangeKm,
      endEvRangeKm: curr.evRangeKm,
      startFuelPercent: prev.fuelPercent,
      endFuelPercent: curr.fuelPercent,
      evDistanceKm,
      hevDistanceKm,
      estimatedElectricityKwh,
      estimatedFuelLiters,
      startLocation: prev.locationLabel,
      destination: curr.locationLabel,
      dataCompleteness,
      sourceSnapshotIds: [prev.id, curr.id],
    });
  }

  return drafts;
}

export function mergeTwoTrips(
  first: {
    startTime: Date;
    endTime: Date;
    startOdometerKm: number | null;
    endOdometerKm: number | null;
    distanceKm: number;
    evDistanceKm: number | null;
    hevDistanceKm: number | null;
    estimatedFuelLiters: number | null;
    estimatedElectricityKwh: number | null;
    estimatedCostPhp: number | null;
    startLocation: string | null;
    destination: string | null;
  },
  second: {
    startTime: Date;
    endTime: Date;
    startOdometerKm: number | null;
    endOdometerKm: number | null;
    distanceKm: number;
    evDistanceKm: number | null;
    hevDistanceKm: number | null;
    estimatedFuelLiters: number | null;
    estimatedElectricityKwh: number | null;
    estimatedCostPhp: number | null;
    startLocation: string | null;
    destination: string | null;
  }
) {
  const ordered = first.startTime <= second.startTime ? [first, second] : [second, first];
  const [a, b] = ordered;
  const distanceKm = round(a.distanceKm + b.distanceKm, 2);
  const durationMinutes = Math.max(
    1,
    Math.round((b.endTime.getTime() - a.startTime.getTime()) / 60_000)
  );
  const evDistanceKm = round((a.evDistanceKm ?? 0) + (b.evDistanceKm ?? 0), 2);
  const hevDistanceKm = round((a.hevDistanceKm ?? 0) + (b.hevDistanceKm ?? 0), 2);
  const estimatedFuelLiters = round(
    (a.estimatedFuelLiters ?? 0) + (b.estimatedFuelLiters ?? 0),
    4
  );
  const estimatedElectricityKwh = round(
    (a.estimatedElectricityKwh ?? 0) + (b.estimatedElectricityKwh ?? 0),
    4
  );
  const estimatedCostPhp = round((a.estimatedCostPhp ?? 0) + (b.estimatedCostPhp ?? 0), 2);

  return {
    startTime: a.startTime,
    endTime: b.endTime,
    durationMinutes,
    startOdometerKm: a.startOdometerKm,
    endOdometerKm: b.endOdometerKm,
    distanceKm,
    evDistanceKm,
    hevDistanceKm,
    estimatedFuelLiters,
    estimatedElectricityKwh,
    estimatedCostPhp,
    costPerKmPhp: distanceKm > 0 ? round(estimatedCostPhp / distanceKm, 2) : null,
    startLocation: a.startLocation,
    destination: b.destination,
  };
}
