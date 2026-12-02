# BYD Integration Feasibility & Vehicle Research

**Target Vehicle:** 2025 BYD Seal 5 Dynamic DM-i (Philippines Market)  
**Assessment Date:** 02 Dec 2026  
**Policy:** Section 4 — Passive Vehicle Data Collection (Zero unnecessary wake-ups)

---

## 1. Verified Vehicle Specifications (Philippines Market)

| Specification | Value | Configurable | Verification Source |
|---|---|---|---|
| Manufacturer | BYD | Yes | BYD Cars Philippines / ACMobility |
| Model | Seal 5 | Yes | BYD Cars Philippines |
| Variant | Dynamic DM-i | Yes | BYD Cars Philippines |
| Model Year | 2025 | Yes | BYD Cars Philippines |
| Powertrain | Super DM-i Plug-in Hybrid (1.5L Petrol + PMSM FWD) | Yes | BYD Cars Philippines / AutoDeal PH |
| Battery Type | BYD Blade Battery (LFP) | Yes | BYD Cars Philippines |
| Battery Capacity (Gross) | 7.42 kWh | Yes | BYD Cars Philippines / ZigWheels PH |
| Usable Battery Capacity | ~6.5–7.0 kWh (estimated buffer; user-editable) | Yes | Estimated (LFP reserve buffer) |
| Pure EV Range | 55 km (NEDC) | Yes | BYD Cars Philippines |
| Fuel Tank Capacity | 48.0 Liters | Yes | Solar Transport / BYD PH Spec Sheet |
| AC Charging Power | Up to 3.3 kW (Type 2) | Yes | AutoDeal PH / ZigWheels PH |
| Combined Power / Torque | 163 PS (161 hp) / 210 Nm | Yes | BYD Cars Philippines / AutoDeal PH |
| Combined Range | Up to 1,600 km (NEDC) | Yes | BYD Cars Philippines |

> All specifications are stored in `vehicle_specifications` and remain editable per vehicle.

---

## 2. BYD Connected Services in the Philippines

- **Official Ecosystem:** BYD App + DiLink infotainment with embedded 4G telematics (T-Box), distributed in the Philippines via ACMobility with a 10-year connected services subscription.
- **Official Capabilities (BYD App):** Real-time status, GPS location, door/window/TPMS diagnostics, battery SOC, EV range, remote climate, remote lock/unlock, and basic driving statistics.
- **Official Third-Party / Export APIs:** None. BYD does **not** offer an official public OAuth2 API, developer portal, webhook stream, or automated CSV/JSON telemetry export for third-party applications.

---

## 3. Community Integrations & Wake-Up Behavior Analysis

- **Projects Investigated:** `pyBYD` (`jkaberg/pyBYD`), Home Assistant `byd_vehicle` (`jkaberg/hass-byd-vehicle`), and `byd-smart-poll` (`botts7/byd-smart-poll`).
- **Authentication:** Unofficial reverse-engineered mobile app authentication (email/password + device/region signing). Using primary credentials can cause forced phone logouts unless a secondary authorized account is created.
- **Critical Wake-Up Finding:**
  - BYD vehicles do **not** push telemetry passively to a third-party webhook while parked.
  - Querying the unofficial BYD Cloud API forwards requests to the vehicle's **T-Box** telematics unit.
  - When the vehicle is asleep, polling wakes the T-Box and vehicle subsystems, causing **1%–2% per day** high-voltage/12V parasitic battery drain under periodic polling.
  - Even "cached" reads in `pyBYD` are client-side in-memory caches of prior active polls—**not** a verified wake-free server cache.

### Classification Under Autometria Policy

| Level | Description | BYD Cloud Status |
|---|---|---|
| **Level 1: Passive Ingestion** | Provider pushes data or user exports/imports without polling | **Not Available** from BYD Cloud; **Available** via Manual / CSV / JSON Import |
| **Level 2: Verified Cached Read** | Cloud returns stored snapshot guaranteed not to wake vehicle | **Unverified / Not Guaranteed** by BYD Cloud API |
| **Level 3: Active Polling** | Request wakes vehicle T-Box | **Prohibited** by Autometria Section 4.1 |

**Decision:** The BYD Cloud connector (`byd_cloud`) **remains DISABLED by default**. Autometria never stores BYD account passwords and never polls the BYD Cloud API. Users can ingest data passively via Manual Entry, CSV Import, and JSON Import.

---

## 4. Data Availability Matrix

| Data | Available? | Source | Passive? | Confidence |
|---|---|---|---|---|
| Odometer | Yes (Manual / Import); Unverified passive cloud | Manual / CSV / JSON (BYD App screen) | Yes (Manual/Import) / No (API) | High (Manual) / Unverified (API) |
| Fuel percentage | Yes (Manual / Import); Unverified passive cloud | Manual / CSV / JSON | Yes (Manual/Import) / No (API) | High (Manual) |
| Fuel range | Yes (Manual / Import); Estimated | Manual / CSV / JSON / Analytics | Yes | Medium–High |
| Battery SOC | Yes (Manual / Import); Unverified passive cloud | Manual / CSV / JSON | Yes (Manual/Import) / No (API) | High (Manual) |
| EV range | Yes (Manual / Import); Estimated | Manual / CSV / JSON / Analytics | Yes | Medium–High |
| Trip history | Yes (Manual / Import / Reconstructed) | Manual / CSV / JSON / Snapshot Engine | Yes | High (Complete) / Medium (Estimated) |
| Vehicle location | Optional (Manual / Import) | Manual / CSV / JSON | Yes | High when provided |
| Driving mode | Yes (Manual / Import: EV / HEV / Auto) | Manual / CSV / JSON | Yes | High (Manual) |
| Tire pressure | Optional (Snapshot field) | Manual / CSV / JSON | Yes | High when provided |
