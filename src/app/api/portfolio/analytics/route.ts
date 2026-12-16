import { NextResponse } from 'next/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { getAccount, getPositions, createUserAlpacaClient } from '@/lib/alpaca/client';
import { isFounder } from '@/lib/founder';
import type { AlpacaPosition } from '@/types';
import type { SyncedHolding } from '@/lib/alpaca/sync';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PortfolioAnalytics {
  win_rate: number;
  best_performer: { symbol: string; unrealized_plpc: number } | null;
  worst_performer: { symbol: string; unrealized_plpc: number } | null;
  concentration_risk: 'low' | 'medium' | 'high';
  total_unrealized_pl: number;
  total_unrealized_plpc: number;
  position_count: number;
  sector_exposure: Record<string, number>;
}

// ── Sector mapping ────────────────────────────────────────────────────────────

const SECTOR_MAP: Record<string, string> = {
  NVDA: 'Technology',
  AMD:  'Technology',
  AAPL: 'Technology',
  MSFT: 'Technology',
  GOOGL:'Technology',
  META: 'Technology',
  NFLX: 'Technology',
  BABA: 'Technology',
  JPM:  'Financials',
  GS:   'Financials',
  BAC:  'Financials',
  V:    'Financials',
  MA:   'Financials',
  'BRK.B': 'Financials',
  JNJ:  'Healthcare',
  UNH:  'Healthcare',
  PFE:  'Healthcare',
  XOM:  'Energy',
  CVX:  'Energy',
  AMZN: 'Consumer Discretionary',
  TSLA: 'Consumer Discretionary',
  PG:   'Consumer',
};

function getSector(symbol: string): string {
  return SECTOR_MAP[symbol.toUpperCase()] ?? 'Other';
}

const EMPTY_ANALYTICS: PortfolioAnalytics = {
  win_rate:              0,
  best_performer:        null,
  worst_performer:       null,
  concentration_risk:    'low',
  total_unrealized_pl:   0,
  total_unrealized_plpc: 0,
  position_count:        0,
  sector_exposure:       {},
};

// ── Compute from live Alpaca positions ────────────────────────────────────────

function analyticsFromPositions(positions: AlpacaPosition[], equity: number): PortfolioAnalytics {
  if (positions.length === 0) return EMPTY_ANALYTICS;

  const winners  = positions.filter((p) => parseFloat(p.unrealized_pl) > 0);
  const win_rate = Math.round((winners.length / positions.length) * 100);

  let bestPos  = positions[0];
  let worstPos = positions[0];
  for (const p of positions) {
    if (parseFloat(p.unrealized_plpc) > parseFloat(bestPos.unrealized_plpc)) bestPos = p;
    if (parseFloat(p.unrealized_plpc) < parseFloat(worstPos.unrealized_plpc)) worstPos = p;
  }

  const best_performer = { symbol: bestPos.symbol, unrealized_plpc: parseFloat(bestPos.unrealized_plpc) * 100 };
  const worst_performer = worstPos.symbol !== bestPos.symbol
    ? { symbol: worstPos.symbol, unrealized_plpc: parseFloat(worstPos.unrealized_plpc) * 100 }
    : null;

  const maxValue = Math.max(...positions.map((p) => parseFloat(p.market_value)));
  const maxPct   = equity > 0 ? (maxValue / equity) * 100 : 0;
  const concentration_risk: PortfolioAnalytics['concentration_risk'] =
    maxPct > 30 ? 'high' : maxPct > 15 ? 'medium' : 'low';

  const total_unrealized_pl = positions.reduce((sum, p) => sum + parseFloat(p.unrealized_pl), 0);
  const total_unrealized_plpc = equity > 0 ? (total_unrealized_pl / equity) * 100 : 0;

  const sectorValues: Record<string, number> = {};
  for (const p of positions) {
    const sector = getSector(p.symbol);
    sectorValues[sector] = (sectorValues[sector] ?? 0) + parseFloat(p.market_value);
  }
  const investedValue = positions.reduce((sum, p) => sum + parseFloat(p.market_value), 0);
  const sector_exposure: Record<string, number> = {};
  for (const [sector, value] of Object.entries(sectorValues)) {
    sector_exposure[sector] = investedValue > 0 ? Math.round((value / investedValue) * 100) : 0;
  }

  return { win_rate, best_performer, worst_performer, concentration_risk, total_unrealized_pl, total_unrealized_plpc, position_count: positions.length, sector_exposure };
}

