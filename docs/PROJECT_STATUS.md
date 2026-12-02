# Autometria — Project Status

**Last Updated:** 02 Dec 2026

## Completed
- **Phase 1 — Research & Architecture:** Verified 2025 BYD Seal 5 Dynamic DM-i (Philippines) specs, passive integration feasibility & data availability matrix (`docs/BYD_INTEGRATION_RESEARCH.md`), and modular architecture (`docs/ARCHITECTURE.md`).
- **Phase 2 — Foundation:** Next.js 16 App Router + TypeScript + Tailwind CSS, Autometria branding & PWA manifest, scrypt + HMAC session auth, Neon PostgreSQL + Drizzle ORM 20-table schema & migration (`drizzle/0000_init_autometria.sql`), configurable vehicle presets, Asia/Manila + PHP + km defaults.
- **Phase 3 — Core Ownership Tracking:** All 11 navigation sections implemented (`/`, `/vehicles`, `/trips`, `/fuel`, `/energy`, `/efficiency`, `/expenses`, `/history`, `/maintenance`, `/reports`, `/settings`), Start Refueling workflow, Fuel Ledger, CSV/JSON import & export, non-destructive telemetry snapshots.
- **Phase 4 — Analytics:** Trip reconstruction from snapshots + merge, PHEV-aware fuel purchase attribution, charging loss-adjusted energy calculations, separate EV/HEV efficiency metrics, Recharts visualizations, traceable Insights Engine.
- **Phase 5 — BYD Passive Provider Assessment:** `BydPassiveProvider` implemented and **disabled by policy** (zero vehicle wake-ups, zero active polling), surfaced in Settings Integration Health & Data Availability Matrix.
- **Phase 6 — Polish, Tests & Docs:** 11/11 Vitest unit tests passing, `npm run build` passing cleanly, deployment guide (`docs/DEPLOYMENT.md`) and `README.md` complete.

## Blocked / Technical Limitations
- **BYD Cloud Automatic Ingestion:** Disabled under Section 4 passive-data policy because BYD Philippines provides no official passive webhook or data-export API, and unofficial cloud polling (`pyBYD`) wakes the vehicle T-Box.

## Deployment Status
- Ready for Neon PostgreSQL (`npm run db:migrate`) and Vercel Hobby deployment.
