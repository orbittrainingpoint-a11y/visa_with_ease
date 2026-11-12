// Business document requests — the two screens.
//
//  /supply/:token  the supplier's page: no account, the link is the key. Upload a file against each item.
//  /b2b            the company's page (signed in): company, checklists, send a request, readiness dashboard.
//
// Wording stays factual. The screens show what was received and what needs a look; the company decides.
// Visual language matches the rest of Visa With Ease: the same auth-page split layout for sign-in/register,
// the same topbar + .page/.page-title/.settings-card components for the signed-in area, and the same
// dot-and-pill status badge used throughout the consumer app for readiness states.

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, Building2, CheckCircle2, Clock, FileText, ScanSearch, Ship, Upload } from 'lucide-react';
import type { AuditResult } from '@visaiq/contracts';
import { parseChecklistLines } from './checklistText';
import { STARTER_TEMPLATES, starterTemplateText } from './starterTemplates';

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

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

const muted: CSSProperties = { color: '#64748b', fontSize: 14, margin: 0, lineHeight: 1.55 };
const centerPage: CSSProperties = { minHeight: '100vh', display: 'grid', alignContent: 'center', justifyContent: 'center', padding: 24, background: '#f8fafc' };

// ─── The same dot-and-pill status badge used across the consumer app ─────────

function Pill({ bg, text, dot, children }: { bg: string; text: string; dot: string; children: ReactNode }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 20, background: bg, fontSize: 12, fontWeight: 700, color: text, whiteSpace: 'nowrap' }}>
      <span style={{ width: 6, height: 6, borderRadius: 3, background: dot, flexShrink: 0 }} />
      {children}
    </span>
  );
}

const ITEM_STATUS_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  received:     { bg: '#D1FAE5', text: '#065F46', dot: '#10B981' },
  needs_review: { bg: '#FEF3C7', text: '#92400E', dot: '#F59E0B' },
  missing:      { bg: '#FEF2F2', text: '#991B1B', dot: '#DC2626' },
};
const itemStatusWord = (s: string) => (s === 'received' ? 'Received' : s === 'needs_review' ? 'Needs review' : 'Missing');
function ItemStatusPill({ status }: { status: string }) {
  const c = ITEM_STATUS_COLORS[status] ?? ITEM_STATUS_COLORS.missing;
  return <Pill bg={c.bg} text={c.text} dot={c.dot}>{itemStatusWord(status)}</Pill>;
}

const OVERALL_STATUS_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  'Complete':      { bg: '#D1FAE5', text: '#065F46', dot: '#10B981' },
  'Needs review':  { bg: '#FEF3C7', text: '#92400E', dot: '#F59E0B' },
  'Missing items': { bg: '#FEF2F2', text: '#991B1B', dot: '#DC2626' },
};
function OverallStatusPill({ label }: { label: string }) {
  const c = OVERALL_STATUS_COLORS[label] ?? OVERALL_STATUS_COLORS['Missing items'];
  return <Pill bg={c.bg} text={c.text} dot={c.dot}>{label}</Pill>;
}

