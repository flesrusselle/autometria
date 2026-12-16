import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { isDatabaseConfigured, requireDb } from '@/db';
import { trips, vehicles } from '@/db/schema';
import { getLatestActualFuelPricePhp, getUserElectricityRatePhp } from '@/lib/server/pricing';
import { computeTripEnergySplit, getVehicleEffectiveMetrics } from '@/lib/server/vehicle-metrics';
import { toNumeric } from '@/lib/format';

export async function POST(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { vehicleId?: string };
  const db = requireDb();

  const [vehicle] = body.vehicleId
    ? await db
        .select()
        .from(vehicles)
        .where(and(eq(vehicles.id, body.vehicleId), eq(vehicles.userId, user.id)))
        .limit(1)
    : await db.select().from(vehicles).where(eq(vehicles.userId, user.id)).limit(1);

  if (!vehicle) {
    return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });
  }

  const [metrics, actualFuelPrice, elecRate, tripRows] = await Promise.all([
    getVehicleEffectiveMetrics(vehicle.id),
    getLatestActualFuelPricePhp(vehicle.id),
    getUserElectricityRatePhp(user.id),
    db.select().from(trips).where(eq(trips.vehicleId, vehicle.id)),
  ]);

  let updatedCount = 0;
  for (const trip of tripRows) {
    const dist = toNumeric(trip.distanceKm);
    if (dist <= 0) continue;

    const split = computeTripEnergySplit({
      distanceKm: dist,
      startSocPercent: trip.startSocPercent !== null ? toNumeric(trip.startSocPercent) : null,
      endSocPercent: trip.endSocPercent !== null ? toNumeric(trip.endSocPercent) : null,
      metrics,
      actualFuelPricePhp: actualFuelPrice,
      electricityRatePhp: elecRate,
    });

    await db
      .update(trips)
      .set({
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
        updatedAt: new Date(),
      })
      .where(eq(trips.id, trip.id));

    updatedCount += 1;
  }

  return NextResponse.json({
    ok: true,
    updatedCount,
    effectiveHevKmPerL: metrics.effectiveHevKmPerL,
    effectiveTankCapacityLiters: metrics.effectiveTankCapacityLiters,
    fuelEconomySource: metrics.fuelEconomySource,
  });
}
