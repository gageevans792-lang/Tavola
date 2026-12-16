import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';

function adminClient() {
  return createSupabaseAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

// GET — return connection status (never return key values)
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data } = await adminClient()
    .from('user_alpaca_keys')
    .select('is_live, verified')
    .eq('user_id', user.id)
    .maybeSingle();

  return NextResponse.json({
    connected: !!data,
    is_live:   data?.is_live  ?? false,
    verified:  data?.verified ?? false,
  });
}

// POST — save and validate Alpaca keys
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({})) as {
    api_key?: string;
    secret_key?: string;
    base_url?: string;
  };

  const apiKey    = (body.api_key    ?? '').trim();
  const secretKey = (body.secret_key ?? '').trim();
  const baseUrl   = (body.base_url   ?? 'https://paper-api.alpaca.markets').trim();

  if (!apiKey || !secretKey) {
    return NextResponse.json({ error: 'api_key and secret_key are required' }, { status: 400 });
  }

  // Validate by calling Alpaca GET /v2/account
  let verified = false;
  let isLive   = false;
  try {
    const res = await fetch(`${baseUrl}/v2/account`, {
      headers: {
        'APCA-API-KEY-ID':     apiKey,
        'APCA-API-SECRET-KEY': secretKey,
      },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return NextResponse.json(
        { error: `Alpaca rejected the credentials: ${res.status} ${errText}`.slice(0, 200) },
        { status: 400 },
      );
    }
    verified = true;
    isLive   = !baseUrl.includes('paper');
  } catch (err) {
    return NextResponse.json(
      { error: `Could not reach Alpaca: ${err instanceof Error ? err.message : String(err)}`.slice(0, 200) },
      { status: 502 },
    );
  }

  const { error } = await adminClient()
    .from('user_alpaca_keys')
    .upsert(
      {
        user_id:    user.id,
        api_key:    apiKey,
        secret_key: secretKey,
        base_url:   baseUrl,
        is_live:    isLive,
        verified,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, connected: true, is_live: isLive, verified });
}

// DELETE — remove user's Alpaca keys
export async function DELETE() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { error } = await adminClient()
    .from('user_alpaca_keys')
    .delete()
    .eq('user_id', user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, connected: false });
}
