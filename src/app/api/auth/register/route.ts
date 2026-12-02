import { NextResponse } from 'next/server';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { isDatabaseConfigured, requireDb } from '@/db';
import { users, userSettings, auditLogs } from '@/db/schema';
import { hashPassword, setSessionCookie, checkRateLimit } from '@/lib/auth';
import { createVehicleFromPreset } from '@/lib/server/vehicle-bootstrap';
import { BYD_SEAL_5_DYNAMIC_PH_PRESET } from '@/lib/vehicles/presets';

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email().toLowerCase(),
  password: z.string().min(8).max(128),
  initializeSeal5: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json(
      { error: 'Database is not configured. Please set DATABASE_URL.' },
      { status: 503 }
    );
  }

  const ip = request.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`register:${ip}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many requests. Try again shortly.' }, { status: 429 });
  }

  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = requireDb();
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, parsed.data.email))
      .limit(1);

    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(parsed.data.password);
    const [user] = await db
      .insert(users)
      .values({
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
      })
      .returning({ id: users.id, email: users.email, name: users.name });

    await db.insert(userSettings).values({
      userId: user.id,
      timezone: 'Asia/Manila',
      currency: 'PHP',
      distanceUnit: 'km',
      temperatureUnit: 'C',
      dateFormat: 'DD MMM YYYY',
      timeFormat: '12h',
      homeElectricityRate: '11.5000',
      publicElectricityRate: '18.0000',
      chargingLossFactor: '1.1000',
      staleThresholdHours: 24,
    });

    if (parsed.data.initializeSeal5) {
      await createVehicleFromPreset(user.id, BYD_SEAL_5_DYNAMIC_PH_PRESET.key, {
        isDefault: true,
      });
    }

    await db.insert(auditLogs).values({
      userId: user.id,
      action: 'user_registered',
      entityType: 'user',
      entityId: user.id,
    });

    await setSessionCookie(user.id, user.email);
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    console.error('Register error:', err);
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 });
  }
}
