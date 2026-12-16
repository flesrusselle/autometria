import { eq, asc } from 'drizzle-orm';
import { requireDb } from '@/db';
import { trips } from '@/db/schema';
import { getLatestActualFuelPricePhp, getUserElectricityRatePhp } from '@/lib/server/pricing';
import {
  computeTripEnergySplit,
  getVehicleEffectiveMetrics,
  type VehicleEffectiveMetrics,
} from '@/lib/server/vehicle-metrics';
import { toNumeric } from '@/lib/format';

function splitEvHevForTrip(
  dist: number,
  startSocStr: string | null,
  endSocStr: string | null,
  metrics: VehicleEffectiveMetrics,
  actualFuelPrice: number | null,
  electricityRatePhp: number | null
) {
  const split = computeTripEnergySplit({
    distanceKm: dist,
    startSocPercent: startSocStr !== null ? toNumeric(startSocStr) : null,
    endSocPercent: endSocStr !== null ? toNumeric(endSocStr) : null,
    metrics,
    actualFuelPricePhp: actualFuelPrice,
    electricityRatePhp,
  });
  return {
    evDist: split.evDistanceKm,
    hevDist: split.hevDistanceKm,
    fuelL: split.estimatedFuelLiters,
    kwh: split.estimatedElectricityKwh,
    costPhp: split.estimatedCostPhp,
  };
}

/**
 * Walks a vehicle's trips chronologically and fills missing start/end odometer
 * readings whenever adjacent trips provide a valid odometer bracket.
 */
