import { eq } from 'drizzle-orm';
import { requireDb } from '@/db';
import {
  vehicles,
  vehicleSpecifications,
  userSettings,
  chargingSessions,
} from '@/db/schema';
import { detectAutomaticCharge } from '@/lib/analytics/energy';
import { getUserElectricityRatePhp } from '@/lib/server/pricing';
import { toNumeric } from '@/lib/format';

export async function maybeRecordAutoCharge(input: {
  vehicleId: string;
  isDrivingEnd?: boolean;
  prevSnapshot: {
    batterySocPercent: string | null;
    odometerKm: string | null;
    vehicleState?: string | null;
    originalTimestamp: Date;
  } | null;
  currSnapshot: {
    batterySocPercent: string | null;
    odometerKm: string | null;
    originalTimestamp: Date;
    locationLabel: string | null;
  };
}) {
  if (!input.prevSnapshot || input.isDrivingEnd) return null;

  const db = requireDb();
  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.id, input.vehicleId))
    .limit(1);

  const [specs] = await db
    .select()
    .from(vehicleSpecifications)
    .where(eq(vehicleSpecifications.vehicleId, input.vehicleId))
    .limit(1);

  const [settings] = vehicle
    ? await db
        .select()
        .from(userSettings)
        .where(eq(userSettings.userId, vehicle.userId))
        .limit(1)
    : [];

  const lossFactor = settings?.chargingLossFactor
    ? toNumeric(settings.chargingLossFactor)
    : 1.1;
  const homeRate = vehicle
    ? await getUserElectricityRatePhp(vehicle.userId)
    : settings?.homeElectricityRate
      ? toNumeric(settings.homeElectricityRate)
      : 11.5;

  const detection = detectAutomaticCharge({
    prevSocPct: input.prevSnapshot.batterySocPercent
      ? toNumeric(input.prevSnapshot.batterySocPercent)
      : null,
    currSocPct: input.currSnapshot.batterySocPercent
      ? toNumeric(input.currSnapshot.batterySocPercent)
      : null,
    prevOdometerKm: input.prevSnapshot.odometerKm
      ? toNumeric(input.prevSnapshot.odometerKm)
      : null,
    currOdometerKm: input.currSnapshot.odometerKm
      ? toNumeric(input.currSnapshot.odometerKm)
      : null,
    prevVehicleState: input.prevSnapshot.vehicleState ?? null,
    isDrivingEnd: input.isDrivingEnd,
    usableBatteryKwh: specs?.usableBatteryKwh
      ? toNumeric(specs.usableBatteryKwh)
      : 6.6,
    chargingLossFactor: lossFactor,
  });

  if (!detection.detected) return null;

  const estCost = Number((detection.estimatedWallKwh * homeRate).toFixed(2));

  const [session] = await db
    .insert(chargingSessions)
    .values({
      vehicleId: input.vehicleId,
      sessionDate: input.currSnapshot.originalTimestamp,
      startTime: input.prevSnapshot.originalTimestamp,
      endTime: input.currSnapshot.originalTimestamp,
      initialSocPercent: detection.initialSocPercent?.toString() ?? null,
      finalSocPercent: detection.finalSocPercent?.toString() ?? null,
      kwhConsumed: detection.estimatedWallKwh.toFixed(4),
      estimatedBatteryAddedKwh: detection.estimatedBatteryAddedKwh.toFixed(4),
      isMeasuredWallKwh: false,
      electricityPricePhp: homeRate.toFixed(4),
      totalCostPhp: estCost.toFixed(2),
      location: input.currSnapshot.locationLabel ?? 'Auto-Detected',
      chargingSource: 'home',
      odometerKm: input.currSnapshot.odometerKm
        ? toNumeric(input.currSnapshot.odometerKm).toFixed(2)
        : null,
      notes: `Auto-detected charge (+${detection.socGainedPercent}% SOC jump).`,
    })
    .returning();

  return session;
}
