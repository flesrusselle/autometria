import { NextResponse } from 'next/server';
import { z } from 'zod';
import { like } from 'drizzle-orm';
import { getSessionUser, encryptSecret, decryptSecret } from '@/lib/auth';
import { requireDb } from '@/db';
import { applicationSettings, auditLogs } from '@/db/schema';
import {
  TELEGRAM_KEY_PREFIX,
  getTelegramConfigForUser,
  getTelegramWebhookSecret,
  sendTelegramMessage,
  setTelegramWebhook,
  type TelegramUserConfig,
} from '@/lib/server/telegram';
import { maskIdentifier } from '@/lib/format';

const saveTelegramSchema = z.object({
  botToken: z.string().min(10).max(200).optional(),
  chatId: z.string().min(1).max(64).optional(),
  enabled: z.boolean().default(true),
  minTirePsi: z.number().min(20).max(50).default(35),
  notifyTpms: z.boolean().default(true),
  notifyTrip: z.boolean().default(true),
  notifyRefuelCharge: z.boolean().default(true),
  notifyMaintenance: z.boolean().default(true),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const cfg = await getTelegramConfigForUser(user.id);
  return NextResponse.json({
    configured: Boolean(cfg?.encryptedBotToken && cfg?.chatId),
    enabled: cfg?.enabled ?? false,
    maskedChatId: cfg?.chatId ? maskIdentifier(cfg.chatId) : '',
    minTirePsi: cfg?.minTirePsi ?? 35,
    notifyTpms: cfg?.notifyTpms ?? true,
    notifyTrip: cfg?.notifyTrip ?? true,
    notifyRefuelCharge: cfg?.notifyRefuelCharge ?? true,
    notifyMaintenance: cfg?.notifyMaintenance ?? true,
  });
}

function resolvePublicOrigin(request: Request): string {
  const url = new URL(request.url);
  if (url.protocol === 'https:' && !url.hostname.includes('localhost')) {
    return url.origin;
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl && appUrl.startsWith('https://')) {
    return appUrl.replace(/\/+$/, '');
  }
  return url.origin;
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();

  if (body.action === 'detect_chat_id') {
    const existing = await getTelegramConfigForUser(user.id);
    const token =
      typeof body.botToken === 'string' && body.botToken.trim().length > 5
        ? body.botToken.trim()
        : existing?.encryptedBotToken
          ? decryptSecret(existing.encryptedBotToken)
          : null;

    if (!token) {
      return NextResponse.json(
        { error: 'Enter your Telegram Bot Token first.' },
        { status: 400 }
      );
    }

    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`, {
        signal: AbortSignal.timeout(8_000),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        description?: string;
        result?: Array<{
          message?: { chat?: { id?: number; username?: string; first_name?: string } };
          my_chat_member?: { chat?: { id?: number; username?: string; first_name?: string } };
        }>;
      };
      if (!res.ok || !json.ok) {
        return NextResponse.json(
          { error: json.description ?? 'Failed to query Telegram getUpdates' },
          { status: 502 }
        );
      }

      const updates = json.result ?? [];
      for (let i = updates.length - 1; i >= 0; i -= 1) {
        const chat = updates[i].message?.chat ?? updates[i].my_chat_member?.chat;
        if (chat?.id !== undefined) {
          return NextResponse.json({
            chatId: String(chat.id),
            username: chat.username ?? chat.first_name ?? null,
          });
        }
      }

      return NextResponse.json(
        {
          error:
            'No messages found yet. Open your bot in Telegram, tap Start or send "hi", then click Auto-Detect again.',
        },
        { status: 404 }
      );
    } catch {
      return NextResponse.json({ error: 'Timed out contacting Telegram API.' }, { status: 502 });
    }
  }

  if (body.action === 'sync_webhook') {
    const cfg = await getTelegramConfigForUser(user.id);
    if (!cfg?.encryptedBotToken) {
      return NextResponse.json(
        { error: 'Save your Telegram Bot Token and Chat ID first.' },
        { status: 400 }
      );
    }
    const token = decryptSecret(cfg.encryptedBotToken);
    if (!token) {
      return NextResponse.json({ error: 'Stored token could not be decrypted.' }, { status: 500 });
    }
    const origin = resolvePublicOrigin(request);
    if (!origin.startsWith('https://')) {
      return NextResponse.json(
        { error: 'Telegram webhooks require an HTTPS URL (use https://autometria.vercel.app).' },
        { status: 400 }
      );
    }
    const hookRes = await setTelegramWebhook(
      token,
      `${origin}/api/telegram/webhook`,
      getTelegramWebhookSecret()
    );
    if (!hookRes.ok) {
      return NextResponse.json(
        { error: hookRes.error ?? 'Failed to register Telegram webhook' },
        { status: 502 }
      );
    }
    return NextResponse.json({ ok: true, webhookUrl: `${origin}/api/telegram/webhook` });
  }

  if (body.action === 'test') {
    const cfg = await getTelegramConfigForUser(user.id);
    if (!cfg?.encryptedBotToken || !cfg.chatId) {
      return NextResponse.json(
        { error: 'Save your Telegram Bot Token and Chat ID first.' },
        { status: 400 }
      );
    }
    const token = decryptSecret(cfg.encryptedBotToken);
    if (!token) {
      return NextResponse.json({ error: 'Stored token could not be decrypted.' }, { status: 500 });
    }
    const origin = resolvePublicOrigin(request);
    if (origin.startsWith('https://')) {
      await setTelegramWebhook(
        token,
        `${origin}/api/telegram/webhook`,
        getTelegramWebhookSecret()
      ).catch(() => null);
    }
    const result = await sendTelegramMessage(
      token,
      cfg.chatId,
      '<b>AUTOMETRIA</b> — Telegram notifications &amp; bot commands connected! Try <code>/status</code>, <code>/trip</code>, <code>/trips</code>, <code>/fuel</code>, or <code>/help</code>.'
    );
    if (!result.ok) {
      return NextResponse.json({ error: result.error ?? 'Telegram test failed' }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  }

  const parsed = saveTelegramSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid Telegram settings', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const existing = await getTelegramConfigForUser(user.id);
  const encryptedBotToken = d.botToken
    ? encryptSecret(d.botToken.trim())
    : existing?.encryptedBotToken;
  const resolvedChatId = d.chatId?.trim() || existing?.chatId;

  if (!encryptedBotToken || !resolvedChatId) {
    return NextResponse.json({ error: 'Bot Token and Chat ID are required' }, { status: 400 });
  }

  const db = requireDb();
  const key = `${TELEGRAM_KEY_PREFIX}${user.id}`;
  const payload: TelegramUserConfig = {
    encryptedBotToken,
    chatId: resolvedChatId,
    enabled: d.enabled,
    minTirePsi: d.minTirePsi,
    notifyTpms: d.notifyTpms,
    notifyTrip: d.notifyTrip,
    notifyRefuelCharge: d.notifyRefuelCharge,
    notifyMaintenance: d.notifyMaintenance,
    updatedAt: new Date().toISOString(),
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
    action: 'telegram_notifications_configured',
    entityType: 'application_settings',
    entityId: key,
  });

  // Auto-register Telegram webhook + bot commands when running on HTTPS
  let webhookRegistered = false;
  let webhookError: string | undefined;
  const origin = resolvePublicOrigin(request);
  if (d.enabled && origin.startsWith('https://')) {
    const plainToken = decryptSecret(encryptedBotToken);
    if (plainToken) {
      const hookRes = await setTelegramWebhook(
        plainToken,
        `${origin}/api/telegram/webhook`,
        getTelegramWebhookSecret()
      );
      webhookRegistered = hookRes.ok;
      if (!hookRes.ok) webhookError = hookRes.error;
    }
  }

  return NextResponse.json({ ok: true, webhookRegistered, webhookError });
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = requireDb();
  await db
    .delete(applicationSettings)
    .where(like(applicationSettings.key, `${TELEGRAM_KEY_PREFIX}${user.id}`));

  await db.insert(auditLogs).values({
    userId: user.id,
    action: 'telegram_notifications_disconnected',
    entityType: 'application_settings',
    entityId: `${TELEGRAM_KEY_PREFIX}${user.id}`,
  });

  return NextResponse.json({ ok: true });
}
