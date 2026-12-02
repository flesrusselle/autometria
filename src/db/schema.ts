import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  numeric,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('users_email_idx').on(t.email)]
);

// 2. User Settings
export const userSettings = pgTable('user_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' })
    .unique(),
  timezone: text('timezone').notNull().default('Asia/Manila'),
  currency: text('currency').notNull().default('PHP'),
  distanceUnit: text('distance_unit').notNull().default('km'),
  temperatureUnit: text('temperature_unit').notNull().default('C'),
  dateFormat: text('date_format').notNull().default('DD MMM YYYY'),
  timeFormat: text('time_format').notNull().default('12h'),
  homeElectricityRate: numeric('home_electricity_rate', { precision: 10, scale: 4 })
    .notNull()
    .default('11.5000'),
  publicElectricityRate: numeric('public_electricity_rate', { precision: 10, scale: 4 })
    .notNull()
    .default('18.0000'),
  chargingLossFactor: numeric('charging_loss_factor', { precision: 5, scale: 4 })
    .notNull()
    .default('1.1000'),
  staleThresholdHours: integer('stale_threshold_hours').notNull().default(24),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 3. Vehicles
export const vehicles = pgTable(
  'vehicles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    manufacturer: text('manufacturer').notNull(),
    model: text('model').notNull(),
    variant: text('variant').notNull().default(''),
    modelYear: integer('model_year').notNull(),
    market: text('market').notNull().default('Philippines'),
    vehicleType: text('vehicle_type').notNull().default('phev'), // phev | hev | bev | ice | diesel
    powertrain: text('powertrain').notNull().default('DM-i'),
    primaryFuel: text('primary_fuel').notNull().default('Gasoline'),
    secondaryEnergy: text('secondary_energy').default('Electricity'),
    plateNumber: text('plate_number'),
    vinLast4: text('vin_last4'),
    isDefault: boolean('is_default').notNull().default(false),
    isArchived: boolean('is_archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('vehicles_user_idx').on(t.userId)]
);

// 4. Vehicle Specifications (all configurable)
export const vehicleSpecifications = pgTable('vehicle_specifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  vehicleId: uuid('vehicle_id')
    .notNull()
    .references(() => vehicles.id, { onDelete: 'cascade' })
    .unique(),
  batteryCapacityKwh: numeric('battery_capacity_kwh', { precision: 8, scale: 3 }),
  usableBatteryKwh: numeric('usable_battery_kwh', { precision: 8, scale: 3 }),
  fuelTankCapacityLiters: numeric('fuel_tank_capacity_liters', { precision: 8, scale: 2 }),
  maxAcChargeKw: numeric('max_ac_charge_kw', { precision: 6, scale: 2 }),
  maxDcChargeKw: numeric('max_dc_charge_kw', { precision: 6, scale: 2 }),
  ratedEvRangeKm: numeric('rated_ev_range_km', { precision: 8, scale: 2 }),
  ratedCombinedRangeKm: numeric('rated_combined_range_km', { precision: 8, scale: 2 }),
  ratedFuelEconomyKmPerL: numeric('rated_fuel_economy_km_per_l', { precision: 8, scale: 2 }),
  ratedEvEfficiencyKwhPer100Km: numeric('rated_ev_efficiency_kwh_per_100km', {
    precision: 8,
    scale: 2,
  }),
  specNotes: text('spec_notes'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 5. Vehicle Capabilities (capability discovery per vehicle)
export const vehicleCapabilities = pgTable(
  'vehicle_capabilities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    capabilityKey: text('capability_key').notNull(), // odometer, fuel_pct, battery_soc, tpms, gps, etc.
    isSupported: boolean('is_supported').notNull().default(true),
    sourceProvider: text('source_provider').notNull().default('manual'),
    passiveAvailable: boolean('passive_available').notNull().default(true),
    confidence: text('confidence').notNull().default('high'), // high | medium | low | unverified
    notes: text('notes'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('vehicle_cap_unique_idx').on(t.vehicleId, t.capabilityKey)]
);

// 6. Data Sources
export const dataSources = pgTable(
  'data_sources',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    providerKey: text('provider_key').notNull(), // manual | csv_import | json_import | byd_cloud
    displayName: text('display_name').notNull(),
    integrationLevel: integer('integration_level').notNull().default(1), // 1=passive, 2=cached, 3=active(prohibited)
    isEnabled: boolean('is_enabled').notNull().default(true),
    status: text('status').notNull().default('active'), // active | disabled_by_policy | error | disconnected
    statusReason: text('status_reason'),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    configJson: jsonb('config_json'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('data_sources_vehicle_provider_idx').on(t.vehicleId, t.providerKey)]
);

// 7. Vehicle Snapshots (immutable original telemetry + non-destructive corrections)
export const vehicleSnapshots = pgTable(
  'vehicle_snapshots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    odometerKm: numeric('odometer_km', { precision: 12, scale: 2 }),
    fuelPercent: numeric('fuel_percent', { precision: 5, scale: 2 }),
    fuelRangeKm: numeric('fuel_range_km', { precision: 8, scale: 2 }),
    batterySocPercent: numeric('battery_soc_percent', { precision: 5, scale: 2 }),
    evRangeKm: numeric('ev_range_km', { precision: 8, scale: 2 }),
    vehicleState: text('vehicle_state'), // parked | driving | charging | off | unknown
    drivingMode: text('driving_mode'), // EV | HEV | Auto | Sport | Eco
    ambientTempC: numeric('ambient_temp_c', { precision: 5, scale: 2 }),
    tirePressureJson: jsonb('tire_pressure_json'),
    latitude: numeric('latitude', { precision: 10, scale: 7 }),
    longitude: numeric('longitude', { precision: 10, scale: 7 }),
    locationLabel: text('location_label'),
    source: text('source').notNull().default('manual'), // manual | csv_import | json_import | byd_cloud
    originalTimestamp: timestamp('original_timestamp', { withTimezone: true }).notNull(),
    receivedTimestamp: timestamp('received_timestamp', { withTimezone: true }).defaultNow().notNull(),
    dataQuality: text('data_quality').notNull().default('verified'), // verified | partial | suspect | corrected
    confidence: text('confidence').notNull().default('high'), // high | medium | low
    rawPayload: jsonb('raw_payload'),
    correctionOfId: uuid('correction_of_id'),
    correctionReason: text('correction_reason'),
    isSimulated: boolean('is_simulated').notNull().default(false),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('snapshots_vehicle_time_idx').on(t.vehicleId, t.originalTimestamp),
    index('snapshots_sim_idx').on(t.vehicleId, t.isSimulated),
  ]
);

// 8. Vehicle Events
export const vehicleEvents = pgTable(
  'vehicle_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(), // ignition_on | ignition_off | charge_start | charge_end | refuel_start | refuel_end | snapshot
    eventTimestamp: timestamp('event_timestamp', { withTimezone: true }).notNull(),
    source: text('source').notNull().default('manual'),
    payloadJson: jsonb('payload_json'),
    processedForTrip: boolean('processed_for_trip').notNull().default(false),
    isSimulated: boolean('is_simulated').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('events_vehicle_time_idx').on(t.vehicleId, t.eventTimestamp)]
);

// 9. Trips
export const trips = pgTable(
  'trips',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    startTime: timestamp('start_time', { withTimezone: true }).notNull(),
    endTime: timestamp('end_time', { withTimezone: true }).notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    startOdometerKm: numeric('start_odometer_km', { precision: 12, scale: 2 }),
    endOdometerKm: numeric('end_odometer_km', { precision: 12, scale: 2 }),
    distanceKm: numeric('distance_km', { precision: 10, scale: 2 }).notNull(),
    startSocPercent: numeric('start_soc_percent', { precision: 5, scale: 2 }),
    endSocPercent: numeric('end_soc_percent', { precision: 5, scale: 2 }),
    startEvRangeKm: numeric('start_ev_range_km', { precision: 8, scale: 2 }),
    endEvRangeKm: numeric('end_ev_range_km', { precision: 8, scale: 2 }),
    startFuelPercent: numeric('start_fuel_percent', { precision: 5, scale: 2 }),
    endFuelPercent: numeric('end_fuel_percent', { precision: 5, scale: 2 }),
    startFuelRangeKm: numeric('start_fuel_range_km', { precision: 8, scale: 2 }),
    endFuelRangeKm: numeric('end_fuel_range_km', { precision: 8, scale: 2 }),
    avgSpeedKmh: numeric('avg_speed_kmh', { precision: 6, scale: 2 }),
    maxSpeedKmh: numeric('max_speed_kmh', { precision: 6, scale: 2 }),
    evDistanceKm: numeric('ev_distance_km', { precision: 10, scale: 2 }),
    hevDistanceKm: numeric('hev_distance_km', { precision: 10, scale: 2 }),
    estimatedFuelLiters: numeric('estimated_fuel_liters', { precision: 10, scale: 4 }),
    estimatedElectricityKwh: numeric('estimated_electricity_kwh', { precision: 10, scale: 4 }),
    estimatedCostPhp: numeric('estimated_cost_php', { precision: 12, scale: 2 }),
    costPerKmPhp: numeric('cost_per_km_php', { precision: 10, scale: 4 }),
    startLocation: text('start_location'),
    destination: text('destination'),
    routeNotes: text('route_notes'),
    drivingContext: text('driving_context').default('mixed'), // city | highway | mixed
    dataCompleteness: text('data_completeness').notNull().default('manual'), // complete | partial | estimated | manual
    source: text('source').notNull().default('manual'),
    mergedFromIds: jsonb('merged_from_ids'),
    isSimulated: boolean('is_simulated').notNull().default(false),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('trips_vehicle_time_idx').on(t.vehicleId, t.startTime),
    index('trips_sim_idx').on(t.vehicleId, t.isSimulated),
  ]
);

