import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import { trips } from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';
import { getLatestActualFuelPricePhp, getUserElectricityRatePhp } from '@/lib/server/pricing';
import { computeTripEnergySplit, getVehicleEffectiveMetrics } from '@/lib/server/vehicle-metrics';
import { toNumeric } from '@/lib/format';

const updateTripSchema = z.object({
  startOdometerKm: z.number().nonnegative().nullable().optional(),
  endOdometerKm: z.number().nonnegative().nullable().optional(),
  distanceKm: z.number().nonnegative().optional(),
  evDistanceKm: z.number().nonnegative().nullable().optional(),
  hevDistanceKm: z.number().nonnegative().nullable().optional(),
  estimatedFuelLiters: z.number().nonnegative().nullable().optional(),
  estimatedElectricityKwh: z.number().nonnegative().nullable().optional(),
  estimatedCostPhp: z.number().nonnegative().nullable().optional(),
  startLocation: z.string().max(120).nullable().optional(),
  destination: z.string().max(120).nullable().optional(),
  dataCompleteness: z.enum(['complete', 'partial', 'estimated', 'manual']).optional(),
  notes: z.string().max(500).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const db = requireDb();
  const [existing] = await db.select().from(trips).where(eq(trips.id, id)).limit(1);
  if (!existing) return NextResponse.json({ error: 'Trip not found' }, { status: 404 });

  const owned = await verifyVehicleOwnership(user.id, existing.vehicleId);
  if (!owned) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

  const body = await request.json();
  const parsed = updateTripSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid trip update', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const computedDist =
    d.distanceKm !== undefined
      ? d.distanceKm
      : d.startOdometerKm !== undefined &&
          d.startOdometerKm !== null &&
          d.endOdometerKm !== undefined &&
          d.endOdometerKm !== null &&
          d.endOdometerKm >= d.startOdometerKm
        ? Number((d.endOdometerKm - d.startOdometerKm).toFixed(2))
        : Number(existing.distanceKm);

  const [metrics, actualFuelPrice, elecRate] = await Promise.all([
    getVehicleEffectiveMetrics(existing.vehicleId),
    getLatestActualFuelPricePhp(existing.vehicleId),
    getUserElectricityRatePhp(user.id),
  ]);
  const split = computeTripEnergySplit({
    distanceKm: computedDist,
    startSocPercent: existing.startSocPercent !== null ? toNumeric(existing.startSocPercent) : null,
    endSocPercent: existing.endSocPercent !== null ? toNumeric(existing.endSocPercent) : null,
    explicitEvDistanceKm:
      d.evDistanceKm !== undefined
        ? d.evDistanceKm
        : existing.evDistanceKm !== null
          ? toNumeric(existing.evDistanceKm)
          : null,
    explicitHevDistanceKm:
      d.hevDistanceKm !== undefined
        ? d.hevDistanceKm
        : existing.hevDistanceKm !== null
          ? toNumeric(existing.hevDistanceKm)
          : null,
    explicitFuelLiters: d.estimatedFuelLiters !== undefined ? d.estimatedFuelLiters : null,
    metrics,
    actualFuelPricePhp: actualFuelPrice,
    electricityRatePhp: elecRate,
  });

  const resolvedFuelL =
    d.estimatedFuelLiters !== undefined ? d.estimatedFuelLiters : split.estimatedFuelLiters;
  const resolvedKwh =
    d.estimatedElectricityKwh !== undefined
      ? d.estimatedElectricityKwh
      : split.estimatedElectricityKwh;
  const resolvedCost =
    d.estimatedCostPhp !== undefined ? d.estimatedCostPhp : split.estimatedCostPhp;
  const costPerKm =
    resolvedCost !== null && resolvedCost > 0 && computedDist > 0
      ? (resolvedCost / computedDist).toFixed(4)
      : null;

  const [updated] = await db
    .update(trips)
    .set({
      ...(d.startOdometerKm !== undefined
        ? { startOdometerKm: d.startOdometerKm?.toString() ?? null }
        : {}),
      ...(d.endOdometerKm !== undefined
        ? { endOdometerKm: d.endOdometerKm?.toString() ?? null }
        : {}),
      distanceKm: computedDist.toString(),
      evDistanceKm: split.evDistanceKm.toString(),
      hevDistanceKm: split.hevDistanceKm.toString(),
      estimatedFuelLiters:
        resolvedFuelL !== null && resolvedFuelL > 0 ? resolvedFuelL.toString() : null,
      estimatedElectricityKwh:
        resolvedKwh !== null && resolvedKwh > 0 ? resolvedKwh.toString() : null,
      estimatedCostPhp:
        resolvedCost !== null && resolvedCost > 0 ? resolvedCost.toString() : null,
      costPerKmPhp: costPerKm,
      ...(d.startLocation !== undefined ? { startLocation: d.startLocation } : {}),
      ...(d.destination !== undefined ? { destination: d.destination } : {}),
      ...(d.dataCompleteness ? { dataCompleteness: d.dataCompleteness } : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
      updatedAt: new Date(),
    })
    .where(eq(trips.id, id))
    .returning();

  return NextResponse.json({ trip: updated });
}
