import { eq, and, gt, desc } from 'drizzle-orm';
import { requireDb } from '@/db';
import { fuelTransactions, userSettings } from '@/db/schema';
import { fetchPelco2ResidentialRate } from '@/lib/server/pelco2';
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

/**
 * Checks PELCO II live for the latest residential rate whenever triggered,
 * persists any update to userSettings.homeElectricityRate, and falls back to
 * the stored setting if pelco2.com is unreachable.
 */
export async function getUserElectricityRatePhp(userId: string): Promise<number> {
  const db = requireDb();
  const [settings] = await db
    .select({
      id: userSettings.id,
      homeElectricityRate: userSettings.homeElectricityRate,
    })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  const stored = settings ? toNumeric(settings.homeElectricityRate) : 11.5;

  const livePelco = await fetchPelco2ResidentialRate(3_500);
  if (livePelco && livePelco.ratePhpPerKwh > 0) {
    if (settings && Math.abs(stored - livePelco.ratePhpPerKwh) >= 0.0001) {
      await db
        .update(userSettings)
        .set({
          homeElectricityRate: livePelco.ratePhpPerKwh.toFixed(4),
          updatedAt: new Date(),
        })
        .where(eq(userSettings.id, settings.id));
    }
    return livePelco.ratePhpPerKwh;
  }

  return stored > 0 ? stored : 11.5;
}
