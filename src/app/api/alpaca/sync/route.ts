import { NextResponse } from 'next/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { getAccount, getPositions, getTickerPrices, createUserAlpacaClient } from '@/lib/alpaca/client';
import { isFounder } from '@/lib/founder';
import type { AlpacaAccount, AlpacaPosition } from '@/types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function syncAlpacaPositions(userId: string, account: AlpacaAccount, positions: AlpacaPosition[], supabaseAdmin: any) {
  const portValue = parseFloat(account.portfolio_value) || parseFloat(account.equity);

  try {
    const { error: wipeErr } = await supabaseAdmin
      .from('holdings')
      .delete()
      .eq('user_id', userId);

    if (wipeErr) console.warn('[sync] wipe failed (non-fatal):', wipeErr.message);

    if (positions.length > 0) {
      for (const pos of positions) {
        const mv = parseFloat(pos.market_value);
        const row = {
          user_id:         userId,
          ticker:          pos.symbol,
          name:            pos.symbol,
          qty:             parseFloat(pos.qty),
          avg_entry_price: parseFloat(pos.avg_entry_price),
          current_price:   parseFloat(pos.current_price || pos.avg_entry_price),
          market_value:    mv,
          unrealized_pl:   parseFloat(pos.unrealized_pl || '0'),
          unrealized_plpc: parseFloat(pos.unrealized_plpc || '0') * 100,
          weight_pct:      portValue > 0 ? (mv / portValue) * 100 : 0,
          updated_at:      new Date().toISOString(),
        };

        const { error } = await supabaseAdmin.from('holdings').insert(row);
        if (error) console.error('[sync] insert failed for', pos.symbol, ':', error.message);
      }
    }

    return NextResponse.json({ synced: true, count: positions.length });
  } catch (err: unknown) {
    console.error('[sync]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET() {
  // ── Auth ────────────────────────────────────────────────────────────────────
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabaseAdmin = createSupabaseAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );

  // ── Founder: sync from global Alpaca keys ────────────────────────────────────
  if (isFounder(user.id, user.email)) {
    let account: AlpacaAccount;
    let positions: AlpacaPosition[];
    try {
      [account, positions] = await Promise.all([getAccount(), getPositions()]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return NextResponse.json({ error: `Alpaca unavailable: ${msg}` }, { status: 503 });
    }
    return syncAlpacaPositions(user.id, account, positions, supabaseAdmin);
  }

  // ── Check if user has their own verified Alpaca keys ─────────────────────────
  const { data: userKeys } = await supabaseAdmin
    .from('user_alpaca_keys')
    .select('api_key, secret_key, base_url')
    .eq('user_id', user.id)
    .eq('verified', true)
    .maybeSingle();

  if (userKeys) {
    const userAlpaca = createUserAlpacaClient(userKeys.api_key, userKeys.secret_key, userKeys.base_url);
    let account: AlpacaAccount;
    let positions: AlpacaPosition[];
    try {
      [account, positions] = await Promise.all([
        userAlpaca.getAccount() as Promise<AlpacaAccount>,
        userAlpaca.getPositions() as Promise<AlpacaPosition[]>,
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return NextResponse.json({ error: `Alpaca unavailable: ${msg}` }, { status: 503 });
    }
    return syncAlpacaPositions(user.id, account, positions, supabaseAdmin);
  }

  // ── No Alpaca keys: return simulated (no connected account) ──────────────────
  const { data: acctCheck } = await supabaseAdmin
    .from('user_accounts')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (!acctCheck) {
    return NextResponse.json({ synced: true, count: 0 });
  }

  const { data: holdings } = await supabaseAdmin
    .from('holdings')
    .select('ticker, qty, avg_entry_price')
    .eq('user_id', user.id);

  if (!holdings || holdings.length === 0) {
    return NextResponse.json({ synced: true, count: 0 });
  }

  try {
    const tickers = holdings.map((h: { ticker: string }) => h.ticker);
    const prices  = await getTickerPrices(tickers);

    for (const h of holdings as { ticker: string; qty: number; avg_entry_price: number }[]) {
      const info = prices[h.ticker];
      if (!info || info.price_unavailable || info.price <= 0) continue;

      const price = info.price;
      const qty   = Number(h.qty);
      const avg   = Number(h.avg_entry_price);

      await supabaseAdmin.from('holdings').update({
        current_price:   price,
        market_value:    qty * price,
        unrealized_pl:   (price - avg) * qty,
        unrealized_plpc: avg > 0 ? ((price - avg) / avg) * 100 : 0,
        updated_at:      new Date().toISOString(),
      })
      .eq('user_id', user.id)
      .eq('ticker', h.ticker);
    }
  } catch (err) {
    console.warn('[sync/simulated] price refresh error:', err instanceof Error ? err.message : err);
  }

  return NextResponse.json({ mode: 'simulated', message: 'No Alpaca account connected', synced: true, count: holdings.length });
}
