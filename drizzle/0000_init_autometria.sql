CREATE TABLE "application_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"value_json" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_settings_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"vehicle_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"metadata_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "charging_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"session_date" timestamp with time zone NOT NULL,
	"start_time" timestamp with time zone NOT NULL,
	"end_time" timestamp with time zone,
	"initial_soc_percent" numeric(5, 2),
	"final_soc_percent" numeric(5, 2),
	"kwh_consumed" numeric(10, 4) NOT NULL,
	"estimated_battery_added_kwh" numeric(10, 4),
	"is_measured_wall_kwh" boolean DEFAULT true NOT NULL,
	"electricity_price_php" numeric(10, 4) NOT NULL,
	"total_cost_php" numeric(12, 2) NOT NULL,
	"location" text,
	"charging_source" text DEFAULT 'home' NOT NULL,
	"odometer_km" numeric(12, 2),
	"notes" text,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "data_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"provider_key" text NOT NULL,
	"display_name" text NOT NULL,
	"integration_level" integer DEFAULT 1 NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"status_reason" text,
	"last_sync_at" timestamp with time zone,
	"config_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"expense_date" timestamp with time zone NOT NULL,
	"category" text NOT NULL,
	"amount_php" numeric(12, 2) NOT NULL,
	"description" text NOT NULL,
	"vendor" text,
	"odometer_km" numeric(12, 2),
	"is_recurring" boolean DEFAULT false NOT NULL,
	"recurrence_interval" text,
	"attachment_ref" text,
	"linked_fuel_tx_id" uuid,
	"linked_charging_id" uuid,
	"linked_maintenance_id" uuid,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fuel_accounting_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"fuel_transaction_id" uuid NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone,
	"start_odometer_km" numeric(12, 2) NOT NULL,
	"end_odometer_km" numeric(12, 2),
	"total_distance_km" numeric(10, 2) DEFAULT '0',
	"hev_distance_km" numeric(10, 2) DEFAULT '0',
	"ev_distance_km" numeric(10, 2) DEFAULT '0',
	"estimated_fuel_consumed_l" numeric(10, 4) DEFAULT '0',
	"estimated_remaining_fuel_l" numeric(10, 4),
	"estimated_remaining_value_php" numeric(12, 2),
	"estimated_remaining_range_km" numeric(8, 2),
	"attribution_method" text DEFAULT 'tank_delta_and_hev' NOT NULL,
	"confidence" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fuel_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"transaction_date" timestamp with time zone NOT NULL,
	"amount_php" numeric(12, 2) NOT NULL,
	"liters" numeric(10, 4) NOT NULL,
	"price_per_liter_php" numeric(10, 4) NOT NULL,
	"station" text,
	"fuel_grade" text DEFAULT 'Unleaded 95',
	"odometer_km" numeric(12, 2) NOT NULL,
	"refill_type" text DEFAULT 'full' NOT NULL,
	"pre_snapshot_id" uuid,
	"post_snapshot_id" uuid,
	"fuel_level_before_pct" numeric(5, 2),
	"fuel_level_after_pct" numeric(5, 2),
	"fuel_range_before_km" numeric(8, 2),
	"fuel_range_after_km" numeric(8, 2),
	"soc_at_refuel_pct" numeric(5, 2),
	"receipt_ref" text,
	"notes" text,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"format" text NOT NULL,
	"target_entity" text NOT NULL,
	"file_name" text NOT NULL,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"imported_rows" integer DEFAULT 0 NOT NULL,
	"rejected_rows" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'completed' NOT NULL,
	"error_summary_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integration_sync_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid,
	"provider_key" text NOT NULL,
	"action" text NOT NULL,
	"status" text NOT NULL,
	"records_processed" integer DEFAULT 0 NOT NULL,
	"message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "maintenance_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"service_date" timestamp with time zone NOT NULL,
	"service_type" text NOT NULL,
	"title" text NOT NULL,
	"odometer_km" numeric(12, 2),
	"cost_php" numeric(12, 2) DEFAULT '0' NOT NULL,
	"provider" text,
	"notes" text,
	"next_due_odometer_km" numeric(12, 2),
	"next_due_date" timestamp with time zone,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"reminder_type" text DEFAULT 'both' NOT NULL,
	"due_odometer_km" numeric(12, 2),
	"due_date" timestamp with time zone,
	"interval_km" integer,
	"interval_months" integer,
	"status" text DEFAULT 'upcoming' NOT NULL,
	"notes" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trip_segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"segment_order" integer NOT NULL,
	"mode" text DEFAULT 'EV' NOT NULL,
	"distance_km" numeric(10, 2) NOT NULL,
	"duration_minutes" integer,
	"energy_kwh" numeric(10, 4),
	"fuel_liters" numeric(10, 4),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"start_time" timestamp with time zone NOT NULL,
	"end_time" timestamp with time zone NOT NULL,
	"duration_minutes" integer NOT NULL,
	"start_odometer_km" numeric(12, 2),
	"end_odometer_km" numeric(12, 2),
	"distance_km" numeric(10, 2) NOT NULL,
	"start_soc_percent" numeric(5, 2),
	"end_soc_percent" numeric(5, 2),
	"start_ev_range_km" numeric(8, 2),
	"end_ev_range_km" numeric(8, 2),
	"start_fuel_percent" numeric(5, 2),
	"end_fuel_percent" numeric(5, 2),
	"start_fuel_range_km" numeric(8, 2),
	"end_fuel_range_km" numeric(8, 2),
	"avg_speed_kmh" numeric(6, 2),
	"max_speed_kmh" numeric(6, 2),
	"ev_distance_km" numeric(10, 2),
	"hev_distance_km" numeric(10, 2),
	"estimated_fuel_liters" numeric(10, 4),
	"estimated_electricity_kwh" numeric(10, 4),
	"estimated_cost_php" numeric(12, 2),
	"cost_per_km_php" numeric(10, 4),
	"start_location" text,
	"destination" text,
	"route_notes" text,
	"driving_context" text DEFAULT 'mixed',
	"data_completeness" text DEFAULT 'manual' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"merged_from_ids" jsonb,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"timezone" text DEFAULT 'Asia/Manila' NOT NULL,
	"currency" text DEFAULT 'PHP' NOT NULL,
	"distance_unit" text DEFAULT 'km' NOT NULL,
	"temperature_unit" text DEFAULT 'C' NOT NULL,
	"date_format" text DEFAULT 'DD MMM YYYY' NOT NULL,
	"time_format" text DEFAULT '12h' NOT NULL,
	"home_electricity_rate" numeric(10, 4) DEFAULT '11.5000' NOT NULL,
	"public_electricity_rate" numeric(10, 4) DEFAULT '18.0000' NOT NULL,
	"charging_loss_factor" numeric(5, 4) DEFAULT '1.1000' NOT NULL,
	"stale_threshold_hours" integer DEFAULT 24 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_settings_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'owner' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_capabilities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"capability_key" text NOT NULL,
	"is_supported" boolean DEFAULT true NOT NULL,
	"source_provider" text DEFAULT 'manual' NOT NULL,
	"passive_available" boolean DEFAULT true NOT NULL,
	"confidence" text DEFAULT 'high' NOT NULL,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"event_timestamp" timestamp with time zone NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"payload_json" jsonb,
	"processed_for_trip" boolean DEFAULT false NOT NULL,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"odometer_km" numeric(12, 2),
	"fuel_percent" numeric(5, 2),
	"fuel_range_km" numeric(8, 2),
	"battery_soc_percent" numeric(5, 2),
	"ev_range_km" numeric(8, 2),
	"vehicle_state" text,
	"driving_mode" text,
	"ambient_temp_c" numeric(5, 2),
	"tire_pressure_json" jsonb,
	"latitude" numeric(10, 7),
	"longitude" numeric(10, 7),
	"location_label" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"original_timestamp" timestamp with time zone NOT NULL,
	"received_timestamp" timestamp with time zone DEFAULT now() NOT NULL,
	"data_quality" text DEFAULT 'verified' NOT NULL,
	"confidence" text DEFAULT 'high' NOT NULL,
	"raw_payload" jsonb,
	"correction_of_id" uuid,
	"correction_reason" text,
	"is_simulated" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_specifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"battery_capacity_kwh" numeric(8, 3),
	"usable_battery_kwh" numeric(8, 3),
	"fuel_tank_capacity_liters" numeric(8, 2),
	"max_ac_charge_kw" numeric(6, 2),
	"max_dc_charge_kw" numeric(6, 2),
	"rated_ev_range_km" numeric(8, 2),
	"rated_combined_range_km" numeric(8, 2),
	"rated_fuel_economy_km_per_l" numeric(8, 2),
	"rated_ev_efficiency_kwh_per_100km" numeric(8, 2),
	"spec_notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_specifications_vehicle_id_unique" UNIQUE("vehicle_id")
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"manufacturer" text NOT NULL,
	"model" text NOT NULL,
	"variant" text DEFAULT '' NOT NULL,
	"model_year" integer NOT NULL,
	"market" text DEFAULT 'Philippines' NOT NULL,
	"vehicle_type" text DEFAULT 'phev' NOT NULL,
	"powertrain" text DEFAULT 'DM-i' NOT NULL,
	"primary_fuel" text DEFAULT 'Gasoline' NOT NULL,
	"secondary_energy" text DEFAULT 'Electricity',
	"plate_number" text,
	"vin_last4" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_sessions" ADD CONSTRAINT "charging_sessions_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_sources" ADD CONSTRAINT "data_sources_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fuel_accounting_periods" ADD CONSTRAINT "fuel_accounting_periods_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fuel_accounting_periods" ADD CONSTRAINT "fuel_accounting_periods_fuel_transaction_id_fuel_transactions_id_fk" FOREIGN KEY ("fuel_transaction_id") REFERENCES "public"."fuel_transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fuel_transactions" ADD CONSTRAINT "fuel_transactions_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_sync_logs" ADD CONSTRAINT "integration_sync_logs_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_segments" ADD CONSTRAINT "trip_segments_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_capabilities" ADD CONSTRAINT "vehicle_capabilities_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_events" ADD CONSTRAINT "vehicle_events_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_snapshots" ADD CONSTRAINT "vehicle_snapshots_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_specifications" ADD CONSTRAINT "vehicle_specifications_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_user_idx" ON "audit_logs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "charging_vehicle_date_idx" ON "charging_sessions" USING btree ("vehicle_id","session_date");--> statement-breakpoint
