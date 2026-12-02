import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getSessionUser, clearSessionCookie } from '@/lib/auth';
import { requireDb } from '@/db';
import { userSettings, users, auditLogs } from '@/db/schema';
import {
  verifyVehicleOwnership,
  seedSimulatedDataForVehicle,
  purgeSimulatedDataForVehicle,
} from '@/lib/server/vehicle-bootstrap';

const updateSettingsSchema = z.object({
  timezone: z.string().min(2).max(60).optional(),
  currency: z.string().min(3).max(8).optional(),
  distanceUnit: z.enum(['km', 'mi']).optional(),
  temperatureUnit: z.enum(['C', 'F']).optional(),
  dateFormat: z.string().max(24).optional(),
  timeFormat: z.enum(['12h', '24h']).optional(),
  homeElectricityRate: z.number().nonnegative().optional(),
  publicElectricityRate: z.number().nonnegative().optional(),
  chargingLossFactor: z.number().min(1).max(1.5).optional(),
  staleThresholdHours: z.number().int().min(1).max(720).optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = requireDb();
  const [settings] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, user.id))
    .limit(1);

  return NextResponse.json({ settings: settings ?? null });
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();

  if (body.action === 'seed_simulated' && body.vehicleId) {
    const owned = await verifyVehicleOwnership(user.id, body.vehicleId);
    if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });
    await purgeSimulatedDataForVehicle(body.vehicleId);
    await seedSimulatedDataForVehicle(body.vehicleId);
    return NextResponse.json({ ok: true, message: 'Simulated BYD Seal 5 demo data loaded.' });
  }

  if (body.action === 'purge_simulated' && body.vehicleId) {
    const owned = await verifyVehicleOwnership(user.id, body.vehicleId);
    if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });
    await purgeSimulatedDataForVehicle(body.vehicleId);
    return NextResponse.json({ ok: true, message: 'All simulated demo records removed.' });
  }

  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid settings', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const db = requireDb();
  await db
    .update(userSettings)
    .set({
      ...(d.timezone ? { timezone: d.timezone } : {}),
      ...(d.currency ? { currency: d.currency } : {}),
      ...(d.distanceUnit ? { distanceUnit: d.distanceUnit } : {}),
      ...(d.temperatureUnit ? { temperatureUnit: d.temperatureUnit } : {}),
      ...(d.dateFormat ? { dateFormat: d.dateFormat } : {}),
      ...(d.timeFormat ? { timeFormat: d.timeFormat } : {}),
      ...(d.homeElectricityRate !== undefined
        ? { homeElectricityRate: d.homeElectricityRate.toFixed(4) }
        : {}),
      ...(d.publicElectricityRate !== undefined
        ? { publicElectricityRate: d.publicElectricityRate.toFixed(4) }
        : {}),
      ...(d.chargingLossFactor !== undefined
        ? { chargingLossFactor: d.chargingLossFactor.toFixed(4) }
        : {}),
      ...(d.staleThresholdHours !== undefined
        ? { staleThresholdHours: d.staleThresholdHours }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(userSettings.userId, user.id));

  await db.insert(auditLogs).values({
    userId: user.id,
    action: 'settings_updated',
    entityType: 'user_settings',
    entityId: user.id,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = requireDb();
  await db.delete(users).where(eq(users.id, user.id));
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
