import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getPositions } from '@/lib/alpaca/client';

// ── Admin supabase client (service role) ──────────────────────────────────────

function createAdminClient() {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: { getAll: () => [], setAll: () => {} },
    },
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtPct(val: number): string {
  return Math.abs(val * 100).toFixed(1);
}

// ── GET handler (Vercel cron calls GET) ───────────────────────────────────────

export async function GET(req: NextRequest) {
  // 1. Verify cron secret — fail closed; never run unprotected
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization') ?? '';
  if (!cronSecret || cronSecret.length === 0 || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createAdminClient();

    // 2. Fetch all user ids from profiles where onboarding_completed = true
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id')
      .eq('onboarding_completed', true)
      .limit(50);

    if (profilesError) {
      console.error('[alerts/monitor] profiles error:', profilesError.message);
      return NextResponse.json({ error: 'Failed to fetch profiles' }, { status: 500 });
    }

    const userIds = (profiles ?? []).map((p: { id: string }) => p.id);

    let alertsGenerated = 0;
    const usersProcessed = userIds.length;

    // Today's date string for deduplication
    const todayStr = new Date().toISOString().slice(0, 10);

    // 3. Fetch positions once (shared Alpaca account for intraday change data)
    let positions: Awaited<ReturnType<typeof getPositions>> = [];
    try {
      positions = await getPositions();
    } catch (err) {
      console.error('[alerts/monitor] positions error:', err instanceof Error ? err.message : err);
    }

    // Build intraday change map from Alpaca positions (ticker → change_today decimal)
    const intradayMap = new Map<string, number>();
    for (const pos of positions) {
      intradayMap.set(pos.symbol, parseFloat(pos.change_today));
    }

    // Check VIXY for VIX proxy
    const vixyPosition = positions.find((p) => p.symbol === 'VIXY');
    const vixyPrice = vixyPosition ? parseFloat(vixyPosition.current_price) : 0;

    // 4. For each user, load their actual holdings and compute alerts
    for (const userId of userIds) {
      const notificationsToInsert: Array<{
        user_id: string;
        type: string;
        title: string;
        message: string;
        ticker: string | null;
      }> = [];

      // Load this user's holdings from DB for user-specific alerts
      const { data: userHoldings } = await supabase
        .from('holdings')
        .select('ticker, market_value')
        .eq('user_id', userId);

      const userTickers = new Set((userHoldings ?? []).map((h: { ticker: string }) => h.ticker));

      // Only alert on positions the user actually holds
      for (const [symbol, changePct] of intradayMap) {
        if (!userTickers.has(symbol)) continue;

        // Risk alert: day change < -5%
        if (changePct < -0.05) {
          const pct = fmtPct(changePct);
          notificationsToInsert.push({
            user_id: userId,
            type:    'risk',
            title:   `Risk Alert: ${symbol} dropped ${pct}%`,
            message: `Your ${symbol} position dropped ${pct}% today. Tavola AI is monitoring and will adjust if needed.`,
            ticker:  symbol,
          });
        }

        // Profit alert: day change > +8%
        if (changePct > 0.08) {
          const pct = fmtPct(changePct);
          notificationsToInsert.push({
            user_id: userId,
            type:    'profit',
            title:   `Profit Alert: ${symbol} up ${pct}%`,
            message: `Consider taking partial gains on ${symbol}, which is up ${pct}% today.`,
            ticker:  symbol,
          });
        }

        // Significant intraday move alert: ±5% (not already caught above)
        if (Math.abs(changePct) >= 0.05 && changePct > -0.05 && changePct <= 0.08) {
          const pct = fmtPct(changePct);
          const direction = changePct > 0 ? 'up' : 'down';
          notificationsToInsert.push({
            user_id: userId,
            type:    'move',
            title:   `Move Alert: ${symbol} ${direction} ${pct}% today`,
            message: `Your ${symbol} position has moved ${direction} ${pct}% intraday. Review your position.`,
            ticker:  symbol,
          });
        }
      }

      // VIX proxy alert (VIXY > 25) — only if user has any holdings
      if (vixyPrice > 25 && userTickers.size > 0) {
        notificationsToInsert.push({
          user_id: userId,
          type:    'market',
          title:   'Market Alert: Volatility Rising',
          message: 'Market volatility is elevated. Tavola AI is monitoring your portfolio and ready to act.',
          ticker:  null,
        });
      }

      // 5. Deduplicate and insert
      for (const notif of notificationsToInsert) {
        // Check if same user+ticker+type already exists today
        const { count } = await supabase
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', notif.user_id)
          .eq('type', notif.type)
          .eq('ticker', notif.ticker ?? '')
          .gte('created_at', `${todayStr}T00:00:00Z`);

        if ((count ?? 0) === 0) {
          await supabase.from('notifications').insert(notif);
          alertsGenerated++;
        }
      }
    }

    return NextResponse.json({ alerts_generated: alertsGenerated, users_processed: usersProcessed });
  } catch (err: unknown) {
    console.error('[alerts/monitor]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
