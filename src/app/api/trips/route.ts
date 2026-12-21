import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq, desc, inArray } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import { trips, vehicleSnapshots, vehicleSpecifications } from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';
import { validateTripQuality } from '@/lib/analytics/quality';
import {
  reconstructTripsFromSnapshots,
  mergeTwoTrips,
} from '@/lib/analytics/trip-reconstruction';
import { backfillTripOdometerGaps } from '@/lib/server/trip-backfill';
import { toNumeric } from '@/lib/format';

const createTripSchema = z.object({
  vehicleId: z.string().uuid(),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  startOdometerKm: z.number().nonnegative().nullable().optional(),
  endOdometerKm: z.number().nonnegative().nullable().optional(),
  distanceKm: z.number().nonnegative(),
  startSocPercent: z.number().min(0).max(100).nullable().optional(),
  endSocPercent: z.number().min(0).max(100).nullable().optional(),
  startFuelPercent: z.number().min(0).max(100).nullable().optional(),
  endFuelPercent: z.number().min(0).max(100).nullable().optional(),
  evDistanceKm: z.number().nonnegative().nullable().optional(),
  hevDistanceKm: z.number().nonnegative().nullable().optional(),
  estimatedFuelLiters: z.number().nonnegative().nullable().optional(),
  estimatedElectricityKwh: z.number().nonnegative().nullable().optional(),
  estimatedCostPhp: z.number().nonnegative().nullable().optional(),
  startLocation: z.string().max(120).nullable().optional(),
  destination: z.string().max(120).nullable().optional(),
  drivingContext: z.enum(['city', 'highway', 'mixed']).optional().default('mixed'),
  dataCompleteness: z
    .enum(['complete', 'partial', 'estimated', 'manual'])
    .optional()
    .default('manual'),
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
    .from(trips)
    .where(eq(trips.vehicleId, vehicleId))
    .orderBy(desc(trips.startTime))
    .limit(200);

  return NextResponse.json({ trips: rows });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const db = requireDb();

  // Action: backfill missing start/end odometer gaps across trips
  if (body.action === 'backfill_gaps' && body.vehicleId) {
    const owned = await verifyVehicleOwnership(user.id, body.vehicleId);
    if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });
    const updatedCount = await backfillTripOdometerGaps(body.vehicleId, user.id);
    return NextResponse.json({ updatedCount });
  }

  // Action: reconstruct from snapshots
  if (body.action === 'reconstruct' && body.vehicleId) {
    const owned = await verifyVehicleOwnership(user.id, body.vehicleId);
    if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

    const [specs] = await db
      .select()
      .from(vehicleSpecifications)
      .where(eq(vehicleSpecifications.vehicleId, body.vehicleId))
      .limit(1);

    const snaps = await db
      .select()
      .from(vehicleSnapshots)
      .where(eq(vehicleSnapshots.vehicleId, body.vehicleId));

    const existing = await db
      .select()
      .from(trips)
      .where(eq(trips.vehicleId, body.vehicleId));

    const drafts = reconstructTripsFromSnapshots(
      snaps.map((s) => ({
        id: s.id,
        originalTimestamp: s.originalTimestamp,
        odometerKm: s.odometerKm ? toNumeric(s.odometerKm) : null,
        batterySocPercent: s.batterySocPercent ? toNumeric(s.batterySocPercent) : null,
        evRangeKm: s.evRangeKm ? toNumeric(s.evRangeKm) : null,
        fuelPercent: s.fuelPercent ? toNumeric(s.fuelPercent) : null,
        fuelRangeKm: s.fuelRangeKm ? toNumeric(s.fuelRangeKm) : null,
        vehicleState: s.vehicleState,
        drivingMode: s.drivingMode,
        locationLabel: s.locationLabel,
      })),
      {
        usableBatteryKwh: specs?.usableBatteryKwh ? toNumeric(specs.usableBatteryKwh) : 6.6,
        ratedEvEfficiencyKwhPer100Km: specs?.ratedEvEfficiencyKwhPer100Km
          ? toNumeric(specs.ratedEvEfficiencyKwhPer100Km)
          : 13.5,
        ratedFuelEconomyKmPerL: specs?.ratedFuelEconomyKmPerL
          ? toNumeric(specs.ratedFuelEconomyKmPerL)
          : 26.3,
      }
    );

    const inserted = [];
    for (const d of drafts) {
      const issues = validateTripQuality({
        startTime: d.startTime,
        endTime: d.endTime,
        distanceKm: d.distanceKm,
        existingTrips: existing.map((t) => ({
          startTime: t.startTime,
          endTime: t.endTime,
          distanceKm: toNumeric(t.distanceKm),
        })),
      });
      if (issues.some((i) => i.code === 'duplicate_trip' || i.severity === 'error')) continue;

      const estCost = d.estimatedElectricityKwh * 11.5 + d.estimatedFuelLiters * 60;
      const [created] = await db
        .insert(trips)
        .values({
          vehicleId: body.vehicleId,
          startTime: d.startTime,
          endTime: d.endTime,
          durationMinutes: d.durationMinutes,
          startOdometerKm: d.startOdometerKm?.toString() ?? null,
          endOdometerKm: d.endOdometerKm?.toString() ?? null,
          distanceKm: d.distanceKm.toString(),
          startSocPercent: d.startSocPercent?.toString() ?? null,
          endSocPercent: d.endSocPercent?.toString() ?? null,
          startFuelPercent: d.startFuelPercent?.toString() ?? null,
          endFuelPercent: d.endFuelPercent?.toString() ?? null,
          evDistanceKm: d.evDistanceKm.toString(),
          hevDistanceKm: d.hevDistanceKm.toString(),
          estimatedElectricityKwh: d.estimatedElectricityKwh.toString(),
          estimatedFuelLiters: d.estimatedFuelLiters.toString(),
          estimatedCostPhp: estCost.toFixed(2),
          costPerKmPhp: d.distanceKm > 0 ? (estCost / d.distanceKm).toFixed(4) : null,
          startLocation: d.startLocation,
          destination: d.destination,
          dataCompleteness: d.dataCompleteness,
          source: 'snapshot_engine',
        })
        .returning();
      inserted.push(created);
    }

    return NextResponse.json({ reconstructedCount: inserted.length, trips: inserted });
  }

  // Action: merge two trips
  if (body.action === 'merge' && Array.isArray(body.tripIds) && body.tripIds.length === 2) {
    const owned = await verifyVehicleOwnership(user.id, body.vehicleId);
    if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

    const rows = await db
      .select()
      .from(trips)
      .where(inArray(trips.id, body.tripIds));
    if (rows.length !== 2) {
      return NextResponse.json({ error: 'Both trips must exist' }, { status: 404 });
    }

    const merged = mergeTwoTrips(
      {
        startTime: rows[0].startTime,
        endTime: rows[0].endTime,
        startOdometerKm: rows[0].startOdometerKm ? toNumeric(rows[0].startOdometerKm) : null,
        endOdometerKm: rows[0].endOdometerKm ? toNumeric(rows[0].endOdometerKm) : null,
        distanceKm: toNumeric(rows[0].distanceKm),
        evDistanceKm: rows[0].evDistanceKm ? toNumeric(rows[0].evDistanceKm) : null,
        hevDistanceKm: rows[0].hevDistanceKm ? toNumeric(rows[0].hevDistanceKm) : null,
        estimatedFuelLiters: rows[0].estimatedFuelLiters ? toNumeric(rows[0].estimatedFuelLiters) : null,
        estimatedElectricityKwh: rows[0].estimatedElectricityKwh
          ? toNumeric(rows[0].estimatedElectricityKwh)
          : null,
        estimatedCostPhp: rows[0].estimatedCostPhp ? toNumeric(rows[0].estimatedCostPhp) : null,
        startLocation: rows[0].startLocation,
        destination: rows[0].destination,
      },
      {
        startTime: rows[1].startTime,
        endTime: rows[1].endTime,
        startOdometerKm: rows[1].startOdometerKm ? toNumeric(rows[1].startOdometerKm) : null,
        endOdometerKm: rows[1].endOdometerKm ? toNumeric(rows[1].endOdometerKm) : null,
        distanceKm: toNumeric(rows[1].distanceKm),
        evDistanceKm: rows[1].evDistanceKm ? toNumeric(rows[1].evDistanceKm) : null,
        hevDistanceKm: rows[1].hevDistanceKm ? toNumeric(rows[1].hevDistanceKm) : null,
        estimatedFuelLiters: rows[1].estimatedFuelLiters ? toNumeric(rows[1].estimatedFuelLiters) : null,
        estimatedElectricityKwh: rows[1].estimatedElectricityKwh
          ? toNumeric(rows[1].estimatedElectricityKwh)
          : null,
        estimatedCostPhp: rows[1].estimatedCostPhp ? toNumeric(rows[1].estimatedCostPhp) : null,
        startLocation: rows[1].startLocation,
        destination: rows[1].destination,
      }
    );

    const [created] = await db
      .insert(trips)
      .values({
        vehicleId: body.vehicleId,
        startTime: merged.startTime,
        endTime: merged.endTime,
        durationMinutes: merged.durationMinutes,
        startOdometerKm: merged.startOdometerKm?.toString() ?? null,
        endOdometerKm: merged.endOdometerKm?.toString() ?? null,
        distanceKm: merged.distanceKm.toString(),
        evDistanceKm: merged.evDistanceKm.toString(),
        hevDistanceKm: merged.hevDistanceKm.toString(),
        estimatedFuelLiters: merged.estimatedFuelLiters.toString(),
        estimatedElectricityKwh: merged.estimatedElectricityKwh.toString(),
        estimatedCostPhp: merged.estimatedCostPhp.toString(),
        costPerKmPhp: merged.costPerKmPhp?.toString() ?? null,
        startLocation: merged.startLocation,
        destination: merged.destination,
        dataCompleteness: 'partial',
        source: 'merged',
        mergedFromIds: body.tripIds,
      })
      .returning();

    await db.delete(trips).where(inArray(trips.id, body.tripIds));
    return NextResponse.json({ trip: created });
  }

  // Standard manual trip creation
  const parsed = createTripSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid trip input', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const owned = await verifyVehicleOwnership(user.id, d.vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const start = new Date(d.startTime);
  const end = new Date(d.endTime);
  const issues = validateTripQuality({
    startTime: start,
    endTime: end,
    distanceKm: d.distanceKm,
    startOdometerKm: d.startOdometerKm,
    endOdometerKm: d.endOdometerKm,
  });
  if (issues.some((i) => i.severity === 'error')) {
    return NextResponse.json({ error: 'Trip validation failed', issues }, { status: 400 });
  }

  const durationMinutes = Math.max(1, Math.round((end.getTime() - start.getTime()) / 60_000));
  const costPerKm =
    d.estimatedCostPhp !== null && d.estimatedCostPhp !== undefined && d.distanceKm > 0
      ? (d.estimatedCostPhp / d.distanceKm).toFixed(4)
      : null;

  const [trip] = await db
    .insert(trips)
    .values({
      vehicleId: d.vehicleId,
      startTime: start,
      endTime: end,
      durationMinutes,
      startOdometerKm: d.startOdometerKm?.toString() ?? null,
      endOdometerKm: d.endOdometerKm?.toString() ?? null,
      distanceKm: d.distanceKm.toString(),
      startSocPercent: d.startSocPercent?.toString() ?? null,
      endSocPercent: d.endSocPercent?.toString() ?? null,
      startFuelPercent: d.startFuelPercent?.toString() ?? null,
      endFuelPercent: d.endFuelPercent?.toString() ?? null,
      evDistanceKm: d.evDistanceKm?.toString() ?? null,
      hevDistanceKm: d.hevDistanceKm?.toString() ?? null,
      estimatedFuelLiters: d.estimatedFuelLiters?.toString() ?? null,
      estimatedElectricityKwh: d.estimatedElectricityKwh?.toString() ?? null,
      estimatedCostPhp: d.estimatedCostPhp?.toString() ?? null,
      costPerKmPhp: costPerKm,
      startLocation: d.startLocation ?? null,
      destination: d.destination ?? null,
      drivingContext: d.drivingContext,
      dataCompleteness: d.dataCompleteness,
      source: 'manual',
      notes: d.notes ?? null,
    })
    .returning();

  return NextResponse.json({ trip, warnings: issues }, { status: 201 });
}
