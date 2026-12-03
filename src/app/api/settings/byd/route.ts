import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { getSessionUser, encryptSecret } from '@/lib/auth';
import { requireDb } from '@/db';
import { dataSources, auditLogs } from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';
import { maskIdentifier } from '@/lib/format';

const bydConfigSchema = z.object({
  vehicleId: z.string().uuid(),
  username: z.string().min(3).max(120),
  password: z.string().min(1).max(200),
  baseUrl: z.string().url().default('https://dilinkappoversea-sg.byd.auto'),
  countryCode: z.string().min(2).max(4).default('PH'),
  timeZone: z.string().min(2).max(60).default('Asia/Manila'),
});

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const vehicleId = searchParams.get('vehicleId');
  if (!vehicleId) return NextResponse.json({ error: 'vehicleId is required' }, { status: 400 });

  const owned = await verifyVehicleOwnership(user.id, vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  const [src] = await db
    .select()
    .from(dataSources)
    .where(and(eq(dataSources.vehicleId, vehicleId), eq(dataSources.providerKey, 'byd_cloud')))
    .limit(1);

  const cfg = (src?.configJson ?? {}) as {
    username?: string;
    baseUrl?: string;
    countryCode?: string;
    timeZone?: string;
    encryptedPassword?: string;
  };

  return NextResponse.json({
    configured: Boolean(cfg.username && cfg.encryptedPassword),
    isEnabled: Boolean(src?.isEnabled),
    maskedUsername: cfg.username ? maskIdentifier(cfg.username) : null,
    baseUrl: cfg.baseUrl ?? 'https://dilinkappoversea-sg.byd.auto',
    countryCode: cfg.countryCode ?? 'PH',
    timeZone: cfg.timeZone ?? 'Asia/Manila',
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const parsed = bydConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid BYD configuration', details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const owned = await verifyVehicleOwnership(user.id, d.vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  const encryptedPassword = encryptSecret(d.password);
  const configJson = {
    username: d.username.trim(),
    encryptedPassword,
    baseUrl: d.baseUrl.trim(),
    countryCode: d.countryCode.trim().toUpperCase(),
    timeZone: d.timeZone.trim(),
  };

  await db
    .insert(dataSources)
    .values({
      vehicleId: d.vehicleId,
      providerKey: 'byd_cloud',
      displayName: 'BYD Connected Services (CarPlay-Triggered)',
      integrationLevel: 2,
      isEnabled: true,
      status: 'active',
      statusReason: 'CarPlay/Bluetooth-triggered read-only sync enabled (zero parked polling).',
      configJson,
    })
    .onConflictDoUpdate({
      target: [dataSources.vehicleId, dataSources.providerKey],
      set: {
        displayName: 'BYD Connected Services (CarPlay-Triggered)',
        integrationLevel: 2,
        isEnabled: true,
        status: 'active',
        statusReason: 'CarPlay/Bluetooth-triggered read-only sync enabled (zero parked polling).',
        configJson,
        updatedAt: new Date(),
      },
    });

  await db.insert(auditLogs).values({
    userId: user.id,
    vehicleId: d.vehicleId,
    action: 'byd_carplay_sync_configured',
    entityType: 'data_source',
    entityId: 'byd_cloud',
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const vehicleId = searchParams.get('vehicleId');
  if (!vehicleId) return NextResponse.json({ error: 'vehicleId is required' }, { status: 400 });

  const owned = await verifyVehicleOwnership(user.id, vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  await db
    .update(dataSources)
    .set({
      isEnabled: false,
      status: 'disconnected',
      statusReason: 'Disconnected and credentials wiped by user.',
      configJson: null,
      updatedAt: new Date(),
    })
    .where(and(eq(dataSources.vehicleId, vehicleId), eq(dataSources.providerKey, 'byd_cloud')));

  await db.insert(auditLogs).values({
    userId: user.id,
    vehicleId,
    action: 'byd_carplay_sync_disconnected',
    entityType: 'data_source',
    entityId: 'byd_cloud',
  });

  return NextResponse.json({ ok: true });
}
