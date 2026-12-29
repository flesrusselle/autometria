'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Car,
  Route,
  Fuel,
  Zap,
  Gauge,
  Receipt,
  History,
  Wrench,
  FileBarChart2,
  Settings,
  Menu,
  X,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { AutometriaLogo } from './AutometriaLogo';
import { cn } from '@/lib/format';

export const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/vehicles', label: 'Vehicles', icon: Car },
  { href: '/trips', label: 'Trips', icon: Route },
  { href: '/fuel', label: 'Fuel', icon: Fuel },
  { href: '/energy', label: 'Energy', icon: Zap },
  { href: '/efficiency', label: 'Efficiency', icon: Gauge },
  { href: '/expenses', label: 'Expenses', icon: Receipt },
  { href: '/history', label: 'Vehicle History', icon: History },
  { href: '/maintenance', label: 'Maintenance', icon: Wrench },
  { href: '/reports', label: 'Reports', icon: FileBarChart2 },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

interface AppShellProps {
  children: React.ReactNode;
  user?: { name: string; email: string } | null;
  vehicleLabel?: string;
}

export function AppShell({ children, user, vehicleLabel }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#080c14] text-slate-100 flex overflow-x-hidden max-w-full">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/80 bg-[#0b101b]">
        <div className="flex h-16 items-center px-5 border-b border-slate-800/80">
          <Link href="/">
            <AutometriaLogo />
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-cyan-500/12 text-cyan-300 border border-cyan-500/25'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                )}
              >
                <Icon className={cn('h-4 w-4', active ? 'text-cyan-400' : 'text-slate-500')} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/80 p-4 space-y-3">
          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Passive Policy Active</span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Zero vehicle wake-ups. BYD polling disabled.
            </p>
          </div>
          {user && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-200">{user.name}</p>
                <p className="truncate text-[11px] text-slate-500">{user.email}</p>
              </div>
              <button
                onClick={handleLogout}
                title="Sign out"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 max-w-full">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0b101b]/90 backdrop-blur px-3 sm:px-4 lg:px-8">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link href="/" className="lg:hidden shrink-0" aria-label="Go to Autometria Dashboard">
              <AutometriaLogo compact />
            </Link>
            {vehicleLabel && (
              <div className="hidden sm:flex items-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/80 px-3 py-1 text-xs text-slate-300 truncate">
                <span className="h-2 w-2 rounded-full bg-cyan-400 shrink-0" />
                <span className="font-medium truncate">{vehicleLabel}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 text-xs text-slate-400 shrink-0">
            <span className="hidden md:inline">Asia/Manila • PHP • km</span>
            <Link
              href="/fuel"
              className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 sm:px-2.5 py-1 font-medium text-amber-300 hover:bg-amber-500/20 transition-colors whitespace-nowrap"
            >
              + Refuel
            </Link>
            <Link
              href="/history"
              className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 sm:px-2.5 py-1 font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors whitespace-nowrap"
            >
              + Snapshot
            </Link>
          </div>
        </header>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/70"
              onClick={() => setMobileOpen(false)}
            />
            <div className="relative z-10 w-64 bg-[#0b101b] border-r border-slate-800 flex flex-col">
              <div className="flex h-14 items-center justify-between px-4 border-b border-slate-800">
                <Link href="/" onClick={() => setMobileOpen(false)}>
                  <AutometriaLogo />
                </Link>
                <button
                  onClick={() => setMobileOpen(false)}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium',
                        active
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
              {user && (
                <div className="border-t border-slate-800 p-4 flex items-center justify-between">
                  <span className="text-xs text-slate-300 truncate">{user.email}</span>
                  <button
                    onClick={handleLogout}
                    className="text-xs text-rose-400 hover:underline"
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
