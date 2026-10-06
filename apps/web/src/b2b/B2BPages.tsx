// Business document requests — the two screens.
//
//  /supply/:token  the supplier's page: no account, the link is the key. Upload a file against each item.
//  /b2b            the company's page (signed in): company, checklists, send a request, readiness dashboard.
//
// Wording stays factual. The screens show what was received and what needs a look; the company decides.

import { useEffect, useState, type CSSProperties } from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:3001';

/** Business accounts keep their own session, separate from personal sign-in. */
export const BUSINESS_SESSION_KEY = 'visaiq.business.session';

function token(): string | null {
  try {
    const raw = localStorage.getItem(BUSINESS_SESSION_KEY);
    return raw ? (JSON.parse(raw)?.token as string) ?? null : null;
  } catch { return null; }
}

function saveBusinessSession(session: unknown) {
  localStorage.setItem(BUSINESS_SESSION_KEY, JSON.stringify(session));
}

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const t = token();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(payload?.error?.message ?? `Request failed (${res.status})`), { code: payload?.error?.code, status: res.status });
  return payload as T;
}

const card: CSSProperties = { background: '#fff', border: '1px solid #E2E8F0', borderRadius: 14, padding: 20, display: 'grid', gap: 12, maxWidth: 760, margin: '0 auto 16px' };
const label: CSSProperties = { fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 };
const input: CSSProperties = { width: '100%', padding: '10px 12px', border: '1px solid #CBD5E1', borderRadius: 10, font: 'inherit', boxSizing: 'border-box' };
const button: CSSProperties = { padding: '10px 16px', borderRadius: 10, border: 'none', background: '#1A56DB', color: '#fff', fontWeight: 800, cursor: 'pointer' };
const muted: CSSProperties = { color: '#64748B', fontSize: 13, margin: 0 };
const statusColour = (s: string) => (s === 'received' ? '#15803D' : s === 'needs_review' ? '#B45309' : '#B91C1C');
const statusWord = (s: string) => (s === 'received' ? 'Received' : s === 'needs_review' ? 'Needs review' : 'Missing');

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

// ─── The supplier's page ─────────────────────────────────────────────────────

interface SupplyView {
  title: string;
  requestedBy: string;
  expiresAt: string;
  items: Array<{ id: string; title: string; description: string; required: boolean }>;
  readiness: { percent: number; items: Array<{ itemId: string; status: string; note?: string }> };
}

