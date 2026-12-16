import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const SYMBOL_RE       = /^[A-Z0-9]{1,10}$/;
const VALID_ACTIONS   = ['buy', 'sell', 'hold'] as const;
const VALID_DECISIONS = ['pending', 'accepted', 'rejected', 'watching'] as const;
const VALID_SOURCES   = ['analysis', 'autopilot', 'manual', 'ai'] as const;

// GET /api/recommendations?status=pending|accepted|rejected|all
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const status = req.nextUrl.searchParams.get('status') ?? 'pending';
  const limit  = Math.min(parseInt(req.nextUrl.searchParams.get('limit') ?? '50', 10) || 50, 500);

  let query = supabase
    .from('recommendations')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (status !== 'all') {
    query = query.eq('user_decision', status);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ recommendations: data ?? [] });
}

// POST /api/recommendations — create a recommendation (from UI-driven accept/reject flow)
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const rawTicker = typeof body.ticker === 'string' ? body.ticker.trim().toUpperCase() : '';
  if (!rawTicker || !SYMBOL_RE.test(rawTicker)) {
    return NextResponse.json({ error: 'ticker must be an alphanumeric string of 1–10 characters' }, { status: 400 });
  }

  if (!VALID_ACTIONS.includes(body.action as typeof VALID_ACTIONS[number])) {
    return NextResponse.json({ error: `action must be one of: ${VALID_ACTIONS.join(', ')}` }, { status: 400 });
  }
  const action = body.action as typeof VALID_ACTIONS[number];

  const rawQty = body.qty !== undefined ? Number(body.qty) : 0;
  if (!isFinite(rawQty) || rawQty < 0 || rawQty > 100_000) {
    return NextResponse.json({ error: 'qty must be a non-negative number no greater than 100,000' }, { status: 400 });
  }

  const rawConf = body.confidence !== undefined ? Number(body.confidence) : 0;
  if (!isFinite(rawConf) || rawConf < 0 || rawConf > 100) {
    return NextResponse.json({ error: 'confidence must be a number between 0 and 100' }, { status: 400 });
  }

  const reasoning    = typeof body.reasoning    === 'string' ? body.reasoning    : '';
  const source       = VALID_SOURCES.includes(body.source as typeof VALID_SOURCES[number])
    ? (body.source as string)
    : 'analysis';
  const user_decision = VALID_DECISIONS.includes(body.user_decision as typeof VALID_DECISIONS[number])
    ? (body.user_decision as string)
    : 'pending';

  const { data, error } = await supabase
    .from('recommendations')
    .insert({
      user_id:      user.id,
      ticker:       rawTicker,
      action,
      qty:          rawQty,
      reasoning,
      confidence:   rawConf,
      source,
      user_decision,
      decision_at:  user_decision !== 'pending' ? new Date().toISOString() : null,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ recommendation: data });
}