// ── Compute from DB holdings ──────────────────────────────────────────────────

function analyticsFromHoldings(holdings: SyncedHolding[]): PortfolioAnalytics {
  if (holdings.length === 0) return EMPTY_ANALYTICS;

  const winners  = holdings.filter((h) => h.unrealized_pl > 0);
  const win_rate = Math.round((winners.length / holdings.length) * 100);

  let best  = holdings[0];
  let worst = holdings[0];
  for (const h of holdings) {
    if (h.unrealized_plpc > best.unrealized_plpc) best = h;
    if (h.unrealized_plpc < worst.unrealized_plpc) worst = h;
  }

  const best_performer = { symbol: best.ticker, unrealized_plpc: best.unrealized_plpc };
  const worst_performer = worst.ticker !== best.ticker
    ? { symbol: worst.ticker, unrealized_plpc: worst.unrealized_plpc }
    : null;

  const totalMv  = holdings.reduce((sum, h) => sum + h.market_value, 0);
  const maxValue = Math.max(...holdings.map((h) => h.market_value));
  const maxPct   = totalMv > 0 ? (maxValue / totalMv) * 100 : 0;
  const concentration_risk: PortfolioAnalytics['concentration_risk'] =
    maxPct > 30 ? 'high' : maxPct > 15 ? 'medium' : 'low';

  const total_unrealized_pl    = holdings.reduce((sum, h) => sum + h.unrealized_pl, 0);
  const total_unrealized_plpc  = totalMv > 0 ? (total_unrealized_pl / totalMv) * 100 : 0;

  const sectorValues: Record<string, number> = {};
  for (const h of holdings) {
    const sector = getSector(h.ticker);
    sectorValues[sector] = (sectorValues[sector] ?? 0) + h.market_value;
  }
  const sector_exposure: Record<string, number> = {};
  for (const [sector, value] of Object.entries(sectorValues)) {
    sector_exposure[sector] = totalMv > 0 ? Math.round((value / totalMv) * 100) : 0;
  }

  return { win_rate, best_performer, worst_performer, concentration_risk, total_unrealized_pl, total_unrealized_plpc, position_count: holdings.length, sector_exposure };
}

// ── Route handler ─────────────────────────────────────────────────────────────

function adminClient() {
  return createSupabaseAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 });

  // ── Founder: use global Alpaca client ─────────────────────────────────────
  if (isFounder(user.id, user.email)) {
    try {
      const [account, positions] = await Promise.all([
        Promise.race([getAccount(), new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), 8000))]),
        Promise.race([getPositions(), new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), 8000))]),
      ]);
      return NextResponse.json(analyticsFromPositions(positions, parseFloat(account.equity)) satisfies PortfolioAnalytics);
    } catch {
      return NextResponse.json({ error: 'Internal server error', code: 'INTERNAL_ERROR' }, { status: 500 });
    }
  }

  const supabaseAdmin = adminClient();

  // ── User with their own Alpaca keys ───────────────────────────────────────
  const { data: userKeys } = await supabaseAdmin
    .from('user_alpaca_keys')
    .select('api_key, secret_key, base_url')
    .eq('user_id', user.id)
    .eq('verified', true)
    .maybeSingle();

  if (userKeys) {
    try {
      const userAlpaca = createUserAlpacaClient(userKeys.api_key, userKeys.secret_key, userKeys.base_url);
      const [account, positions] = await Promise.all([
        Promise.race([userAlpaca.getAccount() as Promise<Awaited<ReturnType<typeof getAccount>>>, new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), 8000))]),
        Promise.race([userAlpaca.getPositions() as Promise<Awaited<ReturnType<typeof getPositions>>>, new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), 8000))]),
      ]);
      return NextResponse.json(analyticsFromPositions(positions, parseFloat(account.equity)) satisfies PortfolioAnalytics);
    } catch {
      // fall through to DB path on failure
    }
  }

  // ── Non-founder without keys: compute from DB holdings ───────────────────
  const { data, error } = await supabaseAdmin
    .from('holdings')
    .select('*')
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: 'Internal server error', code: 'INTERNAL_ERROR' }, { status: 500 });
  }

  return NextResponse.json(analyticsFromHoldings((data ?? []) as SyncedHolding[]) satisfies PortfolioAnalytics);
}
