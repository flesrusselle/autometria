import { eq } from 'drizzle-orm';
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

export async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  text: string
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
