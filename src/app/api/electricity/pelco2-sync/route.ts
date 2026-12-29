import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/db';
import { getSessionUser } from '@/lib/auth';
import { syncPelco2HomeElectricityRate } from '@/lib/server/pelco2';

function isAuthorizedCron(request: Request): boolean {
  const cronSecret = request.headers.get('x-cron-secret');
  const authHeader = request.headers.get('authorization');
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  const validSecrets = [process.env.CRON_SECRET, process.env.AUTH_SECRET].filter(
    (s): s is string => Boolean(s && s.length > 0)
  );

  if (validSecrets.length === 0) return false;
  return Boolean(
    (cronSecret && validSecrets.includes(cronSecret)) ||
      (bearerToken && validSecrets.includes(bearerToken))
  );
}

export async function GET(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const result = await syncPelco2HomeElectricityRate();
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}

export async function POST(request: Request) {
  if (!isDatabaseConfigured) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  if (isAuthorizedCron(request)) {
    const result = await syncPelco2HomeElectricityRate();
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const result = await syncPelco2HomeElectricityRate(user.id);
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
