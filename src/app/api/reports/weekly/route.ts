import { NextResponse } from 'next/server';
import { and, asc, desc, eq } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { isDatabaseConfigured, requireDb } from '@/db';
import { vehicles } from '@/db/schema';
import { getVehicleWeeklyStats } from '@/lib/server/weekly-stats';

export async function GET(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const requestedVehicleId = searchParams.get('vehicleId');
  const rawOffset = Number(searchParams.get('weekOffset') ?? '0');
  const weekOffset = Number.isInteger(rawOffset) && rawOffset <= 0 && rawOffset >= -52 ? rawOffset : 0;

  const db = requireDb();
  const userVehicles = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.userId, user.id), eq(vehicles.isArchived, false)))
    .orderBy(desc(vehicles.isDefault), asc(vehicles.createdAt));

  if (userVehicles.length === 0) {
    return NextResponse.json({ error: 'No active vehicle found' }, { status: 404 });
  }

  const activeVehicle =
    (requestedVehicleId && userVehicles.find((v) => v.id === requestedVehicleId)) ||
    userVehicles[0];

  const report = await getVehicleWeeklyStats(activeVehicle.id, weekOffset);
  return NextResponse.json({
    vehicleId: activeVehicle.id,
    vehicleName: activeVehicle.name,
    weekOffset,
    ...report,
  });
}
