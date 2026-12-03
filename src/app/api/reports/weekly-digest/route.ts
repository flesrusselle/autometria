import { NextResponse } from 'next/server';
import { eq, and, gte, like } from 'drizzle-orm';
import { isDatabaseConfigured, requireDb } from '@/db';
import {
  applicationSettings,
  vehicles,
  trips,
  expenses,
  reminders,
} from '@/db/schema';
import { getSessionUser } from '@/lib/auth';
import { sendTelegramAlertForUser, TELEGRAM_KEY_PREFIX, type TelegramUserConfig } from '@/lib/server/telegram';
import { toNumeric } from '@/lib/format';

async function sendWeeklyDigestForUser(userId: string): Promise<boolean> {
  const db = requireDb();
  const [vehicle] = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.userId, userId))
    .limit(1);

  if (!vehicle) return false;

  const since = new Date(Date.now() - 7 * 86_400_000);
  const [weekTrips, weekExpenses, openRems] = await Promise.all([
    db
      .select()
      .from(trips)
      .where(and(eq(trips.vehicleId, vehicle.id), gte(trips.startTime, since))),
    db
      .select()
      .from(expenses)
      .where(and(eq(expenses.vehicleId, vehicle.id), gte(expenses.expenseDate, since))),
    db
      .select()
      .from(reminders)
      .where(and(eq(reminders.vehicleId, vehicle.id), eq(reminders.status, 'upcoming'))),
  ]);

  const totalKm = weekTrips.reduce((s, t) => s + toNumeric(t.distanceKm), 0);
  const evKm = weekTrips.reduce((s, t) => s + toNumeric(t.evDistanceKm), 0);
  const evShare = totalKm > 0 ? Math.round((evKm / totalKm) * 100) : 0;
  const totalSpend = weekExpenses.reduce((s, e) => s + toNumeric(e.amountPhp), 0);
  const costPerKm = totalKm > 0 && totalSpend > 0 ? (totalSpend / totalKm).toFixed(2) : '—';
  const nextRem = openRems[0] ? `\nNext Service: ${openRems[0].title}` : '';

  const text =
    `📊 <b>AUTOMETRIA Weekly Digest (${vehicle.name})</b>\n` +
    `Trips: <b>${weekTrips.length}</b> • Distance: <b>${totalKm.toFixed(1)} km</b>\n` +
    `EV Share: <b>${evShare}%</b> • Spend: <b>₱${totalSpend.toFixed(2)}</b>\n` +
    `Avg Cost: <b>${costPerKm === '—' ? '—' : `₱${costPerKm}/km`}</b>${nextRem}`;

  return sendTelegramAlertForUser(userId, 'trip', text);
}

export async function POST(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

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
      if (await sendWeeklyDigestForUser(userId)) sent += 1;
    }
    return NextResponse.json({ ok: true, sent });
  }

  // Interactive user mode
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const ok = await sendWeeklyDigestForUser(user.id);
  if (!ok) {
    return NextResponse.json(
      { error: 'Telegram is not configured/enabled, or no vehicle found.' },
      { status: 400 }
    );
  }
  return NextResponse.json({ ok: true });
}