// 10. Trip Segments
export const tripSegments = pgTable(
  'trip_segments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    segmentOrder: integer('segment_order').notNull(),
    mode: text('mode').notNull().default('EV'), // EV | HEV | REGEN
    distanceKm: numeric('distance_km', { precision: 10, scale: 2 }).notNull(),
    durationMinutes: integer('duration_minutes'),
    energyKwh: numeric('energy_kwh', { precision: 10, scale: 4 }),
    fuelLiters: numeric('fuel_liters', { precision: 10, scale: 4 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('trip_segments_trip_idx').on(t.tripId)]
);

// 11. Fuel Transactions
export const fuelTransactions = pgTable(
  'fuel_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    transactionDate: timestamp('transaction_date', { withTimezone: true }).notNull(),
    amountPhp: numeric('amount_php', { precision: 12, scale: 2 }).notNull(),
    liters: numeric('liters', { precision: 10, scale: 4 }).notNull(),
    pricePerLiterPhp: numeric('price_per_liter_php', { precision: 10, scale: 4 }).notNull(),
    station: text('station'),
    fuelGrade: text('fuel_grade').default('Unleaded 95'),
    odometerKm: numeric('odometer_km', { precision: 12, scale: 2 }).notNull(),
    refillType: text('refill_type').notNull().default('full'), // full | partial
    preSnapshotId: uuid('pre_snapshot_id'),
    postSnapshotId: uuid('post_snapshot_id'),
    fuelLevelBeforePct: numeric('fuel_level_before_pct', { precision: 5, scale: 2 }),
    fuelLevelAfterPct: numeric('fuel_level_after_pct', { precision: 5, scale: 2 }),
    fuelRangeBeforeKm: numeric('fuel_range_before_km', { precision: 8, scale: 2 }),
    fuelRangeAfterKm: numeric('fuel_range_after_km', { precision: 8, scale: 2 }),
    socAtRefuelPct: numeric('soc_at_refuel_pct', { precision: 5, scale: 2 }),
    receiptRef: text('receipt_ref'),
    notes: text('notes'),
    isSimulated: boolean('is_simulated').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('fuel_tx_vehicle_date_idx').on(t.vehicleId, t.transactionDate)]
);

