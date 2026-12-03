import { eq, and, gt, desc } from 'drizzle-orm';
import { requireDb } from '@/db';
import { fuelTransactions, userSettings } from '@/db/schema';
import { toNumeric } from '@/lib/format';

/**
 * Returns the user's most recent actual refuel price per liter (PHP/L),
 * or null if no refuel with a price has been recorded yet.
 */
export async function getLatestActualFuelPricePhp(vehicleId: string): Promise<number | null> {
  const db = requireDb();
  const [latestPaid] = await db
    .select({ pricePerLiterPhp: fuelTransactions.pricePerLiterPhp })
    .from(fuelTransactions)
    .where(
      and(
        eq(fuelTransactions.vehicleId, vehicleId),
        gt(fuelTransactions.pricePerLiterPhp, '0')
      )
    )
    .orderBy(desc(fuelTransactions.transactionDate))
    .limit(1);

  if (!latestPaid) return null;
  const val = toNumeric(latestPaid.pricePerLiterPhp);
  return val > 0 ? val : null;
}

export async function getUserElectricityRatePhp(userId: string): Promise<number> {
  const db = requireDb();
  const [settings] = await db
    .select({ homeElectricityRate: userSettings.homeElectricityRate })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  const val = settings ? toNumeric(settings.homeElectricityRate) : 11.5;
  return val > 0 ? val : 11.5;
}
