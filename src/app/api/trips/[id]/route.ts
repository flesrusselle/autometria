import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import { trips } from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';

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

  const costPerKm =
    d.estimatedCostPhp !== undefined && d.estimatedCostPhp !== null && computedDist > 0
      ? (d.estimatedCostPhp / computedDist).toFixed(4)
      : existing.costPerKmPhp;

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
      ...(d.evDistanceKm !== undefined
        ? { evDistanceKm: d.evDistanceKm?.toString() ?? null }
        : {}),
      ...(d.hevDistanceKm !== undefined
        ? { hevDistanceKm: d.hevDistanceKm?.toString() ?? null }
        : {}),
      ...(d.estimatedFuelLiters !== undefined
        ? { estimatedFuelLiters: d.estimatedFuelLiters?.toString() ?? null }
        : {}),
      ...(d.estimatedElectricityKwh !== undefined
        ? { estimatedElectricityKwh: d.estimatedElectricityKwh?.toString() ?? null }
        : {}),
      ...(d.estimatedCostPhp !== undefined
        ? { estimatedCostPhp: d.estimatedCostPhp?.toString() ?? null }
        : {}),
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
