// The visa marketplace: search by nationality/destination/visa type, apply (passport + documents
// + pay), track status, and — for vendor accounts — process assigned orders.
//
// Buyer-facing pages (search, results, destination detail, apply, my applications) reuse the MAIN
// app's own session (the same 'visaiq.session' key App.tsx's useStoredSession manages) — a buyer is
// just a regular signed-in consumer, nothing product-specific. Vendor pages keep their own session,
// same pattern as the business product's BUSINESS_SESSION_KEY in ../b2b/B2BPages.tsx, since a vendor
// login is a separate door (/auth/vendor-session), not a consumer account.

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, CheckCircle2, Clock, FileCheck2, FileText, MapPin, MessageCircle, Plane, Search, Share2, ShieldCheck,
  Upload, UserPlus, Users, XCircle,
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

/** The signed-in buyer's own email, straight from the stored session — null for a guest. */
function sessionEmail(): string | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? ((JSON.parse(raw)?.user?.email as string) ?? null) : null;
  } catch { return null; }
}

async function api<T>(sessionKey: string, path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const t = tokenFrom(sessionKey);
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}), ...(init.headers ?? {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(payload?.error?.message ?? `Request failed (${res.status})`), { code: payload?.error?.code, status: res.status });
  return payload as T;
}
const buyerApi = <T,>(path: string, init?: { method?: string; body?: unknown; headers?: Record<string, string> }) => api<T>(SESSION_KEY, path, init);
const vendorApi = <T,>(path: string, init?: { method?: string; body?: unknown }) => api<T>(VENDOR_SESSION_KEY, path, init);

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

const muted: CSSProperties = { color: '#5B6472', fontSize: 14, margin: 0, lineHeight: 1.6 };

type VisaCategory = 'tourist' | 'business' | 'student';
const CATEGORIES: Array<[VisaCategory, string]> = [
  ['tourist', 'Visit / Tourist'],
  ['business', 'Business'],
  ['student', 'Student'],
];

