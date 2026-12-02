# Autometria — Technical Architecture

**Product:** Autometria — *Every Vehicle. Every Metric.*  
**Stack:** Next.js 16 App Router, TypeScript, Tailwind CSS, Recharts, Lucide Icons, Drizzle ORM, Neon PostgreSQL, Zod, Vitest.

---

## 1. Layered Modular Architecture

```
Data Providers (Level 1 Passive)
 ├── ManualProvider (First-class UI & API entry)
 ├── CsvImportProvider (Bulk passive telemetry & records)
 ├── JsonImportProvider (Structured export/import)
 └── BydCloudProvider (DISABLED — Level 3 wake-up risk documented)
        │
        ▼
Normalized Vehicle Data Model (src/lib/providers/types.ts)
        │
        ▼
Data Quality & Validation Engine (src/lib/analytics/quality.ts)
        │
        ▼
Trip Reconstruction & Fuel Accounting (src/lib/analytics/)
 ├── trip-reconstruction.ts (Snapshot-to-trip reconstruction, merge/split, completeness)
 ├── fuel-accounting.ts (Full-to-full, partial refill, PHEV EV/HEV attribution)
 ├── energy.ts (Charging cost, loss-adjusted kWh, PHEV hybrid efficiency)
 └── insights.ts (Traceable data-backed analytical insights)
        │
        ▼
Neon PostgreSQL + Drizzle ORM (src/db/schema.ts)
        │
        ▼
Next.js App Router API + Dashboard UI
```

## 2. Database Design (UTC + Decimal Precision)

- All timestamps stored in **UTC** (`timestamp with time zone`) and formatted in user's configured timezone (`Asia/Manila`, `DD MMM YYYY`, `12-hour` format).
- Financial amounts, fuel liters, and energy kWh use PostgreSQL `numeric(12, 4)` / `numeric(12, 2)` and deterministic decimal arithmetic helpers to avoid floating-point drift.
- Original telemetry snapshots are **never overwritten** on correction; corrections create a linked record (`correctionOfId`) and an `audit_logs` entry.
- Simulated demo records carry `isSimulated = true` and are strictly isolated from real ownership records.

## 3. Security & Free-Tier Principles

- **Authentication:** Scrypt password hashing (`crypto.scryptSync` + per-user salt) and HMAC-SHA256 signed HTTP-only session cookies (`AUTH_SECRET`), requiring zero paid auth providers.
- **Authorization:** Every API route verifies session user ownership of `vehicleId` before reading or mutating records.
- **No Background Polling / No Paid Services:** 100% compatible with Vercel Hobby + Neon Free + GitHub Free.
