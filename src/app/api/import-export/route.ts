import { NextResponse } from 'next/server';
import { eq, desc } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth';
import { requireDb } from '@/db';
import {
  vehicleSnapshots,
  trips,
  fuelTransactions,
  chargingSessions,
  expenses,
  importJobs,
} from '@/db/schema';
import { verifyVehicleOwnership } from '@/lib/server/vehicle-bootstrap';

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const str = v === null || v === undefined ? '' : String(v);
    return `"${str.replace(/"/g, '""')}"`;
  };
  return [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ].join('\n');
}

function parseCsvText(text: string): Record<string, string>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  return lines.slice(1).map((line) => {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });
    return row;
  });
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const vehicleId = searchParams.get('vehicleId');
  const format = searchParams.get('format') ?? 'json';
  const entity = searchParams.get('entity') ?? 'all';

  if (!vehicleId) return NextResponse.json({ error: 'vehicleId is required' }, { status: 400 });
  const owned = await verifyVehicleOwnership(user.id, vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  const db = requireDb();
  const [snapRows, tripRows, fuelRows, chargeRows, expRows] = await Promise.all([
    db.select().from(vehicleSnapshots).where(eq(vehicleSnapshots.vehicleId, vehicleId)).orderBy(desc(vehicleSnapshots.originalTimestamp)),
    db.select().from(trips).where(eq(trips.vehicleId, vehicleId)).orderBy(desc(trips.startTime)),
    db.select().from(fuelTransactions).where(eq(fuelTransactions.vehicleId, vehicleId)).orderBy(desc(fuelTransactions.transactionDate)),
    db.select().from(chargingSessions).where(eq(chargingSessions.vehicleId, vehicleId)).orderBy(desc(chargingSessions.sessionDate)),
    db.select().from(expenses).where(eq(expenses.vehicleId, vehicleId)).orderBy(desc(expenses.expenseDate)),
  ]);

  if (format === 'csv') {
    const map: Record<string, Record<string, unknown>[]> = {
      snapshots: snapRows,
      trips: tripRows,
      fuel: fuelRows,
      charging: chargeRows,
      expenses: expRows,
    };
    const rows = map[entity] ?? snapRows;
    const csv = toCsv(rows);
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="autometria-${entity}-${vehicleId.slice(0, 8)}.csv"`,
      },
    });
  }

  return NextResponse.json(
    {
      exportedAt: new Date().toISOString(),
      vehicle: owned,
      snapshots: snapRows,
      trips: tripRows,
      fuelTransactions: fuelRows,
      chargingSessions: chargeRows,
      expenses: expRows,
    },
    {
      headers: {
        'Content-Disposition': `attachment; filename="autometria-export-${vehicleId.slice(0, 8)}.json"`,
      },
    }
  );
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json();
  const { vehicleId, format, targetEntity, content, fileName } = body as {
    vehicleId?: string;
    format?: 'csv' | 'json';
    targetEntity?: 'snapshots' | 'expenses';
    content?: string;
    fileName?: string;
  };

  if (!vehicleId || !format || !targetEntity || !content) {
    return NextResponse.json(
      { error: 'vehicleId, format, targetEntity, and content are required' },
      { status: 400 }
    );
  }

  const owned = await verifyVehicleOwnership(user.id, vehicleId);
  if (!owned) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 });

  let records: Record<string, unknown>[] = [];
  try {
    records =
      format === 'json'
        ? (JSON.parse(content) as Record<string, unknown>[])
        : parseCsvText(content);
    if (!Array.isArray(records)) throw new Error('Expected array of records');
  } catch {
    return NextResponse.json({ error: 'Failed to parse import payload' }, { status: 400 });
  }

  const db = requireDb();
  let imported = 0;
  let rejected = 0;
  const errors: string[] = [];

  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    try {
      if (targetEntity === 'snapshots') {
        const ts = r.originalTimestamp || r.timestamp ? new Date(String(r.originalTimestamp ?? r.timestamp)) : new Date();
        if (Number.isNaN(ts.getTime())) throw new Error('Invalid timestamp');
        await db.insert(vehicleSnapshots).values({
          vehicleId,
          odometerKm: r.odometerKm ? String(Number(r.odometerKm)) : null,
          fuelPercent: r.fuelPercent ? String(Number(r.fuelPercent)) : null,
          batterySocPercent: r.batterySocPercent ? String(Number(r.batterySocPercent)) : null,
          evRangeKm: r.evRangeKm ? String(Number(r.evRangeKm)) : null,
          fuelRangeKm: r.fuelRangeKm ? String(Number(r.fuelRangeKm)) : null,
          drivingMode: r.drivingMode ? String(r.drivingMode) : null,
          locationLabel: r.locationLabel ? String(r.locationLabel) : null,
          source: format === 'csv' ? 'csv_import' : 'json_import',
          originalTimestamp: ts,
          dataQuality: 'verified',
          confidence: 'high',
          rawPayload: r,
        });
        imported += 1;
      } else if (targetEntity === 'expenses') {
        const amt = Number(r.amountPhp ?? r.amount);
        if (!Number.isFinite(amt) || amt <= 0) throw new Error('Invalid amount');
        await db.insert(expenses).values({
          vehicleId,
          expenseDate: r.expenseDate ? new Date(String(r.expenseDate)) : new Date(),
          category: String(r.category ?? 'other'),
          amountPhp: amt.toFixed(2),
          description: String(r.description ?? 'Imported expense'),
          vendor: r.vendor ? String(r.vendor) : null,
          odometerKm: r.odometerKm ? String(Number(r.odometerKm)) : null,
        });
        imported += 1;
      }
    } catch (err) {
      rejected += 1;
      errors.push(`Row ${i + 1}: ${err instanceof Error ? err.message : 'Invalid row'}`);
    }
  }

  await db.insert(importJobs).values({
    userId: user.id,
    vehicleId,
    format,
    targetEntity,
    fileName: fileName ?? `import.${format}`,
    totalRows: records.length,
    importedRows: imported,
    rejectedRows: rejected,
    status: rejected > 0 && imported === 0 ? 'failed' : 'completed',
    errorSummaryJson: errors.slice(0, 20),
  });

  return NextResponse.json({
    totalRows: records.length,
    importedRows: imported,
    rejectedRows: rejected,
    errors: errors.slice(0, 10),
  });
}
