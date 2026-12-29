import { eq } from 'drizzle-orm';
import { requireDb } from '@/db';
import { userSettings } from '@/db/schema';
import { toNumeric } from '@/lib/format';

export interface Pelco2RateResult {
  ratePhpPerKwh: number;
  periodLabel: string;
  sourceUrl: string;
}

const PELCO2_RATES_URL = 'https://pelco2.com/services/rates';

/**
 * Pure parser for the PELCO II rates HTML table.
 * Extracts the latest non-empty RESIDENTIAL rate (PHP/kWh) and its month/year header.
 */
export function parsePelco2ResidentialRateFromHtml(html: string): Pelco2RateResult | null {
  const tableMatch = html.match(/<table[\s\S]*?<\/table>/i);
  if (!tableMatch) return null;

  const rowMatches = tableMatch[0].match(/<tr[\s\S]*?<\/tr>/gi);
  if (!rowMatches || rowMatches.length < 2) return null;

  const extractCells = (rowHtml: string): string[] => {
    const cellMatches = rowHtml.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) ?? [];
    return cellMatches.map((cell) =>
      cell
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    );
  };

  const headerCells = extractCells(rowMatches[0]);
  let residentialCells: string[] | null = null;
  for (let i = 1; i < rowMatches.length; i += 1) {
    const cells = extractCells(rowMatches[i]);
    if (cells[0]?.toUpperCase().includes('RESIDENTIAL')) {
      residentialCells = cells;
      break;
    }
  }
  if (!residentialCells) return null;

  for (let i = residentialCells.length - 1; i >= 1; i -= 1) {
    const raw = residentialCells[i].replace(/^[:\s₱]+/, '').trim();
    const num = Number(raw);
    if (Number.isFinite(num) && num > 1 && num < 100) {
      return {
        ratePhpPerKwh: Number(num.toFixed(4)),
        periodLabel: headerCells[i] ?? 'Latest',
        sourceUrl: PELCO2_RATES_URL,
      };
    }
  }

  return null;
}

/**
 * Fetches the latest PELCO II residential electricity rate (PHP/kWh) from pelco2.com.
 */
export async function fetchPelco2ResidentialRate(
  timeoutMs = 3_500
): Promise<Pelco2RateResult | null> {
  try {
    const res = await fetch(PELCO2_RATES_URL, {
      headers: {
        'User-Agent': 'Autometria/1.0 (+https://autometria.vercel.app)',
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const html = await res.text();
    return parsePelco2ResidentialRateFromHtml(html);
  } catch {
    return null;
  }
}

/**
 * Fetches the latest PELCO II residential rate and updates homeElectricityRate
 * for all users (or a specific user) if it differs from the stored value.
 */
export async function syncPelco2HomeElectricityRate(
  userId?: string
): Promise<{
  ok: boolean;
  ratePhpPerKwh: number | null;
  periodLabel: string | null;
  updatedUsers: number;
}> {
  const fetched = await fetchPelco2ResidentialRate(6_000);
  if (!fetched) {
    return { ok: false, ratePhpPerKwh: null, periodLabel: null, updatedUsers: 0 };
  }

  const db = requireDb();
  const rows = userId
    ? await db.select().from(userSettings).where(eq(userSettings.userId, userId))
    : await db.select().from(userSettings);

  let updatedUsers = 0;
  for (const row of rows) {
    const current = toNumeric(row.homeElectricityRate);
    if (Math.abs(current - fetched.ratePhpPerKwh) >= 0.0001) {
      await db
        .update(userSettings)
        .set({
          homeElectricityRate: fetched.ratePhpPerKwh.toFixed(4),
          updatedAt: new Date(),
        })
        .where(eq(userSettings.id, row.id));
      updatedUsers += 1;
    }
  }

  return {
    ok: true,
    ratePhpPerKwh: fetched.ratePhpPerKwh,
    periodLabel: fetched.periodLabel,
    updatedUsers,
  };
}
