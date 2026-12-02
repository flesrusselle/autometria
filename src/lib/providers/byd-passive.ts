import type { ProviderCapabilities, VehicleDataProvider } from './types';

export interface BydDataAvailabilityRow {
  dataPoint: string;
  available: string;
  source: string;
  passive: string;
  confidence: string;
  notes: string;
}

export const BYD_DATA_AVAILABILITY_MATRIX: BydDataAvailabilityRow[] = [
  {
    dataPoint: 'Odometer',
    available: 'Yes (Manual / Import); Unverified Cloud',
    source: 'Manual / CSV / JSON (BYD App screen)',
    passive: 'Yes (Manual/Import) / No (API)',
    confidence: 'High (Manual) / Unverified (API)',
    notes: 'Unofficial pyBYD polling wakes T-Box; disabled by policy.',
  },
  {
    dataPoint: 'Fuel percentage',
    available: 'Yes (Manual / Import); Unverified Cloud',
    source: 'Manual / CSV / JSON',
    passive: 'Yes (Manual/Import) / No (API)',
    confidence: 'High (Manual)',
    notes: 'Read from cluster or BYD App without automated polling.',
  },
  {
    dataPoint: 'Fuel range',
    available: 'Yes (Manual / Import / Estimated)',
    source: 'Manual / CSV / JSON / Analytics',
    passive: 'Yes',
    confidence: 'Medium–High',
    notes: 'Estimated from remaining liters and HEV economy when not entered.',
  },
  {
    dataPoint: 'Battery SOC',
    available: 'Yes (Manual / Import); Unverified Cloud',
    source: 'Manual / CSV / JSON',
    passive: 'Yes (Manual/Import) / No (API)',
    confidence: 'High (Manual)',
    notes: 'Captured in snapshots, trips, and charging sessions.',
  },
  {
    dataPoint: 'EV range',
    available: 'Yes (Manual / Import / Estimated)',
    source: 'Manual / CSV / JSON / Analytics',
    passive: 'Yes',
    confidence: 'Medium–High',
    notes: '55 km NEDC rated on Seal 5 Dynamic DM-i.',
  },
  {
    dataPoint: 'Trip history',
    available: 'Yes (Manual / Import / Reconstructed)',
    source: 'Manual / CSV / JSON / Snapshot Engine',
    passive: 'Yes',
    confidence: 'High (Complete) / Medium (Estimated)',
    notes: 'BYD cloud API lacks a verified passive historical trip export.',
  },
  {
    dataPoint: 'Vehicle location',
    available: 'Optional (Manual / Import)',
    source: 'Manual / CSV / JSON',
    passive: 'Yes',
    confidence: 'High when provided',
    notes: 'Optional start/destination labels or coordinates.',
  },
  {
    dataPoint: 'Driving mode',
    available: 'Yes (EV / HEV / Auto / Eco / Sport)',
    source: 'Manual / CSV / JSON',
    passive: 'Yes',
    confidence: 'High (Manual)',
    notes: 'Used to separate EV vs HEV distance in DM-i analytics.',
  },
  {
    dataPoint: 'Tire pressure',
    available: 'Optional (Snapshot TPMS JSON)',
    source: 'Manual / CSV / JSON',
    passive: 'Yes',
    confidence: 'High when provided',
    notes: 'Stored per snapshot when recorded.',
  },
];

/**
 * BYD Passive Provider Adapter.
 * Strictly enforces Section 4 Passive Vehicle Data Collection:
 * Because BYD offers no Level 1 webhook/export and pyBYD cloud endpoints
 * can wake the vehicle T-Box (Level 3), this provider stays DISABLED by policy.
 */
export class BydPassiveProvider implements VehicleDataProvider {
  getCapabilities(): ProviderCapabilities {
    return {
      providerKey: 'byd_cloud',
      displayName: 'BYD Connected Services (Philippines)',
      integrationLevel: 3,
      passiveReadCapable: false,
      historicalDataAvailable: false,
      requiresAuthentication: true,
      supportedModels: ['BYD Seal 5 Dynamic DM-i (2025 PH)'],
      supportedFields: [
        'odometer_km',
        'fuel_percent',
        'battery_soc_percent',
        'ev_range_km',
        'fuel_range_km',
        'tire_pressure',
      ],
      supportedEventTypes: [],
      dataFreshness: 'Disabled — Active polling prohibited (T-Box wake-up risk)',
      enabledByDefault: false,
      policyStatus: 'disabled_wake_risk',
      policyExplanation:
        'Disabled under Section 4 Passive Data Policy. BYD Philippines provides no official passive webhook or data-export API, and reverse-engineered cloud APIs (pyBYD) can wake the vehicle T-Box and drain the 12V/HV battery.',
    };
  }

  isAllowedByPassivePolicy(): boolean {
    return false;
  }
}