// 12. Fuel Accounting Periods
export const fuelAccountingPeriods = pgTable(
  'fuel_accounting_periods',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    fuelTransactionId: uuid('fuel_transaction_id')
      .notNull()
      .references(() => fuelTransactions.id, { onDelete: 'cascade' }),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }),
    startOdometerKm: numeric('start_odometer_km', { precision: 12, scale: 2 }).notNull(),
    endOdometerKm: numeric('end_odometer_km', { precision: 12, scale: 2 }),
    totalDistanceKm: numeric('total_distance_km', { precision: 10, scale: 2 }).default('0'),
    hevDistanceKm: numeric('hev_distance_km', { precision: 10, scale: 2 }).default('0'),
    evDistanceKm: numeric('ev_distance_km', { precision: 10, scale: 2 }).default('0'),
    estimatedFuelConsumedL: numeric('estimated_fuel_consumed_l', { precision: 10, scale: 4 }).default('0'),
    estimatedRemainingFuelL: numeric('estimated_remaining_fuel_l', { precision: 10, scale: 4 }),
    estimatedRemainingValuePhp: numeric('estimated_remaining_value_php', { precision: 12, scale: 2 }),
    estimatedRemainingRangeKm: numeric('estimated_remaining_range_km', { precision: 8, scale: 2 }),
    attributionMethod: text('attribution_method').notNull().default('tank_delta_and_hev'), // full_to_full | tank_delta_and_hev | estimated
    confidence: text('confidence').notNull().default('medium'), // high | medium | low
    status: text('status').notNull().default('active'), // active | closed
    isSimulated: boolean('is_simulated').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('fuel_periods_vehicle_idx').on(t.vehicleId, t.status)]
);

