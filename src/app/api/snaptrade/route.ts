// Read-only Robinhood link via SnapTrade. No order or trading calls belong here.
import { NextRequest, NextResponse } from 'next/server';
import { Snaptrade, SnaptradeAuth } from 'snaptrade-typescript-sdk';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { encryptField, decryptField } from '@/lib/security/encryption';
import { isFounder } from '@/lib/founder';

function services() {
  return {
    snaptrade: new Snaptrade({
      auth: SnaptradeAuth.commercialApiKey({
        clientId: process.env.SNAPTRADE_CLIENT_ID!,
        consumerKey: process.env.SNAPTRADE_CONSUMER_KEY!,
      }),
    }),
    db: createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!),
  };
}

// Founder-only for now, so other signups can't use up connection slots.
async function currentUserId() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user && isFounder(user.id, user.email) ? user.id : null;
}

type Services = ReturnType<typeof services>;

async function storedSecret({ db }: Services, userId: string) {
  const { data, error } = await db.from('snaptrade_users')
    .select('secret_enc').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? decryptField(data.secret_enc) : null;
}

async function sync({ snaptrade, db }: Services, userId: string, userSecret: string) {
  const auth = { userId, userSecret };
  const accounts = (await snaptrade.accountInformation.listUserAccounts(auth)).data;
  const synced_at = new Date().toISOString();

  const rows = await Promise.all(accounts.map(async (a) => {
    const params = { ...auth, accountId: a.id };
    const [pos, bal] = await Promise.all([
      snaptrade.accountInformation.getAllAccountPositions(params),
      snaptrade.accountInformation.getUserAccountBalance(params),
    ]);
    const positions = pos.data.results.map((p) => {
      const units = Number(p.units ?? 0);
      const price = Number(p.price ?? 0);
      // Option prices and cost are per share; one contract is 100 shares.
      const size = p.instrument.kind === 'option' ? 100 : 1;
      return {
        symbol: p.instrument.symbol,
        units,
        price,
        value: units * price * size,
        gain: p.cost_basis == null ? null : (price - Number(p.cost_basis)) * units * size,
      };
    });
    const cash = bal.data.find((b) => b.currency?.code === 'USD')?.cash ?? 0;
    return { user_id: userId, account_id: a.id, name: a.name ?? a.institution_name, cash, positions, synced_at };
  }));

  // Write the new rows first, then drop accounts that are no longer linked.
  if (rows.length) {
    const { error } = await db.from('snaptrade_accounts').upsert(rows);
    if (error) throw new Error(error.message);
  }
  const { error } = await db.from('snaptrade_accounts')
    .delete().eq('user_id', userId).lt('synced_at', synced_at);
  if (error) throw new Error(error.message);
}

function fail(err: unknown) {
  // SDK errors can carry request details, so log only the message.
  console.error('[snaptrade]', err instanceof Error ? err.message : 'unknown error');
  return NextResponse.json({ error: 'Robinhood sync failed. Try reconnecting.' }, { status: 502 });
}

export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: 'Not available' }, { status: 404 });
  const { db } = services();
  const { data, error } = await db.from('snaptrade_accounts')
    .select('account_id, name, cash, positions, synced_at').eq('user_id', userId);
  if (error) return fail(new Error(error.message));
  return NextResponse.json({ accounts: data });
}

export async function POST(req: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: 'Not available' }, { status: 404 });
  const { action } = await req.json().catch(() => ({ action: null }));

  try {
    const s = services();
    let userSecret = await storedSecret(s, userId);

    if (action === 'connect') {
      if (!userSecret) {
        await encryptField('check'); // fail before registering if ENCRYPTION_KEY is bad
        const reg = (await s.snaptrade.authentication.registerSnapTradeUser({ userId })).data;
        userSecret = reg.userSecret!;
        const { error } = await s.db.from('snaptrade_users')
          .insert({ user_id: userId, secret_enc: await encryptField(userSecret) });
        if (error) {
          await s.snaptrade.authentication.deleteSnapTradeUser({ userId });
          throw new Error(error.message);
        }
      }
      const connections = (await s.snaptrade.connections.listBrokerageAuthorizations({ userId, userSecret })).data;
      const login = (await s.snaptrade.authentication.loginSnapTradeUser({
        userId,
        userSecret,
        broker: 'ROBINHOOD',
        connectionType: 'read',
        reconnect: connections.find((c) => c.disabled)?.id,
        immediateRedirect: true,
        customRedirect: `${req.nextUrl.origin}/holdings?robinhood=connected`,
      })).data as { redirectURI?: string };
      return NextResponse.json({ url: login.redirectURI });
    }

    if (action === 'sync' && userSecret) {
      await sync(s, userId, userSecret);
      return GET();
    }
    return NextResponse.json({ error: 'Nothing to sync. Connect Robinhood first.' }, { status: 400 });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: 'Not available' }, { status: 404 });
  try {
    const s = services();
    if (await storedSecret(s, userId)) {
      await s.snaptrade.authentication.deleteSnapTradeUser({ userId });
    }
    for (const table of ['snaptrade_accounts', 'snaptrade_users']) {
      const { error } = await s.db.from(table).delete().eq('user_id', userId);
      if (error) throw new Error(error.message);
    }
    return NextResponse.json({ accounts: [] });
  } catch (err) {
    return fail(err);
  }
}
