import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ExternalLink, KeyRound, Link2, RefreshCw, ShieldCheck, Unplug } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Textarea } from './ui';

/**
 * One place to link the Seller Central account.
 *
 * Two supported ways, both without any command line:
 *  1. open a browser, sign in manually, then save the session;
 *  2. paste cookies exported from a browser that is already signed in.
 */
export default function AmazonAccountCard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isOwner = user?.role === 'owner';

  const [session, setSession] = useState(null);
  const [browser, setBrowser] = useState(null);
  const [health, setHealth] = useState(null);
  const [demoMode, setDemoMode] = useState(false);
  const [chromeAvailable, setChromeAvailable] = useState(true);
  const [cookiesText, setCookiesText] = useState('');
  const [showCookies, setShowCookies] = useState(true);
  const [settingsForm, setSettingsForm] = useState({
    creatorConnectionsUrl: '',
    brandName: '',
    autoSync: false,
    syncIntervalMinutes: 5,
  });
  const [settingsBusy, setSettingsBusy] = useState(null);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const load = async () => {
    try {
      const [sessionResponse, browserResponse, settingsResponse, statusResponse] = await Promise.all([
        api.get('/amazon/session'),
        api.get('/amazon/session/browser'),
        api.get('/amazon/settings'),
        api.get('/amazon/status'),
      ]);
      setSession(sessionResponse.data.data);
      setBrowser(browserResponse.data.data);
      setHealth(statusResponse.data.data?.health ?? null);
      setDemoMode(Boolean(statusResponse.data.data?.isMock));
      setChromeAvailable(statusResponse.data.data?.browserAvailable !== false);
      setSettingsForm({
        creatorConnectionsUrl: settingsResponse.data.data.creatorConnectionsUrl ?? '',
        brandName: settingsResponse.data.data.brandName ?? '',
        autoSync: Boolean(settingsResponse.data.data.autoSync),
        syncIntervalMinutes: settingsResponse.data.data.syncIntervalMinutes ?? 5,
      });
    } catch (requestError) {
      // 401 = "please sign in again"; the auth layer redirects, so don't paint it
      // as an Amazon connection problem.
      if (requestError.status !== 401) setError(requestError.message);
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, []);

  const run = async (key, action, successMessage) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const result = await action();
      setNotice(typeof successMessage === 'function' ? successMessage(result) : successMessage);
      await load();
      return result;
    } catch (requestError) {
      setError(requestError.message);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const marketplace = session?.marketplace ?? 'US';

  const openBrowser = () =>
    run(
      'open',
      () => api.post('/amazon/session/browser/open', { marketplace }, { timeout: 90_000 }),
      'Browser opened. Sign in with the sub-user account, then press "Save session".',
    );

  const saveSession = () =>
    run(
      'save',
      () => api.post('/amazon/session/browser/save', { marketplace }, { timeout: 90_000 }),
      (response) => {
        const result = response.data.data;
        if (result.creatorConnections === 'ok') {
          return `Session saved — ${result.cookies} cookie(s). Creator Connections is reachable.`;
        }
        if (result.creatorConnections === 'not_found') {
          return `Session saved — ${result.cookies} cookie(s). Note: Creator Connections returned "Not Found" for this account, so check the brand access before syncing.`;
        }
        return `Session saved — ${result.cookies} cookie(s). Creator Connections could not be verified.`;
      },
    );

  const closeBrowser = () =>
    run('close', () => api.post('/amazon/session/browser/close', {}), 'Browser closed.');

  const importCookies = () =>
    run(
      'import',
      () => api.post('/amazon/session', { marketplace, payload: cookiesText.trim() }, { timeout: 180_000 }),
      (response) => {
        const result = response.data.data;
        const applied = result.appliedToBrowser ? ' Applied to the open browser window too.' : '';
        return `${result.cookies} cookie(s) imported for ${result.marketplace}.${applied}`;
      },
    );

  const testConnection = () =>
    run(
      'test',
      () => api.get('/amazon/status'),
      (response) => {
        const health = response.data.data.health;
        return health?.ok
          ? `Connected — Creator Connections is reachable (${health.latencyMs} ms).`
          : `Not connected: ${health?.detail ?? response.data.data.healthError ?? 'unknown error'}`;
      },
    );

  const clearSession = () =>
    run('clear', () => api.delete('/amazon/session', { data: { marketplace } }), 'Stored session removed.');

  const syncNow = async () => {
    setBusy('sync');
    setError(null);
    setNotice(null);
    try {
      // A sync reads three live threads and can take a couple of minutes; the
      // global 20s timeout made the UI report a failure after a successful sync.
      const response = await api.post('/amazon/sync', {}, { timeout: 300_000 });
      const result = response.data.data ?? {};
      setNotice(
        result.imported
          ? `Sync finished - ${result.imported} new message(s) from ${result.threads} conversation(s). Drafts are ready in Messages.`
          : 'Sync finished - no new messages. Already-imported conversations were not read again.',
      );
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(null);
    }
  };

  const saveSettings = async () => {
    setSettingsBusy('save');
    setError(null);
    setNotice(null);
    try {
      const response = await api.put('/amazon/settings', {
        creatorConnectionsUrl: settingsForm.creatorConnectionsUrl.trim(),
        brandName: settingsForm.brandName.trim(),
        autoSync: Boolean(settingsForm.autoSync),
        syncIntervalMinutes: Number(settingsForm.syncIntervalMinutes) || 5,
      });
      setNotice(
        response.data.data.autoSync
          ? `Settings saved. Automatic sync is on - every ${response.data.data.syncIntervalMinutes} minute(s).`
          : 'Settings saved. Automatic sync is off.',
      );
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSettingsBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Amazon account"
        subtitle="The seller / Ads account the platform works on. Separate from your dashboard login."
        action={<Link2 className="h-4 w-4 text-ink-soft" />}
      />

      <CardBody className="space-y-5 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          {session?.hasSession ? (
            <Badge tone="success" dot>
              Session saved · {session.cookies} cookie(s)
            </Badge>
          ) : (
            <Badge tone="warning" dot>
              No saved session
            </Badge>
          )}
          <Badge tone={health?.ok ? 'success' : 'warning'} dot>
            {health?.ok
              ? 'Browser ready'
              : /captcha/i.test(health?.detail ?? '')
                ? 'CAPTCHA needed'
                : 'Browser needs sign-in'}
          </Badge>
          <Badge tone="neutral">{marketplace}</Badge>
          {session?.expiresAt && (
            <span className="text-[11px] text-ink-soft">Cookies valid to {formatDateTime(session.expiresAt)}</span>
          )}
          {isOwner && (
            <Button size="sm" onClick={syncNow} loading={busy === 'sync'} className="ml-auto">
              <RefreshCw className="h-3.5 w-3.5" />
              Sync inbox now
            </Button>
          )}
        </div>

        {health && !health.ok && (
          <p className="text-[11px] leading-relaxed text-ink-muted">
            {health.detail}
            {session?.hasSession && !/captcha/i.test(health.detail ?? '') && (
              <>
                {' '}
                Your cookies are saved - press <b>Sync inbox now</b> and the bot applies them automatically.
              </>
            )}
          </p>
        )}

        {notice && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">{error}</div>
        )}

        {demoMode && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11px] leading-relaxed text-amber-800">
            This deployment is running in demo mode (<code>AMAZON_ADAPTER=mock</code>), so live sync is
            disabled here. Set <code>AMAZON_ADAPTER=browser</code> on a server that has Chrome installed to
            connect the real account. The linking options below still show how it works.
          </div>
        )}

        {!isOwner ? (
          <p className="text-[11px] text-ink-soft">Only the workspace owner can link or remove the Amazon account.</p>
        ) : (
          <>
            {/* Method 1 — browser sign-in */}
            <div className="rounded-xl border border-line p-4">
              <p className="text-xs font-semibold text-ink">Option 1 — sign in once in the browser (recommended)</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                {chromeAvailable
                  ? 'Press "Open browser", sign in once with the email / password / verification code, then press "Save session". The bot reuses this same Chrome window and profile, so it stays logged in like a normal browser. Keep the window open.'
                  : 'This server has no Chrome installed, so a browser window cannot be opened here. Run the platform on your own machine or VPS (where Chrome exists) for live sync.'}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {!browser?.running ? (
                  <Button
                    size="sm"
                    onClick={openBrowser}
                    loading={busy === 'open'}
                    disabled={!chromeAvailable}
                    title={chromeAvailable ? undefined : 'Chrome is not installed on this server'}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open browser
                  </Button>
                ) : (
                  <>
                    <Button size="sm" onClick={saveSession} loading={busy === 'save'}>
                      <KeyRound className="h-3.5 w-3.5" />
                      Save session
                    </Button>
                    <Button variant="secondary" size="sm" onClick={closeBrowser} loading={busy === 'close'}>
                      <Unplug className="h-3.5 w-3.5" />
                      Close browser
                    </Button>
                  </>
                )}
                <Button variant="secondary" size="sm" onClick={testConnection} loading={busy === 'test'}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Test connection
                </Button>
              </div>

              {browser?.running && (
                <p className="mt-2 text-[11px] text-ink-soft">
                  Browser is open. Sign in once, then press "Save session". Leave the window open - the
                  same window is reused for every sync.
                </p>
              )}
            </div>

            {/* Method 2 — cookies */}
            <div className="rounded-xl border border-line p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-ink">Option 2 — use cookies (optional / backup)</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                    Only if you cannot sign in above. Amazon often asks for a CAPTCHA when cookies are
                    imported into a new browser, so the sign-in in Option 1 is the reliable way.
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setShowCookies((value) => !value)}>
                  {showCookies ? 'Hide' : 'Show'}
                </Button>
              </div>

              {showCookies && (
                <div className="mt-3 space-y-3">
                  <Field label="Cookie JSON" hint="Cookie-Editor / EditThisCookie export, or a Playwright storageState file.">
                    <Textarea
                      value={cookiesText}
                      onChange={(event) => setCookiesText(event.target.value)}
                      rows={6}
                      spellCheck={false}
                      className="font-mono text-[11px]"
                      placeholder='[{"name":"session-id","value":"...","domain":".amazon.com","path":"/","secure":true}]'
                    />
                  </Field>
                  <Button
                    size="sm"
                    onClick={importCookies}
                    loading={busy === 'import'}
                    disabled={!cookiesText.trim()}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Import cookies
                  </Button>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-line p-4">
              <p className="text-xs font-semibold text-ink">Creator Connections page</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                Open Creator Connections in your own browser, copy the address bar URL and paste it here.
                Leave it empty to let the app find the page itself.
              </p>
              <div className="mt-3 space-y-3">
                <Field label="Creator Connections URL">
                  <Input
                    value={settingsForm.creatorConnectionsUrl}
                    onChange={(event) =>
                      setSettingsForm((form) => ({ ...form, creatorConnectionsUrl: event.target.value }))
                    }
                    placeholder="https://sellercentral.amazon.com/…"
                    spellCheck={false}
                  />
                </Field>
                <Field label="Brand name (optional)" hint="Used when the account has several brands.">
                  <Input
                    value={settingsForm.brandName}
                    onChange={(event) => setSettingsForm((form) => ({ ...form, brandName: event.target.value }))}
                    placeholder="GUSTO"
                  />
                </Field>

                <div className="rounded-lg border border-line bg-slate-50/60 p-3">
                  <label className="flex items-center gap-2 text-xs font-medium text-ink">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-brand-600"
                      checked={settingsForm.autoSync}
                      onChange={(event) =>
                        setSettingsForm((form) => ({ ...form, autoSync: event.target.checked }))
                      }
                    />
                    Sync automatically
                  </label>

                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-[11px] text-ink-muted">Every</span>
                    <Input
                      type="number"
                      min={1}
                      max={1440}
                      className="w-20"
                      value={settingsForm.syncIntervalMinutes}
                      onChange={(event) =>
                        setSettingsForm((form) => ({
                          ...form,
                          syncIntervalMinutes: event.target.value,
                        }))
                      }
                    />
                    <span className="text-[11px] text-ink-muted">minutes</span>
                  </div>

                  <p className="mt-2 text-[11px] leading-relaxed text-ink-soft">
                    First sync reads the newest 3 conversations. After that only new/unread messages
                    are opened - already-imported messages are not read again.
                  </p>
                </div>

                <Button size="sm" onClick={saveSettings} loading={settingsBusy === 'save'}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Save settings
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
              <p className="flex items-center gap-1.5 text-[11px] text-ink-soft">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Cookies are encrypted at rest and never shown again.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => navigate('/amazon')}>
                  Open connection page
                </Button>
                {session?.hasSession && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    onClick={clearSession}
                    loading={busy === 'clear'}
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    Remove session
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
