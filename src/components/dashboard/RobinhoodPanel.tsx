'use client';

import { useCallback, useEffect, useState } from 'react';

interface Position { symbol: string; units: number; price: number; value: number; gain: number | null }
interface Account { account_id: string; name: string; cash: number; positions: Position[]; synced_at: string }

const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const btn = 'text-[11px] tracking-[0.1em] uppercase text-[#4A5568] hover:text-[#0A1628] disabled:opacity-40';

export function RobinhoodPanel() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(async (method: string, action?: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/snaptrade', {
        method,
        body: action ? JSON.stringify({ action }) : undefined,
      });
      if (res.status === 404) return; // not enabled for this user
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.url) window.location.assign(data.url);
      else setAccounts(data.accounts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
      setAccounts((a) => a ?? []);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const returned = new URLSearchParams(window.location.search).get('robinhood') === 'connected';
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void call(returned ? 'POST' : 'GET', returned ? 'sync' : undefined);
  }, [call]);

  if (!accounts) return null;
  const linked = accounts.length > 0;

  return (
    <section className="bg-white border border-[#E2E8F0]">
      <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-lg font-light text-[#0A1628]">Robinhood (read-only)</h2>
        <div className="flex gap-4">
          <button className={btn} disabled={busy} onClick={() => call('POST', 'connect')}>
            {linked ? 'Reconnect' : 'Connect Robinhood'}
          </button>
          <button className={btn} disabled={busy} onClick={() => call('POST', 'sync')}>Refresh</button>
          <button className={btn} disabled={busy} onClick={() => call('DELETE')}>Disconnect</button>
        </div>
      </div>
      {error && <p className="px-6 py-2 text-xs text-[#991b1b] bg-red-50">{error}</p>}
      {accounts.map((a) => (
        <div key={a.account_id} className="px-6 py-4 overflow-x-auto">
          <p className="text-xs text-[#4A5568] mb-2">
            {a.name} · Cash {usd(Number(a.cash))} · Synced {new Date(a.synced_at).toLocaleString()}
          </p>
          <table className="w-full text-sm text-[#0A1628]">
            <thead>
              <tr className="text-left text-[11px] uppercase text-[#4A5568]">
                <th>Symbol</th><th>Qty</th><th>Price</th><th>Value</th><th>Gain/loss</th>
              </tr>
            </thead>
            <tbody>
              {a.positions.map((p) => (
                <tr key={p.symbol} className="border-t border-[#E2E8F0]">
                  <td className="py-2">{p.symbol}</td>
                  <td>{p.units}</td>
                  <td>{usd(p.price)}</td>
                  <td>{usd(p.value)}</td>
                  <td>{p.gain == null ? '—' : usd(p.gain)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}
