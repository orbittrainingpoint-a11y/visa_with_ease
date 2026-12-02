// The visa marketplace: search by nationality/destination, apply (passport + documents + pay),
// track status, and — for vendor accounts — process assigned orders.
//
// Buyer-facing pages (search, results, destination detail, apply, my applications) reuse the MAIN
// app's own session (the same 'visaiq.session' key App.tsx's useStoredSession manages) — a buyer is
// just a regular signed-in consumer, nothing product-specific. Vendor pages keep their own session,
// same pattern as the business product's BUSINESS_SESSION_KEY in ../b2b/B2BPages.tsx, since a vendor
// login is a separate door (/auth/vendor-session), not a consumer account.

import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, CheckCircle2, Clock, FileCheck2, FileText, Plane, Search, ShieldCheck, Upload,
  UserPlus, Users, XCircle, Zap,
} from 'lucide-react';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:3001';
const SESSION_KEY = 'visaiq.session';
const VENDOR_SESSION_KEY = 'visaiq.vendor.session';

function tokenFrom(key: string): string | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? ((JSON.parse(raw)?.token as string) ?? null) : null;
  } catch { return null; }
}

async function api<T>(sessionKey: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const t = tokenFrom(sessionKey);
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(payload?.error?.message ?? `Request failed (${res.status})`), { code: payload?.error?.code, status: res.status });
  return payload as T;
}
const buyerApi = <T,>(path: string, init?: { method?: string; body?: unknown }) => api<T>(SESSION_KEY, path, init);
const vendorApi = <T,>(path: string, init?: { method?: string; body?: unknown }) => api<T>(VENDOR_SESSION_KEY, path, init);

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

const muted: CSSProperties = { color: '#64748b', fontSize: 14, margin: 0, lineHeight: 1.55 };

interface VisaSku {
  skuCode: string; destination: string; nationality: string; tier: string; tierLabel: string;
  stayDays: number; validityDays: number; entryType: string; processingDays: string;
  price: number; currency: string;
}

const TIER_ORDER: Record<string, number> = { standard: 0, express: 1, super_express: 2 };
function sortTiers(skus: VisaSku[]): VisaSku[] {
  return [...skus].sort((a, b) => (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9));
}
function cheapest(skus: VisaSku[]): VisaSku {
  return skus.reduce((min, s) => (s.price < min.price ? s : min), skus[0]);
}
function fastestDays(sku: VisaSku): number {
  const n = parseInt(sku.processingDays, 10);
  return Number.isFinite(n) ? n : 99;
}
function fastest(skus: VisaSku[]): VisaSku {
  return skus.reduce((f, s) => (fastestDays(s) < fastestDays(f) ? s : f), skus[0]);
}
interface DestGroup { destination: string; skus: VisaSku[] }
function groupByDestination(skus: VisaSku[]): DestGroup[] {
  const map = new Map<string, VisaSku[]>();
  for (const s of skus) { const arr = map.get(s.destination) ?? []; arr.push(s); map.set(s.destination, arr); }
  return Array.from(map.entries()).map(([destination, group]) => ({ destination, skus: group }));
}
function useFullCatalog(): VisaSku[] | null {
  const [skus, setSkus] = useState<VisaSku[] | null>(null);
  useEffect(() => { buyerApi<{ skus: VisaSku[] }>('/visa/catalog').then((d) => setSkus(d.skus)).catch(() => setSkus([])); }, []);
  return skus;
}

const STATUS_COLORS: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  created:    { bg: '#F1F5F9', text: '#334155', dot: '#64748B', label: 'Draft' },
  paid:       { bg: '#E0F2FE', text: '#075985', dot: '#0EA5E9', label: 'Paid — awaiting assignment' },
  assigned:   { bg: '#FEF3C7', text: '#92400E', dot: '#D97706', label: 'Assigned to a vendor' },
  processing: { bg: '#EDE9FE', text: '#5B21B6', dot: '#7C3AED', label: 'Processing' },
  issued:     { bg: '#D1FAE5', text: '#065F46', dot: '#10B981', label: 'Issued' },
  rejected:   { bg: '#FEF2F2', text: '#991B1B', dot: '#DC2626', label: 'Rejected' },
};
function StatusPill({ status }: { status: string }) {
  const c = STATUS_COLORS[status] ?? STATUS_COLORS.created;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 20, background: c.bg, fontSize: 12, fontWeight: 700, color: c.text, whiteSpace: 'nowrap' }}>
      <span style={{ width: 6, height: 6, borderRadius: 3, background: c.dot, flexShrink: 0 }} />
      {c.label}
    </span>
  );
}

function DestinationCard({ destination, skus, onClick }: { destination: string; skus: VisaSku[]; onClick: () => void }) {
  const cheap = cheapest(skus);
  const fast = fastest(skus);
  return (
    <button className="visa-dest-card" onClick={onClick}>
      <span className="visa-dest-icon"><Plane size={20} color="#1A56DB" /></span>
      <strong>{destination} e-Visa</strong>
      <p style={muted}>{cheap.stayDays}-day stay · {skus.length} tier{skus.length === 1 ? '' : 's'} available</p>
      {fastestDays(fast) <= 1 ? (
        <span className="visa-badge"><Zap size={11} /> Get it in 1 day</span>
      ) : (
        <span className="visa-badge"><Clock size={11} /> {fast.processingDays} days</span>
      )}
      <div className="visa-dest-meta">
        <span style={muted}>From</span>
        <span className="visa-dest-price">{cheap.currency} {cheap.price}</span>
      </div>
    </button>
  );
}

// ─── Home / search (public) ───────────────────────────────────────────────────

