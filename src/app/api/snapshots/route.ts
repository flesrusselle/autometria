import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq, desc } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import { vehicleSnapshots, auditLogs } from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';
import { validateSnapshotQuality } from '@/lib/analytics/quality';
import { maybeRecordAutoRefuel } from '@/lib/server/auto-refuel';
import { maybeRecordAutoCharge } from '@/lib/server/auto-charge';
import { toNumeric } from '@/lib/format';

const createSnapshotSchema = z.object({
  vehicleId: z.string().uuid(),
  odometerKm: z.number().nonnegative().nullable().optional(),
  fuelPercent: z.number().min(0).max(100).nullable().optional(),
  fuelRangeKm: z.number().nonnegative().nullable().optional(),
  batterySocPercent: z.number().min(0).max(100).nullable().optional(),
  evRangeKm: z.number().nonnegative().nullable().optional(),
  vehicleState: z.string().max(40).nullable().optional(),
  drivingMode: z.string().max(40).nullable().optional(),
  ambientTempC: z.number().nullable().optional(),
  locationLabel: z.string().max(120).nullable().optional(),
  originalTimestamp: z.string().datetime().optional(),
  source: z.string().default('manual'),
  confidence: z.enum(['high', 'medium', 'low']).default('high'),
  correctionOfId: z.string().uuid().optional(),
  correctionReason: z.string().max(300).optional(),
  notes: z.string().max(500).nullable().optional(),
});

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const vehicleId = searchParams.get('vehicleId');
  if (!vehicleId) {
    return NextResponse.json({ error: 'vehicleId is required' }, { status: 400 });
  }

  const owned = await verifyVehicleOwnership(user.id, vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  const rows = await db
    .select()
    .from(vehicleSnapshots)
    .where(eq(vehicleSnapshots.vehicleId, vehicleId))
    .orderBy(desc(vehicleSnapshots.originalTimestamp))
    .limit(200);

  return NextResponse.json({ snapshots: rows });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const parsed = createSnapshotSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid snapshot data', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const owned = await verifyVehicleOwnership(user.id, d.vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  const [prev] = await db
    .select()
    .from(vehicleSnapshots)
    .where(eq(vehicleSnapshots.vehicleId, d.vehicleId))
    .orderBy(desc(vehicleSnapshots.originalTimestamp))
    .limit(1);

  const ts = d.originalTimestamp ? new Date(d.originalTimestamp) : new Date();
  const issues = validateSnapshotQuality({
    odometerKm: d.odometerKm,
    previousOdometerKm: prev?.odometerKm ? toNumeric(prev.odometerKm) : null,
    batterySocPercent: d.batterySocPercent,
    fuelPercent: d.fuelPercent,
    timestamp: ts,
  });

  if (issues.some((i) => i.severity === 'error')) {
    return NextResponse.json({ error: 'Data quality check failed', issues }, { status: 400 });
  }

  const dataQuality = d.correctionOfId
    ? 'corrected'
    : issues.length > 0
      ? 'suspect'
      : 'verified';

  const [snapshot] = await db
    .insert(vehicleSnapshots)
    .values({
      vehicleId: d.vehicleId,
      odometerKm: d.odometerKm?.toString() ?? null,
      fuelPercent: d.fuelPercent?.toString() ?? null,
      fuelRangeKm: d.fuelRangeKm?.toString() ?? null,
      batterySocPercent: d.batterySocPercent?.toString() ?? null,
      evRangeKm: d.evRangeKm?.toString() ?? null,
      vehicleState: d.vehicleState ?? 'parked',
      drivingMode: d.drivingMode ?? null,
      ambientTempC: d.ambientTempC?.toString() ?? null,
      locationLabel: d.locationLabel ?? null,
      source: d.source,
      originalTimestamp: ts,
      dataQuality,
      confidence: d.confidence,
      correctionOfId: d.correctionOfId ?? null,
      correctionReason: d.correctionReason ?? null,
      notes: d.notes ?? null,
    })
    .returning();

  if (d.correctionOfId) {
    await db.insert(auditLogs).values({
      userId: user.id,
      vehicleId: d.vehicleId,
      action: 'snapshot_corrected',
      entityType: 'vehicle_snapshot',
      entityId: snapshot.id,
      metadataJson: { correctionOfId: d.correctionOfId, reason: d.correctionReason },
    });
  }

  const autoRefuel = await maybeRecordAutoRefuel({
    vehicleId: d.vehicleId,
    prevSnapshot: prev ?? null,
    currSnapshot: snapshot,
  });

  const autoCharge = await maybeRecordAutoCharge({
    vehicleId: d.vehicleId,
    prevSnapshot: prev ?? null,
    currSnapshot: snapshot,
  });

  return NextResponse.json({ snapshot, autoRefuel, autoCharge, warnings: issues }, { status: 201 });
}
