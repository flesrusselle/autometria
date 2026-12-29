import { NextResponse } from 'next/server';
import { and, asc, desc, eq, like } from 'drizzle-orm';
import { isDatabaseConfigured, requireDb } from '@/db';
import { applicationSettings, vehicles } from '@/db/schema';
import { getSessionUser } from '@/lib/auth';
import { syncPelco2HomeElectricityRate } from '@/lib/server/pelco2';
import {
  sendTelegramAlertForUser,
  TELEGRAM_KEY_PREFIX,
  type TelegramUserConfig,
} from '@/lib/server/telegram';
import { formatWeeklyStatsTelegram, getVehicleWeeklyStats } from '@/lib/server/weekly-stats';

async function sendWeeklyDigestForUser(userId: string, weekOffset = 0): Promise<boolean> {
  const db = requireDb();
  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.userId, userId), eq(vehicles.isArchived, false)))
    .orderBy(desc(vehicles.isDefault), asc(vehicles.createdAt))
    .limit(1);

  if (!vehicle) return false;

  const report = await getVehicleWeeklyStats(vehicle.id, weekOffset);
  const text = formatWeeklyStatsTelegram(vehicle.name, report);

  return sendTelegramAlertForUser(userId, 'trip', text);
}

function isAuthorizedCron(request: Request): boolean {
  const cronSecret = request.headers.get('x-cron-secret');
  const authHeader = request.headers.get('authorization');
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  const validSecrets = [process.env.CRON_SECRET, process.env.AUTH_SECRET].filter(
    (s): s is string => Boolean(s && s.length > 0)
  );

  if (validSecrets.length === 0) return false;
  return Boolean(
    (cronSecret && validSecrets.includes(cronSecret)) ||
      (bearerToken && validSecrets.includes(bearerToken))
  );
}

async function runCronWeeklyDigest(weekOffset: number) {
  const pelcoSync = await syncPelco2HomeElectricityRate().catch(() => null);

  const db = requireDb();
  const rows = await db
    .select()
    .from(applicationSettings)
    .where(like(applicationSettings.key, `${TELEGRAM_KEY_PREFIX}%`));

  let sent = 0;
  for (const row of rows) {
    const cfg = row.valueJson as TelegramUserConfig;
    if (!cfg?.enabled) continue;
    const userId = row.key.slice(TELEGRAM_KEY_PREFIX.length);
    if (await sendWeeklyDigestForUser(userId, weekOffset)) sent += 1;
  }
  return NextResponse.json({ ok: true, sent, pelcoSync });
}

export async function GET(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  // Monday 8 AM PH cron summarizes the completed Mon-Sun week (weekOffset = -1) by default
  const rawOffset = Number(searchParams.get('weekOffset') ?? '-1');
  const weekOffset = Number.isInteger(rawOffset) && rawOffset <= 0 && rawOffset >= -52 ? rawOffset : -1;
  return runCronWeeklyDigest(weekOffset);
}

export async function POST(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const rawOffset = Number(searchParams.get('weekOffset') ?? '0');
  const weekOffset = Number.isInteger(rawOffset) && rawOffset <= 0 && rawOffset >= -52 ? rawOffset : 0;

  if (isAuthorizedCron(request)) {
    return runCronWeeklyDigest(weekOffset);
  }

  // Interactive user mode
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const ok = await sendWeeklyDigestForUser(user.id, weekOffset);
  if (!ok) {
    return NextResponse.json(
      { error: 'Telegram is not configured/enabled, or no vehicle found.' },
      { status: 400 }
    );
  }
  return NextResponse.json({ ok: true });
}
