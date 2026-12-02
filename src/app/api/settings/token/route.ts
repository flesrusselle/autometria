import { NextResponse } from 'next/server';
import { eq, like } from 'drizzle-orm';
import { getSessionUser, generateWebhookToken } from '@/lib/auth';
import { requireDb } from '@/db';
import { applicationSettings, auditLogs } from '@/db/schema';

const TOKEN_KEY_PREFIX = 'ingest_token:';

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = requireDb();
  const [row] = await db
    .select()
    .from(applicationSettings)
    .where(eq(applicationSettings.key, `${TOKEN_KEY_PREFIX}${user.id}`))
    .limit(1);

  const value = row?.valueJson as { createdAt?: string; prefix?: string } | undefined;
  return NextResponse.json({
    hasToken: Boolean(row),
    prefix: value?.prefix ?? null,
    createdAt: value?.createdAt ?? null,
  });
}

export async function POST() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = requireDb();
  const { rawToken, tokenHash } = generateWebhookToken();
  const key = `${TOKEN_KEY_PREFIX}${user.id}`;
  const payload = {
    userId: user.id,
    tokenHash,
    prefix: rawToken.slice(0, 14),
    createdAt: new Date().toISOString(),
  };

  await db
    .insert(applicationSettings)
    .values({ key, valueJson: payload })
    .onConflictDoUpdate({
      target: applicationSettings.key,
      set: { valueJson: payload, updatedAt: new Date() },
    });

  await db.insert(auditLogs).values({
    userId: user.id,
    action: 'webhook_token_generated',
    entityType: 'application_settings',
    entityId: key,
  });

  return NextResponse.json({
    token: rawToken,
    prefix: payload.prefix,
    createdAt: payload.createdAt,
  });
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = requireDb();
  await db
    .delete(applicationSettings)
    .where(like(applicationSettings.key, `${TOKEN_KEY_PREFIX}${user.id}`));

  await db.insert(auditLogs).values({
    userId: user.id,
    action: 'webhook_token_revoked',
    entityType: 'application_settings',
    entityId: `${TOKEN_KEY_PREFIX}${user.id}`,
  });

  return NextResponse.json({ ok: true });
}
