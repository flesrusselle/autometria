import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { isDatabaseConfigured, requireDb } from '@/db';
import { userSettings } from '@/db/schema';

export async function GET() {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ user: null, databaseConfigured: false });
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ user: null, databaseConfigured: true });
  }

  const db = requireDb();
  const [settings] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, user.id))
    .limit(1);

  return NextResponse.json({ user, settings: settings ?? null, databaseConfigured: true });
}
