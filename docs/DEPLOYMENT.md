# Autometria — Free-Tier Deployment Guide

## 1. Neon PostgreSQL Setup (Free Tier)

1. Create a free project at [neon.tech](https://neon.tech) (recommended region: Singapore `ap-southeast-1` for Philippines latency).
2. Copy the pooled connection string (`postgresql://...?sslmode=require`).
3. Set `DATABASE_URL` in `.env.local` (local) and Vercel Project Settings → Environment Variables.
4. Run migrations:
   ```bash
   npm run db:migrate
   ```

## 2. Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Neon PostgreSQL connection string |
| `AUTH_SECRET` | Yes | Random 64-char hex secret (`openssl rand -hex 32`) |
| `NEXT_PUBLIC_APP_URL` | Optional | Deployed Vercel URL |

## 3. Vercel Hobby Deployment

1. Push this repository to GitHub.
2. Import the repository in Vercel (Hobby plan — intended for personal, non-commercial use).
3. Add `DATABASE_URL` and `AUTH_SECRET` in Vercel Environment Variables.
4. Deploy. Vercel runs `npm run build` automatically.

## 4. Free-Tier Monitoring

- **Neon Free:** Monitor compute hours and 0.5 GB storage in the Neon Console. Autometria uses indexed queries and serverless HTTP connections (`@neondatabase/serverless`) to stay well within free limits.
- **Vercel Hobby:** No background cron polling is used, keeping serverless function invocations minimal.
- Note that free-tier quotas and terms can change over time.
