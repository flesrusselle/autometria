import crypto from 'crypto';
import { eq, like } from 'drizzle-orm';
import { requireDb } from '@/db';
import { applicationSettings } from '@/db/schema';
import { decryptSecret } from '@/lib/auth';

export type TelegramAlertCategory = 'tpms' | 'trip' | 'refuel_charge' | 'maintenance';

export interface TelegramUserConfig {
  encryptedBotToken: string;
  chatId: string;
  enabled: boolean;
  minTirePsi: number;
  notifyTpms: boolean;
  notifyTrip: boolean;
  notifyRefuelCharge: boolean;
  notifyMaintenance: boolean;
  updatedAt: string;
}

export const TELEGRAM_KEY_PREFIX = 'telegram_config:';

export const TELEGRAM_BOT_COMMANDS = [
  { command: 'status', description: 'Latest odometer, battery SOC, fuel & TPMS' },
  { command: 'sync', description: 'Pull live BYD telemetry now & backfill' },
  { command: 'trip', description: 'Latest trip summary & cost' },
  { command: 'trips', description: 'Browse and select recent trips' },
  { command: 'reports', description: 'Weekly Mon–Sun stats & summary' },
  { command: 'fuel', description: 'Log refuel or check fuel balance' },
  { command: 'charge', description: 'Log EV charge or check PELCO II rate' },
  { command: 'help', description: 'Show all Autometria commands' },
];

/**
 * Splits a Telegram message into command + arguments, keeping "..." or '...'
 * quoted strings together as a single argument.
 */
export function parseTelegramCommandArgs(text: string): { cmd: string; args: string[] } {
  const tokens: string[] = [];
  const regex = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text.trim())) !== null) {
    const val = match[1] ?? match[2] ?? match[3] ?? '';
    if (val.length > 0) tokens.push(val);
  }
  const cmd = (tokens[0] ?? '').split('@')[0].toLowerCase();
  return { cmd, args: tokens.slice(1) };
}

export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function getTelegramWebhookSecret(): string {
  const baseSecret =
    process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16
      ? process.env.AUTH_SECRET
      : 'autometria-local-dev-secret-do-not-use-in-prod';
  return crypto
    .createHmac('sha256', baseSecret)
    .update('autometria-telegram-webhook-v1')
    .digest('hex')
    .slice(0, 48);
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  text: string,
  extra?: { reply_markup?: unknown }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(extra?.reply_markup ? { reply_markup: extra.reply_markup } : {}),
      }),
      signal: AbortSignal.timeout(8_000),
    });
    const json = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.description ?? `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Telegram request failed' };
  }
}

export async function editTelegramMessage(
  botToken: string,
  chatId: string,
  messageId: number,
  text: string,
  extra?: { reply_markup?: unknown }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(extra?.reply_markup ? { reply_markup: extra.reply_markup } : {}),
      }),
      signal: AbortSignal.timeout(8_000),
    });
    const json = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.description ?? `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Telegram request failed' };
  }
}

export async function answerTelegramCallback(
  botToken: string,
  callbackQueryId: string,
  text?: string
): Promise<void> {
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        ...(text ? { text } : {}),
      }),
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // Best-effort acknowledgement
  }
}

export async function setTelegramWebhook(
  botToken: string,
  webhookUrl: string,
  secretToken: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: secretToken,
        allowed_updates: ['message', 'callback_query'],
      }),
      signal: AbortSignal.timeout(8_000),
    });
    const json = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.description ?? `HTTP ${res.status}` };
    }

    // Register slash command autocomplete menu in Telegram
    await fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commands: TELEGRAM_BOT_COMMANDS }),
      signal: AbortSignal.timeout(5_000),
    }).catch(() => null);

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to register webhook' };
  }
}

export async function getTelegramConfigForUser(userId: string): Promise<TelegramUserConfig | null> {
  const db = requireDb();
  const [row] = await db
    .select()
    .from(applicationSettings)
    .where(eq(applicationSettings.key, `${TELEGRAM_KEY_PREFIX}${userId}`))
    .limit(1);

  if (!row) return null;
  return row.valueJson as TelegramUserConfig;
}

export async function findUserByTelegramChatId(
  chatId: string
): Promise<{ userId: string; config: TelegramUserConfig } | null> {
  const db = requireDb();
  const rows = await db
    .select()
    .from(applicationSettings)
    .where(like(applicationSettings.key, `${TELEGRAM_KEY_PREFIX}%`));

  const target = String(chatId).trim();
  for (const row of rows) {
    const cfg = row.valueJson as TelegramUserConfig | null;
    if (cfg && String(cfg.chatId).trim() === target && cfg.encryptedBotToken) {
      const userId = row.key.slice(TELEGRAM_KEY_PREFIX.length);
      return { userId, config: cfg };
    }
  }
  return null;
}

export async function sendTelegramAlertForUser(
  userId: string,
  category: TelegramAlertCategory,
  text: string
): Promise<boolean> {
  const cfg = await getTelegramConfigForUser(userId);
  if (!cfg || !cfg.enabled || !cfg.encryptedBotToken || !cfg.chatId) return false;

  if (category === 'tpms' && !cfg.notifyTpms) return false;
  if (category === 'trip' && !cfg.notifyTrip) return false;
  if (category === 'refuel_charge' && !cfg.notifyRefuelCharge) return false;
  if (category === 'maintenance' && !cfg.notifyMaintenance) return false;

  const botToken = decryptSecret(cfg.encryptedBotToken);
  if (!botToken) return false;

  const res = await sendTelegramMessage(botToken, cfg.chatId, text);
  return res.ok;
}