export function VisaSearchPage() {
  const navigate = useNavigate();
  const catalog = useFullCatalog();
  const nationalities = useMemo(() => Array.from(new Set((catalog ?? []).map((s) => s.nationality))), [catalog]);
  const destinations = useMemo(() => Array.from(new Set((catalog ?? []).map((s) => s.destination))), [catalog]);
  const [nationality, setNationality] = useState('');
  const [destination, setDestination] = useState('');

  useEffect(() => {
    if (!nationality && nationalities.length) setNationality(nationalities[0]);
  }, [nationalities]); // eslint-disable-line react-hooks/exhaustive-deps

  function search() {
    if (!nationality) return;
    if (destination) navigate(`/visa/destination?nat=${encodeURIComponent(nationality)}&dest=${encodeURIComponent(destination)}`);
    else navigate(`/visa/results?nat=${encodeURIComponent(nationality)}`);
  }

  const popular = useMemo(
    () => groupByDestination((catalog ?? []).filter((s) => !nationality || s.nationality === nationality)),
    [catalog, nationality],
  );

  return (
    <section className="page" style={{ maxWidth: 1040, margin: '0 auto' }}>
      <div className="visa-hero">
        <p className="visa-hero-eyebrow"><Plane size={13} /> Visa marketplace</p>
        <h1>Travel visas, handled end to end.</h1>
        <p>Pick your nationality and destination, choose a processing speed, and upload your documents — our vetted vendor partners take it from there and you get your visa by email.</p>
      </div>

      <div className="visa-search-card">
        <div className="visa-field">
          <label htmlFor="visa-nat">Nationality</label>
          <select id="visa-nat" value={nationality} onChange={(e) => setNationality(e.target.value)}>
            <option value="">Select nationality</option>
            {nationalities.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div className="visa-field">
          <label htmlFor="visa-dest">Destination</label>
          <select id="visa-dest" value={destination} onChange={(e) => setDestination(e.target.value)}>
            <option value="">Any destination</option>
            {destinations.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <button className="primary-button" disabled={!nationality} onClick={search}><Search size={16} /> Search visas</button>
      </div>

      <div style={{ marginTop: 48 }}>
        <div className="page-title" style={{ marginBottom: 16 }}>
          <div><p>Where you can go</p><h2 style={{ fontSize: 22 }}>Popular destinations</h2></div>
        </div>
        {catalog === null && <p style={muted}>Loading destinations…</p>}
        {catalog !== null && popular.length === 0 && <p style={muted}>No visa products are set up yet — check back soon.</p>}
        <div className="visa-dest-grid">
          {popular.map(({ destination: d, skus }) => (
            <DestinationCard
              key={d}
              destination={d}
              skus={skus}
              onClick={() => navigate(`/visa/destination?nat=${encodeURIComponent(nationality || skus[0].nationality)}&dest=${encodeURIComponent(d)}`)}
            />
          ))}
        </div>
      </div>

      <div style={{ marginTop: 48 }}>
        <div className="page-title" style={{ marginBottom: 20 }}>
          <div><p>Simple by design</p><h2 style={{ fontSize: 22 }}>How it works</h2></div>
        </div>
        <div className="visa-how-grid">
          {[
            ['1', 'Check eligibility', 'Pick your nationality and destination to see visa products and prices.'],
            ['2', 'Choose your tier', 'Standard, Express or Super Express — pick the processing speed you need.'],
            ['3', 'Apply & upload', 'Fill in traveler details and upload your passport and photo.'],
            ['4', 'Track & receive', 'Our vendor partners process it with immigration — track status and get your visa by email.'],
          ].map(([n, title, body]) => (
            <div key={n} className="visa-how-step">
              <span className="n">{n}</span>
              <strong>{title}</strong>
              <p style={muted}>{body}</p>
            </div>
          ))}
        </div>
      </div>

      <p style={{ ...muted, marginTop: 40, fontSize: 12, textAlign: 'center' }}>Example pricing shown for illustration while this product is set up — final prices are confirmed at checkout.</p>
    </section>
  );
}

// ─── Results (public): every destination available for a nationality ────────────

export function VisaResultsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const nationality = params.get('nat') ?? '';
  const [natInput, setNatInput] = useState(nationality);
  const [skus, setSkus] = useState<VisaSku[] | null>(null);
  const [error, setError] = useState('');
  const [sort, setSort] = useState<'recommended' | 'price' | 'speed'>('recommended');

  useEffect(() => { setNatInput(nationality); }, [nationality]);

  useEffect(() => {
    if (!nationality) return;
    setError(''); setSkus(null);
    buyerApi<{ skus: VisaSku[] }>(`/visa/catalog?nationality=${encodeURIComponent(nationality)}`)
      .then((d) => setSkus(d.skus))
      .catch((e: Error) => setError(e.message));
  }, [nationality]);

  if (!nationality) return <Navigate to="/visa" replace />;

  let groups = groupByDestination(skus ?? []);
  if (sort === 'price') groups = [...groups].sort((a, b) => cheapest(a.skus).price - cheapest(b.skus).price);
  if (sort === 'speed') groups = [...groups].sort((a, b) => fastestDays(fastest(a.skus)) - fastestDays(fastest(b.skus)));

  return (
    <section className="page" style={{ maxWidth: 1040, margin: '0 auto' }}>
      <Link to="/visa" className="back-link"><ArrowLeft size={15} /> New search</Link>
      <div className="page-title">
        <div><p>Visa marketplace</p><h1>Visas for {nationality} nationals</h1></div>
      </div>

      <div className="visa-search-card" style={{ margin: '0 0 20px' }}>
        <div className="visa-field">
          <label htmlFor="r-nat">Nationality</label>
          <input id="r-nat" value={natInput} onChange={(e) => setNatInput(e.target.value)} />
        </div>
        <button className="primary-button" onClick={() => setParams({ nat: natInput })} disabled={!natInput}>Update</button>
      </div>

      <div className="visa-chip-row">
        {([['recommended', 'Recommended'], ['price', 'Cheapest first'], ['speed', 'Fastest first']] as const).map(([v, label]) => (
          <button key={v} className={`visa-chip${sort === v ? ' active' : ''}`} onClick={() => setSort(v)}>{label}</button>
        ))}
      </div>

      {error && <div className="form-error" role="alert" style={{ marginTop: 16 }}>{error}</div>}
      {skus === null && !error && <p style={{ ...muted, marginTop: 20 }}>Searching…</p>}
      {skus !== null && groups.length === 0 && (
        <p style={{ ...muted, marginTop: 20 }}>No visa products found for {nationality} nationals yet. <Link to="/visa">Try another search</Link></p>
      )}

      <div className="visa-dest-grid" style={{ marginTop: 20 }}>
        {groups.map(({ destination, skus: g }) => (
          <DestinationCard
            key={destination}
            destination={destination}
            skus={g}
            onClick={() => navigate(`/visa/destination?nat=${encodeURIComponent(nationality)}&dest=${encodeURIComponent(destination)}`)}
          />
        ))}
      </div>
    </section>
  );
}

// ─── Destination detail (public): tabs + tier selection ─────────────────────────

type DetailTab = 'about' | 'price' | 'documents' | 'how' | 'important' | 'faqs';

export function VisaDestinationPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const nationality = params.get('nat') ?? '';
  const destination = params.get('dest') ?? '';
  const [skus, setSkus] = useState<VisaSku[] | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<DetailTab>('about');
  const [selectedCode, setSelectedCode] = useState('');

  useEffect(() => {
    if (!nationality || !destination) return;
    setError(''); setSkus(null);
    buyerApi<{ skus: VisaSku[] }>(`/visa/catalog?nationality=${encodeURIComponent(nationality)}&destination=${encodeURIComponent(destination)}`)
      .then((d) => { setSkus(d.skus); setSelectedCode(sortTiers(d.skus)[0]?.skuCode ?? ''); })
      .catch((e: Error) => setError(e.message));
  }, [nationality, destination]);

  if (!nationality || !destination) return <Navigate to="/visa" replace />;

  const tiers = sortTiers(skus ?? []);
  const selected = tiers.find((s) => s.skuCode === selectedCode) ?? tiers[0];

  const tabs: Array<[DetailTab, string]> = [
    ['about', 'About visa'], ['price', "What's in the price"], ['documents', 'Documents'],
    ['how', 'How to apply'], ['important', 'Important things'], ['faqs', 'FAQs'],
  ];

  return (
    <section className="page" style={{ maxWidth: 1040, margin: '0 auto' }}>
      <Link to={`/visa/results?nat=${encodeURIComponent(nationality)}`} className="back-link"><ArrowLeft size={15} /> Back to results</Link>
      <div className="page-title">
        <div><p>Visa marketplace</p><h1>{destination} e-Visa</h1></div>
      </div>
      <p style={{ ...muted, marginTop: -16, marginBottom: 20 }}>For {nationality} nationals · valid across {destination}</p>

      {error && <div className="form-error" role="alert">{error}</div>}
      {skus === null && !error && <p style={muted}>Loading…</p>}
      {skus !== null && tiers.length === 0 && (
        <p style={muted}>No visa product is set up for {nationality} nationals travelling to {destination} yet.</p>
      )}

      {selected && (
        <div className="visa-detail-grid">
          <div>
            <div className="visa-tabs">
              {tabs.map(([key, label]) => (
                <button key={key} className={`visa-tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>{label}</button>
              ))}
            </div>

            {tab === 'about' && (
              <div style={{ display: 'grid', gap: 16 }}>
                <p style={muted}>
                  Apply for your {destination} e-Visa online — upload your passport and photo, pick a processing
                  speed, and pay securely. Once your payment is confirmed, one of our vetted vendor partners
                  submits your application to {destination} immigration and manages it through to issuance.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                  {([
                    ['Processing time', `${selected.processingDays} day${selected.processingDays === '1' ? '' : 's'}`],
                    ['Price from', `${tiers[0].currency} ${tiers[0].price}`],
                    ['Validity', `${selected.validityDays} days`],
                    ['Stay duration', `${selected.stayDays} days`],
                    ['Entry type', selected.entryType === 'single' ? 'Single entry' : 'Multiple entry'],
                  ] as const).map(([k, v]) => (
                    <div key={k} className="settings-card" style={{ padding: 12 }}>
                      <p style={{ ...muted, fontSize: 11, textTransform: 'uppercase', fontWeight: 700, margin: '0 0 4px' }}>{k}</p>
                      <strong style={{ fontSize: 15, color: '#0f172a' }}>{v}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'price' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                {([
                  ['Government visa fee', "The official fee charged by the destination's immigration authority."],
                  ['Service fee', 'Covers application review, submission and handling by our vendor partner.'],
                  ['Application tracking', 'Stay updated on progress from your account and by email.'],
                  ['Support', 'Our team is reachable if anything needs attention before submission.'],
                ] as const).map(([k, v]) => (
                  <div key={k} className="settings-card" style={{ padding: 14 }}>
                    <strong style={{ fontSize: 14, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <CheckCircle2 size={14} color="#10B981" />{k}
                    </strong>
                    <p style={{ ...muted, marginTop: 6 }}>{v}</p>
                  </div>
                ))}
              </div>
            )}

            {tab === 'documents' && (
              <div style={{ display: 'grid', gap: 10 }}>
                <p style={muted}>For {nationality} nationals applying for a {destination} e-Visa, you'll need:</p>
                {['First page of passport', 'Last page of passport (if applicable)', 'A passport-style photograph'].map((d) => (
                  <div key={d} className="activity-row">
                    <FileText size={16} color="#1A56DB" />
                    <span>{d}</span>
                  </div>
                ))}
                <p style={{ ...muted, fontSize: 12 }}>Visa rules and required documents are set by each government and can change without notice — we confirm the final requirements during your application.</p>
              </div>
            )}

            {tab === 'how' && (
              <div className="visa-how-grid">
                {[
                  ['1', 'Choose your tier', 'Pick Standard, Express or Super Express based on how soon you need it.'],
                  ['2', 'Apply & upload', 'Enter traveler details and upload your passport and photo.'],
                  ['3', 'Pay securely', 'Pay the full price shown — no surprise fees at checkout.'],
                  ['4', 'Get your visa', 'Track status in your account and receive the issued visa by email.'],
                ].map(([n, title, body]) => (
                  <div key={n} className="visa-how-step">
                    <span className="n">{n}</span><strong>{title}</strong><p style={muted}>{body}</p>
                  </div>
                ))}
              </div>
            )}

            {tab === 'important' && (
              <div style={{ display: 'grid', gap: 10 }}>
                {[
                  "Visa approval is solely at the discretion of the destination's immigration authority — we do not guarantee approval of any application.",
                  'Visa fees are non-refundable once an application has been submitted to immigration, regardless of approval, delay or rejection.',
                  "Immigration may request additional documents at any stage — we'll contact you if that happens.",
                  'Processing times shown are estimates based on typical cases, not guarantees.',
                ].map((t) => (
                  <div key={t} className="activity-row">
                    <ShieldCheck size={16} color="#1A56DB" />
                    <span style={{ fontSize: 13.5 }}>{t}</span>
                  </div>
                ))}
              </div>
            )}

            {tab === 'faqs' && (
              <div style={{ display: 'grid', gap: 14 }}>
                {([
                  ['How long does it take to get my visa?', 'Most e-Visas are approved within the processing window shown for your chosen tier. Your My Applications page shows live status from submission to issuance.'],
                  ['Which documents do I need to upload?', "Typically a passport bio page and a passport-style photo. The application shows exactly what's needed for your nationality and destination."],
                  ['Can I track my application status?', "Yes — your account's My Applications page shows real-time status, from payment through to a vendor partner processing and issuing your visa."],
                  ['What happens if my visa is rejected?', 'If immigration rejects an application, our team will reach out with next steps.'],
                ] as const).map(([q, a]) => (
                  <div key={q}>
                    <strong style={{ fontSize: 14, color: '#0f172a' }}>{q}</strong>
                    <p style={muted}>{a}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <aside className="visa-summary-card">
            <p style={{ ...muted, fontSize: 12, margin: 0 }}>Select a processing tier</p>
            <div style={{ display: 'grid', gap: 10 }}>
              {tiers.map((t) => (
                <button key={t.skuCode} className={`visa-tier-card${t.skuCode === selectedCode ? ' selected' : ''}`} onClick={() => setSelectedCode(t.skuCode)}>
                  <span>
                    <strong>{t.tierLabel}</strong>
                    <span className="proc">Get in {t.processingDays} day{t.processingDays === '1' ? '' : 's'}</span>
                  </span>
                  <span className="price">{t.currency} {t.price}</span>
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#334155' }}>
              <Users size={15} /> 1 traveler
            </div>
            <button className="primary-button" style={{ width: '100%' }} onClick={() => navigate(`/visa/apply?sku=${encodeURIComponent(selectedCode)}`)}>
              Apply now with {selected.currency} {selected.price}
            </button>
            <p style={{ ...muted, fontSize: 11.5, textAlign: 'center', margin: 0 }}>The price shown is what you pay — no hidden fees at checkout.</p>
          </aside>
        </div>
      )}
    </section>
  );
}

// ─── Application wizard (requires the buyer's normal sign-in — rendered inside the authenticated app) ───

type WizardStep = 1 | 2 | 3 | 4;
const WIZARD_STEPS: Array<[WizardStep, string]> = [
  [1, 'Traveler & passport'], [2, 'Photo & documents'], [3, 'Review'], [4, 'Payment'],
];

function WizardStepper({ step }: { step: WizardStep }) {
  return (
    <div className="visa-steps">
      {WIZARD_STEPS.map(([n, label], i) => (
        <Fragment key={n}>
          <div className={`visa-step${step === n ? ' active' : ''}${step > n ? ' done' : ''}`}>
            <span className="visa-step-circle">{step > n ? <CheckCircle2 size={15} /> : n}</span>
            <span className="visa-step-label">{label}</span>
          </div>
          {i < WIZARD_STEPS.length - 1 && <div className={`visa-step-line${step > n ? ' done' : ''}`} />}
        </Fragment>
      ))}
    </div>
  );
}

export function VisaApplicationWizard() {
  const [params] = useSearchParams();
  const skuCode = params.get('sku') ?? '';
  const navigate = useNavigate();
  const [step, setStep] = useState<WizardStep>(1);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [sku, setSku] = useState<VisaSku | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [traveler, setTraveler] = useState({ name: '', dateOfBirth: '', passportNumber: '', nationality: '' });
  const [passportFile, setPassportFile] = useState<File | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [supportingFiles, setSupportingFiles] = useState<File[]>([]);
  const [passportAnalysis, setPassportAnalysis] = useState<{ score: number; findings: Array<{ id: string; title: string; description: string; severity: string }> } | null>(null);
  const [payNote, setPayNote] = useState('');
  const [paymentInfo, setPaymentInfo] = useState<{ method: 'bank_transfer' | 'razorpay'; bankTransfer: { bankName: string | null; accountName: string | null; accountNumber: string | null; ifscOrSwift: string | null; configured: boolean } } | null>(null);

  useEffect(() => {
    if (!skuCode) return;
    buyerApi<{ skus: VisaSku[] }>('/visa/catalog').then((d) => setSku(d.skus.find((s) => s.skuCode === skuCode) ?? null)).catch(() => setSku(null));
  }, [skuCode]);

  useEffect(() => {
    if (step === 4) buyerApi<typeof paymentInfo>('/visa/payment-info').then(setPaymentInfo).catch(() => setPaymentInfo(null));
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!skuCode) return <Navigate to="/visa" replace />;

  async function submitStep1() {
    if (!traveler.name || !traveler.dateOfBirth || !traveler.passportNumber || !traveler.nationality) {
      setError('Fill in every traveler field.'); return;
    }
    setBusy(true); setError('');
    try {
      const { order } = await buyerApi<{ order: { id: string } }>('/visa/orders', { body: { skuCode, travelerDetails: traveler } });
      setOrderId(order.id);
      if (passportFile) {
        const imageBase64 = await fileToBase64(passportFile);
        const res = await buyerApi<{ analysis: typeof passportAnalysis }>(`/visa/orders/${order.id}/documents`, {
          body: { kind: 'passport', fileName: passportFile.name, mimeType: passportFile.type || 'image/jpeg', imageBase64 },
        });
        setPassportAnalysis(res.analysis ?? null);
      }
      setStep(2);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function submitStep2() {
    if (!orderId) return;
    setBusy(true); setError('');
    try {
      if (photoFile) {
        const imageBase64 = await fileToBase64(photoFile);
        await buyerApi(`/visa/orders/${orderId}/documents`, { body: { kind: 'photo', fileName: photoFile.name, mimeType: photoFile.type || 'image/jpeg', imageBase64 } });
      }
      for (const f of supportingFiles) {
        const imageBase64 = await fileToBase64(f);
        await buyerApi(`/visa/orders/${orderId}/documents`, { body: { kind: 'supporting', fileName: f.name, mimeType: f.type || 'application/pdf', imageBase64 } });
      }
      setStep(3);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function pay() {
    if (!orderId) return;
    setBusy(true); setError(''); setPayNote('');
    try {
      const created = await buyerApi<{ razorpayOrderId: string; amount: number; currency: string; keyId?: string }>(`/visa/orders/${orderId}/pay/create`);
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.onload = () => {
          // @ts-expect-error — Razorpay's checkout.js attaches a global, no types package needed for this one widget call.
          const rzp = new window.Razorpay({
            key: created.keyId, amount: Math.round(created.amount * 100), currency: created.currency,
            order_id: created.razorpayOrderId, name: 'Visa With Ease',
            handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
              try {
                await buyerApi(`/visa/orders/${orderId}/pay/verify`, {
                  body: { razorpayOrderId: response.razorpay_order_id, razorpayPaymentId: response.razorpay_payment_id, razorpaySignature: response.razorpay_signature },
                });
                navigate('/visa/orders');
                resolve();
              } catch (e) { reject(e); }
            },
            modal: { ondismiss: () => resolve() },
          });
          rzp.open();
        };
        script.onerror = () => reject(new Error('Could not load the payment widget.'));
        document.body.appendChild(script);
      });
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err.status === 501) setPayNote('Payments are being set up for this product — your application is saved as a draft and you can pay once checkout is live.');
      else setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <section className="page" style={{ maxWidth: 920, margin: '0 auto' }}>
      <div className="page-title"><div><p>Visa marketplace</p><h1>Apply for your visa</h1></div></div>
      <WizardStepper step={step} />
      {error && <div className="form-error" role="alert">{error}</div>}

      <div className="visa-detail-grid">
        <div>
          {step === 1 && (
            <div className="settings-card" style={{ display: 'grid', gap: 12 }}>
              <strong>Traveler details</strong>
              <input placeholder="Full name (as on passport)" value={traveler.name} onChange={(e) => setTraveler({ ...traveler, name: e.target.value })} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }} />
              <input type="date" placeholder="Date of birth" value={traveler.dateOfBirth} onChange={(e) => setTraveler({ ...traveler, dateOfBirth: e.target.value })} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }} />
              <input placeholder="Passport number" value={traveler.passportNumber} onChange={(e) => setTraveler({ ...traveler, passportNumber: e.target.value })} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }} />
              <input placeholder="Nationality" value={traveler.nationality} onChange={(e) => setTraveler({ ...traveler, nationality: e.target.value })} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }} />
              <label className={`visa-upload-box${passportFile ? ' filled' : ''}`}>
                <Upload size={18} color={passportFile ? '#10B981' : '#1A56DB'} />
                <span>{passportFile ? passportFile.name : 'Upload a photo of your passport'}</span>
                <input type="file" accept="application/pdf,image/jpeg,image/png,image/heic" style={{ display: 'none' }} onChange={(e) => setPassportFile(e.target.files?.[0] ?? null)} />
              </label>
              {passportAnalysis && (
                <p style={{ ...muted, fontSize: 12 }}>Automated check: {passportAnalysis.score}/100 — not a decision, just a quick completeness check.</p>
              )}
              <button className="primary-button" disabled={busy} onClick={() => void submitStep1()}>{busy ? 'Saving…' : 'Next'}</button>
            </div>
          )}

          {step === 2 && (
            <div className="settings-card" style={{ display: 'grid', gap: 12 }}>
              <strong>Photo & supporting documents</strong>
              <label className={`visa-upload-box${photoFile ? ' filled' : ''}`}>
                <Upload size={18} color={photoFile ? '#10B981' : '#1A56DB'} />
                <span>{photoFile ? photoFile.name : 'Upload a passport-style photo'}</span>
                <input type="file" accept="image/jpeg,image/png" style={{ display: 'none' }} onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} />
              </label>
              <label className={`visa-upload-box${supportingFiles.length ? ' filled' : ''}`}>
                <FileText size={18} color={supportingFiles.length ? '#10B981' : '#1A56DB'} />
                <span>{supportingFiles.length ? `${supportingFiles.length} file(s) selected` : 'Optional: supporting documents (hotel booking, itinerary…)'}</span>
                <input type="file" multiple accept="application/pdf,image/jpeg,image/png" style={{ display: 'none' }} onChange={(e) => setSupportingFiles(Array.from(e.target.files ?? []))} />
              </label>
              <button className="primary-button" disabled={busy} onClick={() => void submitStep2()}>{busy ? 'Saving…' : 'Next'}</button>
            </div>
          )}

          {step === 3 && (
            <div className="settings-card" style={{ display: 'grid', gap: 14 }}>
              <strong>Review your application</strong>
              <div style={{ display: 'grid', gap: 6, fontSize: 14, color: '#334155' }}>
                <div><strong style={{ color: '#0f172a' }}>{traveler.name}</strong></div>
                <div>Date of birth: {traveler.dateOfBirth}</div>
                <div>Passport number: {traveler.passportNumber}</div>
                <div>Nationality: {traveler.nationality}</div>
              </div>
              <div style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {passportFile ? <CheckCircle2 size={15} color="#10B981" /> : <XCircle size={15} color="#CBD5E1" />} Passport {passportFile ? `— ${passportFile.name}` : 'not uploaded'}
                </span>
                <span style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {photoFile ? <CheckCircle2 size={15} color="#10B981" /> : <XCircle size={15} color="#CBD5E1" />} Photo {photoFile ? `— ${photoFile.name}` : 'not uploaded'}
                </span>
                {supportingFiles.length > 0 && <span style={{ fontSize: 13 }}>{supportingFiles.length} supporting document{supportingFiles.length === 1 ? '' : 's'} uploaded</span>}
              </div>
              {passportAnalysis && <p style={{ ...muted, fontSize: 12 }}>Automated passport check: {passportAnalysis.score}/100 — informational only.</p>}
              <button className="primary-button" onClick={() => setStep(4)}>Continue to payment</button>
            </div>
          )}

          {step === 4 && (
            <div className="settings-card" style={{ display: 'grid', gap: 12 }}>
              <strong>Pay and submit</strong>
              <p style={muted}>{traveler.name} · {traveler.nationality} · passport {traveler.passportNumber}</p>
              {payNote && <p style={{ ...muted, color: '#92400E' }}>{payNote}</p>}

              {paymentInfo?.method === 'razorpay' ? (
                <button className="primary-button" disabled={busy} onClick={() => void pay()}>{busy ? 'Opening payment…' : 'Pay and submit'}</button>
              ) : (
                <div style={{ border: '1px dashed #cbd5e1', borderRadius: 10, padding: 14 }}>
                  <strong style={{ fontSize: 13 }}>Pay by bank transfer</strong>
                  {paymentInfo?.bankTransfer.configured ? (
                    <p style={{ ...muted, fontSize: 13, marginTop: 6 }}>
                      {paymentInfo.bankTransfer.bankName} · {paymentInfo.bankTransfer.accountName}<br />
                      Account: {paymentInfo.bankTransfer.accountNumber} · {paymentInfo.bankTransfer.ifscOrSwift}<br />
                      Use order reference <strong>{orderId}</strong> so we can match your transfer. We'll confirm receipt and move your application forward.
                    </p>
                  ) : (
                    <p style={{ ...muted, fontSize: 13, marginTop: 6 }}>Bank transfer details are being finalized — our team will reach out with payment instructions for order <strong>{orderId}</strong>.</p>
                  )}
                </div>
              )}
              <button onClick={() => navigate('/visa/orders')} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: 13 }}>
                {paymentInfo?.method === 'razorpay' ? 'Finish later — go to My Applications' : "I've made the transfer — go to My Applications"}
              </button>
            </div>
          )}
        </div>

        <aside className="visa-summary-card">
          {sku ? (
            <>
              <div>
                <p style={{ ...muted, fontSize: 12, margin: '0 0 4px' }}>{sku.destination} e-Visa · {sku.tierLabel}</p>
                <strong style={{ fontSize: 22, color: '#0f172a' }}>{sku.currency} {sku.price}</strong>
              </div>
              <div style={{ display: 'grid', gap: 6, fontSize: 13, color: '#334155' }}>
                <span>Processing: {sku.processingDays} day{sku.processingDays === '1' ? '' : 's'}</span>
                <span>Stay: {sku.stayDays} days · Validity: {sku.validityDays} days</span>
                <span>{sku.entryType === 'single' ? 'Single entry' : 'Multiple entry'}</span>
              </div>
            </>
          ) : <p style={muted}>Loading visa details…</p>}
          <p style={{ ...muted, fontSize: 11.5, margin: 0 }}>
            <ShieldCheck size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Your documents are encrypted and only shared with the vendor assigned to your order.
          </p>
        </aside>
      </div>
    </section>
  );
}

// ─── My Applications (buyer, inside the authenticated app) ──────────────────────

interface OrderSummary {
  id: string; destination: string; nationality: string; price: number; currency: string;
  status: string; createdAt: string;
}

export function VisaOrdersPage() {
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    buyerApi<{ orders: OrderSummary[] }>('/visa/orders').then((d) => setOrders(d.orders)).catch((e: Error) => setError(e.message));
  }, []);
  return (
    <section className="page">
      <div className="page-title"><div><p>Visa marketplace</p><h1>My Applications</h1></div></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div style={{ display: 'grid', gap: 12 }}>
        {orders?.length === 0 && <p style={muted}>No visa applications yet. <Link to="/visa">Search visas</Link></p>}
        {orders?.map((o) => (
          <article key={o.id} className="settings-card" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <ShieldCheck size={20} color="#1A56DB" />
            <div style={{ flex: 1, minWidth: 180 }}>
              <strong>{o.destination} visa</strong>
              <p style={muted}>{o.nationality} · {o.currency} {o.price} · {new Date(o.createdAt).toLocaleDateString()}</p>
            </div>
            <StatusPill status={o.status} />
          </article>
        ))}
      </div>
    </section>
  );
}

// ─── Vendor sign-in (own session, own door) ──────────────────────────────────────

export function VendorSignInPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (tokenFrom(VENDOR_SESSION_KEY)) return <Navigate to="/vendor/orders" replace />;
  async function submit() {
    setBusy(true); setError('');
    try {
      const session = await api<{ token: string }>(VENDOR_SESSION_KEY, '/auth/vendor-session', { body: { email, password } });
      localStorage.setItem(VENDOR_SESSION_KEY, JSON.stringify(session));
      navigate('/vendor/orders');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <main className="auth-page">
      <section className="auth-panel">
        <span className="brand"><img src="/logo-icon.png" alt="" /><span className="brand-word"><b>Visa</b> With <b className="brand-ease">Ease</b></span></span>
        <p>For fulfillment partners</p>
        <h1>Vendor sign in</h1>
        <p style={muted}>For our visa-processing partners. Accounts are created by invitation only.</p>
        <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></label>
          <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button" type="submit" disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </section>
      <section className="auth-side">
        <h2>Process real applications</h2>
        <p>Orders assigned to you by our admin team, with everything you need to submit them to immigration.</p>
      </section>
    </main>
  );
}

// ─── Vendor dashboard ─────────────────────────────────────────────────────────────

interface VendorOrder {
  id: string; destination: string; nationality: string; status: string;
  travelerDetails?: { name: string; dateOfBirth: string; passportNumber: string; nationality: string };
  documents: { passportPath?: string; photoPath?: string; supportingPaths?: string[] };
}

export function VendorDashboardPage() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<VendorOrder[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [issuedFile, setIssuedFile] = useState<Record<string, File | null>>({});

  const load = () => vendorApi<{ orders: VendorOrder[] }>('/vendor/orders').then((d) => setOrders(d.orders)).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);

  if (!tokenFrom(VENDOR_SESSION_KEY)) return <Navigate to="/vendor" replace />;

  async function setStatus(orderId: string, status: 'processing' | 'issued' | 'rejected') {
    setBusyId(orderId); setError('');
    try {
      const body: Record<string, unknown> = { status };
      if (status === 'rejected') body.rejectionReason = rejectReason[orderId] || 'Not specified';
      if (status === 'issued' && issuedFile[orderId]) {
        const f = issuedFile[orderId]!;
        body.issuedDocument = { fileName: f.name, mimeType: f.type || 'application/pdf', imageBase64: await fileToBase64(f) };
      }
      await vendorApi(`/vendor/orders/${orderId}/status`, { body });
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusyId(null); }
  }

  return (
    <div style={{ background: '#f8fafc', minHeight: '100vh' }}>
      <header className="topbar" style={{ justifyContent: 'space-between' }}>
        <span className="brand"><img src="/logo-icon.png" alt="" /><span className="brand-word"><b>Visa</b> With <b className="brand-ease">Ease</b></span></span>
        <button className="logout-button" onClick={() => { localStorage.removeItem(VENDOR_SESSION_KEY); navigate('/vendor'); }}>Sign out</button>
      </header>
      <section className="page">
        <div className="page-title"><div><p>Vendor portal</p><h1>Assigned orders</h1></div></div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div style={{ display: 'grid', gap: 14 }}>
          {orders?.length === 0 && <p style={muted}>No orders assigned to you yet.</p>}
          {orders?.map((o) => (
            <article key={o.id} className="settings-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{o.destination} visa — {o.travelerDetails?.name ?? 'Traveler details pending'}</strong>
                <StatusPill status={o.status} />
              </div>
              {o.travelerDetails && (
                <p style={muted}>DOB {o.travelerDetails.dateOfBirth} · Passport {o.travelerDetails.passportNumber} · {o.travelerDetails.nationality}</p>
              )}
              <p style={{ ...muted, fontSize: 12 }}>
                <FileCheck2 size={13} style={{ verticalAlign: 'middle' }} /> Passport {o.documents.passportPath ? 'on file' : 'missing'} · Photo {o.documents.photoPath ? 'on file' : 'missing'}
              </p>
              {o.status !== 'issued' && o.status !== 'rejected' && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button className="primary-button" disabled={busyId === o.id} onClick={() => void setStatus(o.id, 'processing')}><Clock size={14} /> Mark processing</button>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1px dashed #cbd5e1', borderRadius: 8, padding: '8px 10px', cursor: 'pointer', fontSize: 13 }}>
                    <Upload size={14} />{issuedFile[o.id]?.name ?? 'Attach issued eVisa'}
                    <input type="file" accept="application/pdf,image/jpeg,image/png" style={{ display: 'none' }} onChange={(e) => setIssuedFile((m) => ({ ...m, [o.id]: e.target.files?.[0] ?? null }))} />
                  </label>
                  <button className="primary-button" disabled={busyId === o.id} onClick={() => void setStatus(o.id, 'issued')}><CheckCircle2 size={14} /> Mark issued</button>
                  <input placeholder="Rejection reason" value={rejectReason[o.id] ?? ''} onChange={(e) => setRejectReason((m) => ({ ...m, [o.id]: e.target.value }))} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13 }} />
                  <button disabled={busyId === o.id} onClick={() => void setStatus(o.id, 'rejected')} style={{ background: '#FEF2F2', color: '#991B1B', border: 'none', borderRadius: 8, padding: '8px 12px', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}><XCircle size={14} /> Reject</button>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

// ─── Admin: vendor onboarding + order assignment (platform_admin, signed in via the normal session) ───

interface AdminVendor { id: string; name: string; contactEmail: string; countries: string[]; active: boolean }
interface AdminOrder { id: string; destination: string; nationality: string; status: string; paymentStatus: 'unpaid' | 'paid'; assignedVendorId?: string }

export function AdminVisaPage() {
  const [vendors, setVendors] = useState<AdminVendor[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [error, setError] = useState('');
  const [newVendor, setNewVendor] = useState({ name: '', contactEmail: '', countries: '' });
  const [inviteByVendor, setInviteByVendor] = useState<Record<string, { email: string; name: string }>>({});
  const [assignByOrder, setAssignByOrder] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');

  const load = () => Promise.all([
    buyerApi<{ vendors: AdminVendor[] }>('/admin/vendors').then((d) => setVendors(d.vendors)),
    buyerApi<{ orders: AdminOrder[] }>('/admin/visa-orders').then((d) => setOrders(d.orders)),
  ]).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);

  async function createVendor() {
    setError(''); setNotice('');
    try {
      await buyerApi('/admin/vendors', { body: { name: newVendor.name, contactEmail: newVendor.contactEmail, countries: newVendor.countries.split(',').map((c) => c.trim()).filter(Boolean) } });
      setNewVendor({ name: '', contactEmail: '', countries: '' });
      await load();
    } catch (e) { setError((e as Error).message); }
  }

  async function invite(vendorId: string) {
    setError(''); setNotice('');
    const form = inviteByVendor[vendorId];
    if (!form?.email || !form?.name) { setError('Enter a name and email to invite.'); return; }
    try {
      const res = await buyerApi<{ setupUrl: string; emailed: boolean }>(`/admin/vendors/${vendorId}/invite`, { body: form });
      setNotice(res.emailed ? `Invitation emailed to ${form.email}.` : `Invitation link (email not configured): ${res.setupUrl}`);
    } catch (e) { setError((e as Error).message); }
  }

  async function confirmPayment(orderId: string) {
    setError(''); setNotice('');
    try {
      await buyerApi(`/admin/visa-orders/${orderId}/confirm-payment`, { body: {} });
      await load();
    } catch (e) { setError((e as Error).message); }
  }

  async function assign(orderId: string) {
    setError(''); setNotice('');
    const vendorId = assignByOrder[orderId];
    if (!vendorId) { setError('Pick a vendor first.'); return; }
    try {
      await buyerApi(`/admin/visa-orders/${orderId}/assign`, { body: { vendorId } });
      await load();
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <section className="page">
      <div className="page-title"><div><p>Platform admin</p><h1>Visa marketplace</h1></div></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {notice && <p style={{ ...muted, color: '#065F46' }}>{notice}</p>}

      <article className="panel">
        <h2>Vendors</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <input placeholder="Vendor name" value={newVendor.name} onChange={(e) => setNewVendor({ ...newVendor, name: e.target.value })} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #e2e8f0' }} />
          <input placeholder="Contact email" value={newVendor.contactEmail} onChange={(e) => setNewVendor({ ...newVendor, contactEmail: e.target.value })} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #e2e8f0' }} />
          <input placeholder="Countries (comma-separated)" value={newVendor.countries} onChange={(e) => setNewVendor({ ...newVendor, countries: e.target.value })} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #e2e8f0' }} />
          <button className="primary-button" onClick={() => void createVendor()}>Add vendor</button>
        </div>
        <div style={{ display: 'grid', gap: 10 }}>
          {vendors.map((v) => (
            <div key={v.id} className="activity-row" style={{ flexWrap: 'wrap', gap: 10 }}>
              <UserPlus size={18} />
              <div style={{ flex: 1, minWidth: 160 }}><strong>{v.name}</strong><span>{v.contactEmail} · {v.countries.join(', ') || 'no countries set'}</span></div>
              <input placeholder="Login name" value={inviteByVendor[v.id]?.name ?? ''} onChange={(e) => setInviteByVendor((m) => ({ ...m, [v.id]: { ...m[v.id], name: e.target.value, email: m[v.id]?.email ?? '' } }))} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #e2e8f0', fontSize: 13 }} />
              <input placeholder="Login email" value={inviteByVendor[v.id]?.email ?? ''} onChange={(e) => setInviteByVendor((m) => ({ ...m, [v.id]: { ...m[v.id], email: e.target.value, name: m[v.id]?.name ?? '' } }))} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #e2e8f0', fontSize: 13 }} />
              <button className="primary-button" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => void invite(v.id)}>Invite login</button>
            </div>
          ))}
        </div>
      </article>

      <article className="panel">
        <h2>Orders</h2>
        <div style={{ display: 'grid', gap: 10 }}>
          {orders.map((o) => (
            <div key={o.id} className="activity-row" style={{ flexWrap: 'wrap', gap: 10 }}>
              <ShieldCheck size={18} />
              <div style={{ flex: 1, minWidth: 160 }}><strong>{o.destination} visa</strong><span>{o.nationality} · <StatusPill status={o.status} /></span></div>
              {o.paymentStatus === 'unpaid' && (
                <button className="primary-button" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => void confirmPayment(o.id)}>Confirm bank transfer received</button>
              )}
              {o.paymentStatus === 'paid' && !o.assignedVendorId && (
                <>
                  <select value={assignByOrder[o.id] ?? ''} onChange={(e) => setAssignByOrder((m) => ({ ...m, [o.id]: e.target.value }))} style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #e2e8f0', fontSize: 13 }}>
                    <option value="">Choose a vendor…</option>
                    {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                  <button className="primary-button" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => void assign(o.id)}>Assign</button>
                </>
              )}
            </div>
          ))}
        </div>
      </article>
    </section>
  );
}