CREATE UNIQUE INDEX "data_sources_vehicle_provider_idx" ON "data_sources" USING btree ("vehicle_id","provider_key");--> statement-breakpoint
CREATE INDEX "expenses_vehicle_date_idx" ON "expenses" USING btree ("vehicle_id","expense_date");--> statement-breakpoint
CREATE INDEX "expenses_category_idx" ON "expenses" USING btree ("vehicle_id","category");--> statement-breakpoint
CREATE INDEX "fuel_periods_vehicle_idx" ON "fuel_accounting_periods" USING btree ("vehicle_id","status");--> statement-breakpoint
CREATE INDEX "fuel_tx_vehicle_date_idx" ON "fuel_transactions" USING btree ("vehicle_id","transaction_date");--> statement-breakpoint
CREATE INDEX "import_jobs_user_idx" ON "import_jobs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "sync_logs_vehicle_idx" ON "integration_sync_logs" USING btree ("vehicle_id","created_at");--> statement-breakpoint
CREATE INDEX "maintenance_vehicle_date_idx" ON "maintenance_records" USING btree ("vehicle_id","service_date");--> statement-breakpoint
CREATE INDEX "reminders_vehicle_idx" ON "reminders" USING btree ("vehicle_id","status");--> statement-breakpoint
CREATE INDEX "trip_segments_trip_idx" ON "trip_segments" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "trips_vehicle_time_idx" ON "trips" USING btree ("vehicle_id","start_time");--> statement-breakpoint
CREATE INDEX "trips_sim_idx" ON "trips" USING btree ("vehicle_id","is_simulated");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_cap_unique_idx" ON "vehicle_capabilities" USING btree ("vehicle_id","capability_key");--> statement-breakpoint
CREATE INDEX "events_vehicle_time_idx" ON "vehicle_events" USING btree ("vehicle_id","event_timestamp");--> statement-breakpoint
CREATE INDEX "snapshots_vehicle_time_idx" ON "vehicle_snapshots" USING btree ("vehicle_id","original_timestamp");--> statement-breakpoint
CREATE INDEX "snapshots_sim_idx" ON "vehicle_snapshots" USING btree ("vehicle_id","is_simulated");--> statement-breakpoint
CREATE INDEX "vehicles_user_idx" ON "vehicles" USING btree ("user_id");