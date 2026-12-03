import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format a UTC Date or ISO string in the user's timezone using DD MMM YYYY, hh:mm AM/PM.
 */
export function formatDateTime(
  value: Date | string | null | undefined,
  timezone = 'Asia/Manila',
  timeFormat: '12h' | '24h' = '12h'
): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';

  const datePart = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);

  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat === '12h',
  }).format(date);

  return `${datePart}, ${timePart}`;
}

export function formatDateOnly(
  value: Date | string | null | undefined,
  timezone = 'Asia/Manila'
): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatCurrency(
  value: number | string | null | undefined,
  currency = 'PHP'
): string {
  if (value === null || value === undefined || value === '') return '—';
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return '—';
  const symbol = currency === 'PHP' ? '₱' : `${currency} `;
  return `${symbol}${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(
  value: number | string | null | undefined,
  decimals = 1,
  suffix = ''
): string {
  if (value === null || value === undefined || value === '') return '—';
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return '—';
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return suffix ? `${formatted} ${suffix}` : formatted;
}

export function toNumeric(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(num) ? num : 0;
}

export function isStaleTimestamp(
  value: Date | string | null | undefined,
  thresholdHours = 24,
  now = new Date()
): boolean {
  if (!value) return true;
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return true;
  const diffHours = (now.getTime() - date.getTime()) / (1000 * 60 * 60);
  return diffHours > thresholdHours;
}

export function formatRelativeAge(
  value: Date | string | null | undefined,
  now = new Date()
): string {
  if (!value) return 'Never';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return 'Unknown';
  const diffMins = Math.max(0, Math.round((now.getTime() - date.getTime()) / 60000));
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.round(diffMins / 60);
  if (diffHours < 48) return `${diffHours}h ago`;
  const diffDays = Math.round(diffHours / 24);
  return `${diffDays}d ago`;
}

/**
 * Formats a trip start timestamp as "YYYYMMDD · hh:mm AM/PM" in the user's timezone.
 */
export function formatTripName(
  value: Date | string | null | undefined,
  timezone = 'Asia/Manila',
  timeFormat: '12h' | '24h' = '12h'
): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date); // YYYY-MM-DD
  const yyyymmdd = parts.replace(/-/g, '');

  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat === '12h',
  }).format(date);

  return `${yyyymmdd} · ${timePart}`;
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || minutes < 0) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

/**
 * Masks sensitive identifiers like emails or numeric IDs (e.g. "fle*****1@gmail.com" or "123****89").
 */
export function maskIdentifier(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (trimmed.includes('@')) {
    const [local, domain] = trimmed.split('@');
    if (local.length <= 4) return `${local[0] ?? '*'}***@${domain}`;
    return `${local.slice(0, 3)}${'*'.repeat(Math.max(4, local.length - 5))}${local.slice(-2)}@${domain}`;
  }
  if (trimmed.length <= 4) {
    return `${trimmed[0] ?? '*'}***${trimmed.slice(-1)}`;
  }
  return `${trimmed.slice(0, 3)}${'*'.repeat(Math.max(4, trimmed.length - 5))}${trimmed.slice(-2)}`;
}
