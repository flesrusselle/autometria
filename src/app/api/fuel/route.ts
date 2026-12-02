import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq, desc, and } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import {
  fuelTransactions,
  fuelAccountingPeriods,
  vehicleSnapshots,
  vehicleSpecifications,
  expenses,
} from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';
import { validateFuelTransactionMath } from '@/lib/analytics/quality';
import { calculateFuelAttribution } from '@/lib/analytics/fuel-accounting';
import { toNumeric } from '@/lib/format';

const createFuelSchema = z.object({
  vehicleId: z.string().uuid(),
  transactionDate: z.string().datetime().optional(),
  amountPhp: z.number().positive(),
  liters: z.number().positive(),
  pricePerLiterPhp: z.number().positive(),
  station: z.string().max(120).nullable().optional(),
  fuelGrade: z.string().max(60).optional().default('Unleaded 95'),
  odometerKm: z.number().nonnegative(),
  refillType: z.enum(['full', 'partial']).default('full'),
  preSnapshotId: z.string().uuid().nullable().optional(),
  fuelLevelBeforePct: z.number().min(0).max(100).nullable().optional(),
  fuelLevelAfterPct: z.number().min(0).max(100).nullable().optional(),
  fuelRangeBeforeKm: z.number().nonnegative().nullable().optional(),
  fuelRangeAfterKm: z.number().nonnegative().nullable().optional(),
  socAtRefuelPct: z.number().min(0).max(100).nullable().optional(),
  receiptRef: z.string().max(200).nullable().optional(),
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
  const transactions = await db
    .select()
    .from(fuelTransactions)
    .where(eq(fuelTransactions.vehicleId, vehicleId))
    .orderBy(desc(fuelTransactions.transactionDate));

  const periods = await db
    .select()
    .from(fuelAccountingPeriods)
    .where(eq(fuelAccountingPeriods.vehicleId, vehicleId))
    .orderBy(desc(fuelAccountingPeriods.periodStart));

  const [latestSnapshot] = await db
    .select()
    .from(vehicleSnapshots)
    .where(eq(vehicleSnapshots.vehicleId, vehicleId))
    .orderBy(desc(vehicleSnapshots.originalTimestamp))
    .limit(1);

  return NextResponse.json({
    transactions,
    periods,
    latestSnapshot: latestSnapshot ?? null,
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const parsed = createFuelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid fuel input', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const owned = await verifyVehicleOwnership(user.id, d.vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const mathIssues = validateFuelTransactionMath({
    amountPhp: d.amountPhp,
    liters: d.liters,
    pricePerLiterPhp: d.pricePerLiterPhp,
  });
  if (mathIssues.some((i) => i.severity === 'error')) {
    return NextResponse.json({ error: 'Fuel math invalid', issues: mathIssues }, { status: 400 });
  }

  const db = requireDb();
  const txDate = d.transactionDate ? new Date(d.transactionDate) : new Date();

  // Close any currently active fuel accounting period
  await db
    .update(fuelAccountingPeriods)
    .set({
      status: 'closed',
      periodEnd: txDate,
      endOdometerKm: d.odometerKm.toString(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(fuelAccountingPeriods.vehicleId, d.vehicleId),
        eq(fuelAccountingPeriods.status, 'active')
      )
    );

  // Record post-refueling snapshot if after-levels provided
  let postSnapshotId: string | null = null;
  if (d.fuelLevelAfterPct !== undefined && d.fuelLevelAfterPct !== null) {
    const [postSnap] = await db
      .insert(vehicleSnapshots)
      .values({
        vehicleId: d.vehicleId,
        odometerKm: d.odometerKm.toString(),
        fuelPercent: d.fuelLevelAfterPct.toString(),
        fuelRangeKm: d.fuelRangeAfterKm?.toString() ?? null,
        batterySocPercent: d.socAtRefuelPct?.toString() ?? null,
        vehicleState: 'parked',
        source: 'manual',
        originalTimestamp: txDate,
        dataQuality: 'verified',
        confidence: 'high',
        notes: `Post-refueling snapshot (${d.station ?? 'Fuel Station'})`,
      })
      .returning();
    postSnapshotId = postSnap.id;
  }

  const [tx] = await db
    .insert(fuelTransactions)
    .values({
      vehicleId: d.vehicleId,
      transactionDate: txDate,
      amountPhp: d.amountPhp.toFixed(2),
      liters: d.liters.toFixed(4),
      pricePerLiterPhp: d.pricePerLiterPhp.toFixed(4),
      station: d.station ?? null,
      fuelGrade: d.fuelGrade,
      odometerKm: d.odometerKm.toFixed(2),
      refillType: d.refillType,
      preSnapshotId: d.preSnapshotId ?? null,
      postSnapshotId,
      fuelLevelBeforePct: d.fuelLevelBeforePct?.toString() ?? null,
      fuelLevelAfterPct: d.fuelLevelAfterPct?.toString() ?? null,
      fuelRangeBeforeKm: d.fuelRangeBeforeKm?.toString() ?? null,
      fuelRangeAfterKm: d.fuelRangeAfterKm?.toString() ?? null,
      socAtRefuelPct: d.socAtRefuelPct?.toString() ?? null,
      receiptRef: d.receiptRef ?? null,
      notes: d.notes ?? null,
    })
    .returning();

  const [specs] = await db
    .select()
    .from(vehicleSpecifications)
    .where(eq(vehicleSpecifications.vehicleId, d.vehicleId))
    .limit(1);

  const attribution = calculateFuelAttribution({
    tankCapacityLiters: specs?.fuelTankCapacityLiters
      ? toNumeric(specs.fuelTankCapacityLiters)
      : 48,
    ratedFuelEconomyKmPerL: specs?.ratedFuelEconomyKmPerL
      ? toNumeric(specs.ratedFuelEconomyKmPerL)
      : 26.3,
    litersPurchased: d.liters,
    pricePerLiterPhp: d.pricePerLiterPhp,
    refillType: d.refillType,
    fuelLevelBeforePct: d.fuelLevelBeforePct,
    fuelLevelAfterPct: d.fuelLevelAfterPct,
    startOdometerKm: d.odometerKm,
    currentOdometerKm: d.odometerKm,
    purchaseDate: txDate,
  });

  const [period] = await db
    .insert(fuelAccountingPeriods)
    .values({
      vehicleId: d.vehicleId,
      fuelTransactionId: tx.id,
      periodStart: txDate,
      startOdometerKm: d.odometerKm.toFixed(2),
      endOdometerKm: d.odometerKm.toFixed(2),
      totalDistanceKm: '0',
      hevDistanceKm: '0',
      evDistanceKm: '0',
      estimatedFuelConsumedL: '0',
      estimatedRemainingFuelL: attribution.estimatedRemainingFuelL.toString(),
      estimatedRemainingValuePhp: attribution.estimatedRemainingValuePhp.toFixed(2),
      estimatedRemainingRangeKm: attribution.estimatedRemainingRangeKm.toString(),
      attributionMethod: attribution.attributionMethod,
      confidence: attribution.confidence,
      status: 'active',
    })
    .returning();

  // Automatically log matching expense
  await db.insert(expenses).values({
    vehicleId: d.vehicleId,
    expenseDate: txDate,
    category: 'gasoline',
    amountPhp: d.amountPhp.toFixed(2),
    description: `${d.refillType === 'full' ? 'Full tank' : 'Partial'} gasoline refill (${d.liters.toFixed(2)} L)`,
    vendor: d.station ?? 'Gasoline Station',
    odometerKm: d.odometerKm.toFixed(2),
    linkedFuelTxId: tx.id,
  });

  return NextResponse.json(
    { transaction: tx, period, warnings: mathIssues },
    { status: 201 }
  );
}
