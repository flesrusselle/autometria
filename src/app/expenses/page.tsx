'use client';

import React, { useState } from 'react';
import { Receipt, Plus } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Card, CardHeader, Badge } from '@/components/ui/Card';
import { useAutometria } from '@/lib/use-autometria';
import { formatCurrency, formatDateOnly } from '@/lib/format';

const CATEGORIES = [
  'gasoline',
  'home_charging',
  'public_charging',
  'parking',
  'toll_fees',
  'car_wash',
  'maintenance',
  'insurance',
  'registration',
  'accessories',
  'repairs',
  'tires',
  'other',
] as const;

export default function ExpensesPage() {
  const { data, user, refresh } = useAutometria();
  const [filter, setFilter] = useState('all');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('toll_fees');
  const [amountPhp, setAmountPhp] = useState('');
  const [description, setDescription] = useState('');
  const [vendor, setVendor] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [busy, setBusy] = useState(false);

  const v = data?.vehicle;
  const tz = data?.settings?.timezone ?? 'Asia/Manila';
  const cur = data?.settings?.currency ?? 'PHP';

  const filtered = (data?.recentExpenses ?? []).filter(
    (e) => filter === 'all' || e.category === filter
  );

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!v) return;
    setBusy(true);
    const res = await fetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicleId: v.id,
        category,
        amountPhp: Number(amountPhp),
        description,
        vendor: vendor || null,
        isRecurring,
      }),
    });
    if (res.ok) {
      setAmountPhp('');
      setDescription('');
      setVendor('');
      await refresh();
    }
    setBusy(false);
  }

  return (
    <AppShell user={user} vehicleLabel={v ? `${v.manufacturer} ${v.model} ${v.variant}` : undefined}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Vehicle Expense Management</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Complete ownership ledger across energy, tolls, parking, maintenance, and insurance.
            </p>
          </div>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0d1320] px-3 py-1.5 text-xs text-white"
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card>
            <CardHeader
              title="Record Expense"
              subtitle="13 ownership categories"
              action={<Receipt className="h-4 w-4 text-cyan-400" />}
            />
            <form onSubmit={handleAdd} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Amount (₱)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={amountPhp}
                  onChange={(e) => setAmountPhp(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Description</label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Autosweep RFID load"
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Vendor (Optional)</label>
                <input
                  type="text"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080c14] px-2.5 py-2 text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-slate-300">
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                />
                Recurring expense
              </label>
              <button
                type="submit"
                disabled={busy || !v}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <Plus className="h-4 w-4" />
                Save Expense
              </button>
            </form>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader title="Expense Ledger" subtitle={`${filtered.length} record(s)`} />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Description</th>
                    <th className="py-2 pr-3">Vendor</th>
                    <th className="py-2">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filtered.map((e) => (
                    <tr key={String(e.id)} className="text-slate-300">
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        {formatDateOnly(String(e.expenseDate), tz)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant="neutral">{String(e.category).replace(/_/g, ' ')}</Badge>
                      </td>
                      <td className="py-2.5 pr-3">{String(e.description)}</td>
                      <td className="py-2.5 pr-3 text-slate-400">{(e.vendor as string) || '—'}</td>
                      <td className="py-2.5 font-medium text-white">
                        {formatCurrency(e.amountPhp as string, cur)}
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        No expenses in this category.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
