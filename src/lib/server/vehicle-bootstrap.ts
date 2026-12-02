import { eq, and } from 'drizzle-orm';
import { requireDb } from '@/db';
import {
  vehicles,
  vehicleSpecifications,
  vehicleCapabilities,
  dataSources,
  vehicleSnapshots,
  trips,
  fuelTransactions,
  fuelAccountingPeriods,
  chargingSessions,
  expenses,
  maintenanceRecords,
  reminders,
} from '@/db/schema';
import { BYD_SEAL_5_DYNAMIC_PH_PRESET, VEHICLE_PRESETS } from '@/lib/vehicles/presets';
import { getAllProviderCapabilities } from '@/lib/providers/registry';

export async function verifyVehicleOwnership(userId: string, vehicleId: string) {
  const db = requireDb();
  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), eq(vehicles.userId, userId)))
    .limit(1);
  return vehicle ?? null;
}

export async function createVehicleFromPreset(
  userId: string,
  presetKey = BYD_SEAL_5_DYNAMIC_PH_PRESET.key,
  overrides?: {
    name?: string;
    plateNumber?: string;
    vinLast4?: string;
    isDefault?: boolean;
  }
) {
  const db = requireDb();
  const preset =
    VEHICLE_PRESETS.find((p) => p.key === presetKey) ?? BYD_SEAL_5_DYNAMIC_PH_PRESET;

  const [vehicle] = await db
    .insert(vehicles)
    .values({
      userId,
      name: overrides?.name?.trim() || preset.name,
      manufacturer: preset.manufacturer,
      model: preset.model,
      variant: preset.variant,
      modelYear: preset.modelYear,
      market: preset.market,
      vehicleType: preset.vehicleType,
      powertrain: preset.powertrain,
      primaryFuel: preset.primaryFuel,
      secondaryEnergy: preset.secondaryEnergy,
      plateNumber: overrides?.plateNumber ?? null,
      vinLast4: overrides?.vinLast4 ?? null,
      isDefault: overrides?.isDefault ?? true,
    })
    .returning();

  await db.insert(vehicleSpecifications).values({
    vehicleId: vehicle.id,
    batteryCapacityKwh: preset.specs.batteryCapacityKwh?.toString() ?? null,
    usableBatteryKwh: preset.specs.usableBatteryKwh?.toString() ?? null,
    fuelTankCapacityLiters: preset.specs.fuelTankCapacityLiters?.toString() ?? null,
    maxAcChargeKw: preset.specs.maxAcChargeKw?.toString() ?? null,
    maxDcChargeKw: preset.specs.maxDcChargeKw?.toString() ?? null,
    ratedEvRangeKm: preset.specs.ratedEvRangeKm?.toString() ?? null,
    ratedCombinedRangeKm: preset.specs.ratedCombinedRangeKm?.toString() ?? null,
    ratedFuelEconomyKmPerL: preset.specs.ratedFuelEconomyKmPerL?.toString() ?? null,
    ratedEvEfficiencyKwhPer100Km:
      preset.specs.ratedEvEfficiencyKwhPer100Km?.toString() ?? null,
    specNotes: preset.specs.specNotes,
  });

  const capKeys = [
    'odometer_km',
    'fuel_percent',
    'fuel_range_km',
    'battery_soc_percent',
    'ev_range_km',
    'driving_mode',
    'trip_history',
    'location',
    'tire_pressure',
  ];

  await db.insert(vehicleCapabilities).values(
    capKeys.map((key) => ({
      vehicleId: vehicle.id,
      capabilityKey: key,
      isSupported: true,
      sourceProvider: 'manual',
      passiveAvailable: true,
      confidence: key === 'location' || key === 'tire_pressure' ? 'medium' : 'high',
    }))
  );

  const providers = getAllProviderCapabilities();
  await db.insert(dataSources).values(
    providers.map((p) => ({
      vehicleId: vehicle.id,
      providerKey: p.providerKey,
      displayName: p.displayName,
      integrationLevel: p.integrationLevel,
      isEnabled: p.enabledByDefault,
      status: p.enabledByDefault ? 'active' : 'disabled_by_policy',
      statusReason: p.policyExplanation,
    }))
  );

  return vehicle;
}

/**
 * Seeds clearly-labeled simulated fixtures (isSimulated = true) for testing analytics.
 */