export function SupplyPage() {
  const { token: linkToken = '' } = useParams();
  const [view, setView] = useState<SupplyView | null>(null);
  const [error, setError] = useState('');
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [notice, setNotice] = useState<Record<string, string>>({});
  const [expiry, setExpiry] = useState<Record<string, string>>({});

  const load = () => api<SupplyView>(`/b2b/supply/${encodeURIComponent(linkToken)}`)
    .then(setView)
    .catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, [linkToken]); // eslint-disable-line react-hooks/exhaustive-deps

  async function upload(itemId: string, file: File) {
    setBusyItem(itemId);
    setNotice((n) => ({ ...n, [itemId]: '' }));
    try {
      const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
      const imageBase64 = await fileToBase64(file);
      const result = await api<{ stored: boolean }>(`/b2b/supply/${encodeURIComponent(linkToken)}/documents`, {
        body: { itemId, fileName: file.name, mimeType, imageBase64, expiresOn: expiry[itemId] || undefined },
      });
      setNotice((n) => ({ ...n, [itemId]: result.stored ? 'Received and kept securely.' : 'Received and checked.' }));
      await load();
    } catch (e) {
      setNotice((n) => ({ ...n, [itemId]: (e as Error).message }));
    } finally {
      setBusyItem(null);
    }
  }

  if (error) return <main style={{ padding: 32, fontFamily: 'Inter, system-ui, sans-serif' }}><div style={card}><h1 style={{ fontSize: 20, margin: 0 }}>This link is not available</h1><p style={muted}>{error}</p></div></main>;
  if (!view) return <main style={{ padding: 32 }}><p style={muted}>Loading…</p></main>;

  const statusOf = (id: string) => view.readiness.items.find((x) => x.itemId === id);
  return (
    <main style={{ padding: '32px 16px', fontFamily: 'Inter, system-ui, sans-serif', background: '#F8FAFC', minHeight: '100vh' }}>
      <section style={card}>
        <p style={{ ...muted, fontWeight: 700 }}>Document request from {view.requestedBy}</p>
        <h1 style={{ fontSize: 22, margin: 0, color: '#0B1F4B' }}>{view.title}</h1>
        <p style={muted}>Upload each document below. Link valid until {new Date(view.expiresAt).toLocaleDateString()}.</p>
        <div>
          <div style={{ height: 8, background: '#E2E8F0', borderRadius: 4, overflow: 'hidden' }}>
            <div style={{ width: `${view.readiness.percent}%`, height: '100%', background: '#1A56DB' }} />
          </div>
          <p style={{ ...muted, marginTop: 6 }}>{view.readiness.percent}% of required documents received</p>
        </div>
      </section>
      {view.items.map((item) => {
        const st = statusOf(item.id);
        return (
          <section key={item.id} style={card} aria-label={item.title}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
              <strong style={{ color: '#0F172A' }}>{item.title}{item.required ? '' : ' (optional)'}</strong>
              <span style={{ fontWeight: 800, fontSize: 13, color: statusColour(st?.status ?? 'missing') }}>{statusWord(st?.status ?? 'missing')}</span>
            </div>
            {item.description && <p style={muted}>{item.description}</p>}
            {st?.note && <p style={{ ...muted, color: '#B45309' }}>{st.note}</p>}
            <div style={{ display: 'grid', gap: 8, gridTemplateColumns: '1fr', maxWidth: 360 }}>
              <label style={label}>Expiry date on this document (if it has one)</label>
              <input type="date" style={input} value={expiry[item.id] ?? ''} onChange={(e) => setExpiry((x) => ({ ...x, [item.id]: e.target.value }))} />
              <label style={label}>File (PDF, JPG, PNG or HEIC, up to 10 MB)</label>
              <input type="file" accept="application/pdf,image/jpeg,image/png,image/heic" disabled={busyItem === item.id}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(item.id, f); e.target.value = ''; }}
                aria-label={`Upload ${item.title}`} />
            </div>
            {busyItem === item.id && <p style={muted}>Uploading…</p>}
            {notice[item.id] && <p style={muted}>{notice[item.id]}</p>}
          </section>
        );
      })}
      <p style={{ ...muted, textAlign: 'center', maxWidth: 760, margin: '0 auto' }}>
        Visa With Ease checks that each file is present, readable and in date. {view.requestedBy} decides whether to accept it.
      </p>
    </main>
  );
}

// ─── The company's page ──────────────────────────────────────────────────────

interface Organisation { id: string; name: string }
interface Template { id: string; name: string; items: Array<{ id: string; title: string; required: boolean }> }
interface RequestRow { id: string; title: string; supplierName: string; expiresAt: string; revoked: boolean; percent: number; status: string }
interface RequestDetail {
  request: { id: string; title: string; supplierName: string; supplierEmail: string; expiresAt: string; revoked: boolean };
  readiness: { percent: number; complete: boolean; received: number; needsReview: number; missing: number; items: Array<{ itemId: string; title: string; required: boolean; status: string; note?: string }> };
  status: string;
  documents: Array<{ id: string; itemId: string; fileName: string; expiresOn?: string; uploadedAt: string }>;
}

