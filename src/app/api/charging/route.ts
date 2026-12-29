import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq, desc } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import {
  chargingSessions,
  expenses,
  userSettings,
  vehicleSpecifications,
} from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';
import { calculateChargingMetrics } from '@/lib/analytics/energy';
import { getUserElectricityRatePhp } from '@/lib/server/pricing';
import { toNumeric } from '@/lib/format';

const createChargingSchema = z.object({
  vehicleId: z.string().uuid(),
  sessionDate: z.string().datetime().optional(),
  startTime: z.string().datetime().optional(),
  endTime: z.string().datetime().nullable().optional(),
  initialSocPercent: z.number().min(0).max(100).nullable().optional(),
  finalSocPercent: z.number().min(0).max(100).nullable().optional(),
  kwhConsumed: z.number().positive(),
  isMeasuredWallKwh: z.boolean().optional().default(true),
  electricityPricePhp: z.number().nonnegative().optional(),
  totalCostPhp: z.number().nonnegative().optional(),
  location: z.string().max(120).nullable().optional(),
  chargingSource: z.enum(['home', 'public', 'other']).default('home'),
  odometerKm: z.number().nonnegative().nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const vehicleId = searchParams.get('vehicleId');
  if (!vehicleId) return NextResponse.json({ error: 'vehicleId is required' }, { status: 400 });

  const owned = await verifyVehicleOwnership(user.id, vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  const rows = await db
    .select()
    .from(chargingSessions)
    .where(eq(chargingSessions.vehicleId, vehicleId))
    .orderBy(desc(chargingSessions.sessionDate));

  return NextResponse.json({ sessions: rows });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const parsed = createChargingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid charging input', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const owned = await verifyVehicleOwnership(user.id, d.vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  const [settings] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, user.id))
    .limit(1);

  const [specs] = await db
    .select()
    .from(vehicleSpecifications)
    .where(eq(vehicleSpecifications.vehicleId, d.vehicleId))
    .limit(1);

  const defaultRate =
    d.chargingSource === 'public'
      ? settings?.publicElectricityRate
        ? toNumeric(settings.publicElectricityRate)
        : 18.0
      : await getUserElectricityRatePhp(user.id);

  const rate =
    d.totalCostPhp !== undefined && d.kwhConsumed > 0
      ? Number((d.totalCostPhp / d.kwhConsumed).toFixed(4))
      : (d.electricityPricePhp ?? defaultRate);
  const lossFactor = settings?.chargingLossFactor
    ? toNumeric(settings.chargingLossFactor)
    : 1.1;

  const calc = calculateChargingMetrics({
    kwhConsumed: d.kwhConsumed,
    electricityPricePhp: rate,
    chargingLossFactor: lossFactor,
    isMeasuredWallKwh: d.isMeasuredWallKwh,
    initialSocPercent: d.initialSocPercent,
    finalSocPercent: d.finalSocPercent,
    usableBatteryKwh: specs?.usableBatteryKwh ? toNumeric(specs.usableBatteryKwh) : 6.6,
  });
  const totalCostPhp = d.totalCostPhp !== undefined ? Number(d.totalCostPhp.toFixed(2)) : calc.totalCostPhp;

  const sessionDate = d.sessionDate ? new Date(d.sessionDate) : new Date();
  const startTime = d.startTime ? new Date(d.startTime) : sessionDate;
  const endTime = d.endTime ? new Date(d.endTime) : null;

  const [session] = await db
    .insert(chargingSessions)
    .values({
      vehicleId: d.vehicleId,
      sessionDate,
      startTime,
      endTime,
      initialSocPercent: d.initialSocPercent?.toString() ?? null,
      finalSocPercent: d.finalSocPercent?.toString() ?? null,
      kwhConsumed: d.kwhConsumed.toFixed(4),
      estimatedBatteryAddedKwh: calc.estimatedBatteryAddedKwh?.toFixed(4) ?? null,
      isMeasuredWallKwh: d.isMeasuredWallKwh,
      electricityPricePhp: rate.toFixed(4),
      totalCostPhp: totalCostPhp.toFixed(2),
      location: d.location ?? (d.chargingSource === 'home' ? 'Home' : 'Public Charger'),
      chargingSource: d.chargingSource,
      odometerKm: d.odometerKm?.toFixed(2) ?? null,
      notes: d.notes ?? null,
    })
    .returning();

  await db.insert(expenses).values({
    vehicleId: d.vehicleId,
    expenseDate: sessionDate,
    category: d.chargingSource === 'public' ? 'public_charging' : 'home_charging',
    amountPhp: totalCostPhp.toFixed(2),
    description: `${d.chargingSource === 'public' ? 'Public' : 'Home'} charging (${d.kwhConsumed.toFixed(2)} kWh)`,
    vendor: d.location ?? (d.chargingSource === 'home' ? 'Home Electricity' : 'Public EVSE'),
    odometerKm: d.odometerKm?.toFixed(2) ?? null,
    linkedChargingId: session.id,
  });

  return NextResponse.json({ session }, { status: 201 });
}
