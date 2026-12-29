import { NextResponse } from 'next/server';
import { z } from 'zod';
import { and, eq, desc } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import { maintenanceRecords, reminders, expenses } from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';

const createMaintenanceSchema = z.object({
  kind: z.literal('record').default('record'),
  vehicleId: z.string().uuid(),
  serviceDate: z.string().optional(),
  serviceType: z.string().min(1).max(60),
  title: z.string().min(1).max(150),
  odometerKm: z.number().nonnegative().nullable().optional(),
  costPhp: z.number().nonnegative().default(0),
  provider: z.string().max(120).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  nextDueOdometerKm: z.number().nonnegative().nullable().optional(),
  nextDueDate: z.string().datetime().nullable().optional(),
});

const updateMaintenanceSchema = z.object({
  id: z.string().uuid(),
  vehicleId: z.string().uuid(),
  serviceDate: z.string().optional(),
  serviceType: z.string().min(1).max(60).optional(),
  title: z.string().min(1).max(150).optional(),
  odometerKm: z.number().nonnegative().nullable().optional(),
  costPhp: z.number().nonnegative().optional(),
  provider: z.string().max(120).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

function parseServiceDateInput(raw?: string): Date {
  if (!raw) return new Date();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T12:00:00+08:00`);
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

const createReminderSchema = z.object({
  kind: z.literal('reminder'),
  vehicleId: z.string().uuid(),
  title: z.string().min(1).max(150),
  category: z.string().min(1).max(60),
  reminderType: z.enum(['odometer', 'date', 'both']).default('both'),
  dueOdometerKm: z.number().nonnegative().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
  intervalKm: z.number().int().positive().nullable().optional(),
  intervalMonths: z.number().int().positive().nullable().optional(),
  notes: z.string().max(400).nullable().optional(),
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
  const records = await db
    .select()
    .from(maintenanceRecords)
    .where(eq(maintenanceRecords.vehicleId, vehicleId))
    .orderBy(desc(maintenanceRecords.serviceDate));

  const reminderList = await db
    .select()
    .from(reminders)
    .where(eq(reminders.vehicleId, vehicleId))
    .orderBy(desc(reminders.createdAt));

  return NextResponse.json({ records, reminders: reminderList });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const db = requireDb();

  if (body.action === 'complete_reminder' && body.reminderId && body.vehicleId) {
    const owned = await verifyVehicleOwnership(user.id, body.vehicleId);
    if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

    await db
      .update(reminders)
      .set({ status: 'completed', completedAt: new Date() })
      .where(eq(reminders.id, body.reminderId));
    return NextResponse.json({ ok: true });
  }

  if (body.kind === 'reminder') {
    const parsed = createReminderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid reminder', details: parsed.error.flatten() }, { status: 400 });
    }
    const d = parsed.data;
    const owned = await verifyVehicleOwnership(user.id, d.vehicleId);
    if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

    const [rem] = await db
      .insert(reminders)
      .values({
        vehicleId: d.vehicleId,
        title: d.title,
        category: d.category,
        reminderType: d.reminderType,
        dueOdometerKm: d.dueOdometerKm?.toFixed(2) ?? null,
        dueDate: d.dueDate ? new Date(d.dueDate) : null,
        intervalKm: d.intervalKm ?? null,
        intervalMonths: d.intervalMonths ?? null,
        notes: d.notes ?? null,
      })
      .returning();

    return NextResponse.json({ reminder: rem }, { status: 201 });
  }

  const parsed = createMaintenanceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid maintenance input', details: parsed.error.flatten() }, { status: 400 });
  }
  const d = parsed.data;
  const owned = await verifyVehicleOwnership(user.id, d.vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const svcDate = parseServiceDateInput(d.serviceDate);
  const [record] = await db
    .insert(maintenanceRecords)
    .values({
      vehicleId: d.vehicleId,
      serviceDate: svcDate,
      serviceType: d.serviceType,
      title: d.title,
      odometerKm: d.odometerKm?.toFixed(2) ?? null,
      costPhp: d.costPhp.toFixed(2),
      provider: d.provider ?? null,
      notes: d.notes ?? null,
      nextDueOdometerKm: d.nextDueOdometerKm?.toFixed(2) ?? null,
      nextDueDate: d.nextDueDate ? new Date(d.nextDueDate) : null,
    })
    .returning();

  if (d.costPhp > 0) {
    await db.insert(expenses).values({
      vehicleId: d.vehicleId,
      expenseDate: svcDate,
      category: 'maintenance',
      amountPhp: d.costPhp.toFixed(2),
      description: d.title,
      vendor: d.provider ?? 'Service Center',
      odometerKm: d.odometerKm?.toFixed(2) ?? null,
      linkedMaintenanceId: record.id,
    });
  }

  return NextResponse.json({ record }, { status: 201 });
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = updateMaintenanceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid maintenance update', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const owned = await verifyVehicleOwnership(user.id, d.vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  const [existing] = await db
    .select()
    .from(maintenanceRecords)
    .where(and(eq(maintenanceRecords.id, d.id), eq(maintenanceRecords.vehicleId, d.vehicleId)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: 'Maintenance record not found' }, { status: 404 });
  }

  const nextServiceDate = d.serviceDate
    ? parseServiceDateInput(d.serviceDate)
    : existing.serviceDate;
  const nextTitle = d.title ?? existing.title;
  const nextCost = d.costPhp !== undefined ? d.costPhp : Number(existing.costPhp ?? 0);
  const nextProvider = d.provider !== undefined ? d.provider : existing.provider;
  const nextOdo =
    d.odometerKm !== undefined
      ? d.odometerKm?.toFixed(2) ?? null
      : existing.odometerKm;

  const [updated] = await db
    .update(maintenanceRecords)
    .set({
      serviceDate: nextServiceDate,
      ...(d.serviceType ? { serviceType: d.serviceType } : {}),
      title: nextTitle,
      odometerKm: nextOdo,
      costPhp: nextCost.toFixed(2),
      provider: nextProvider,
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
    })
    .where(eq(maintenanceRecords.id, existing.id))
    .returning();

  // Keep linked expense in sync
  const [linkedExp] = await db
    .select()
    .from(expenses)
    .where(eq(expenses.linkedMaintenanceId, existing.id))
    .limit(1);

  if (linkedExp) {
    if (nextCost > 0) {
      await db
        .update(expenses)
        .set({
          expenseDate: nextServiceDate,
          amountPhp: nextCost.toFixed(2),
          description: nextTitle,
          vendor: nextProvider ?? 'Service Center',
          odometerKm: nextOdo,
        })
        .where(eq(expenses.id, linkedExp.id));
    } else {
      await db.delete(expenses).where(eq(expenses.id, linkedExp.id));
    }
  } else if (nextCost > 0) {
    await db.insert(expenses).values({
      vehicleId: d.vehicleId,
      expenseDate: nextServiceDate,
      category: 'maintenance',
      amountPhp: nextCost.toFixed(2),
      description: nextTitle,
      vendor: nextProvider ?? 'Service Center',
      odometerKm: nextOdo,
      linkedMaintenanceId: existing.id,
    });
  }

  return NextResponse.json({ record: updated });
}