export function B2BDashboardPage() {
  const signedIn = !!token();
  const [org, setOrg] = useState<Organisation | null | undefined>(undefined);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [sentLink, setSentLink] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [tplName, setTplName] = useState('');
  const [tplItems, setTplItems] = useState('');
  const [supplier, setSupplier] = useState({ name: '', email: '', templateId: '' });

  async function refresh() {
    try {
      const o = await api<{ organisation: Organisation | null }>('/b2b/organisation');
      setOrg(o.organisation);
      if (o.organisation) {
        setTemplates((await api<{ templates: Template[] }>('/b2b/templates')).templates);
        setRequests((await api<{ requests: RequestRow[] }>('/b2b/requests')).requests);
      }
    } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { if (signedIn) void refresh(); }, [signedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!signedIn) return <Navigate to="/business/sign-in" replace />;

  async function createCompany() {
    setError('');
    try { await api('/b2b/organisation', { body: { name: companyName } }); await refresh(); } catch (e) { setError((e as Error).message); }
  }

  async function createTemplate() {
    setError('');
    const items = tplItems.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
      const optional = /\(optional\)\s*$/i.test(line);
      return { title: line.replace(/\(optional\)\s*$/i, '').trim(), required: !optional };
    });
    try { await api('/b2b/templates', { body: { name: tplName, items } }); setTplName(''); setTplItems(''); await refresh(); } catch (e) { setError((e as Error).message); }
  }

  async function sendRequest() {
    setError('');
    try {
      const sent = await api<{ requestId: string; link: string }>('/b2b/requests', { body: { templateId: supplier.templateId, supplierName: supplier.name, supplierEmail: supplier.email } });
      setSentLink(`${window.location.origin}${sent.link}`);
      setSupplier({ name: '', email: '', templateId: '' });
      await refresh();
    } catch (e) { setError((e as Error).message); }
  }

  async function open(id: string) {
    setError('');
    try { setDetail(await api<RequestDetail>(`/b2b/requests/${id}`)); } catch (e) { setError((e as Error).message); }
  }

  async function revoke(id: string) {
    await api(`/b2b/requests/${id}/revoke`, { body: {} });
    await open(id);
    await refresh();
  }

  if (org === undefined) return <main style={{ padding: 32 }}><p style={muted}>Loading…</p></main>;

  return (
    <BusinessFrame>
      {error && <div style={{ ...card, borderColor: '#FECACA', color: '#991B1B' }} role="alert">{error}</div>}
      {!org && (
        <section style={card}>
          <h1 style={{ fontSize: 20, margin: 0 }}>Set up your company</h1>
          <label style={label} htmlFor="company">Company name</label>
          <input id="company" style={input} value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
          <button style={button} disabled={!companyName.trim()} onClick={createCompany}>Create company</button>
        </section>
      )}
      {org && (
        <>
          <section style={card}>
            <h1 style={{ fontSize: 20, margin: 0 }}>{org.name}</h1>
            <h2 style={{ fontSize: 15, margin: '8px 0 0' }}>Checklists</h2>
            <label style={label} htmlFor="tpl">Checklist name</label>
            <input id="tpl" style={input} value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="New supplier onboarding" />
            <label style={label} htmlFor="items">One document per line (add “(optional)” to make one optional)</label>
            <textarea id="items" style={{ ...input, minHeight: 110 }} value={tplItems} onChange={(e) => setTplItems(e.target.value)} placeholder={'Trade licence\nInsurance certificate\nBank details (optional)'} />
            <button style={button} disabled={!tplName.trim() || !tplItems.trim()} onClick={createTemplate}>Save checklist</button>
            {templates.map((t) => <p key={t.id} style={muted}>• {t.name} — {t.items.length} items</p>)}
          </section>

          <section style={card}>
            <h2 style={{ fontSize: 15, margin: 0 }}>Send a request</h2>
            <label style={label} htmlFor="sup-name">Supplier name</label>
            <input id="sup-name" style={input} value={supplier.name} onChange={(e) => setSupplier({ ...supplier, name: e.target.value })} />
            <label style={label} htmlFor="sup-email">Supplier email</label>
            <input id="sup-email" style={input} value={supplier.email} onChange={(e) => setSupplier({ ...supplier, email: e.target.value })} />
            <label style={label} htmlFor="sup-tpl">Checklist</label>
            <select id="sup-tpl" style={input} value={supplier.templateId} onChange={(e) => setSupplier({ ...supplier, templateId: e.target.value })}>
              <option value="">Choose a checklist</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <button style={button} disabled={!supplier.name || !supplier.email || !supplier.templateId} onClick={sendRequest}>Create link</button>
            {sentLink && <p style={{ ...muted, wordBreak: 'break-all' }}>Send this link to the supplier (shown once): <strong>{sentLink}</strong></p>}
          </section>

          <section style={card}>
            <h2 style={{ fontSize: 15, margin: 0 }}>Requests</h2>
            {requests.length === 0 && <p style={muted}>No requests yet.</p>}
            {requests.map((r) => (
              <button key={r.id} onClick={() => open(r.id)} style={{ ...input, textAlign: 'left', cursor: 'pointer', background: '#fff' }}>
                <strong>{r.supplierName}</strong> · {r.title} — {r.percent}% · {r.status}{r.revoked ? ' · cancelled' : ''}
              </button>
            ))}
          </section>

          {detail && (
            <section style={card} aria-label="Readiness">
              <h2 style={{ fontSize: 15, margin: 0 }}>{detail.request.supplierName}: {detail.readiness.percent}% complete</h2>
              <p style={muted}>{detail.status} · {detail.readiness.received} received · {detail.readiness.needsReview} need review · {detail.readiness.missing} missing</p>
              {detail.readiness.items.map((i) => (
                <div key={i.itemId} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span>{i.title}{i.required ? '' : ' (optional)'}{i.note ? ` — ${i.note}` : ''}</span>
                  <strong style={{ color: statusColour(i.status) }}>{statusWord(i.status)}</strong>
                </div>
              ))}
              <p style={muted}>The decision to accept or reject this supplier is yours. Visa With Ease does not approve or certify suppliers.</p>
              {!detail.request.revoked && <button style={{ ...button, background: '#B91C1C' }} onClick={() => revoke(detail.request.id)}>Cancel this link</button>}
            </section>
          )}
        </>
      )}
    </BusinessFrame>
  );
}