// 13. Charging Sessions
export const chargingSessions = pgTable(
  'charging_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    sessionDate: timestamp('session_date', { withTimezone: true }).notNull(),
    startTime: timestamp('start_time', { withTimezone: true }).notNull(),
    endTime: timestamp('end_time', { withTimezone: true }),
    initialSocPercent: numeric('initial_soc_percent', { precision: 5, scale: 2 }),
    finalSocPercent: numeric('final_soc_percent', { precision: 5, scale: 2 }),
    kwhConsumed: numeric('kwh_consumed', { precision: 10, scale: 4 }).notNull(),
    estimatedBatteryAddedKwh: numeric('estimated_battery_added_kwh', { precision: 10, scale: 4 }),
    isMeasuredWallKwh: boolean('is_measured_wall_kwh').notNull().default(true),
    electricityPricePhp: numeric('electricity_price_php', { precision: 10, scale: 4 }).notNull(),
    totalCostPhp: numeric('total_cost_php', { precision: 12, scale: 2 }).notNull(),
    location: text('location'),
    chargingSource: text('charging_source').notNull().default('home'), // home | public | other
    odometerKm: numeric('odometer_km', { precision: 12, scale: 2 }),
    notes: text('notes'),
    isSimulated: boolean('is_simulated').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('charging_vehicle_date_idx').on(t.vehicleId, t.sessionDate)]
);

