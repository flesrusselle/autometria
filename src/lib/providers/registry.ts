import { BydPassiveProvider } from './byd-passive';
import type { ProviderCapabilities, VehicleDataProvider } from './types';

class ManualProvider implements VehicleDataProvider {
  getCapabilities(): ProviderCapabilities {
    return {
      providerKey: 'manual',
      displayName: 'Manual Entry',
      integrationLevel: 1,
      passiveReadCapable: true,
      historicalDataAvailable: true,
      requiresAuthentication: false,
      supportedModels: ['All Vehicles'],
      supportedFields: [
        'odometer_km',
        'fuel_percent',
        'fuel_range_km',
        'battery_soc_percent',
        'ev_range_km',
        'driving_mode',
        'location',
        'tire_pressure',
      ],
      supportedEventTypes: ['snapshot', 'trip', 'refuel', 'charge', 'expense', 'maintenance'],
      dataFreshness: 'Immediate on user entry',
      enabledByDefault: true,
      policyStatus: 'allowed_passive',
      policyExplanation: 'First-class passive user entry. Zero vehicle wake-ups.',
    };
  }

  isAllowedByPassivePolicy(): boolean {
    return true;
  }
}

class CsvImportProvider implements VehicleDataProvider {
  getCapabilities(): ProviderCapabilities {
    return {
      providerKey: 'csv_import',
      displayName: 'CSV Passive Import',
      integrationLevel: 1,
      passiveReadCapable: true,
      historicalDataAvailable: true,
      requiresAuthentication: false,
      supportedModels: ['All Vehicles'],
      supportedFields: ['snapshots', 'trips', 'fuel_transactions', 'charging_sessions', 'expenses'],
      supportedEventTypes: ['bulk_import'],
      dataFreshness: 'On file upload',
      enabledByDefault: true,
      policyStatus: 'allowed_passive',
      policyExplanation: 'Passive bulk CSV ingestion with data quality validation.',
    };
  }

  isAllowedByPassivePolicy(): boolean {
    return true;
  }
}

class JsonImportProvider implements VehicleDataProvider {
  getCapabilities(): ProviderCapabilities {
    return {
      providerKey: 'json_import',
      displayName: 'JSON Passive Import',
      integrationLevel: 1,
      passiveReadCapable: true,
      historicalDataAvailable: true,
      requiresAuthentication: false,
      supportedModels: ['All Vehicles'],
      supportedFields: ['snapshots', 'trips', 'fuel_transactions', 'charging_sessions', 'expenses'],
      supportedEventTypes: ['bulk_import'],
      dataFreshness: 'On file upload',
      enabledByDefault: true,
      policyStatus: 'allowed_passive',
      policyExplanation: 'Passive structured JSON ingestion with data quality validation.',
    };
  }

  isAllowedByPassivePolicy(): boolean {
    return true;
  }
}

export const providerRegistry: VehicleDataProvider[] = [
  new ManualProvider(),
  new CsvImportProvider(),
  new JsonImportProvider(),
  new BydPassiveProvider(),
];

export function getAllProviderCapabilities(): ProviderCapabilities[] {
  return providerRegistry.map((p) => p.getCapabilities());
}
