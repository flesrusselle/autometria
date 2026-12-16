import { NextResponse } from 'next/server';
import { and, asc, desc, eq, like } from 'drizzle-orm';
import { isDatabaseConfigured, requireDb } from '@/db';
import { applicationSettings, vehicles } from '@/db/schema';
import { getSessionUser } from '@/lib/auth';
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

export async function POST(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const rawOffset = Number(searchParams.get('weekOffset') ?? '0');
  const weekOffset = Number.isInteger(rawOffset) && rawOffset <= 0 && rawOffset >= -52 ? rawOffset : 0;

  const cronSecret = request.headers.get('x-cron-secret');
  const expectedSecret = process.env.AUTH_SECRET;

  // Cron mode: send to all users with Telegram enabled
  if (cronSecret && expectedSecret && cronSecret === expectedSecret) {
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
    return NextResponse.json({ ok: true, sent });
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