// 14. Expenses
export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    expenseDate: timestamp('expense_date', { withTimezone: true }).notNull(),
    category: text('category').notNull(), // gasoline | home_charging | public_charging | parking | toll_fees | car_wash | maintenance | insurance | registration | accessories | repairs | tires | other
    amountPhp: numeric('amount_php', { precision: 12, scale: 2 }).notNull(),
    description: text('description').notNull(),
    vendor: text('vendor'),
    odometerKm: numeric('odometer_km', { precision: 12, scale: 2 }),
    isRecurring: boolean('is_recurring').notNull().default(false),
    recurrenceInterval: text('recurrence_interval'), // monthly | quarterly | annual
    attachmentRef: text('attachment_ref'),
    linkedFuelTxId: uuid('linked_fuel_tx_id'),
    linkedChargingId: uuid('linked_charging_id'),
    linkedMaintenanceId: uuid('linked_maintenance_id'),
    isSimulated: boolean('is_simulated').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('expenses_vehicle_date_idx').on(t.vehicleId, t.expenseDate),
    index('expenses_category_idx').on(t.vehicleId, t.category),
  ]
);

// 15. Maintenance Records
export const maintenanceRecords = pgTable(
  'maintenance_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    serviceDate: timestamp('service_date', { withTimezone: true }).notNull(),
    serviceType: text('service_type').notNull(), // pms | oil_change | tire_rotation | tire_replacement | brake_inspection | battery_check | general_repair | other
    title: text('title').notNull(),
    odometerKm: numeric('odometer_km', { precision: 12, scale: 2 }),
    costPhp: numeric('cost_php', { precision: 12, scale: 2 }).notNull().default('0'),
    provider: text('provider'),
    notes: text('notes'),
    nextDueOdometerKm: numeric('next_due_odometer_km', { precision: 12, scale: 2 }),
    nextDueDate: timestamp('next_due_date', { withTimezone: true }),
    isSimulated: boolean('is_simulated').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('maintenance_vehicle_date_idx').on(t.vehicleId, t.serviceDate)]
);

// 16. Reminders
export const reminders = pgTable(
  'reminders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    category: text('category').notNull(), // maintenance | insurance | registration | tire_rotation | inspection | custom
    reminderType: text('reminder_type').notNull().default('both'), // odometer | date | both
    dueOdometerKm: numeric('due_odometer_km', { precision: 12, scale: 2 }),
    dueDate: timestamp('due_date', { withTimezone: true }),
    intervalKm: integer('interval_km'),
    intervalMonths: integer('interval_months'),
    status: text('status').notNull().default('upcoming'), // upcoming | due_soon | overdue | completed
    notes: text('notes'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('reminders_vehicle_idx').on(t.vehicleId, t.status)]
);

// 17. Integration Sync Logs
export const integrationSyncLogs = pgTable(
  'integration_sync_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vehicleId: uuid('vehicle_id').references(() => vehicles.id, { onDelete: 'cascade' }),
    providerKey: text('provider_key').notNull(),
    action: text('action').notNull(),
    status: text('status').notNull(), // success | skipped_policy | failed
    recordsProcessed: integer('records_processed').notNull().default(0),
    message: text('message'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('sync_logs_vehicle_idx').on(t.vehicleId, t.createdAt)]
);

// 18. Application Settings
export const applicationSettings = pgTable('application_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  valueJson: jsonb('value_json').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 19. Import Jobs
export const importJobs = pgTable(
  'import_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    format: text('format').notNull(), // csv | json
    targetEntity: text('target_entity').notNull(), // snapshots | trips | fuel | charging | expenses
    fileName: text('file_name').notNull(),
    totalRows: integer('total_rows').notNull().default(0),
    importedRows: integer('imported_rows').notNull().default(0),
    rejectedRows: integer('rejected_rows').notNull().default(0),
    status: text('status').notNull().default('completed'),
    errorSummaryJson: jsonb('error_summary_json'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('import_jobs_user_idx').on(t.userId, t.createdAt)]
);

// 20. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    vehicleId: uuid('vehicle_id').references(() => vehicles.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    metadataJson: jsonb('metadata_json'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('audit_logs_user_idx').on(t.userId, t.createdAt)]
);