export async function seedSimulatedDataForVehicle(vehicleId: string) {
  const db = requireDb();
  const now = new Date();
  const daysAgo = (d: number, hour = 8) => {
    const dt = new Date(now.getTime() - d * 86_400_000);
    dt.setUTCHours(hour, 0, 0, 0);
    return dt;
  };

  await db.insert(vehicleSnapshots).values([
    {
      vehicleId,
      odometerKm: '12400.00',
      fuelPercent: '82.00',
      fuelRangeKm: '980.00',
      batterySocPercent: '92.00',
      evRangeKm: '50.00',
      vehicleState: 'parked',
      drivingMode: 'EV',
      locationLabel: 'Makati City',
      source: 'manual',
      originalTimestamp: daysAgo(14, 0),
      dataQuality: 'verified',
      confidence: 'high',
      isSimulated: true,
      notes: 'Simulated baseline snapshot',
    },
    {
      vehicleId,
      odometerKm: '12850.00',
      fuelPercent: '61.00',
      fuelRangeKm: '740.00',
      batterySocPercent: '68.00',
      evRangeKm: '37.00',
      vehicleState: 'parked',
      drivingMode: 'Auto',
      locationLabel: 'BGC, Taguig',
      source: 'manual',
      originalTimestamp: daysAgo(0, 2),
      dataQuality: 'verified',
      confidence: 'high',
      isSimulated: true,
      notes: 'Simulated latest snapshot',
    },
  ]);

  const [fuelTx] = await db
    .insert(fuelTransactions)
    .values({
      vehicleId,
      transactionDate: daysAgo(12, 3),
      amountPhp: '1800.00',
      liters: '30.0000',
      pricePerLiterPhp: '60.0000',
      station: 'Petron BGC',
      fuelGrade: 'Blaze 100 / Unleaded 95',
      odometerKm: '12450.00',
      refillType: 'full',
      fuelLevelBeforePct: '38.00',
      fuelLevelAfterPct: '100.00',
      socAtRefuelPct: '74.00',
      isSimulated: true,
      notes: 'Simulated full-tank refill',
    })
    .returning();

  await db.insert(fuelAccountingPeriods).values({
    vehicleId,
    fuelTransactionId: fuelTx.id,
    periodStart: daysAgo(12, 3),
    startOdometerKm: '12450.00',
    endOdometerKm: '12850.00',
    totalDistanceKm: '400.00',
    hevDistanceKm: '230.00',
    evDistanceKm: '170.00',
    estimatedFuelConsumedL: '8.7500',
    estimatedRemainingFuelL: '39.2500',
    estimatedRemainingValuePhp: '2355.00',
    estimatedRemainingRangeKm: '1032.00',
    attributionMethod: 'tank_delta_and_hev',
    confidence: 'medium',
    status: 'active',
    isSimulated: true,
  });

  await db.insert(trips).values([
    {
      vehicleId,
      startTime: daysAgo(10, 0),
      endTime: daysAgo(10, 1),
      durationMinutes: 42,
      startOdometerKm: '12450.00',
      endOdometerKm: '12474.00',
      distanceKm: '24.00',
      startSocPercent: '95.00',
      endSocPercent: '52.00',
      evDistanceKm: '24.00',
      hevDistanceKm: '0.00',
      estimatedElectricityKwh: '2.8400',
      estimatedFuelLiters: '0.0000',
      estimatedCostPhp: '32.66',
      costPerKmPhp: '1.3608',
      startLocation: 'Makati',
      destination: 'Ortigas',
      drivingContext: 'city',
      dataCompleteness: 'complete',
      source: 'manual',
      isSimulated: true,
    },
    {
      vehicleId,
      startTime: daysAgo(6, 1),
      endTime: daysAgo(6, 3),
      durationMinutes: 115,
      startOdometerKm: '12540.00',
      endOdometerKm: '12685.00',
      distanceKm: '145.00',
      startSocPercent: '85.00',
      endSocPercent: '25.00',
      evDistanceKm: '38.00',
      hevDistanceKm: '107.00',
      estimatedElectricityKwh: '3.9600',
      estimatedFuelLiters: '4.0700',
      estimatedCostPhp: '289.74',
      costPerKmPhp: '1.9982',
      startLocation: 'Manila',
      destination: 'Tagaytay',
      drivingContext: 'highway',
      dataCompleteness: 'complete',
      source: 'manual',
      isSimulated: true,
    },
    {
      vehicleId,
      startTime: daysAgo(2, 2),
      endTime: daysAgo(2, 3),
      durationMinutes: 35,
      startOdometerKm: '12828.00',
      endOdometerKm: '12850.00',
      distanceKm: '22.00',
      startSocPercent: '88.00',
      endSocPercent: '48.00',
      evDistanceKm: '22.00',
      hevDistanceKm: '0.00',
      estimatedElectricityKwh: '2.6400',
      estimatedFuelLiters: '0.0000',
      estimatedCostPhp: '30.36',
      costPerKmPhp: '1.3800',
      startLocation: 'Makati',
      destination: 'BGC',
      drivingContext: 'city',
      dataCompleteness: 'complete',
      source: 'manual',
      isSimulated: true,
    },
  ]);

  const [charge1] = await db
    .insert(chargingSessions)
    .values({
      vehicleId,
      sessionDate: daysAgo(8, 13),
      startTime: daysAgo(8, 13),
      endTime: daysAgo(8, 15),
      initialSocPercent: '25.00',
      finalSocPercent: '100.00',
      kwhConsumed: '5.5000',
      estimatedBatteryAddedKwh: '4.9500',
      isMeasuredWallKwh: true,
      electricityPricePhp: '11.5000',
      totalCostPhp: '63.25',
      location: 'Home Garage 3.3kW',
      chargingSource: 'home',
      odometerKm: '12685.00',
      isSimulated: true,
    })
    .returning();

  await db.insert(expenses).values([
    {
      vehicleId,
      expenseDate: daysAgo(12, 3),
      category: 'gasoline',
      amountPhp: '1800.00',
      description: 'Full tank gasoline refill (30.0 L)',
      vendor: 'Petron BGC',
      odometerKm: '12450.00',
      linkedFuelTxId: fuelTx.id,
      isSimulated: true,
    },
    {
      vehicleId,
      expenseDate: daysAgo(8, 15),
      category: 'home_charging',
      amountPhp: '63.25',
      description: 'Home AC Type 2 charge (5.50 kWh)',
      vendor: 'Meralco Home',
      odometerKm: '12685.00',
      linkedChargingId: charge1.id,
      isSimulated: true,
    },
    {
      vehicleId,
      expenseDate: daysAgo(6, 2),
      category: 'toll_fees',
      amountPhp: '340.00',
      description: 'SLEX + CALAX roundtrip toll',
      vendor: 'Autosweep',
      odometerKm: '12685.00',
      isSimulated: true,
    },
    {
      vehicleId,
      expenseDate: daysAgo(3, 5),
      category: 'car_wash',
      amountPhp: '350.00',
      description: 'Exterior wash & interior vacuum',
      vendor: 'Makati Auto Spa',
      odometerKm: '12810.00',
      isSimulated: true,
    },
  ]);

  await db.insert(maintenanceRecords).values({
    vehicleId,
    serviceDate: daysAgo(30, 2),
    serviceType: 'pms',
    title: '10,000 km Preventive Maintenance Service',
    odometerKm: '10050.00',
    costPhp: '4850.00',
    provider: 'BYD Global City',
    nextDueOdometerKm: '15000.00',
    isSimulated: true,
  });

  await db.insert(reminders).values([
    {
      vehicleId,
      title: '15,000 km DM-i PMS & Inspection',
      category: 'maintenance',
      reminderType: 'odometer',
      dueOdometerKm: '15000.00',
      intervalKm: 5000,
      status: 'upcoming',
    },
    {
      vehicleId,
      title: 'Comprehensive Insurance Renewal',
      category: 'insurance',
      reminderType: 'date',
      dueDate: new Date(now.getTime() + 45 * 86_400_000),
      status: 'due_soon',
    },
  ]);
}

