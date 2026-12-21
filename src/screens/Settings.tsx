import { useState } from 'react';
import { api, apiUrl, setApiUrl } from '../lib/api';
import { getProfile } from '../lib/identity';
import { go } from '../lib/router';
import { TopBar, useToast } from '../components/ui';

export function Settings() {
  const toast = useToast();
  const [url, setUrl] = useState(apiUrl());
  const [busy, setBusy] = useState(false);
  const built = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  async function test() {
    setBusy(true);
    setApiUrl(url);
    try {
      await api.get({ action: 'ping' });
      toast('Connected to the game server.', 'success');
    } catch (e: any) {
      toast(e.message ?? 'Could not connect.', 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="min-h-full">
      <TopBar title="Settings" onBack={() => go('')} />
      <div className="mx-auto grid max-w-xl gap-5 px-4 pb-16">
        <section className="surface p-5">
          <h2 className="font-display text-2xl font-semibold">Install on your phone</h2>
          <ul className="mt-2 space-y-2 text-base text-ivory/85">
            <li><b>iPhone (Safari):</b> tap the Share button, then <b>Add to Home Screen</b>.</li>
            <li><b>Android (Chrome):</b> tap the ⋮ menu, then <b>Install app</b> or <b>Add to Home screen</b>.</li>
          </ul>
        </section>
        <section className="surface p-5">
          <h2 className="font-display text-2xl font-semibold">Game server</h2>
          <p className="mt-1 text-sm text-mute">Normally set up for you. Only change this if you run your own Poker Joker server.</p>
          <input className="field mt-3 !text-sm" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className="btn btn-gold" disabled={busy} onClick={test}>Save &amp; test</button>
            <button className="btn btn-dark raised" onClick={() => { setApiUrl(''); setUrl(built); toast('Reset to the default server.'); }}>Use default</button>
          </div>
        </section>
        <section className="text-sm text-mute">Device ID: <span className="font-mono">{getProfile().profileId.slice(0, 8)}…</span></section>
      </div>
    </div>
  );
}
