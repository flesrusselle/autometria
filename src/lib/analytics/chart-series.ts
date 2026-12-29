import { formatDateOnly, toNumeric } from '@/lib/format';

export interface EfficiencyChartPoint {
  label: string;
  route: string;
  distanceKm: number;
  evDistanceKm: number;
  hevDistanceKm: number;
  evSharePct: number;
  hevKmPerL: number | null;
  hevLPerKm: number | null;
  evKwhPer100Km: number | null;
  costPerKmPhp: number | null;
}

export interface ChargingChartPoint {
  label: string;
  location: string;
  source: string;
  kwhConsumed: number;
  totalCostPhp: number;
  ratePhpPerKwh: number;
}

export interface SnapshotSocFuelPoint {
  label: string;
  soc: number | null;
  fuel: number | null;
}

function round(val: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

/**
 * Builds validated per-trip efficiency series (oldest -> newest),
 * keeping missing values as null so line charts never plot false 0s.
 */
export function buildEfficiencyChartSeries(
  trips: Array<Record<string, unknown>>,
  timezone = 'Asia/Manila'
): EfficiencyChartPoint[] {
  return [...trips]
    .sort(
      (a, b) =>
        new Date(String(a.startTime)).getTime() - new Date(String(b.startTime)).getTime()
    )
    .filter((t) => toNumeric(t.distanceKm as string | number | null) > 0)
    .map((t) => {
      const distanceKm = round(toNumeric(t.distanceKm as string | number | null), 1);
      const evDistanceKm = round(toNumeric(t.evDistanceKm as string | number | null), 1);
      const hevDistanceKm = round(toNumeric(t.hevDistanceKm as string | number | null), 1);
      const fuelL = toNumeric(t.estimatedFuelLiters as string | number | null);
      const kwh = toNumeric(t.estimatedElectricityKwh as string | number | null);
      const costPerKm = toNumeric(t.costPerKmPhp as string | number | null);

      const hevKmPerL =
        hevDistanceKm > 0 && fuelL > 0 ? round(hevDistanceKm / fuelL, 2) : null;
      const hevLPerKm =
        hevDistanceKm > 0 && fuelL > 0 ? round(fuelL / hevDistanceKm, 3) : null;
      const evKwhPer100Km =
        evDistanceKm > 0 && kwh > 0 ? round((kwh / evDistanceKm) * 100, 2) : null;

      return {
        label: formatDateOnly(String(t.startTime), timezone),
        route: `${(t.startLocation as string) || 'Origin'} → ${(t.destination as string) || 'Destination'}`,
        distanceKm,
        evDistanceKm,
        hevDistanceKm,
        evSharePct: distanceKm > 0 ? Math.round((evDistanceKm / distanceKm) * 100) : 0,
        hevKmPerL,
        hevLPerKm,
        evKwhPer100Km,
        costPerKmPhp: costPerKm > 0 ? round(costPerKm, 2) : null,
      };
    });
}

/**
 * Builds chronological charging series for Energy line charts.
 */
export function buildChargingChartSeries(
  sessions: Array<Record<string, unknown>>,
  timezone = 'Asia/Manila'
): ChargingChartPoint[] {
  return [...sessions]
    .sort(
      (a, b) =>
        new Date(String(a.sessionDate)).getTime() - new Date(String(b.sessionDate)).getTime()
    )
    .filter((c) => toNumeric(c.kwhConsumed as string | number | null) > 0)
    .map((c) => {
      const kwh = round(toNumeric(c.kwhConsumed as string | number | null), 2);
      const totalCost = round(toNumeric(c.totalCostPhp as string | number | null), 2);
      const storedRate = toNumeric(c.electricityPricePhp as string | number | null);
      const rate = storedRate > 0 ? round(storedRate, 2) : kwh > 0 ? round(totalCost / kwh, 2) : 0;

      return {
        label: formatDateOnly(String(c.sessionDate), timezone),
        location: (c.location as string) || 'Charger',
        source: String(c.chargingSource ?? 'home').toUpperCase(),
        kwhConsumed: kwh,
        totalCostPhp: totalCost,
        ratePhpPerKwh: rate,
      };
    });
}

/**
 * Builds snapshot SOC & Fuel % series preserving nulls so connectNulls
 * avoids false drops to 0% on partial snapshots.
 */
export function buildSnapshotSocFuelSeries(
  snapshots: Array<Record<string, unknown>>,
  timezone = 'Asia/Manila'
): SnapshotSocFuelPoint[] {
  return [...snapshots]
    .sort(
      (a, b) =>
        new Date(String(a.originalTimestamp)).getTime() -
        new Date(String(b.originalTimestamp)).getTime()
    )
    .filter(
      (s) =>
        (s.batterySocPercent !== null && s.batterySocPercent !== undefined) ||
        (s.fuelPercent !== null && s.fuelPercent !== undefined)
    )
    .map((s) => ({
      label: formatDateOnly(String(s.originalTimestamp), timezone),
      soc:
        s.batterySocPercent !== null && s.batterySocPercent !== undefined
          ? round(toNumeric(s.batterySocPercent as string | number), 1)
          : null,
      fuel:
        s.fuelPercent !== null && s.fuelPercent !== undefined
          ? round(toNumeric(s.fuelPercent as string | number), 1)
          : null,
    }));
}