export async function backfillTripOdometerGaps(vehicleId: string, userId?: string): Promise<number> {
  const db = requireDb();
  const [actualFuelPrice, metrics, electricityRatePhp] = await Promise.all([
    getLatestActualFuelPricePhp(vehicleId),
    getVehicleEffectiveMetrics(vehicleId),
    userId ? getUserElectricityRatePhp(userId) : Promise.resolve(null),
  ]);
  const rows = await db
    .select()
    .from(trips)
    .where(eq(trips.vehicleId, vehicleId))
    .orderBy(asc(trips.startTime));

  let updatedCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const cur = rows[i];
    const prev = i > 0 ? rows[i - 1] : null;
    const next = i < rows.length - 1 ? rows[i + 1] : null;

    const curStart = cur.startOdometerKm !== null ? toNumeric(cur.startOdometerKm) : null;
    const curEnd = cur.endOdometerKm !== null ? toNumeric(cur.endOdometerKm) : null;

    // Case 1: Missing startOdo, but previous trip has endOdo
    if (curStart === null && curEnd !== null && prev?.endOdometerKm !== null && prev?.endOdometerKm !== undefined) {
      const prevEnd = toNumeric(prev.endOdometerKm);
      if (curEnd >= prevEnd) {
        const dist = Number((curEnd - prevEnd).toFixed(2));
        const split = splitEvHevForTrip(
          dist,
          cur.startSocPercent,
          cur.endSocPercent,
          metrics,
          actualFuelPrice,
          electricityRatePhp
        );
        await db
          .update(trips)
          .set({
            startOdometerKm: prevEnd.toString(),
            distanceKm: dist.toString(),
            hevDistanceKm: dist > 0 ? split.hevDist.toString() : null,
            evDistanceKm: dist > 0 ? split.evDist.toString() : null,
            estimatedElectricityKwh: split.kwh > 0 ? split.kwh.toString() : null,
            estimatedFuelLiters: split.fuelL > 0 ? split.fuelL.toString() : null,
            estimatedCostPhp: split.costPhp !== null && split.costPhp > 0 ? split.costPhp.toString() : null,
            costPerKmPhp: dist > 0 && split.costPhp !== null && split.costPhp > 0 ? (split.costPhp / dist).toFixed(4) : null,
            dataCompleteness: 'partial',
            updatedAt: new Date(),
          })
          .where(eq(trips.id, cur.id));
        cur.startOdometerKm = prevEnd.toString();
        cur.distanceKm = dist.toString();
        updatedCount += 1;
        continue;
      }
    }

    // Case 2: Has startOdo, missing endOdo, and next trip has startOdo
    if (curStart !== null && curEnd === null && next?.startOdometerKm !== null && next?.startOdometerKm !== undefined) {
      const nextStart = toNumeric(next.startOdometerKm);
      if (nextStart >= curStart) {
        const dist = Number((nextStart - curStart).toFixed(2));
        const split = splitEvHevForTrip(
          dist,
          cur.startSocPercent,
          cur.endSocPercent,
          metrics,
          actualFuelPrice,
          electricityRatePhp
        );
        await db
          .update(trips)
          .set({
            endOdometerKm: nextStart.toString(),
            distanceKm: dist.toString(),
            hevDistanceKm: dist > 0 ? split.hevDist.toString() : null,
            evDistanceKm: dist > 0 ? split.evDist.toString() : null,
            estimatedElectricityKwh: split.kwh > 0 ? split.kwh.toString() : null,
            estimatedFuelLiters: split.fuelL > 0 ? split.fuelL.toString() : null,
            estimatedCostPhp: split.costPhp !== null && split.costPhp > 0 ? split.costPhp.toString() : null,
            costPerKmPhp: dist > 0 && split.costPhp !== null && split.costPhp > 0 ? (split.costPhp / dist).toFixed(4) : null,
            dataCompleteness: 'partial',
            updatedAt: new Date(),
          })
          .where(eq(trips.id, cur.id));
        cur.endOdometerKm = nextStart.toString();
        cur.distanceKm = dist.toString();
        updatedCount += 1;
        continue;
      }
    }

    // Case 3: Pair of adjacent trips where cur has startOdo (no endOdo) and next has endOdo (no startOdo)
    if (
      curStart !== null &&
      curEnd === null &&
      next &&
      next.startOdometerKm === null &&
      next.endOdometerKm !== null
    ) {
      const bracketEnd = toNumeric(next.endOdometerKm);
      if (bracketEnd >= curStart) {
        const totalDist = bracketEnd - curStart;
        const totalMins = Math.max(1, cur.durationMinutes + next.durationMinutes);
        const curDist = Number(((totalDist * cur.durationMinutes) / totalMins).toFixed(1));
        const nextDist = Number(Math.max(0, totalDist - curDist).toFixed(1));
        const midOdo = Number((curStart + curDist).toFixed(1));

        const curSplit = splitEvHevForTrip(
          curDist,
          cur.startSocPercent,
          cur.endSocPercent,
          metrics,
          actualFuelPrice,
          electricityRatePhp
        );
        await db
          .update(trips)
          .set({
            endOdometerKm: midOdo.toString(),
            distanceKm: curDist.toString(),
            hevDistanceKm: curDist > 0 ? curSplit.hevDist.toString() : null,
            evDistanceKm: curDist > 0 ? curSplit.evDist.toString() : null,
            estimatedElectricityKwh: curSplit.kwh > 0 ? curSplit.kwh.toString() : null,
            estimatedFuelLiters: curSplit.fuelL > 0 ? curSplit.fuelL.toString() : null,
            estimatedCostPhp: curSplit.costPhp !== null && curSplit.costPhp > 0 ? curSplit.costPhp.toString() : null,
            costPerKmPhp: curDist > 0 && curSplit.costPhp !== null && curSplit.costPhp > 0 ? (curSplit.costPhp / curDist).toFixed(4) : null,
            dataCompleteness: 'estimated',
            notes: 'Estimated split by trip duration between known odometer readings.',
            updatedAt: new Date(),
          })
          .where(eq(trips.id, cur.id));

        const nextSplit = splitEvHevForTrip(
          nextDist,
          next.startSocPercent,
          next.endSocPercent,
          metrics,
          actualFuelPrice,
          electricityRatePhp
        );
        await db
          .update(trips)
          .set({
            startOdometerKm: midOdo.toString(),
            distanceKm: nextDist.toString(),
            hevDistanceKm: nextDist > 0 ? nextSplit.hevDist.toString() : null,
            evDistanceKm: nextDist > 0 ? nextSplit.evDist.toString() : null,
            estimatedElectricityKwh: nextSplit.kwh > 0 ? nextSplit.kwh.toString() : null,
            estimatedFuelLiters: nextSplit.fuelL > 0 ? nextSplit.fuelL.toString() : null,
            estimatedCostPhp: nextSplit.costPhp !== null && nextSplit.costPhp > 0 ? nextSplit.costPhp.toString() : null,
            costPerKmPhp: nextDist > 0 && nextSplit.costPhp !== null && nextSplit.costPhp > 0 ? (nextSplit.costPhp / nextDist).toFixed(4) : null,
            dataCompleteness: 'estimated',
            notes: 'Estimated split by trip duration between known odometer readings.',
            updatedAt: new Date(),
          })
          .where(eq(trips.id, next.id));

        cur.endOdometerKm = midOdo.toString();
        next.startOdometerKm = midOdo.toString();
        updatedCount += 2;
      }
    }
  }

  return updatedCount;
}
