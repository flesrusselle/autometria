import { NextResponse } from 'next/server';
import { z } from 'zod';
import { and, eq, inArray } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { isDatabaseConfigured, requireDb } from '@/db';
import { trips, vehicles } from '@/db/schema';
import { getLatestActualFuelPricePhp, getUserElectricityRatePhp } from '@/lib/server/pricing';
import { computeTripEnergySplit, getVehicleEffectiveMetrics } from '@/lib/server/vehicle-metrics';
import { toNumeric } from '@/lib/format';

const mergeSchema = z.object({
  firstTripId: z.string().uuid(),
  secondTripId: z.string().uuid(),
});

export async function POST(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = mergeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid trip IDs' }, { status: 400 });
  }

  const { firstTripId, secondTripId } = parsed.data;
  if (firstTripId === secondTripId) {
    return NextResponse.json({ error: 'Cannot merge a trip with itself' }, { status: 400 });
  }

  const db = requireDb();
  const rows = await db
    .select()
    .from(trips)
    .where(inArray(trips.id, [firstTripId, secondTripId]));

  if (rows.length !== 2 || rows[0].vehicleId !== rows[1].vehicleId) {
    return NextResponse.json({ error: 'Trips not found or belong to different vehicles' }, { status: 404 });
  }

  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.id, rows[0].vehicleId), eq(vehicles.userId, user.id)))
    .limit(1);

  if (!vehicle) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const sorted = [...rows].sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
  const first = sorted[0];
  const second = sorted[1];

  const combinedDist = Number((toNumeric(first.distanceKm) + toNumeric(second.distanceKm)).toFixed(2));
  const combinedDuration = Math.max(1, first.durationMinutes + second.durationMinutes);
  const startSoc = first.startSocPercent !== null ? toNumeric(first.startSocPercent) : null;
  const endSoc = second.endSocPercent !== null ? toNumeric(second.endSocPercent) : null;

  const [metrics, actualFuelPrice, elecRate] = await Promise.all([
    getVehicleEffectiveMetrics(vehicle.id),
    getLatestActualFuelPricePhp(vehicle.id),
    getUserElectricityRatePhp(user.id),
  ]);

  const split = computeTripEnergySplit({
    distanceKm: combinedDist,
    startSocPercent: startSoc,
    endSocPercent: endSoc,
    metrics,
    actualFuelPricePhp: actualFuelPrice,
    electricityRatePhp: elecRate,
  });

  const [merged] = await db
    .update(trips)
    .set({
      endTime: second.endTime,
      durationMinutes: combinedDuration,
      endOdometerKm: second.endOdometerKm ?? first.endOdometerKm,
      distanceKm: combinedDist.toString(),
      endSocPercent: second.endSocPercent ?? first.endSocPercent,
      endFuelPercent: second.endFuelPercent ?? first.endFuelPercent,
      evDistanceKm: split.evDistanceKm.toString(),
      hevDistanceKm: split.hevDistanceKm.toString(),
      estimatedElectricityKwh:
        split.estimatedElectricityKwh > 0 ? split.estimatedElectricityKwh.toString() : null,
      estimatedFuelLiters:
        split.estimatedFuelLiters > 0 ? split.estimatedFuelLiters.toString() : null,
      estimatedCostPhp:
        split.estimatedCostPhp !== null && split.estimatedCostPhp > 0
          ? split.estimatedCostPhp.toString()
          : null,
      costPerKmPhp: split.costPerKmPhp !== null ? split.costPerKmPhp.toFixed(4) : null,
      destination: second.destination ?? first.destination,
      notes: 'Merged consecutive trips (< 30 min short stop).',
      updatedAt: new Date(),
    })
    .where(eq(trips.id, first.id))
    .returning();

  await db.delete(trips).where(eq(trips.id, second.id));

  return NextResponse.json({ ok: true, mergedTrip: merged });
}
