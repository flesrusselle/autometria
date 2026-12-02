import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import { vehicles, vehicleSpecifications, auditLogs } from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';

const updateVehicleSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  plateNumber: z.string().max(24).nullable().optional(),
  vinLast4: z.string().max(4).nullable().optional(),
  isDefault: z.boolean().optional(),
  specs: z
    .object({
      batteryCapacityKwh: z.number().nonnegative().nullable().optional(),
      usableBatteryKwh: z.number().nonnegative().nullable().optional(),
      fuelTankCapacityLiters: z.number().nonnegative().nullable().optional(),
      maxAcChargeKw: z.number().nonnegative().nullable().optional(),
      maxDcChargeKw: z.number().nonnegative().nullable().optional(),
      ratedEvRangeKm: z.number().nonnegative().nullable().optional(),
      ratedCombinedRangeKm: z.number().nonnegative().nullable().optional(),
      ratedFuelEconomyKmPerL: z.number().nonnegative().nullable().optional(),
      ratedEvEfficiencyKwhPer100Km: z.number().nonnegative().nullable().optional(),
      specNotes: z.string().max(500).nullable().optional(),
    })
    .optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const owned = await verifyVehicleOwnership(user.id, id);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const body = await request.json();
  const parsed = updateVehicleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten() }, { status: 400 });
  }

  const db = requireDb();
  if (parsed.data.isDefault) {
    await db.update(vehicles).set({ isDefault: false }).where(eq(vehicles.userId, user.id));
  }

  await db
    .update(vehicles)
    .set({
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      ...(parsed.data.plateNumber !== undefined ? { plateNumber: parsed.data.plateNumber } : {}),
      ...(parsed.data.vinLast4 !== undefined ? { vinLast4: parsed.data.vinLast4 } : {}),
      ...(parsed.data.isDefault !== undefined ? { isDefault: parsed.data.isDefault } : {}),
      updatedAt: new Date(),
    })
    .where(eq(vehicles.id, id));

  if (parsed.data.specs) {
    const s = parsed.data.specs;
    await db
      .update(vehicleSpecifications)
      .set({
        ...(s.batteryCapacityKwh !== undefined
          ? { batteryCapacityKwh: s.batteryCapacityKwh?.toString() ?? null }
          : {}),
        ...(s.usableBatteryKwh !== undefined
          ? { usableBatteryKwh: s.usableBatteryKwh?.toString() ?? null }
          : {}),
        ...(s.fuelTankCapacityLiters !== undefined
          ? { fuelTankCapacityLiters: s.fuelTankCapacityLiters?.toString() ?? null }
          : {}),
        ...(s.maxAcChargeKw !== undefined
          ? { maxAcChargeKw: s.maxAcChargeKw?.toString() ?? null }
          : {}),
        ...(s.maxDcChargeKw !== undefined
          ? { maxDcChargeKw: s.maxDcChargeKw?.toString() ?? null }
          : {}),
        ...(s.ratedEvRangeKm !== undefined
          ? { ratedEvRangeKm: s.ratedEvRangeKm?.toString() ?? null }
          : {}),
        ...(s.ratedCombinedRangeKm !== undefined
          ? { ratedCombinedRangeKm: s.ratedCombinedRangeKm?.toString() ?? null }
          : {}),
        ...(s.ratedFuelEconomyKmPerL !== undefined
          ? { ratedFuelEconomyKmPerL: s.ratedFuelEconomyKmPerL?.toString() ?? null }
          : {}),
        ...(s.ratedEvEfficiencyKwhPer100Km !== undefined
          ? { ratedEvEfficiencyKwhPer100Km: s.ratedEvEfficiencyKwhPer100Km?.toString() ?? null }
          : {}),
        ...(s.specNotes !== undefined ? { specNotes: s.specNotes } : {}),
        updatedAt: new Date(),
      })
      .where(eq(vehicleSpecifications.vehicleId, id));
  }

  await db.insert(auditLogs).values({
    userId: user.id,
    vehicleId: id,
    action: 'vehicle_updated',
    entityType: 'vehicle',
    entityId: id,
  });

  return NextResponse.json({ ok: true });
}
