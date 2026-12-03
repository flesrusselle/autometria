import { eq, asc } from 'drizzle-orm';
import { requireDb } from '@/db';
import { trips } from '@/db/schema';
import { getLatestActualFuelPricePhp } from '@/lib/server/pricing';
import { toNumeric } from '@/lib/format';

function splitEvHevForTrip(
  dist: number,
  startSocStr: string | null,
  endSocStr: string | null,
  actualFuelPrice: number | null
) {
  let evDist = 0;
  let kwh = 0;
  if (startSocStr !== null && endSocStr !== null && dist > 0) {
    const startSoc = toNumeric(startSocStr);
    const endSoc = toNumeric(endSocStr);
    if (startSoc > endSoc) {
      kwh = Number((((startSoc - endSoc) / 100) * 6.6).toFixed(3));
      evDist = Math.min(dist, Number(((kwh / 13.5) * 100).toFixed(2)));
    }
  }
  const hevDist = Math.max(0, Number((dist - evDist).toFixed(2)));
  const fuelL = hevDist > 0 ? Number((hevDist / 26.3).toFixed(3)) : 0;
  const costPhp =
    actualFuelPrice !== null && fuelL > 0 ? Number((fuelL * actualFuelPrice).toFixed(2)) : null;
  return { evDist, hevDist, fuelL, kwh, costPhp };
}

/**
 * Walks a vehicle's trips chronologically and fills missing start/end odometer
 * readings whenever adjacent trips provide a valid odometer bracket.
 */
export async function backfillTripOdometerGaps(vehicleId: string): Promise<number> {
  const db = requireDb();
  const actualFuelPrice = await getLatestActualFuelPricePhp(vehicleId);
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
        const split = splitEvHevForTrip(dist, cur.startSocPercent, cur.endSocPercent, actualFuelPrice);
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
        const split = splitEvHevForTrip(dist, cur.startSocPercent, cur.endSocPercent, actualFuelPrice);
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

        const curFuel = curDist > 0 ? Number((curDist / 26.3).toFixed(3)) : 0;
        const curCost = actualFuelPrice !== null ? Number((curFuel * actualFuelPrice).toFixed(2)) : null;
        await db
          .update(trips)
          .set({
            endOdometerKm: midOdo.toString(),
            distanceKm: curDist.toString(),
            hevDistanceKm: curDist > 0 ? curDist.toString() : null,
            evDistanceKm: curDist > 0 ? '0' : null,
            estimatedFuelLiters: curFuel > 0 ? curFuel.toString() : null,
            estimatedCostPhp: curCost !== null && curCost > 0 ? curCost.toString() : null,
            costPerKmPhp: curDist > 0 && curCost !== null && curCost > 0 ? (curCost / curDist).toFixed(4) : null,
            dataCompleteness: 'estimated',
            notes: 'Estimated split by trip duration between known odometer readings.',
            updatedAt: new Date(),
          })
          .where(eq(trips.id, cur.id));

        const nextFuel = nextDist > 0 ? Number((nextDist / 26.3).toFixed(3)) : 0;
        const nextCost = actualFuelPrice !== null ? Number((nextFuel * actualFuelPrice).toFixed(2)) : null;
        await db
          .update(trips)
          .set({
            startOdometerKm: midOdo.toString(),
            distanceKm: nextDist.toString(),
            hevDistanceKm: nextDist > 0 ? nextDist.toString() : null,
            evDistanceKm: nextDist > 0 ? '0' : null,
            estimatedFuelLiters: nextFuel > 0 ? nextFuel.toString() : null,
            estimatedCostPhp: nextCost !== null && nextCost > 0 ? nextCost.toString() : null,
            costPerKmPhp: nextDist > 0 && nextCost !== null && nextCost > 0 ? (nextCost / nextDist).toFixed(4) : null,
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