/** Same .metric tile the consumer dashboard's hero row uses — icon, label, number. */
function Metric({ icon: Icon, label, value, tone }: { icon: typeof Upload; label: string; value: string; tone?: 'warn' }) {
  return (
    <article className={`metric ${tone ?? ''}`}>
      <Icon size={19} />
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

// ─── The automated document check, shown wherever a document's analysis is available ─────

/**
 * What the AI actually looked at and found, for one uploaded document. The same dot-and-row
 * language the consumer app uses for its own document audit (.finding-row/.finding-dot) —
 * this is the same idea applied to trade documents, not a different design.
 */
function AnalysisPanel({ analysis, decidesWho }: { analysis: AuditResult; decidesWho: string }) {
  return (
    <div style={{ marginTop: 10, borderTop: '1px solid #f1f5f9', paddingTop: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <ScanSearch size={15} color="#1a56db" />
        <strong style={{ fontSize: 13, color: '#334155' }}>Automated check</strong>
        <span style={{ marginLeft: 'auto', fontWeight: 800, fontSize: 13, color: '#0f172a' }}>{analysis.score}/100</span>
      </div>
      {analysis.findings.length === 0 && <p style={{ ...muted, fontSize: 13 }}>No issues found.</p>}
      {analysis.findings.map((f) => (
        <div className="finding-row" key={f.id}>
          <span className={`finding-dot ${f.severity}`} />
          <div>
            <strong>{f.title}</strong>
            <span>{f.description}</span>
          </div>
        </div>
      ))}
      <p style={{ color: '#94a3b8', fontSize: 11, marginTop: 8 }}>
        An automated completeness check, not a customs or regulatory ruling — {decidesWho} decides whether to accept this document.
      </p>
    </div>
  );
}

// ─── The brand lockup, shared by every business-product screen ───────────────

function BrandMark({ to }: { to?: string }) {
  const mark = (
    <>
      <img src="/logo-icon.png" alt="" />
      <span className="brand-word"><b>Visa</b> With <b className="brand-ease">Ease</b></span>
    </>
  );
  return to ? <Link className="brand" to={to}>{mark}</Link> : <span className="brand">{mark}</span>;
}

// ─── The supplier's page ─────────────────────────────────────────────────────

interface SupplyView {
  title: string;
  requestedBy: string;
  expiresAt: string;
  items: Array<{ id: string; title: string; description: string; required: boolean }>;
  readiness: { percent: number; items: Array<{ itemId: string; status: string; note?: string; analysis?: AuditResult }> };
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

  if (error) {
    return (
      <main style={centerPage}>
        <section className="settings-card" style={{ maxWidth: 420, textAlign: 'center' }}>
          <h1 style={{ fontSize: 20, margin: '0 0 8px', fontFamily: "'Plus Jakarta Sans', Inter, sans-serif", color: '#0f172a' }}>This link is not available</h1>
          <p style={muted}>{error}</p>
        </section>
      </main>
    );
  }
  if (!view) return <main style={centerPage}><p style={muted}>Loading…</p></main>;

  const statusOf = (id: string) => view.readiness.items.find((x) => x.itemId === id);
  return (
    <main style={{ background: '#f8fafc', minHeight: '100vh' }}>
      <header style={{ padding: '24px 16px 4px', display: 'flex', justifyContent: 'center' }}>
        <BrandMark />
      </header>
      <div style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px 48px', display: 'grid', gap: 16 }}>
        <section className="settings-card">
          <p style={{ color: '#64748b', fontWeight: 700, margin: 0, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Document request from {view.requestedBy}</p>
          <h1 style={{ fontSize: 22, margin: '6px 0 4px', fontFamily: "'Plus Jakarta Sans', Inter, sans-serif", color: '#0b1f4b' }}>{view.title}</h1>
          <p style={muted}>Upload each document below. Link valid until {new Date(view.expiresAt).toLocaleDateString()}.</p>
          <div className="b2b-progress" style={{ marginTop: 6 }}><span style={{ width: `${view.readiness.percent}%` }} /></div>
          <p style={{ ...muted, fontSize: 13 }}>{view.readiness.percent}% of required documents received</p>
        </section>

        {view.items.map((item) => {
          const st = statusOf(item.id);
          return (
            <section key={item.id} className="settings-card" aria-label={item.title}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
                <strong style={{ color: '#0f172a' }}>{item.title}{item.required ? '' : ' (optional)'}</strong>
                <ItemStatusPill status={st?.status ?? 'missing'} />
              </div>
              {item.description && <p style={muted}>{item.description}</p>}
              {st?.note && <p style={{ ...muted, color: '#92400e', fontWeight: 700 }}>{st.note}</p>}
              <div style={{ display: 'grid', gap: 10, maxWidth: 360 }}>
                <div className="b2b-field">
                  <label htmlFor={`exp-${item.id}`}>Expiry date on this document (if it has one)</label>
                  <input id={`exp-${item.id}`} type="date" value={expiry[item.id] ?? ''} onChange={(e) => setExpiry((x) => ({ ...x, [item.id]: e.target.value }))} />
                </div>
                <div className="b2b-field">
                  <label htmlFor={`file-${item.id}`}>File (PDF, JPG, PNG or HEIC, up to 10 MB)</label>
                  <input id={`file-${item.id}`} type="file" accept="application/pdf,image/jpeg,image/png,image/heic" disabled={busyItem === item.id}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(item.id, f); e.target.value = ''; }}
                    aria-label={`Upload ${item.title}`} />
                </div>
              </div>
              {busyItem === item.id && <p style={muted}>Uploading and checking…</p>}
              {notice[item.id] && <p style={muted}>{notice[item.id]}</p>}
              {st?.analysis && <AnalysisPanel analysis={st.analysis} decidesWho={view.requestedBy} />}
            </section>
          );
        })}
        <p style={{ ...muted, textAlign: 'center', padding: '8px 0 16px' }}>
          Visa With Ease checks that each file is present, readable and in date. {view.requestedBy} decides whether to accept it.
        </p>
      </div>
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
  documents: Array<{ id: string; itemId: string; fileName: string; expiresOn?: string; uploadedAt: string; analysis?: AuditResult }>;
}

export function B2BDashboardPage() {
  const signedIn = !!token();
  const [org, setOrg] = useState<Organisation | null | undefined>(undefined);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [sentLink, setSentLink] = useState<{ url: string; emailed: boolean; supplierEmail: string } | null>(null);
  const [error, setError] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [tplName, setTplName] = useState('');
  const [tplItems, setTplItems] = useState('');
  const [starterSummary, setStarterSummary] = useState('');
  const [supplier, setSupplier] = useState({ name: '', email: '', templateId: '' });

  async function refresh() {
    try {
      const o = await api<{ organisation: Organisation | null }>('/b2b/organisation');
      setOrg(o.organisation);
      if (o.organisation) {
        // Independent of each other — fire together instead of waiting on one before
        // starting the next, which was costing a full extra round trip on every refresh.
        const [tpl, req] = await Promise.all([
          api<{ templates: Template[] }>('/b2b/templates'),
          api<{ requests: RequestRow[] }>('/b2b/requests'),
        ]);
        setTemplates(tpl.templates);
        setRequests(req.requests);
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
    const items = parseChecklistLines(tplItems);
    try { await api('/b2b/templates', { body: { name: tplName, items } }); setTplName(''); setTplItems(''); setStarterSummary(''); await refresh(); } catch (e) { setError((e as Error).message); }
  }

  function useStarter(id: string) {
    const starter = STARTER_TEMPLATES.find((s) => s.id === id);
    if (!starter) return;
    setTplName(starter.name);
    setTplItems(starterTemplateText(starter));
    setStarterSummary(starter.summary);
  }

  async function sendRequest() {
    setError('');
    try {
      const sent = await api<{ requestId: string; link: string; emailed: boolean }>('/b2b/requests', { body: { templateId: supplier.templateId, supplierName: supplier.name, supplierEmail: supplier.email } });
      setSentLink({ url: `${window.location.origin}${sent.link}`, emailed: sent.emailed, supplierEmail: supplier.email });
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

  if (org === undefined) return <main style={centerPage}><p style={muted}>Loading…</p></main>;

  const activeRequests = requests.filter((r) => !r.revoked);
  const counts = {
    complete: activeRequests.filter((r) => r.status === 'Complete').length,
    needsReview: activeRequests.filter((r) => r.status === 'Needs review').length,
    missing: activeRequests.filter((r) => r.status === 'Missing items').length,
  };
  const avgPercent = activeRequests.length === 0 ? 0 : Math.round(activeRequests.reduce((sum, r) => sum + r.percent, 0) / activeRequests.length);
  const attentionNeeded = counts.needsReview + counts.missing;
  const headline = activeRequests.length === 0
    ? 'Send your first request'
    : attentionNeeded === 0
      ? 'Every active request is complete'
      : `${attentionNeeded} request${attentionNeeded === 1 ? '' : 's'} need${attentionNeeded === 1 ? 's' : ''} attention`;

  return (
    <BusinessFrame>
      <section className="page">
        <div className="page-title">
          <div>
            <p>Business</p>
            <h1>{org ? org.name : 'Set up your company'}</h1>
          </div>
        </div>

        {error && <div className="form-error" role="alert" style={{ maxWidth: 760, marginBottom: 16 }}>{error}</div>}

        {!org && (
          <section className="settings-card" style={{ maxWidth: 480 }}>
            <div className="b2b-field">
              <label htmlFor="company">Company name</label>
              <input id="company" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
            </div>
            <button className="primary-button" disabled={!companyName.trim()} onClick={createCompany}>Create company</button>
          </section>
        )}

        {org && (
          <>
            <div className="hero-grid">
              <article className="readiness-hero" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20 }}>
                <div style={{ position: 'relative', minWidth: 220 }}>
                  <span className="eyebrow" style={{ color: '#93c5fd' }}>Business · {org.name}</span>
                  <h2 style={{ color: '#fff', fontSize: 28, margin: '8px 0 4px' }}>{headline}</h2>
                  <p style={{ color: 'rgba(255,255,255,0.75)', margin: 0, fontSize: 14 }}>
                    {activeRequests.length} active supplier {activeRequests.length === 1 ? 'request' : 'requests'}
                  </p>
                </div>
                <div style={{ position: 'relative', textAlign: 'right' }}>
                  <strong style={{ fontSize: 44, color: '#fff', display: 'block', lineHeight: 1 }}>{avgPercent}%</strong>
                  <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: 700 }}>average readiness</span>
                </div>
              </article>
              <div className="metric-stack">
                <Metric icon={CheckCircle2} label="Complete" value={String(counts.complete)} />
                <Metric icon={AlertTriangle} label="Needs review" value={String(counts.needsReview)} tone={counts.needsReview > 0 ? 'warn' : undefined} />
                <Metric icon={FileText} label="Missing items" value={String(counts.missing)} />
                <Metric icon={Clock} label="Checklists saved" value={String(templates.length)} />
              </div>
            </div>

            <div className="section-grid">
              <div style={{ display: 'grid', gap: 20, alignContent: 'start' }}>
                <section className="settings-card">
                  <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, margin: '0 0 2px' }}><FileText size={18} color="#1a56db" /> Checklists</h2>

                  <div className="b2b-field">
                    <label>Start from a template</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {STARTER_TEMPLATES.map((s) => (
                        <button key={s.id} type="button" className="secondary-button" onClick={() => useStarter(s.id)} title={s.summary}>
                          <Ship size={15} /> {s.name}
                        </button>
                      ))}
                    </div>
                    {starterSummary && <p style={{ ...muted, fontSize: 12 }}>{starterSummary}</p>}
                  </div>

                  <div className="b2b-field">
                    <label htmlFor="tpl">Checklist name</label>
                    <input id="tpl" value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="New supplier onboarding" />
                  </div>
                  <div className="b2b-field">
                    <label htmlFor="items">One document per line — add “— ” and a note the supplier will see, and/or “(optional)” to make one optional</label>
                    <textarea id="items" style={{ minHeight: 110 }} value={tplItems} onChange={(e) => setTplItems(e.target.value)} placeholder={'Trade licence\nInsurance certificate — covers loss or damage in transit (optional)'} />
                  </div>
                  <button className="primary-button" disabled={!tplName.trim() || !tplItems.trim()} onClick={createTemplate} style={{ justifySelf: 'start' }}>Save checklist</button>
                  {templates.length > 0 && (
                    <div style={{ display: 'grid', gap: 6, marginTop: 2 }}>
                      {templates.map((t) => (
                        <p key={t.id} style={{ ...muted, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <CheckCircle2 size={14} color="#94a3b8" /> {t.name} — {t.items.length} items
                        </p>
                      ))}
                    </div>
                  )}
                </section>

                <section className="settings-card">
                  <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, margin: '0 0 2px' }}><Upload size={18} color="#1a56db" /> Send a request</h2>
                  <div className="b2b-field">
                    <label htmlFor="sup-name">Supplier name</label>
                    <input id="sup-name" value={supplier.name} onChange={(e) => setSupplier({ ...supplier, name: e.target.value })} />
                  </div>
                  <div className="b2b-field">
                    <label htmlFor="sup-email">Supplier email</label>
                    <input id="sup-email" value={supplier.email} onChange={(e) => setSupplier({ ...supplier, email: e.target.value })} />
                  </div>
                  <div className="b2b-field">
                    <label htmlFor="sup-tpl">Checklist</label>
                    <select id="sup-tpl" value={supplier.templateId} onChange={(e) => setSupplier({ ...supplier, templateId: e.target.value })}>
                      <option value="">Choose a checklist</option>
                      {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                  <button className="primary-button" disabled={!supplier.name || !supplier.email || !supplier.templateId} onClick={sendRequest} style={{ justifySelf: 'start' }}>Create link</button>
                  {sentLink && (
                    <p className="form-success" style={{ wordBreak: 'break-all' }}>
                      {sentLink.emailed
                        ? <>Emailed to {sentLink.supplierEmail}. You can also copy the link (shown once): <strong>{sentLink.url}</strong></>
                        : <>Email delivery isn't configured — copy this link and send it yourself (shown once): <strong>{sentLink.url}</strong></>}
                    </p>
                  )}
                </section>
              </div>

              <div style={{ display: 'grid', gap: 20, alignContent: 'start' }}>
                <section className="settings-card">
                  <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, margin: '0 0 2px' }}><Clock size={18} color="#1a56db" /> Requests</h2>
                  {requests.length === 0 && <p style={muted}>No requests yet.</p>}
                  {requests.length > 0 && (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {requests.map((r) => (
                        <button key={r.id} className="b2b-request-row" onClick={() => open(r.id)}>
                          <span><strong style={{ color: '#0f172a' }}>{r.supplierName}</strong> <span style={{ color: '#64748b' }}>· {r.title}</span></span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span style={{ fontWeight: 800, color: '#0f172a' }}>{r.percent}%</span>
                            {r.revoked ? <span style={{ color: '#94a3b8', fontSize: 12, fontWeight: 700 }}>Cancelled</span> : <OverallStatusPill label={r.status} />}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {detail && (
                  <section className="settings-card" aria-label="Readiness">
                    <h2 style={{ fontSize: 15, margin: '0 0 2px' }}>{detail.request.supplierName}: {detail.readiness.percent}% complete</h2>
                    <p style={muted}>{detail.readiness.received} received · {detail.readiness.needsReview} need review · {detail.readiness.missing} missing</p>
                    <div>
                      {detail.readiness.items.map((i) => (
                        <div key={i.itemId} className="b2b-item-row">
                          <span>{i.title}{i.required ? '' : ' (optional)'}{i.note ? <span style={{ color: '#92400e' }}> — {i.note}</span> : ''}</span>
                          <ItemStatusPill status={i.status} />
                        </div>
                      ))}
                    </div>
                    <p style={{ ...muted, fontSize: 13 }}>The decision to accept or reject this supplier is yours. Visa With Ease does not approve or certify suppliers.</p>
                    {!detail.request.revoked && (
                      <button className="primary-button" style={{ background: '#b91c1c', justifySelf: 'start' }} onClick={() => revoke(detail.request.id)}>Cancel this link</button>
                    )}
                  </section>
                )}

                {detail && detail.documents.length > 0 && (
                  <section className="settings-card">
                    <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, margin: '0 0 2px' }}><ScanSearch size={18} color="#1a56db" /> Documents received</h2>
                    {detail.documents.map((d) => {
                      const itemTitle = detail.readiness.items.find((i) => i.itemId === d.itemId)?.title ?? d.fileName;
                      return (
                        <div key={d.id} style={{ borderBottom: '1px solid #f1f5f9', padding: '10px 0' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
                            <span><strong style={{ color: '#0f172a' }}>{itemTitle}</strong> <span style={{ color: '#64748b', fontSize: 13 }}>· {d.fileName}</span></span>
                            <span style={{ color: '#94a3b8', fontSize: 12 }}>{new Date(d.uploadedAt).toLocaleString()}</span>
                          </div>
                          {d.analysis && <AnalysisPanel analysis={d.analysis} decidesWho="you" />}
                        </div>
                      );
                    })}
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </section>
    </BusinessFrame>
  );
}

// ─── Business sign-in and registration (their own door) ──────────────────────

function BusinessFrame({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const signedIn = !!token();
  return (
    <div style={{ background: '#f8fafc', minHeight: '100vh' }}>
      <header className="topbar" style={{ justifyContent: 'space-between' }}>
        <BrandMark to="/business" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span className="b2b-topbar-tag">For Business</span>
          {signedIn && (
            <button className="logout-button" onClick={() => { localStorage.removeItem(BUSINESS_SESSION_KEY); navigate('/business/sign-in'); }}>
              Sign out
            </button>
          )}
        </div>
      </header>
      {children}
    </div>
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
    <main className="auth-page">
      <section className="auth-panel">
        <BrandMark to="/business" />
        <p>For business accounts</p>
        <h1>Business sign in</h1>
        <p style={muted}>For companies that request documents from suppliers. Personal visa accounts sign in on the main app.</p>
        <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label>Work email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></label>
          <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button" type="submit" disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p style={muted}>New company? <Link to="/business/register" style={{ color: '#1a56db', fontWeight: 700 }}>Create a business account</Link></p>
      </section>
      <section className="auth-side">
        <Building2 size={34} />
        <h2>Know exactly what's missing</h2>
        <p>Send a checklist link to any supplier — no account needed on their side. Track what's received, what needs a second look, and what's still outstanding.</p>
      </section>
    </main>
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
    <main className="auth-page">
      <section className="auth-panel">
        <BrandMark to="/business" />
        <p>For business accounts</p>
        <h1>Create a business account</h1>
        <p style={muted}>For adults who manage documents for a company. The account is separate from personal visa accounts.</p>
        <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label>Your name<input value={form.name} onChange={set('name')} required /></label>
          <label>Company name<input value={form.companyName} onChange={set('companyName')} required /></label>
          <label>Work email<input type="email" value={form.email} onChange={set('email')} autoComplete="username" required /></label>
          <label>Password (8 or more characters)<input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" minLength={8} required /></label>
          <label>Date of birth (YYYY-MM-DD)<input value={form.dateOfBirth} onChange={set('dateOfBirth')} placeholder="1985-03-20" required /></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button" type="submit" disabled={busy || !form.name || !form.companyName || !form.email || !form.password || !form.dateOfBirth}>{busy ? 'Creating…' : 'Create account'}</button>
        </form>
        <p style={muted}>Already registered? <Link to="/business/sign-in" style={{ color: '#1a56db', fontWeight: 700 }}>Sign in</Link></p>
      </section>
      <section className="auth-side">
        <Building2 size={34} />
        <h2>One link per supplier, no accounts to manage</h2>
        <p>Build a checklist once, send a tokenised link to each supplier, and watch readiness update as documents come in.</p>
      </section>
    </main>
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
