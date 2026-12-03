import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import { fuelTransactions, expenses } from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';
import { toNumeric } from '@/lib/format';

const updateFuelSchema = z.object({
  amountPhp: z.number().nonnegative(),
  liters: z.number().positive().optional(),
  station: z.string().max(120).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const db = requireDb();
  const [existing] = await db
    .select()
    .from(fuelTransactions)
    .where(eq(fuelTransactions.id, id))
    .limit(1);

  if (!existing) return NextResponse.json({ error: 'Fuel record not found' }, { status: 404 });
  const owned = await verifyVehicleOwnership(user.id, existing.vehicleId);
  if (!owned) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

  const body = await request.json();
  const parsed = updateFuelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid fuel update' }, { status: 400 });
  }

  const liters = parsed.data.liters ?? toNumeric(existing.liters);
  const pricePerLiter = liters > 0 ? parsed.data.amountPhp / liters : 0;

  const [updated] = await db
    .update(fuelTransactions)
    .set({
      amountPhp: parsed.data.amountPhp.toFixed(2),
      liters: liters.toFixed(4),
      pricePerLiterPhp: pricePerLiter.toFixed(4),
      ...(parsed.data.station !== undefined ? { station: parsed.data.station } : {}),
      updatedAt: new Date(),
    })
    .where(eq(fuelTransactions.id, id))
    .returning();

  // Log or update matching expense if amount > 0
  if (parsed.data.amountPhp > 0) {
    const [existingExp] = await db
      .select()
      .from(expenses)
      .where(eq(expenses.linkedFuelTxId, id))
      .limit(1);
    if (existingExp) {
      await db
        .update(expenses)
        .set({
          amountPhp: parsed.data.amountPhp.toFixed(2),
          vendor: parsed.data.station ?? existingExp.vendor,
        })
        .where(eq(expenses.id, existingExp.id));
    } else {
      await db.insert(expenses).values({
        vehicleId: existing.vehicleId,
        expenseDate: existing.transactionDate,
        category: 'gasoline',
        amountPhp: parsed.data.amountPhp.toFixed(2),
        description: `Gasoline refill (${liters.toFixed(2)} L @ ₱${pricePerLiter.toFixed(2)}/L)`,
        vendor: parsed.data.station ?? existing.station ?? 'Gasoline Station',
        odometerKm: existing.odometerKm,
        linkedFuelTxId: id,
      });
    }
  }

  return NextResponse.json({ transaction: updated });
}
