import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq, desc } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import { vehicles, vehicleSpecifications, vehicleCapabilities, dataSources } from '@/db/schema';
import { createVehicleFromPreset } from '@/lib/server/vehicle-bootstrap';
import { BYD_SEAL_5_DYNAMIC_PH_PRESET } from '@/lib/vehicles/presets';

const createVehicleSchema = z.object({
  presetKey: z.string().optional().default(BYD_SEAL_5_DYNAMIC_PH_PRESET.key),
  name: z.string().min(1).max(100).optional(),
  plateNumber: z.string().max(24).optional(),
  vinLast4: z.string().max(4).optional(),
  isDefault: z.boolean().optional().default(false),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = requireDb();
  const list = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.userId, user.id))
    .orderBy(desc(vehicles.isDefault), desc(vehicles.createdAt));

  const enriched = await Promise.all(
    list.map(async (v) => {
      const [specs] = await db
        .select()
        .from(vehicleSpecifications)
        .where(eq(vehicleSpecifications.vehicleId, v.id))
        .limit(1);
      const capabilities = await db
        .select()
        .from(vehicleCapabilities)
        .where(eq(vehicleCapabilities.vehicleId, v.id));
      const sources = await db
        .select()
        .from(dataSources)
        .where(eq(dataSources.vehicleId, v.id));
      return { ...v, specs: specs ?? null, capabilities, sources };
    })
  );

  return NextResponse.json({ vehicles: enriched });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const parsed = createVehicleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten() }, { status: 400 });
  }

  const db = requireDb();
  if (parsed.data.isDefault) {
    await db.update(vehicles).set({ isDefault: false }).where(eq(vehicles.userId, user.id));
  }

  const vehicle = await createVehicleFromPreset(user.id, parsed.data.presetKey, {
    name: parsed.data.name,
    plateNumber: parsed.data.plateNumber,
    vinLast4: parsed.data.vinLast4,
    isDefault: parsed.data.isDefault,
  });

  return NextResponse.json({ vehicle }, { status: 201 });
}