// ─── Business sign-in and registration (their own door) ──────────────────────

function BusinessFrame({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <main style={{ fontFamily: 'Inter, system-ui, sans-serif', background: '#F8FAFC', minHeight: '100vh', padding: '0 0 32px' }}>
      <header style={{ background: '#0B1F4B', color: '#fff', padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong>Visa With Ease for Business</strong>
        {token() && (
          <button style={{ ...button, background: 'transparent', border: '1px solid rgba(255,255,255,0.4)' }}
            onClick={() => { localStorage.removeItem(BUSINESS_SESSION_KEY); navigate('/business/sign-in'); }}>Sign out</button>
        )}
      </header>
      <div style={{ padding: '24px 16px' }}>{children}</div>
    </main>
  );
}

export function BusinessSignInPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (token()) return <Navigate to="/business" replace />;
  async function submit() {
    setBusy(true); setError('');
    try {
      const session = await api<{ token: string }>('/business/session', { body: { email, password } });
      saveBusinessSession(session);
      navigate('/business');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <BusinessFrame>
      <section style={card}>
        <h1 style={{ fontSize: 20, margin: 0, color: '#0B1F4B' }}>Business sign in</h1>
        <p style={muted}>For companies that request documents from suppliers. Personal visa accounts sign in on the main app.</p>
        <label style={label} htmlFor="biz-email">Work email</label>
        <input id="biz-email" style={input} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
        <label style={label} htmlFor="biz-pass">Password</label>
        <input id="biz-pass" type="password" style={input} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        {error && <p role="alert" style={{ ...muted, color: '#B91C1C' }}>{error}</p>}
        <button style={button} disabled={busy || !email || !password} onClick={submit}>Sign in</button>
        <p style={muted}>New company? <a href="/business/register" style={{ color: '#1A56DB' }}>Create a business account</a></p>
      </section>
    </BusinessFrame>
  );
}

export function BusinessRegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', companyName: '', email: '', password: '', dateOfBirth: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (token()) return <Navigate to="/business" replace />;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  async function submit() {
    setBusy(true); setError('');
    try {
      const session = await api<{ token: string }>('/business/register', { body: form });
      saveBusinessSession(session);
      navigate('/business');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <BusinessFrame>
      <section style={card}>
        <h1 style={{ fontSize: 20, margin: 0, color: '#0B1F4B' }}>Create a business account</h1>
        <p style={muted}>For adults who manage documents for a company. The account is separate from personal visa accounts.</p>
        <label style={label} htmlFor="r-name">Your name</label>
        <input id="r-name" style={input} value={form.name} onChange={set('name')} />
        <label style={label} htmlFor="r-company">Company name</label>
        <input id="r-company" style={input} value={form.companyName} onChange={set('companyName')} />
        <label style={label} htmlFor="r-email">Work email</label>
        <input id="r-email" style={input} value={form.email} onChange={set('email')} autoComplete="username" />
        <label style={label} htmlFor="r-pass">Password (8 or more characters)</label>
        <input id="r-pass" type="password" style={input} value={form.password} onChange={set('password')} autoComplete="new-password" />
        <label style={label} htmlFor="r-dob">Date of birth (YYYY-MM-DD)</label>
        <input id="r-dob" style={input} value={form.dateOfBirth} onChange={set('dateOfBirth')} placeholder="1985-03-20" />
        {error && <p role="alert" style={{ ...muted, color: '#B91C1C' }}>{error}</p>}
        <button style={button} disabled={busy || !form.name || !form.companyName || !form.email || !form.password || !form.dateOfBirth} onClick={submit}>Create account</button>
        <p style={muted}>Already registered? <a href="/business/sign-in" style={{ color: '#1A56DB' }}>Sign in</a></p>
      </section>
    </BusinessFrame>
  );
}

/** The business product's own router: the business surface and supplier links only. Used when VITE_PRODUCT=business. */
export function BusinessProductRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/business" replace />} />
      <Route path="/business" element={<B2BDashboardPage />} />
      <Route path="/business/sign-in" element={<BusinessSignInPage />} />
      <Route path="/business/register" element={<BusinessRegisterPage />} />
      <Route path="/supply/:token" element={<SupplyPage />} />
      <Route path="*" element={<Navigate to="/business" replace />} />
    </Routes>
  );
}
