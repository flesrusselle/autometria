export type IntegrationLevel = 1 | 2 | 3;

export interface ProviderCapabilities {
  providerKey: 'manual' | 'csv_import' | 'json_import' | 'byd_cloud';
  displayName: string;
  integrationLevel: IntegrationLevel;
  passiveReadCapable: boolean;
  historicalDataAvailable: boolean;
  requiresAuthentication: boolean;
  supportedModels: string[];
  supportedFields: string[];
  supportedEventTypes: string[];
  dataFreshness: string;
  enabledByDefault: boolean;
  policyStatus: 'allowed_passive' | 'disabled_wake_risk';
  policyExplanation: string;
}

export interface NormalizedSnapshotInput {
  odometerKm?: number | null;
  fuelPercent?: number | null;
  fuelRangeKm?: number | null;
  batterySocPercent?: number | null;
  evRangeKm?: number | null;
  vehicleState?: string | null;
  drivingMode?: string | null;
  ambientTempC?: number | null;
  locationLabel?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  tirePressureJson?: Record<string, number> | null;
  originalTimestamp: Date;
  source: string;
  confidence: 'high' | 'medium' | 'low';
  rawPayload?: unknown;
  notes?: string | null;
}

export interface VehicleDataProvider {
  getCapabilities(): ProviderCapabilities;
  isAllowedByPassivePolicy(): boolean;
}
