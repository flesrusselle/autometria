export interface VehiclePreset {
  key: string;
  name: string;
  manufacturer: string;
  model: string;
  variant: string;
  modelYear: number;
  market: string;
  vehicleType: 'phev' | 'hev' | 'bev' | 'ice' | 'diesel';
  powertrain: string;
  primaryFuel: string;
  secondaryEnergy: string | null;
  specs: {
    batteryCapacityKwh: number | null;
    usableBatteryKwh: number | null;
    fuelTankCapacityLiters: number | null;
    maxAcChargeKw: number | null;
    maxDcChargeKw: number | null;
    ratedEvRangeKm: number | null;
    ratedCombinedRangeKm: number | null;
    ratedFuelEconomyKmPerL: number | null;
    ratedEvEfficiencyKwhPer100Km: number | null;
    specNotes: string;
  };
}

export const BYD_SEAL_5_DYNAMIC_PH_PRESET: VehiclePreset = {
  key: 'byd-seal-5-dynamic-dmi-2025-ph',
  name: 'BYD Seal 5 Dynamic DM-i',
  manufacturer: 'BYD',
  model: 'Seal 5',
  variant: 'Dynamic DM-i',
  modelYear: 2025,
  market: 'Philippines',
  vehicleType: 'phev',
  powertrain: 'DM-i',
  primaryFuel: 'Gasoline',
  secondaryEnergy: 'Electricity',
  specs: {
    batteryCapacityKwh: 7.42,
    usableBatteryKwh: 6.6,
    fuelTankCapacityLiters: 48.0,
    maxAcChargeKw: 3.3,
    maxDcChargeKw: null,
    ratedEvRangeKm: 55.0,
    ratedCombinedRangeKm: 1600.0,
    ratedFuelEconomyKmPerL: 26.3,
    ratedEvEfficiencyKwhPer100Km: 13.5,
    specNotes:
      'Verified 2025 Philippines spec: 7.42 kWh BYD Blade LFP battery, 48L gasoline tank, 55 km NEDC EV range, 3.3 kW Type 2 AC charging. Usable capacity & economy are editable.',
  },
};

export const VEHICLE_PRESETS: VehiclePreset[] = [
  BYD_SEAL_5_DYNAMIC_PH_PRESET,
  {
    key: 'generic-bev',
    name: 'Battery Electric Vehicle',
    manufacturer: 'Generic',
    model: 'EV',
    variant: 'Standard',
    modelYear: 2025,
    market: 'Philippines',
    vehicleType: 'bev',
    powertrain: 'BEV',
    primaryFuel: 'Electricity',
    secondaryEnergy: null,
    specs: {
      batteryCapacityKwh: 60.0,
      usableBatteryKwh: 57.5,
      fuelTankCapacityLiters: null,
      maxAcChargeKw: 7.0,
      maxDcChargeKw: 80.0,
      ratedEvRangeKm: 420.0,
      ratedCombinedRangeKm: 420.0,
      ratedFuelEconomyKmPerL: null,
      ratedEvEfficiencyKwhPer100Km: 14.5,
      specNotes: 'Configurable BEV template.',
    },
  },
  {
    key: 'generic-ice',
    name: 'Gasoline Vehicle',
    manufacturer: 'Generic',
    model: 'Sedan',
    variant: '1.5L',
    modelYear: 2025,
    market: 'Philippines',
    vehicleType: 'ice',
    powertrain: 'ICE',
    primaryFuel: 'Gasoline',
    secondaryEnergy: null,
    specs: {
      batteryCapacityKwh: null,
      usableBatteryKwh: null,
      fuelTankCapacityLiters: 45.0,
      maxAcChargeKw: null,
      maxDcChargeKw: null,
      ratedEvRangeKm: null,
      ratedCombinedRangeKm: 650.0,
      ratedFuelEconomyKmPerL: 14.5,
      ratedEvEfficiencyKwhPer100Km: null,
      specNotes: 'Configurable gasoline vehicle template.',
    },
  },
];
