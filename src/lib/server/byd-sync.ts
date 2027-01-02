import { and, desc, eq, gte } from 'drizzle-orm';
import { requireDb } from '@/db';
import { dataSources, integrationSyncLogs } from '@/db/schema';
import { decryptSecret } from '@/lib/auth';

export interface BydTelemetryPayload {
  odometerKm?: number | null;
  batterySocPercent?: number | null;
  evRangeKm?: number | null;
  fuelPercent?: number | null;
  fuelRangeKm?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  tirePressure?: Record<string, number> | null;
}

export type BydSyncAttemptResult =
  | { ok: true; data: BydTelemetryPayload }
  | { ok: false; notConfigured?: boolean; status?: number; error: string };

/**
 * Fetches live BYD Cloud telemetry for a vehicle with automatic retry on transient 5xx/network errors.
 */
export async function fetchBydTelemetryForVehicle(input: {
  vehicleId: string;
  origin: string;
  retries?: number;
  settleDelayMs?: number;
}): Promise<BydSyncAttemptResult> {
  if (!process.env.AUTH_SECRET) {
    return { ok: false, notConfigured: true, error: 'AUTH_SECRET not configured' };
  }

  if (input.settleDelayMs && input.settleDelayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, input.settleDelayMs));
  }

  const db = requireDb();
  const [bydSrc] = await db
    .select()
    .from(dataSources)
    .where(
      and(
        eq(dataSources.vehicleId, input.vehicleId),
        eq(dataSources.providerKey, 'byd_cloud'),
        eq(dataSources.isEnabled, true)
      )
    )
    .limit(1);

  const cfg = (bydSrc?.configJson ?? {}) as {
    username?: string;
    encryptedPassword?: string;
    baseUrl?: string;
    countryCode?: string;
    timeZone?: string;
  };

  const decryptedPass = cfg.encryptedPassword ? decryptSecret(cfg.encryptedPassword) : null;
  const credsPayload =
    cfg.username && decryptedPass
      ? {
          username: cfg.username,
          password: decryptedPass,
          baseUrl: cfg.baseUrl ?? 'https://dilinkappoversea-sg.byd.auto',
          countryCode: cfg.countryCode ?? 'PH',
          timeZone: cfg.timeZone ?? 'Asia/Manila',
        }
      : process.env.BYD_USERNAME && process.env.BYD_PASSWORD
        ? {}
        : null;

  if (credsPayload === null) {
    return { ok: false, notConfigured: true, error: 'BYD Cloud sync not configured' };
  }

  const maxAttempts = 1 + Math.max(0, input.retries ?? 1);
  let lastError = 'BYD sync failed';
  let lastStatus: number | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const syncRes = await fetch(`${input.origin}/api/byd_sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-sync-secret': process.env.AUTH_SECRET,
        },
        body: JSON.stringify(credsPayload),
        signal: AbortSignal.timeout(26_000),
      });

      if (syncRes.ok) {
        const syncJson = (await syncRes.json()) as BydTelemetryPayload & { ok?: boolean; error?: string };
        if (syncJson?.ok) {
          return { ok: true, data: syncJson };
        }
        lastError = syncJson?.error ?? 'BYD sync returned ok: false';
        lastStatus = syncRes.status;
      } else {
        const errJson = (await syncRes.json().catch(() => null)) as { error?: string } | null;
        lastStatus = syncRes.status;
        lastError = errJson?.error
          ? `HTTP ${syncRes.status}: ${errJson.error}`
          : `HTTP ${syncRes.status}`;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'BYD sync request failed';
    }

    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
}

/**
 * Returns true if no alert with the given action was logged for this vehicle within the cooldown window.
 */
export async function shouldSendAlertWithCooldown(
  vehicleId: string,
  action: string,
  cooldownHours = 24
): Promise<boolean> {
  const db = requireDb();
  const since = new Date(Date.now() - cooldownHours * 3_600_000);
  const [recent] = await db
    .select({ id: integrationSyncLogs.id })
    .from(integrationSyncLogs)
    .where(
      and(
        eq(integrationSyncLogs.vehicleId, vehicleId),
        eq(integrationSyncLogs.action, action),
        gte(integrationSyncLogs.createdAt, since)
      )
    )
    .orderBy(desc(integrationSyncLogs.createdAt))
    .limit(1);

  return !recent;
}

/**
 * Returns true if no BYD sync error was logged for this vehicle within the cooldown window.
 */
export async function shouldSendBydErrorAlert(
  vehicleId: string,
  cooldownHours = 6
): Promise<boolean> {
  return shouldSendAlertWithCooldown(vehicleId, 'byd_sync_error', cooldownHours);
}