export async function purgeSimulatedDataForVehicle(vehicleId: string) {
  const db = requireDb();
  await db
    .delete(vehicleSnapshots)
    .where(and(eq(vehicleSnapshots.vehicleId, vehicleId), eq(vehicleSnapshots.isSimulated, true)));
  await db
    .delete(trips)
    .where(and(eq(trips.vehicleId, vehicleId), eq(trips.isSimulated, true)));
  await db
    .delete(fuelAccountingPeriods)
    .where(
      and(
        eq(fuelAccountingPeriods.vehicleId, vehicleId),
        eq(fuelAccountingPeriods.isSimulated, true)
      )
    );
  await db
    .delete(fuelTransactions)
    .where(and(eq(fuelTransactions.vehicleId, vehicleId), eq(fuelTransactions.isSimulated, true)));
  await db
    .delete(chargingSessions)
    .where(and(eq(chargingSessions.vehicleId, vehicleId), eq(chargingSessions.isSimulated, true)));
  await db
    .delete(expenses)
    .where(and(eq(expenses.vehicleId, vehicleId), eq(expenses.isSimulated, true)));
  await db
    .delete(maintenanceRecords)
    .where(
      and(eq(maintenanceRecords.vehicleId, vehicleId), eq(maintenanceRecords.isSimulated, true))
    );
}