interface VisaSku {
  skuCode: string; destination: string; region: string; nationality: string;
  category: VisaCategory; categoryLabel: string; tier: string; tierLabel: string;
  routeType: 'evisa' | 'embassy';
  stayDays: number; validityDays: number; entryType: string; processingDays: string;
  price: number; currency: string; documents: string[]; howToApply: string[]; importantThings: string[];
  faqs: Array<{ q: string; a: string }>;
  priceNotes: Array<{ label: string; detail: string }>;
  cardFlag?: 'visaFree' | 'eligibility';
  imageUrl: string; imageUrlLarge: string;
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
interface DestGroup { destination: string; region: string; skus: VisaSku[] }
function groupByDestination(skus: VisaSku[]): DestGroup[] {
  const map = new Map<string, VisaSku[]>();
  for (const s of skus) { const arr = map.get(s.destination) ?? []; arr.push(s); map.set(s.destination, arr); }
  return Array.from(map.entries()).map(([destination, group]) => ({ destination, region: group[0].region, skus: group }));
}
function useCatalog(category?: VisaCategory): VisaSku[] | null {
  const [skus, setSkus] = useState<VisaSku[] | null>(null);
  useEffect(() => {
    setSkus(null);
    const qs = `?view=card${category ? `&category=${category}` : ''}`;
    buyerApi<{ skus: VisaSku[] }>(`/visa/catalog${qs}`).then((d) => setSkus(d.skus)).catch(() => setSkus([]));
  }, [category]);
  return skus;
}

const STATUS_COLORS: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  created:      { bg: '#F1F5F9', text: '#334155', dot: '#64748B', label: 'Draft' },
  submitted:    { bg: '#E0F2FE', text: '#075985', dot: '#0EA5E9', label: 'Under review' },
  eligible:     { bg: '#D1FAE5', text: '#065F46', dot: '#10B981', label: 'Eligible — you can proceed' },
  not_eligible: { bg: '#FEF2F2', text: '#991B1B', dot: '#DC2626', label: 'Not eligible' },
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

/** Placeholder business WhatsApp number — replace with the real number (or set
 *  VITE_WHATSAPP_NUMBER, which takes priority) once it's available. */
const PLACEHOLDER_WHATSAPP_NUMBER = '911234567890';

/** Floating WhatsApp contact button for the free eligibility-check pages — reads the business
 *  number from VITE_WHATSAPP_NUMBER (digits + country code, e.g. 9112345678XX), falling back to
 *  a placeholder so the button stays visible until the real number is supplied. */
function WhatsAppButton() {
  const number = (import.meta.env.VITE_WHATSAPP_NUMBER as string | undefined)?.replace(/[^\d]/g, '') || PLACEHOLDER_WHATSAPP_NUMBER;
  const text = encodeURIComponent("Hi! I have a question about my visa eligibility check on Visa With Ease.");
  return (
    <a
      href={`https://wa.me/${number}?text=${text}`}
      target="_blank" rel="noopener noreferrer" aria-label="Chat with us on WhatsApp"
      className="visa-whatsapp-btn"
    >
      <MessageCircle size={22} color="#fff" fill="#25D366" />
    </a>
  );
}

/** Native share sheet where the browser has one (phones), otherwise copy the link. */
async function sharePage(title: string, note: (s: string) => void) {
  const url = window.location.href;
  try {
    if (navigator.share) { await navigator.share({ title, url }); return; }
    await navigator.clipboard.writeText(url);
    note('Link copied');
  } catch (e) {
    if ((e as Error).name === 'AbortError') return; // closed the share sheet
    note('Copy the address bar to share');
  }
  setTimeout(() => note(''), 2500);
}

function Brand() {
  return (
    <span className="visa-brand">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="#1A56DB"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2.5 1.5V22l4-1 4 1v-1.5L13 19v-5.5z" /></svg>
      <span>Visa</span><span className="with">With</span><span className="ease">Ease</span>
    </span>
  );
}

function CategoryTabs({ value, onChange }: { value: VisaCategory; onChange: (c: VisaCategory) => void }) {
  return (
    <div className="visa-category-tabs" role="tablist">
      {CATEGORIES.map(([id, label]) => (
        <button key={id} type="button" role="tab" className={`visa-pill-ghost${value === id ? ' active' : ''}`} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function DestinationCard({ destination, skus, onClick }: { destination: string; skus: VisaSku[]; onClick: () => void }) {
  const cheap = cheapest(skus);
  const fast = fastest(skus);
  return (
    <button className="visa-dest-card" onClick={onClick}>
      <div className="visa-dest-photo" style={{ backgroundImage: `url(${cheap.imageUrl})` }}>
        <span className="visa-dest-badge">{cheap.categoryLabel}</span>
        <span className="visa-dest-proc">
          {fastestDays(fast) <= 1 ? 'Get it in 1 day' : `In ${fast.processingDays} days`}
        </span>
      </div>
      <div className="visa-dest-body">
        <h3 style={{ fontSize: 15.5 }}>{destination}</h3>
        <p style={muted}>{skus.length} option{skus.length === 1 ? '' : 's'} · {cheap.entryType === 'single' ? 'Single entry' : 'Multiple entry'}</p>
        {cheap.cardFlag && (
          <span className={`visa-dest-flag visa-dest-flag-${cheap.cardFlag}`}>
            {cheap.cardFlag === 'visaFree' ? 'May not need this visa — check first' : 'Check eligibility before applying'}
          </span>
        )}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
          <span style={{ fontSize: 12.5, color: '#0EA772', fontWeight: 700 }}>Free eligibility check</span>
        </div>
      </div>
    </button>
  );
}

// ─── Home / search (public) ───────────────────────────────────────────────────

export function VisaSearchPage() {
  const navigate = useNavigate();
  const [category, setCategory] = useState<VisaCategory>('tourist');
  const catalog = useCatalog(category);
  const nationalities = useMemo(() => Array.from(new Set((catalog ?? []).map((s) => s.nationality))), [catalog]);
  const destinations = useMemo(() => Array.from(new Set((catalog ?? []).map((s) => s.destination))), [catalog]);
  const [nationality, setNationality] = useState('');
  const [destination, setDestination] = useState('');

  useEffect(() => {
    if (!nationality && nationalities.length) setNationality(nationalities[0]);
  }, [nationalities]); // eslint-disable-line react-hooks/exhaustive-deps

  function search() {
    if (!nationality) return;
    const catQS = `&cat=${category}`;
    if (destination) navigate(`/visa/destination?nat=${encodeURIComponent(nationality)}&dest=${encodeURIComponent(destination)}${catQS}`);
    else navigate(`/visa/results?nat=${encodeURIComponent(nationality)}${catQS}`);
  }

  const regionGroups = useMemo(() => groupByDestination((catalog ?? []).filter((s) => !nationality || s.nationality === nationality)), [catalog, nationality]);
  const regions = useMemo(() => Array.from(new Set(regionGroups.map((g) => g.region))), [regionGroups]);
  // One representative photo per region for the hero collage — real catalog photos, not placeholders.
  const collage = useMemo(() => {
    const seenRegions = new Set<string>();
    const picks: VisaSku[] = [];
    for (const s of catalog ?? []) {
      if (seenRegions.has(s.region)) continue;
      seenRegions.add(s.region);
      picks.push(s);
      if (picks.length >= 5) break;
    }
    return picks;
  }, [catalog]);
  const [activeRegion, setActiveRegion] = useState('');
  useEffect(() => {
    if (regions.length && !regions.includes(activeRegion)) setActiveRegion(regions[0]);
  }, [regions]); // eslint-disable-line react-hooks/exhaustive-deps
  const popular = regionGroups.filter((g) => g.region === activeRegion);

  return (
    <section className="page" style={{ maxWidth: 1200, margin: '0 auto', padding: '0 24px 64px' }}>
      <div className="visa-hero">
        <div className="visa-hero-glow" aria-hidden="true" style={{ left: -180, top: -220, width: 560, height: 560, background: 'radial-gradient(circle, #DCEAFE 0%, rgba(220,234,254,0) 70%)' }} />
        <div className="visa-hero-glow" aria-hidden="true" style={{ right: -220, top: -140, width: 620, height: 620, background: 'radial-gradient(circle, #E6E1FF 0%, rgba(230,225,255,0) 70%)' }} />
        <div className="visa-hero-glow" aria-hidden="true" style={{ right: 60, top: 260, width: 380, height: 380, background: 'radial-gradient(circle, #DFF7EC 0%, rgba(223,247,236,0) 72%)' }} />

        <div className="visa-hero-grid" style={{ maxWidth: 1200, margin: '0 auto', position: 'relative' }}>
          <div>
            <p style={{ margin: '0 0 16px', fontSize: 13, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#1A56DB', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Plane size={14} /> Free visa eligibility check
            </p>
            <h1 style={{ fontSize: 48, lineHeight: 1.08, fontWeight: 800, color: '#0B1220', maxWidth: 620 }}>
              Know before<br />
              <span style={{ position: 'relative', display: 'inline-block' }}>
                you apply
                <svg width="220" height="16" viewBox="0 0 230 18" className="visa-hero-swoosh" aria-hidden="true"><path d="M2 12 Q 60 2 115 9 T 228 6" fill="none" stroke="#0EA772" strokeWidth="5" strokeLinecap="round" /></svg>
              </span>
            </h1>
            <p style={{ margin: '24px 0 0', maxWidth: 480, fontSize: 16, lineHeight: 1.65, color: '#5B6472' }}>
              Pick your visa type and destination, upload your documents, and our team checks your
              eligibility for free — no payment, no account required. We'll email you the result.
            </p>

            <div style={{ marginTop: 26, marginBottom: 14 }}>
              <CategoryTabs value={category} onChange={(c) => { setCategory(c); setDestination(''); }} />
            </div>

            <div className="visa-search-bar">
              <label className="visa-pill-field">
                <Search size={16} color="#94A3B8" />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2, width: '100%' }}>
                  <span className="visa-pill-field-label">Nationality</span>
                  <select value={nationality} onChange={(e) => setNationality(e.target.value)}>
                    {nationalities.length === 0 && <option>Loading…</option>}
                    {nationalities.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </span>
              </label>
              <label className="visa-pill-field">
                <MapPin size={16} color="#94A3B8" />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2, width: '100%' }}>
                  <span className="visa-pill-field-label">Destination</span>
                  <select value={destination} onChange={(e) => setDestination(e.target.value)}>
                    <option value="">Any destination</option>
                    {destinations.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </span>
              </label>
              <button type="button" className="visa-search-submit" disabled={!nationality} onClick={search} aria-label="Search visas">
                <Search size={18} color="#fff" />
              </button>
            </div>
            {nationalities.length > 0 && (
              <p style={{ ...muted, fontSize: 12, marginTop: 10 }}>
                Free checks for {nationalities.length} nationalities across {destinations.length} destinations.
              </p>
            )}
          </div>

          <div className="visa-hero-collage" style={{ position: 'relative', height: 420 }}>
            {collage.map((s, i) => {
              const slot = [
                { left: '8%', top: '0%', w: 180, h: 150, rot: -4 },
                { left: '46%', top: '6%', w: 170, h: 130, rot: 3 },
                { left: '2%', top: '58%', w: 160, h: 140, rot: 2 },
                { left: '58%', top: '48%', w: 190, h: 150, rot: -3 },
                { left: '30%', top: '30%', w: 150, h: 120, rot: -1 },
              ][i % 5];
              return (
                <div key={s.destination} style={{
                  position: 'absolute', left: slot.left, top: slot.top, width: slot.w, height: slot.h,
                  borderRadius: 20, overflow: 'hidden', transform: `rotate(${slot.rot}deg)`,
                  boxShadow: '0 18px 36px rgba(15,32,60,0.18)', backgroundImage: `url(${s.imageUrl})`,
                  backgroundSize: 'cover', backgroundPosition: 'center',
                }}>
                  <span style={{ position: 'absolute', left: 12, top: 12, background: 'rgba(255,255,255,0.92)', color: '#0B1220', fontWeight: 800, fontSize: 11, padding: '4px 9px', borderRadius: 999 }}>{s.destination}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginTop: 40 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={18} color="#0EA772" />
          <span style={{ fontSize: 13.5, color: '#334155', fontWeight: 600 }}>100% free — no payment, ever</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={18} color="#0EA772" />
          <span style={{ fontSize: 13.5, color: '#334155', fontWeight: 600 }}>No account needed to apply</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={18} color="#0EA772" />
          <span style={{ fontSize: 13.5, color: '#334155', fontWeight: 600 }}>Documents seen only by our review team</span>
        </div>
      </div>

      <div style={{ marginTop: 56 }}>
        <h2 style={{ fontSize: 26, marginBottom: 20 }}>Browse destinations by region</h2>
        {catalog === null && <p style={muted}>Loading destinations…</p>}
        {catalog !== null && regions.length === 0 && (
          <p style={muted}>{CATEGORIES.find(([id]) => id === category)?.[1]} visas aren't set up for any destination yet — try another visa type.</p>
        )}
        {regions.length > 0 && (
          <div className="visa-category-tabs" style={{ marginBottom: 22 }}>
            {regions.map((r) => (
              <button key={r} type="button" className={`visa-pill-ghost${activeRegion === r ? ' active' : ''}`} onClick={() => setActiveRegion(r)}>{r}</button>
            ))}
          </div>
        )}
        <div className="visa-dest-grid">
          {popular.map((g) => (
            <DestinationCard
              key={g.destination}
              destination={g.destination}
              skus={g.skus}
              onClick={() => navigate(`/visa/destination?nat=${encodeURIComponent(nationality || g.skus[0].nationality)}&dest=${encodeURIComponent(g.destination)}&cat=${category}`)}
            />
          ))}
        </div>
      </div>

      <div style={{ marginTop: 56 }}>
        <h2 style={{ fontSize: 26, marginBottom: 26 }}>How it works</h2>
        <div className="visa-how-grid">
          {[
            ['1', 'Pick your visa type', 'Visit, business or student — see what applies to your destination.'],
            ['2', 'Enter your details', 'Traveler details and documents — passport, photo, anything else needed.'],
            ['3', 'Submit for free', 'No payment, no account — just your email so we can reach you.'],
            ['4', 'Get your result', 'We review it and email you whether you can go ahead and apply.'],
          ].map(([n, title, body]) => (
            <div key={n}>
              <span className="visa-how-num">{n}</span>
              <h3 style={{ fontSize: 15, margin: '14px 0 6px' }}>{title}</h3>
              <p style={{ ...muted, fontSize: 13 }}>{body}</p>
            </div>
          ))}
        </div>
      </div>

      <div style={{ marginTop: 56 }}>
        <div style={{ background: 'linear-gradient(120deg,#0B1220,#1A2A52)', borderRadius: 24, padding: '48px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, flexWrap: 'wrap', color: '#fff' }}>
          <div>
            <h2 style={{ fontSize: 24, marginBottom: 10, color: '#fff' }}>Ready to check your eligibility?</h2>
            <p style={{ margin: 0, color: '#B9C4D6', fontSize: 14 }}>It's free, and takes a few minutes.</p>
          </div>
          <Link to={`/visa/results?nat=${encodeURIComponent(nationality || 'India')}&cat=${category}`} className="visa-pill-btn">Browse all destinations</Link>
        </div>
      </div>

      <p style={{ ...muted, marginTop: 32, fontSize: 12, textAlign: 'center' }}>This is an eligibility check only, not a visa guarantee — final approval is always at the discretion of each destination's immigration authority.</p>
      <WhatsAppButton />
    </section>
  );
}

// ─── Results (public): every destination available for a nationality + visa type ────────────

export function VisaResultsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const nationality = params.get('nat') ?? '';
  const category = (params.get('cat') as VisaCategory | null) ?? 'tourist';
  const [natInput, setNatInput] = useState(nationality);
  const [error, setError] = useState('');
  const [sort, setSort] = useState<'recommended' | 'price' | 'speed'>('recommended');
  const [skus, setSkus] = useState<VisaSku[] | null>(null);

  useEffect(() => { setNatInput(nationality); }, [nationality]);
  const allForCategory = useCatalog(category);
  const nationalities = useMemo(() => Array.from(new Set((allForCategory ?? []).map((s) => s.nationality))).sort(), [allForCategory]);

  useEffect(() => {
    if (!nationality) return;
    setError(''); setSkus(null);
    buyerApi<{ skus: VisaSku[] }>(`/visa/catalog?view=card&nationality=${encodeURIComponent(nationality)}&category=${category}`)
      .then((d) => setSkus(d.skus))
      .catch((e: Error) => setError(e.message));
  }, [nationality, category]);

  if (!nationality) return <Navigate to="/visa" replace />;

  let groups = groupByDestination(skus ?? []);
  if (sort === 'price') groups = [...groups].sort((a, b) => cheapest(a.skus).price - cheapest(b.skus).price);
  if (sort === 'speed') groups = [...groups].sort((a, b) => fastestDays(fastest(a.skus)) - fastestDays(fastest(b.skus)));

  return (
    <section className="page" style={{ maxWidth: 1200, margin: '0 auto', padding: '26px 24px 64px' }}>
      <Link to="/visa" className="back-link"><ArrowLeft size={15} /> New search</Link>
      <h1 style={{ fontSize: 28, margin: '14px 0 4px' }}>{CATEGORIES.find(([id]) => id === category)?.[1]} visas for {nationality} nationals</h1>
      <p style={{ ...muted, marginBottom: 22 }}>{skus?.length ? groupByDestination(skus).length : 0} destination{groupByDestination(skus ?? []).length === 1 ? '' : 's'} available</p>

      <div style={{ marginBottom: 20 }}>
        <CategoryTabs value={category} onChange={(c) => setParams({ nat: nationality, cat: c })} />
      </div>

      <div className="visa-search-bar" style={{ margin: '0 0 20px', maxWidth: 420 }}>
        <label className="visa-pill-field">
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2, width: '100%' }}>
            <span className="visa-pill-field-label">Nationality</span>
            {/* A list, not free text — a typo used to return "no visas found". */}
            <select value={natInput} onChange={(e) => { setNatInput(e.target.value); setParams({ nat: e.target.value, cat: category }); }}>
              {!nationalities.includes(natInput) && <option value={natInput}>{natInput}</option>}
              {nationalities.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </span>
        </label>
      </div>

      <div className="visa-category-tabs" style={{ marginBottom: 20 }}>
        {/* No "cheapest first": prices aren't shown on this free-check site (and are placeholders). */}
        {([['recommended', 'Recommended'], ['speed', 'Fastest first']] as const).map(([v, label]) => (
          <button key={v} type="button" className={`visa-pill-ghost${sort === v ? ' active' : ''}`} onClick={() => setSort(v)}>{label}</button>
        ))}
      </div>

      {error && <div className="form-error" role="alert">{error}</div>}
      {skus === null && !error && <p style={muted}>Searching…</p>}
      {skus !== null && groups.length === 0 && (
        <p style={muted}>No {CATEGORIES.find(([id]) => id === category)?.[1].toLowerCase()} visas found for {nationality} nationals yet. <Link to="/visa">Try another search</Link></p>
      )}

      <div className="visa-dest-grid">
        {groups.map((g) => (
          <DestinationCard
            key={g.destination}
            destination={g.destination}
            skus={g.skus}
            onClick={() => navigate(`/visa/destination?nat=${encodeURIComponent(nationality)}&dest=${encodeURIComponent(g.destination)}&cat=${category}`)}
          />
        ))}
      </div>
      <WhatsAppButton />
    </section>
  );
}

// ─── Destination detail (public): tabs + tier selection ─────────────────────────

type DetailTab = 'about' | 'price' | 'documents' | 'how' | 'important' | 'faqs';

export function VisaDestinationPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const nationality = params.get('nat') ?? '';
  const destination = params.get('dest') ?? '';
  const category = (params.get('cat') as VisaCategory | null) ?? 'tourist';
  const [skus, setSkus] = useState<VisaSku[] | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<DetailTab>('about');
  const [shareNote, setShareNote] = useState('');
  const [selectedCode, setSelectedCode] = useState('');

  useEffect(() => {
    if (!nationality || !destination) return;
    setError(''); setSkus(null); setSelectedCode('');
    buyerApi<{ skus: VisaSku[] }>(`/visa/catalog?nationality=${encodeURIComponent(nationality)}&destination=${encodeURIComponent(destination)}&category=${category}`)
      .then((d) => { setSkus(d.skus); setSelectedCode([...d.skus].sort((a, b) => a.price - b.price)[0]?.skuCode ?? ''); })
      .catch((e: Error) => setError(e.message));
  }, [nationality, destination, category]);

  if (!nationality || !destination) return <Navigate to="/visa" replace />;

  const tiers = [...(skus ?? [])].sort((a, b) => a.price - b.price);
  const selected = tiers.find((s) => s.skuCode === selectedCode) ?? tiers[0];

  const tabs: Array<[DetailTab, string]> = [
    ['about', 'About visa'], ['price', 'Visa fees to expect'], ['documents', 'Documents'],
    ['how', 'How to apply'], ['important', 'Important things'], ['faqs', 'FAQs'],
  ];

  return (
    <section className="page" style={{ maxWidth: 1140, margin: '0 auto', padding: '26px 24px 64px' }}>
      <Link to={`/visa/results?nat=${encodeURIComponent(nationality)}&cat=${category}`} className="back-link"><ArrowLeft size={15} /> Back to results</Link>

      <div style={{ marginTop: 14, marginBottom: 6 }}>
        <CategoryTabs value={category} onChange={(c) => setParams({ nat: nationality, dest: destination, cat: c })} />
      </div>

      {skus !== null && tiers.length === 0 ? (
        <div style={{ marginTop: 20 }}>
          <h1 style={{ fontSize: 26 }}>{destination}</h1>
          <p style={{ ...muted, marginTop: 10 }}>
            {CATEGORIES.find(([id]) => id === category)?.[1]} visas aren't available for {destination} yet for {nationality} nationals — try
            a different visa type above, or <Link to={`/visa/results?nat=${encodeURIComponent(nationality)}&cat=tourist`}>browse tourist visas</Link> instead.
          </p>
        </div>
      ) : selected ? (
        <>
          <div className="visa-banner" style={{ backgroundImage: `url(${selected.imageUrlLarge})`, marginTop: 14 }}>
            <div className="visa-banner-title">
              <h1 style={{ fontSize: 28, color: '#fff' }}>{destination} — {selected.categoryLabel}</h1>
              <p style={{ margin: '6px 0 0', color: 'rgba(255,255,255,0.85)', fontSize: 14 }}>For {nationality} nationals</p>
            </div>
            {/* zIndex: above the banner's gradient overlay (.visa-banner::after), or it can't be clicked */}
            <div style={{ position: 'absolute', right: 20, top: 20, display: 'flex', gap: 8, zIndex: 2 }}>
              <button type="button" aria-label="Share this page" onClick={() => void sharePage(`${destination} visa — free eligibility check`, setShareNote)}
                style={{ width: 36, height: 36, borderRadius: 999, background: 'rgba(255,255,255,0.18)', display: 'grid', placeItems: 'center', border: 'none', cursor: 'pointer' }}>
                <Share2 size={15} color="#fff" />
              </button>
              {shareNote && <span style={{ alignSelf: 'center', fontSize: 12, fontWeight: 700, color: '#fff', background: 'rgba(0,0,0,0.45)', borderRadius: 8, padding: '4px 8px' }}>{shareNote}</span>}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 28, margin: '20px 0 6px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><ShieldCheck size={16} color="#0EA772" /><span style={{ fontSize: 13, color: '#334155' }}>Checked by our visa specialists</span></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><CheckCircle2 size={16} color="#0EA772" /><span style={{ fontSize: 13, color: '#334155' }}>Free check, not an embassy guarantee</span></div>
          </div>

          <div className="visa-detail-grid" style={{ marginTop: 14 }}>
            <div>
              <div className="visa-tabs">
                {tabs.map(([key, label]) => (
                  <button key={key} className={`visa-tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>{label}</button>
                ))}
              </div>

              {tab === 'about' && (
                <div style={{ display: 'grid', gap: 18 }}>
                  <p style={muted}>
                    {/[.!?]$/.test(selected.howToApply[0] ?? '') ? selected.howToApply[0] : `${selected.howToApply[0] ?? ''}.`} Submit your details and documents here for a free eligibility check — our
                    team reviews them and tells you whether you can go ahead and apply with {destination}'s immigration authority.
                  </p>
                  <div className="visa-fact-grid">
                    <div className="visa-fact-card"><p style={{ fontSize: 11, textTransform: 'uppercase', fontWeight: 700, color: '#94A3B8', margin: '0 0 6px' }}>Processing</p><strong style={{ fontSize: 16 }}>{selected.processingDays} days</strong></div>
                    <div className="visa-fact-card"><p style={{ fontSize: 11, textTransform: 'uppercase', fontWeight: 700, color: '#94A3B8', margin: '0 0 6px' }}>Validity</p><strong style={{ fontSize: 16 }}>{selected.validityDays} days</strong></div>
                    <div className="visa-fact-card"><p style={{ fontSize: 11, textTransform: 'uppercase', fontWeight: 700, color: '#94A3B8', margin: '0 0 6px' }}>Stay</p><strong style={{ fontSize: 16 }}>{selected.stayDays} days</strong></div>
                    <div className="visa-fact-card"><p style={{ fontSize: 11, textTransform: 'uppercase', fontWeight: 700, color: '#94A3B8', margin: '0 0 6px' }}>Entry</p><strong style={{ fontSize: 16 }}>{selected.entryType === 'single' ? 'Single' : 'Multiple'}</strong></div>
                    <div className="visa-fact-card"><p style={{ fontSize: 11, textTransform: 'uppercase', fontWeight: 700, color: '#94A3B8', margin: '0 0 6px' }}>Applied via</p><strong style={{ fontSize: 16 }}>{selected.routeType === 'evisa' ? 'E-visa' : 'Embassy / VAC'}</strong></div>
                  </div>
                </div>
              )}

              {tab === 'price' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 12 }}>
                  <p style={{ ...muted, gridColumn: '1 / -1', marginBottom: -4 }}>Fees the government itself charges — our eligibility check is free and separate from these.</p>
                  {selected.priceNotes.map(({ label, detail }) => (
                    <div key={label} className="visa-fact-card">
                      <strong style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}><CheckCircle2 size={14} color="#0EA772" />{label}</strong>
                      <p style={{ ...muted, marginTop: 6 }}>{detail}</p>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'documents' && (
                <div style={{ display: 'grid', gap: 2 }}>
                  <p style={{ ...muted, marginBottom: 10 }}>For {nationality} nationals applying for this {selected.categoryLabel.toLowerCase()} visa, you'll need:</p>
                  {selected.documents.map((d) => (
                    <div key={d} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 0', borderTop: '1px solid #EEF2F7' }}>
                      <FileText size={16} color="#1A56DB" /><span style={{ fontSize: 13.5 }}>{d}</span>
                    </div>
                  ))}
                  <p style={{ fontSize: 12, color: '#94A3B8', marginTop: 12 }}>
                    This is general guidance. Visa rules and required documents are set by each government, can differ by nationality,
                    and change without notice — our team confirms what applies to you when we review your check.
                  </p>
                </div>
              )}

              {tab === 'how' && (
                <div style={{ display: 'grid', gap: 2 }}>
                  <p style={{ ...muted, marginBottom: 10 }}>How this {destination} {selected.categoryLabel.toLowerCase()} application actually works:</p>
                  {selected.howToApply.map((step, i) => (
                    <div key={step} style={{ display: 'flex', gap: 14, padding: '14px 0', borderTop: '1px solid #EEF2F7' }}>
                      <span className="visa-how-num" style={{ flexShrink: 0 }}>{i + 1}</span>
                      <span style={{ fontSize: 13.5, color: '#334155', paddingTop: 4 }}>{step}</span>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'important' && (
                <div style={{ display: 'grid', gap: 2 }}>
                  {selected.importantThings.map((t) => (
                    <div key={t} style={{ display: 'flex', gap: 10, padding: '14px 0', borderTop: '1px solid #EEF2F7' }}>
                      <ShieldCheck size={16} color="#1A56DB" style={{ flexShrink: 0, marginTop: 1 }} /><span style={{ fontSize: 13.5, color: '#334155' }}>{t}</span>
                    </div>
                  ))}
                  <p style={{ fontSize: 12, color: '#94A3B8', marginTop: 12 }}>Visa approval is solely at the discretion of {destination}'s immigration authority, and processing times are estimates, not guarantees.</p>
                </div>
              )}

              {tab === 'faqs' && (
                <div style={{ display: 'grid', gap: 18 }}>
                  {selected.faqs.map(({ q, a }) => (
                    <div key={q}><strong style={{ fontSize: 14 }}>{q}</strong><p style={{ ...muted, marginTop: 6 }}>{a}</p></div>
                  ))}
                </div>
              )}
            </div>

            <aside className="visa-summary-card">
              <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: '#0EA772', textTransform: 'uppercase' }}>
                Free eligibility check
              </p>
              <p style={{ ...muted, fontSize: 13 }}>
                Upload your documents and we'll tell you whether you're eligible to apply for this {destination} {selected.categoryLabel.toLowerCase()} visa — no payment, no account needed.
              </p>
              <Link to={`/visa/apply?sku=${encodeURIComponent(selectedCode)}`} className="visa-pill-btn" style={{ width: '100%', justifyContent: 'center', fontSize: 15.5, padding: 15 }}>
                Start your free eligibility check
              </Link>
              <p style={{ margin: 0, fontSize: 11, color: '#94A3B8', textAlign: 'center' }}>This checks your eligibility only — it is not the official visa application.</p>
            </aside>
          </div>
        </>
      ) : (
        <p style={muted}>Loading…</p>
      )}

      {error && <div className="form-error" role="alert">{error}</div>}
      <WhatsAppButton />
    </section>
  );
}

// ─── Application wizard — anyone can apply as a guest: email mandatory, no account or payment
// needed. Submitting hands the application to our team for a free eligibility review. Rendered
// standalone (see App.tsx: /visa/apply bypasses the authenticated-shell gate), so it works
// identically for a guest and an already-signed-in buyer. ──────────────────────────────────────

type WizardStep = 1 | 2 | 3;
const WIZARD_STEPS: Array<[WizardStep, string]> = [
  [1, 'Traveler & passport'], [2, 'Photo & documents'], [3, 'Review & submit'],
];

/** What the server accepts (see ALLOWED_UPLOAD_MIME / MAX_UPLOAD_BYTES in the backend). */
const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
const MIME_BY_EXTENSION: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic' };
const DOC_ACCEPT = '.pdf,.jpg,.jpeg,.png,.heic,application/pdf,image/jpeg,image/png,image/heic';
const IMAGE_ACCEPT = '.jpg,.jpeg,.png,.heic,image/jpeg,image/png,image/heic';

/** Browsers often report an empty type for HEIC (and sometimes PDF) — fall back to the extension
 *  instead of guessing "image/jpeg", which the server would then store under the wrong type. */
function uploadMime(f: File): string | null {
  const fromType = f.type.toLowerCase();
  if (Object.values(MIME_BY_EXTENSION).includes(fromType)) return fromType;
  return MIME_BY_EXTENSION[f.name.split('.').pop()?.toLowerCase() ?? ''] ?? null;
}
function fileProblem(f: File, imagesOnly = false): string | null {
  const mime = uploadMime(f);
  if (!mime || (imagesOnly && mime === 'application/pdf')) return `${f.name}: use ${imagesOnly ? 'a JPG, PNG or HEIC image' : 'a PDF, JPG, PNG or HEIC file'}.`;
  if (f.size > UPLOAD_MAX_BYTES) return `${f.name} is larger than 10 MB — try a smaller or lower-resolution copy.`;
  return null;
}

interface TravelerForm { name: string; dateOfBirth: string; passportNumber: string; nationality: string; email: string; phone: string }
/** Survives a refresh (per visa, per tab) so a reload doesn't throw away a half-done check. Files
 *  themselves can't be kept by the browser — only which ones were already uploaded. Cleared on submit. */
interface WizardDraft { orderId: string | null; token: string | null; step: WizardStep; traveler: TravelerForm; passportName: string; photoName: string; supportingNames: string[] }
const draftKey = (skuCode: string) => `visa.wizard.${skuCode}`;
function loadDraft(skuCode: string): WizardDraft | null {
  try { const raw = sessionStorage.getItem(draftKey(skuCode)); return raw ? (JSON.parse(raw) as WizardDraft) : null; } catch { return null; }
}

export function VisaApplicationWizard() {
  const [params] = useSearchParams();
  const skuCode = params.get('sku') ?? '';
  const initial = useMemo(() => loadDraft(skuCode), [skuCode]);
  const [step, setStep] = useState<WizardStep>(initial?.step ?? 1);
  const [orderId, setOrderId] = useState<string | null>(initial?.orderId ?? null);
  const [guestAccessToken, setGuestAccessToken] = useState<string | null>(initial?.token ?? null);
  const [sku, setSku] = useState<VisaSku | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [traveler, setTraveler] = useState<TravelerForm>(initial?.traveler ?? { name: '', dateOfBirth: '', passportNumber: '', nationality: '', email: sessionEmail() ?? '', phone: '' });
  const [passportFile, setPassportFile] = useState<File | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [supportingFiles, setSupportingFiles] = useState<File[]>([]);
  // Names of files already stored on the server — so Back/Next or a retry never uploads twice.
  const [passportName, setPassportName] = useState(initial?.passportName ?? '');
  const [photoName, setPhotoName] = useState(initial?.photoName ?? '');
  const [supportingNames, setSupportingNames] = useState<string[]>(initial?.supportingNames ?? []);
  const [passportAnalysis, setPassportAnalysis] = useState<{ score: number } | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [statusUrl, setStatusUrl] = useState('');

  const signedIn = !!tokenFrom(SESSION_KEY);
  const orderHeaders = (token = guestAccessToken) => (!signedIn && token ? { 'x-order-token': token } : undefined);

  useEffect(() => {
    if (!skuCode) return;
    buyerApi<{ sku: VisaSku }>(`/visa/catalog/sku/${encodeURIComponent(skuCode)}`).then((d) => setSku(d.sku)).catch(() => setSku(null));
  }, [skuCode]);
  // The nationality the applicant searched with is almost always their own.
  useEffect(() => {
    if (sku && !traveler.nationality) setTraveler((t) => ({ ...t, nationality: sku.nationality }));
  }, [sku]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!skuCode || submitted) return;
    const draft: WizardDraft = { orderId, token: guestAccessToken, step, traveler, passportName, photoName, supportingNames };
    try { sessionStorage.setItem(draftKey(skuCode), JSON.stringify(draft)); } catch { /* storage full/blocked — just no resume */ }
  }, [skuCode, submitted, orderId, guestAccessToken, step, traveler, passportName, photoName, supportingNames]);

  if (!skuCode) return <Navigate to="/visa" replace />;

  function startOver() {
    sessionStorage.removeItem(draftKey(skuCode));
    window.location.reload();
  }

  /** A 409 means this check was already submitted (e.g. from another tab) — nothing to resume. */
  function handleError(e: unknown) {
    const err = e as Error & { code?: string; status?: number };
    if (err.code === 'ALREADY_SUBMITTED' || err.status === 404) sessionStorage.removeItem(draftKey(skuCode));
    setError(err.message);
  }

  async function upload(id: string, kind: 'passport' | 'photo' | 'supporting', f: File, token: string | null) {
    const imageBase64 = await fileToBase64(f);
    return buyerApi<{ analysis: { score: number } | null }>(`/visa/orders/${id}/documents`, {
      body: { kind, fileName: f.name, mimeType: uploadMime(f), imageBase64 }, headers: orderHeaders(token),
    });
  }

  async function submitStep1() {
    const t = traveler;
    if (!t.name || !t.dateOfBirth || !t.passportNumber || !t.nationality || !t.email || !t.phone) {
      setError('Fill in every field, including your email and phone number.'); return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t.email)) { setError('Enter a valid email address — we send your result there.'); return; }
    if (!passportFile && !passportName) { setError('Upload a photo or scan of your passport — our team needs it to check your eligibility.'); return; }
    if (passportFile) { const p = fileProblem(passportFile); if (p) { setError(p); return; } }
    setBusy(true); setError('');
    try {
      const travelerDetails = { name: t.name, dateOfBirth: t.dateOfBirth, passportNumber: t.passportNumber, nationality: t.nationality, phone: t.phone };
      let id = orderId, token = guestAccessToken;
      if (!id) {
        const res = await buyerApi<{ order: { id: string }; guestAccessToken: string | null }>('/visa/orders', { body: { skuCode, email: t.email, travelerDetails } });
        id = res.order.id; token = res.guestAccessToken;
        setOrderId(id); setGuestAccessToken(token);
      } else {
        await buyerApi(`/visa/orders/${id}`, { method: 'PATCH', body: { travelerDetails }, headers: orderHeaders(token) });
      }
      if (passportFile && passportFile.name !== passportName) {
        const res = await upload(id, 'passport', passportFile, token);
        setPassportName(passportFile.name);
        setPassportAnalysis(res.analysis ?? null);
      }
      setStep(2);
    } catch (e) { handleError(e); } finally { setBusy(false); }
  }

  async function submitStep2() {
    if (!orderId) return;
    if (photoFile) { const p = fileProblem(photoFile, true); if (p) { setError(p); return; } }
    for (const f of supportingFiles) { const p = fileProblem(f); if (p) { setError(p); return; } }
    setBusy(true); setError('');
    try {
      if (photoFile && photoFile.name !== photoName) {
        await upload(orderId, 'photo', photoFile, guestAccessToken);
        setPhotoName(photoFile.name);
      }
      const done = [...supportingNames];
      for (const f of supportingFiles) {
        if (done.includes(f.name)) continue;
        await upload(orderId, 'supporting', f, guestAccessToken);
        done.push(f.name);
        setSupportingNames([...done]);
      }
      setStep(3);
    } catch (e) { handleError(e); } finally { setBusy(false); }
  }

  async function submitForReview() {
    if (!orderId) return;
    setBusy(true); setError('');
    try {
      const res = await buyerApi<{ statusUrl: string }>(`/visa/orders/${orderId}/submit`, { body: {}, headers: orderHeaders() });
      sessionStorage.removeItem(draftKey(skuCode));
      setStatusUrl(res.statusUrl);
      setSubmitted(true);
    } catch (e) { handleError(e); } finally { setBusy(false); }
  }

  const backButton = (to: WizardStep) => (
    <button type="button" className="visa-ghost-btn" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '0 0 18px', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: 14 }} disabled={busy} onClick={() => { setError(''); setStep(to); }}>
      <ArrowLeft size={15} /> Back
    </button>
  );
  const stored = (name: string) => (
    <span style={{ fontSize: 12, color: '#0EA772', fontWeight: 700 }}>Uploaded: {name} — choose a file to replace it</span>
  );

  return (
    <div className="visa-wizard-shell">
      <div className="visa-wizard-topbar">
        <div style={{ maxWidth: 620, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '18px 24px' }}>
          <Link to="/visa" style={{ textDecoration: 'none' }}><Brand /></Link>
          {orderId && <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#0EA772', fontWeight: 700 }}><CheckCircle2 size={13} />Saved</span>}
        </div>
        {sku && (
          <div className="visa-wizard-trip">
            <strong className="visa-ink">{sku.destination} — {sku.categoryLabel}</strong>
            <span>·</span>
            <span style={{ color: '#0EA772', fontWeight: 700 }}>Free eligibility check</span>
          </div>
        )}
      </div>

      <div style={{ maxWidth: 560, margin: '0 auto', padding: '44px 24px 72px' }}>
        {error && <div className="form-error" role="alert" style={{ marginBottom: 20 }}>{error}</div>}
        {initial?.orderId && !submitted && step === initial.step && (
          <p style={{ ...muted, fontSize: 12.5, background: '#F8FAFC', borderRadius: 10, padding: '10px 12px', marginBottom: 18 }}>
            We kept your progress. <button type="button" onClick={startOver} style={{ background: 'none', border: 'none', color: '#1A56DB', fontWeight: 700, cursor: 'pointer', padding: 0 }}>Start over instead</button>
          </p>
        )}

        {!submitted && (
          <div className="visa-dots">
            {WIZARD_STEPS.map(([n]) => <span key={n} className={`visa-dot${step >= n ? ' on' : ''}`} />)}
          </div>
        )}

        {submitted ? (
          <div style={{ textAlign: 'center' }}>
            <span className="visa-step-icon"><CheckCircle2 size={28} color="#0EA772" /></span>
            <h1 style={{ fontSize: 23, marginBottom: 8 }}>You're all set</h1>
            <p style={{ margin: '0 0 24px', fontSize: 14, color: '#94A3B8' }}>
              We've received your free eligibility check for {sku?.destination}. We'll email {traveler.email} once it's reviewed — usually within a couple of days.
            </p>
            <div style={{ background: '#fff', borderRadius: 16, padding: 20, textAlign: 'left', marginBottom: 18 }}>
              <strong style={{ fontSize: 14 }}>Save this link to check your status any time:</strong>
              <p style={{ fontSize: 13, color: '#1A56DB', wordBreak: 'break-all', margin: '8px 0 0' }}>{statusUrl}</p>
            </div>
            <Link to={statusUrl.replace(/^https?:\/\/[^/]+/, '')} className="visa-pill-btn" style={{ width: '100%', justifyContent: 'center', padding: 16, fontSize: 16 }}>Check status now</Link>
            <Link to="/visa" className="visa-ghost-btn" style={{ display: 'block', margin: '12px auto 0' }}>Back to search</Link>
          </div>
        ) : (
          <>
            {step === 1 && (
              <>
                <div style={{ textAlign: 'center' }}>
                  <span className="visa-step-icon"><FileText size={28} color="#1A56DB" /></span>
                  <h1 style={{ fontSize: 23, marginBottom: 8 }}>Traveler details & passport</h1>
                  <p style={{ margin: '0 0 28px', fontSize: 14, color: '#94A3B8' }}>Enter these exactly as they appear in the passport.</p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'left' }}>
                  <p style={{ ...muted, fontSize: 12.5, background: '#EFF6FF', borderRadius: 10, padding: '10px 12px' }}>
                    This is a free eligibility check — no payment and no account needed. We'll only use your email and phone to send you the result and follow up.
                  </p>
                  <label className="visa-field-label">Email (we'll send your result here)<input type="email" autoComplete="email" value={traveler.email} onChange={(e) => setTraveler({ ...traveler, email: e.target.value })} placeholder="e.g. jane@example.com" /></label>
                  <label className="visa-field-label">Phone / WhatsApp number (with country code)<input type="tel" autoComplete="tel" value={traveler.phone} onChange={(e) => setTraveler({ ...traveler, phone: e.target.value })} placeholder="e.g. +91 98765 43210" /></label>
                  <label className="visa-field-label">Full name (as on passport)<input autoComplete="name" value={traveler.name} onChange={(e) => setTraveler({ ...traveler, name: e.target.value })} placeholder="e.g. Jane Doe" /></label>
                  <label className="visa-field-label">Date of birth<input type="date" max={new Date().toISOString().slice(0, 10)} value={traveler.dateOfBirth} onChange={(e) => setTraveler({ ...traveler, dateOfBirth: e.target.value })} /></label>
                  <label className="visa-field-label">Passport number<input value={traveler.passportNumber} onChange={(e) => setTraveler({ ...traveler, passportNumber: e.target.value.toUpperCase() })} placeholder="e.g. M1234567" /></label>
                  <label className="visa-field-label">Nationality<input value={traveler.nationality} onChange={(e) => setTraveler({ ...traveler, nationality: e.target.value })} placeholder="e.g. India" /></label>
                  <label className={`visa-upload-box${passportFile || passportName ? ' filled' : ''}`}>
                    <Upload size={22} color={passportFile || passportName ? '#0EA772' : '#1A56DB'} />
                    <strong style={{ fontSize: 14 }}>{passportFile ? passportFile.name : 'Upload a photo of your passport (required)'}</strong>
                    {!passportFile && passportName ? stored(passportName) : <span style={{ fontSize: 12, color: '#94A3B8' }}>PDF, JPG, PNG or HEIC · up to 10 MB</span>}
                    <input type="file" accept={DOC_ACCEPT} style={{ display: 'none' }} onChange={(e) => setPassportFile(e.target.files?.[0] ?? null)} />
                  </label>
                  {passportAnalysis && <p style={{ ...muted, fontSize: 12 }}>Automated check: {passportAnalysis.score}/100 — not a decision, just a quick completeness check.</p>}
                  <button type="button" className="visa-pill-btn" style={{ justifyContent: 'center', padding: 16, fontSize: 16, marginTop: 6 }} disabled={busy} onClick={() => void submitStep1()}>{busy ? 'Saving…' : 'Next'}</button>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                {backButton(1)}
                <div style={{ textAlign: 'center' }}>
                  <span className="visa-step-icon"><Users size={28} color="#1A56DB" /></span>
                  <h1 style={{ fontSize: 23, marginBottom: 8 }}>Photo & supporting documents</h1>
                  <p style={{ margin: '0 0 28px', fontSize: 14, color: '#94A3B8' }}>A clear, recent passport-style photo works best. Both are optional, but they help our team.</p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <label className={`visa-upload-box${photoFile || photoName ? ' filled' : ''}`}>
                    <Upload size={22} color={photoFile || photoName ? '#0EA772' : '#1A56DB'} /><strong style={{ fontSize: 14 }}>{photoFile ? photoFile.name : 'Upload a passport-style photo'}</strong>
                    {!photoFile && photoName ? stored(photoName) : <span style={{ fontSize: 12, color: '#94A3B8' }}>JPG, PNG or HEIC · up to 10 MB</span>}
                    <input type="file" accept={IMAGE_ACCEPT} style={{ display: 'none' }} onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} />
                  </label>
                  <label className={`visa-upload-box${supportingFiles.length || supportingNames.length ? ' filled' : ''}`}>
                    <FileText size={22} color={supportingFiles.length || supportingNames.length ? '#0EA772' : '#1A56DB'} />
                    <strong style={{ fontSize: 14 }}>{supportingFiles.length ? `${supportingFiles.length} file(s) selected` : 'Optional: other required documents'}</strong>
                    <span style={{ fontSize: 12, color: '#94A3B8' }}>
                      {supportingNames.length ? `Already uploaded: ${supportingNames.join(', ')}` : sku?.documents?.length ? `e.g. ${sku.documents.slice(1, 3).join('; ')}` : 'PDF, JPG, PNG or HEIC · up to 10 MB each'}
                    </span>
                    <input type="file" multiple accept={DOC_ACCEPT} style={{ display: 'none' }} onChange={(e) => setSupportingFiles(Array.from(e.target.files ?? []))} />
                  </label>
                  <button type="button" className="visa-pill-btn" style={{ justifyContent: 'center', padding: 16, fontSize: 16, marginTop: 6 }} disabled={busy} onClick={() => void submitStep2()}>{busy ? 'Uploading…' : 'Next'}</button>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                {backButton(2)}
                <div style={{ textAlign: 'center' }}>
                  <span className="visa-step-icon"><CheckCircle2 size={28} color="#1A56DB" /></span>
                  <h1 style={{ fontSize: 23, marginBottom: 8 }}>Review & submit</h1>
                  <p style={{ margin: '0 0 28px', fontSize: 14, color: '#94A3B8' }}>Make sure everything matches your passport exactly — you can't change it after submitting.</p>
                </div>
                <div style={{ background: '#fff', borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left' }}>
                  <div style={{ fontSize: 15 }}><strong>{traveler.name}</strong></div>
                  <div style={{ fontSize: 13.5, color: '#5B6472' }}>Date of birth: {traveler.dateOfBirth}</div>
                  <div style={{ fontSize: 13.5, color: '#5B6472' }}>Passport number: {traveler.passportNumber}</div>
                  <div style={{ fontSize: 13.5, color: '#5B6472' }}>Nationality: {traveler.nationality}</div>
                  <div style={{ fontSize: 13.5, color: '#5B6472' }}>Email: {traveler.email} · Phone: {traveler.phone}</div>
                  <div style={{ height: 1, background: '#EEF2F7', margin: '6px 0' }} />
                  {([['Passport', passportName], ['Photo', photoName]] as const).map(([label, name]) => (
                    <span key={label} style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, color: name ? '#0EA772' : '#94A3B8', fontWeight: 700 }}>
                      {name ? <CheckCircle2 size={15} /> : <XCircle size={15} />} {label} {name ? `— ${name}` : 'not uploaded'}
                    </span>
                  ))}
                  {supportingNames.length > 0 && (
                    <span style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, color: '#0EA772', fontWeight: 700 }}>
                      <CheckCircle2 size={15} /> {supportingNames.length} supporting document{supportingNames.length === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
                <button type="button" className="visa-pill-btn" style={{ width: '100%', justifyContent: 'center', padding: 16, fontSize: 16, marginTop: 18 }} disabled={busy} onClick={() => void submitForReview()}>{busy ? 'Submitting…' : 'Submit for free eligibility check'}</button>
              </>
            )}
          </>
        )}
      </div>
      <WhatsAppButton />
    </div>
  );
}

// ─── Status check (public, no login) — the link a guest gets by email after submitting ──────

interface GuestOrder {
  id: string; destination: string; categoryLabel: string; status: string; eligibilityNotes?: string; createdAt: string; updatedAt?: string;
}

export function VisaStatusPage() {
  const [params] = useSearchParams();
  const id = params.get('id') ?? '';
  const token = params.get('token') ?? '';
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    buyerApi<{ order: GuestOrder }>(`/visa/orders/${id}`, { headers: token ? { 'x-order-token': token } : undefined })
      .then((d) => setOrder(d.order))
      .catch((e: Error & { status?: number }) => setError(e.status === 404
        ? "We couldn't find this check. Open the link from your confirmation email exactly as sent, or message us on WhatsApp."
        : e.message));
  }, [id, token]);

  if (!id) return <Navigate to="/visa" replace />;

  return (
    <section className="page" style={{ maxWidth: 560, margin: '0 auto', padding: '26px 24px 64px' }}>
      <Link to="/visa" className="back-link"><ArrowLeft size={15} /> Visa eligibility check</Link>
      <h1 style={{ fontSize: 26, margin: '14px 0 20px' }}>Your eligibility check</h1>
      {error && <div className="form-error" role="alert">{error}</div>}
      {!order && !error && <p style={muted}>Loading…</p>}
      {order && (
        <div className="settings-card" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <strong style={{ fontSize: 16 }}>{order.destination} — {order.categoryLabel}</strong>
            <StatusPill status={order.status} />
          </div>
          <p style={muted}>Submitted {new Date(order.createdAt).toLocaleDateString()}{order.status !== 'submitted' && order.updatedAt ? ` · updated ${new Date(order.updatedAt).toLocaleDateString()}` : ''}</p>
          {order.status === 'created' && <p style={muted}>This check hasn't been submitted yet. Go back to the form to finish it, or start a new one from the search page.</p>}
          {order.status === 'submitted' && <p style={muted}>We're reviewing your documents — we'll email you as soon as there's a result. No action needed from you right now.</p>}
          {order.eligibilityNotes && (
            <div style={{ background: '#F8FAFC', borderRadius: 10, padding: '12px 14px' }}>
              <strong style={{ fontSize: 13 }}>Note from our team</strong>
              <p style={{ ...muted, marginTop: 6, whiteSpace: 'pre-wrap' }}>{order.eligibilityNotes}</p>
            </div>
          )}
          {order.status === 'eligible' && (
            <div style={{ background: '#ECFDF5', borderRadius: 10, padding: '12px 14px' }}>
              <strong style={{ fontSize: 13, color: '#065F46' }}>What to do next</strong>
              <p style={{ ...muted, marginTop: 6 }}>
                You can go ahead and apply for your {order.destination} visa through the official channel. Keep the documents you sent us
                ready — the application will ask for the same ones. Want help with the application itself? Message us on WhatsApp.
              </p>
            </div>
          )}
          {order.status === 'not_eligible' && (
            <div style={{ background: '#FEF2F2', borderRadius: 10, padding: '12px 14px' }}>
              <strong style={{ fontSize: 13, color: '#991B1B' }}>What this means</strong>
              <p style={{ ...muted, marginTop: 6 }}>
                Based on what you sent, we don't recommend applying right now — a refusal can affect future applications. Message us on
                WhatsApp and we'll explain what would need to change, or check another visa type or destination.
              </p>
            </div>
          )}
        </div>
      )}
      <WhatsAppButton />
    </section>
  );
}

// ─── My Applications (buyer, inside the authenticated app) ──────────────────────

interface OrderSummary {
  id: string; destination: string; nationality: string; categoryLabel: string; tierLabel: string;
  price: number; currency: string; status: string; eligibilityNotes?: string; createdAt: string;
}

export function VisaOrdersPage() {
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    buyerApi<{ orders: OrderSummary[] }>('/visa/orders').then((d) => setOrders(d.orders)).catch((e: Error) => setError(e.message));
  }, []);
  return (
    <section className="page">
      <div className="page-title"><div><p>Free eligibility check</p><h1>My Applications</h1></div></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div style={{ display: 'grid', gap: 12 }}>
        {orders?.length === 0 && <p style={muted}>No eligibility checks yet. <Link to="/visa">Check a destination</Link></p>}
        {orders?.map((o) => (
          <article key={o.id} className="settings-card" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <ShieldCheck size={20} color="#1A56DB" />
            <div style={{ flex: 1, minWidth: 180 }}>
              <strong>{o.destination} — {o.categoryLabel}</strong>
              <p style={muted}>{o.nationality} · {new Date(o.createdAt).toLocaleDateString()}</p>
              {o.eligibilityNotes && <p style={{ ...muted, marginTop: 4 }}>{o.eligibilityNotes}</p>}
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
  id: string; destination: string; nationality: string; categoryLabel: string; tierLabel: string; status: string;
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <strong>{o.destination} — {o.categoryLabel} ({o.tierLabel}) · {o.travelerDetails?.name ?? 'Traveler details pending'}</strong>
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
interface AdminOrder {
  id: string; destination: string; nationality: string; categoryLabel: string; tierLabel: string; email: string;
  status: string; paymentStatus: 'unpaid' | 'paid'; assignedVendorId?: string; eligibilityNotes?: string;
  travelerDetails?: { name: string; dateOfBirth: string; passportNumber: string; nationality: string; phone?: string };
  documents: { passportPath?: string; photoPath?: string; supportingPaths?: string[] };
  createdAt?: string;
}

/** Opens one of an applicant's uploaded files in a new tab. The file route needs the admin's
 *  bearer token, so it can't be a plain link — fetch it, then open the bytes as a blob URL. */
function DocButton({ orderId, which, label, present, onError }: { orderId: string; which: string; label: string; present: boolean; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  if (!present) {
    return <span style={{ fontSize: 12, color: '#991B1B', background: '#FEF2F2', borderRadius: 6, padding: '4px 8px' }}>{label} missing</span>;
  }
  async function open() {
    // Open the tab synchronously (inside the click) so popup blockers allow it, then fill it in.
    const tab = window.open('', '_blank');
    setBusy(true);
    try {
      const t = tokenFrom(SESSION_KEY);
      const res = await fetch(`${API_BASE_URL}/admin/visa-orders/${encodeURIComponent(orderId)}/documents/${which}`, {
        headers: t ? { authorization: `Bearer ${t}` } : {},
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.error?.message ?? `Could not open ${label.toLowerCase()} (${res.status})`);
      }
      const url = URL.createObjectURL(await res.blob());
      if (tab) tab.location.href = url; else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      tab?.close();
      onError((e as Error).message);
    } finally { setBusy(false); }
  }
  return (
    <button type="button" onClick={() => void open()} disabled={busy}
      style={{ fontSize: 12, fontWeight: 700, color: '#1A56DB', background: '#EFF6FF', border: 'none', borderRadius: 6, padding: '5px 10px', cursor: 'pointer' }}>
      {busy ? 'Opening…' : `View ${label.toLowerCase()}`}
    </button>
  );
}

export function AdminVisaPage() {
  const [vendors, setVendors] = useState<AdminVendor[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [autoAssignEnabled, setAutoAssignEnabled] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [newVendor, setNewVendor] = useState({ name: '', contactEmail: '', countries: '' });
  const [inviteByVendor, setInviteByVendor] = useState<Record<string, { email: string; name: string }>>({});
  const [assignByOrder, setAssignByOrder] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [checkFilter, setCheckFilter] = useState<'submitted' | 'eligible' | 'not_eligible' | 'all'>('submitted');
  const [checkSearch, setCheckSearch] = useState('');
  const [notice, setNotice] = useState('');

  const load = () => Promise.all([
    buyerApi<{ vendors: AdminVendor[] }>('/admin/vendors').then((d) => setVendors(d.vendors)),
    buyerApi<{ orders: AdminOrder[] }>('/admin/visa-orders').then((d) => setOrders(d.orders)),
    buyerApi<{ autoAssignEnabled: boolean }>('/admin/visa-settings').then((d) => setAutoAssignEnabled(d.autoAssignEnabled)),
  ]).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);

  async function toggleAutoAssign() {
    setError(''); setNotice('');
    const next = !autoAssignEnabled;
    try {
      await buyerApi('/admin/visa-settings', { body: { autoAssignEnabled: next } });
      setAutoAssignEnabled(next);
    } catch (e) { setError((e as Error).message); }
  }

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


  async function assign(orderId: string) {
    setError(''); setNotice('');
    const vendorId = assignByOrder[orderId];
    if (!vendorId) { setError('Pick a vendor first.'); return; }
    try {
      await buyerApi(`/admin/visa-orders/${orderId}/assign`, { body: { vendorId } });
      await load();
    } catch (e) { setError((e as Error).message); }
  }

  async function review(orderId: string, eligibilityStatus: 'eligible' | 'not_eligible') {
    setError(''); setNotice('');
    try {
      await buyerApi(`/admin/visa-orders/${orderId}/review`, { body: { eligibilityStatus, notes: reviewNotes[orderId] ?? orders.find((o) => o.id === orderId)?.eligibilityNotes ?? '' } });
      setNotice(`Marked ${eligibilityStatus === 'eligible' ? 'eligible' : 'not eligible'} — the applicant has been emailed.`);
      await load();
    } catch (e) { setError((e as Error).message); }
  }

  const FREE_CHECK = ['submitted', 'eligible', 'not_eligible'];
  const checks = orders
    .filter((o) => FREE_CHECK.includes(o.status) && (checkFilter === 'all' || o.status === checkFilter))
    .filter((o) => {
      const q = checkSearch.trim().toLowerCase();
      if (!q) return true;
      return [o.travelerDetails?.name, o.email, o.travelerDetails?.phone, o.travelerDetails?.passportNumber, o.destination, o.id]
        .some((v) => v?.toLowerCase().includes(q));
    })
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  const countOf = (s: string) => orders.filter((o) => o.status === s).length;
  const drafts = countOf('created');
  const marketplace = orders.filter((o) => !FREE_CHECK.includes(o.status) && o.status !== 'created');

  return (
    <section className="page">
      <div className="page-title"><div><p>Platform admin</p><h1>Visa eligibility checks</h1></div></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {notice && <p style={{ ...muted, color: '#065F46' }}>{notice}</p>}

      <article className="panel">
        <h2>Eligibility checks ({countOf('submitted')} waiting)</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
          {([['submitted', 'Waiting'], ['eligible', 'Eligible'], ['not_eligible', 'Not eligible'], ['all', 'All']] as const).map(([k, label]) => (
            <button key={k} type="button" className={`visa-pill-ghost${checkFilter === k ? ' active' : ''}`} onClick={() => setCheckFilter(k)}>
              {label} ({k === 'all' ? orders.filter((o) => FREE_CHECK.includes(o.status)).length : countOf(k)})
            </button>
          ))}
          <input placeholder="Search name, email, phone, passport…" value={checkSearch} onChange={(e) => setCheckSearch(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13, minWidth: 240, flex: 1 }} />
        </div>
        {drafts > 0 && <p style={{ ...muted, fontSize: 12, marginBottom: 10 }}>{drafts} check{drafts === 1 ? '' : 's'} started but not submitted yet (not shown).</p>}
        <div style={{ display: 'grid', gap: 14 }}>
          {checks.length === 0 && <p style={muted}>{checkFilter === 'submitted' ? 'Nothing waiting on review.' : 'No checks here.'}</p>}
          {checks.map((o) => (
            <div key={o.id} className="settings-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <strong>{o.destination} — {o.categoryLabel} · {o.travelerDetails?.name ?? 'Traveler details missing'}</strong>
                <StatusPill status={o.status} />
              </div>
              {o.travelerDetails && (
                <p style={muted}>
                  DOB {o.travelerDetails.dateOfBirth} · Passport {o.travelerDetails.passportNumber} · {o.travelerDetails.nationality}<br />
                  {o.email}
                  {o.travelerDetails.phone && <> · <a href={`https://wa.me/${o.travelerDetails.phone.replace(/[^\d]/g, '')}`} target="_blank" rel="noopener noreferrer">{o.travelerDetails.phone} (WhatsApp)</a></>}
                  {o.createdAt && <> · received {new Date(o.createdAt).toLocaleString()}</>}
                </p>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <FileCheck2 size={14} color="#64748B" />
                <DocButton orderId={o.id} which="passport" label="Passport" present={!!o.documents.passportPath} onError={setError} />
                <DocButton orderId={o.id} which="photo" label="Photo" present={!!o.documents.photoPath} onError={setError} />
                {(o.documents.supportingPaths ?? []).map((_, i) => (
                  <DocButton key={i} orderId={o.id} which={`supporting-${i}`} label={`Document ${i + 1}`} present onError={setError} />
                ))}
              </div>
              <textarea
                placeholder="Note to the applicant (optional) — shown on their status page and in the result email"
                value={reviewNotes[o.id] ?? o.eligibilityNotes ?? ''}
                onChange={(e) => setReviewNotes((m) => ({ ...m, [o.id]: e.target.value }))}
                style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13, minHeight: 60, fontFamily: 'inherit' }}
              />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {o.status !== 'eligible' && <button className="primary-button" onClick={() => void review(o.id, 'eligible')}><CheckCircle2 size={14} /> {o.status === 'submitted' ? 'Mark eligible' : 'Change to eligible'}</button>}
                {o.status !== 'not_eligible' && <button onClick={() => void review(o.id, 'not_eligible')} style={{ background: '#FEF2F2', color: '#991B1B', border: 'none', borderRadius: 8, padding: '8px 12px', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}><XCircle size={14} /> {o.status === 'submitted' ? 'Mark not eligible' : 'Change to not eligible'}</button>}
                {o.status !== 'submitted' && <span style={{ fontSize: 12, color: '#94A3B8' }}>Changing it emails the applicant again.</span>}
              </div>
            </div>
          ))}
        </div>
      </article>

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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>Paid visa orders (vendor fulfillment)</h2>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, cursor: autoAssignEnabled === null ? 'default' : 'pointer' }}>
            <input
              type="checkbox"
              checked={autoAssignEnabled ?? false}
              disabled={autoAssignEnabled === null}
              onChange={() => void toggleAutoAssign()}
            />
            Auto-assign new paid orders to the least-loaded eligible vendor
          </label>
        </div>
        <div style={{ display: 'grid', gap: 10 }}>
          {/* Free eligibility checks are handled above — this list is only the (currently unused)
              paid fulfillment path, so free checks no longer show a "confirm bank transfer" button. */}
          {marketplace.length === 0 && <p style={muted}>No paid visa orders. The site currently runs free eligibility checks only.</p>}
          {marketplace.map((o) => (
            <div key={o.id} className="activity-row" style={{ flexWrap: 'wrap', gap: 10 }}>
              <ShieldCheck size={18} />
              <div style={{ flex: 1, minWidth: 160 }}><strong>{o.destination} — {o.categoryLabel} ({o.tierLabel})</strong><span>{o.nationality} · <StatusPill status={o.status} /></span></div>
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
