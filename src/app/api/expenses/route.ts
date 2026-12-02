import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq, desc, and } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import { expenses } from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';

export const EXPENSE_CATEGORIES = [
  'gasoline',
  'home_charging',
  'public_charging',
  'parking',
  'toll_fees',
  'car_wash',
  'maintenance',
  'insurance',
  'registration',
  'accessories',
  'repairs',
  'tires',
  'other',
] as const;

const createExpenseSchema = z.object({
  vehicleId: z.string().uuid(),
  expenseDate: z.string().datetime().optional(),
  category: z.enum(EXPENSE_CATEGORIES),
  amountPhp: z.number().positive(),
  description: z.string().min(1).max(200),
  vendor: z.string().max(120).nullable().optional(),
  odometerKm: z.number().nonnegative().nullable().optional(),
  isRecurring: z.boolean().optional().default(false),
  recurrenceInterval: z.enum(['monthly', 'quarterly', 'annual']).nullable().optional(),
  attachmentRef: z.string().max(300).nullable().optional(),
});

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const vehicleId = searchParams.get('vehicleId');
  const category = searchParams.get('category');
  if (!vehicleId) return NextResponse.json({ error: 'vehicleId is required' }, { status: 400 });

  const owned = await verifyVehicleOwnership(user.id, vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  const rows = await db
    .select()
    .from(expenses)
    .where(
      category && category !== 'all'
        ? and(eq(expenses.vehicleId, vehicleId), eq(expenses.category, category))
        : eq(expenses.vehicleId, vehicleId)
    )
    .orderBy(desc(expenses.expenseDate));

  return NextResponse.json({ expenses: rows });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const parsed = createExpenseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid expense input', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const owned = await verifyVehicleOwnership(user.id, d.vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  const [expense] = await db
    .insert(expenses)
    .values({
      vehicleId: d.vehicleId,
      expenseDate: d.expenseDate ? new Date(d.expenseDate) : new Date(),
      category: d.category,
      amountPhp: d.amountPhp.toFixed(2),
      description: d.description,
      vendor: d.vendor ?? null,
      odometerKm: d.odometerKm?.toFixed(2) ?? null,
      isRecurring: d.isRecurring,
      recurrenceInterval: d.recurrenceInterval ?? null,
      attachmentRef: d.attachmentRef ?? null,
    })
    .returning();

  return NextResponse.json({ expense }, { status: 201 });
}
