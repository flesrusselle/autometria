# AUTOMETRIA — Every Vehicle. Every Metric.

Complete Automotive Intelligence & Ownership Analytics Platform built with Next.js App Router, TypeScript, Tailwind CSS, Recharts, Drizzle ORM, and Neon PostgreSQL.

Prioritized for the **2025 BYD Seal 5 Dynamic DM-i (Philippines)** with strict adherence to **Passive Vehicle Data Collection** (zero vehicle wake-ups, zero active polling).

## Key Features

- **11-Section Cockpit Navigation:** Overview, Vehicles, Trips, Fuel, Energy, Efficiency, Expenses, Vehicle History, Maintenance, Reports, Settings.
- **Passive-First Data Policy:** Manual Entry, CSV Import, and JSON Import are first-class Level 1 sources. The BYD Cloud connector is documented and disabled by policy because unofficial `pyBYD` polling wakes the vehicle T-Box.
- **Trip Intelligence:** Snapshot-to-trip reconstruction, manual entry, trip merging, completeness classification (`complete | partial | estimated | manual`).
- **Fuel Intelligence:** 4-step Start Refueling workflow, Fuel Ledger, PHEV-aware fuel purchase attribution (separating EV km from HEV km).
- **Energy & Hybrid Analytics:** Separate HEV fuel economy (km/L) and EV efficiency (kWh/100km), unified PHP/km ownership cost, wall-charger kWh vs battery energy added with configurable loss factor.
- **Free-Tier Architecture:** Deployable at ₱0/month on GitHub Free + Vercel Hobby + Neon Free.

## Quick Start

```bash
cp .env.example .env.local
# Add DATABASE_URL (Neon PostgreSQL) and AUTH_SECRET to .env.local

npm install
npm run db:migrate
npm run dev
```

## Testing & Build

```bash
npm test
npm run build
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Neon & Vercel Hobby setup instructions, and [docs/BYD_INTEGRATION_RESEARCH.md](docs/BYD_INTEGRATION_RESEARCH.md) for the verified BYD Seal 5 Dynamic DM-i specs and passive integration matrix.
