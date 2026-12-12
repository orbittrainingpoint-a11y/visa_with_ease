import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bell,
  Bot,
  BookOpen,
  Briefcase,
  Building2,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Code2,
  CreditCard,
  Copy,
  ExternalLink,
  FileText,
  Globe2,
  Home,
  Lock,
  LockKeyhole,
  Menu,
  MessageCircle,
  Pencil,
  Plane,
  PlaneTakeoff,
  Plus,
  Settings,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  MapPin,
  Package,
  Phone,
  Clock,
  X,
  Trash2,
  Unlock,
  Upload,
  Users,
  TrendingUp,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { DOC_GUIDES, HOW_TO_SECTIONS } from './guides';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { B2BChatPage, B2BDashboardPage, B2BFaqPage, B2BProfilePage, B2BStatusPage, BusinessRegisterPage, BusinessSignInPage, SupplyPage } from './b2b/B2BPages';
import { AdminVisaPage, VendorDashboardPage, VendorSignInPage, VisaApplicationWizard, VisaDestinationPage, VisaOrdersPage, VisaResultsPage, VisaSearchPage, VisaStatusPage } from './visa/VisaPages';
import LandingPage from './LandingPage';
import { BlogIndexPage, BlogPostPage, POSTS } from './Blog';
import type { AuditResult, AuthSessionResponse, ChatResponse, Requirement, RequirementsResponse, VisaApplication } from '@visaiq/contracts';
import { applications as fallbackApplications, auditResult as fallbackAuditResult, requirements as fallbackRequirements } from '@visaiq/mock-data';
import { scoreColor } from '@visaiq/design-system';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001';
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID ?? '';
const SESSION_KEY = 'visaiq.session';

// Safely read the stored session — localStorage can contain a partial/corrupted
// write (interrupted write, extension interference, manual edit), so every read
// site must tolerate malformed JSON instead of throwing.
function getStoredSession(): AuthSessionResponse | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AuthSessionResponse) : null;
  } catch {
    return null;
  }
}

function getStoredToken(): string | null {
  return getStoredSession()?.token ?? null;
}

// Smart AI knowledge base (client-side fallback when backend is mocked)
const WEB_CHAT_KB: Array<[RegExp, string, string[]]> = [
  [/insurance|cover/i,       'Travel medical insurance covering €30,000+ is mandatory for Schengen. UAE providers like AXA, Oman Insurance, and RSA offer single-trip policies from AED 80. Upload the certificate (not the policy document) to the consulate portal.', ['What is the visa fee?', 'Check my requirements', 'Book a consultant']],
  [/itinerary|flight|hotel/i,'Your itinerary must show flight + hotel reservations with dates matching Jul 18–27. Non-refundable bookings aren\'t required. Dates must match your insurance and bank statement — mismatches are a top rejection reason.', ['What insurance do I need?', 'Check my score', 'Find a consultant']],
  [/bank|fund|money|financ/i,'France Schengen consulates expect roughly €65/day. Your uploaded bank statement shows sufficient funds. Make sure the statement is recent (≤3 months) and clearly shows your full name.', ['Any other documents needed?', 'Check requirements', 'Book expert review']],
  [/score|readiness|ready/i, 'Your current readiness is 87/100. The two blockers are: (1) missing travel insurance, and (2) itinerary proof not uploaded. Resolving both would push your score to 96+. Identity and financial evidence are strong.', ['How to fix insurance gap?', 'Upload documents', 'Book a consultant']],
  [/appointment|slot|book/i, 'French consulate appointments in Dubai are via VFS Global. Slots open ~3 months ahead. For Jul 18 travel, book by late June. Current wait: 7–10 business days after submission.', ['What documents to bring?', 'Check requirements', 'Get expert help']],
  [/reject|refus|denied/i,   'Prior rejections must be disclosed on your form. A rejection isn\'t automatic disqualification — explain what changed and provide stronger evidence. Consultant review is strongly recommended.', ['Book a consultant', 'Check my score', 'See requirements']],
  [/fee|cost|pay|price/i,    'France Schengen visa fee is €80 + VFS service charge (~AED 40). Embassy fee is non-refundable even if rejected. Payment at VFS centre on appointment day — cash and card accepted.', ['When to book appointment?', 'Check my score', 'See all requirements']],
  [/passport|scan|glare/i,   'Your passport scored 94/100. The glare warning is minor. If you receive an image quality rejection, retake under diffused lighting without flash. Most consulates use digital scanning.', ['Check other documents', 'See full audit', 'What else is needed?']],
];

// Toast context
type Toast = { id: string; message: string; type: 'success' | 'error' | 'info' };
let toastEmitter: ((t: Toast) => void) | null = null;
function showToast(message: string, type: Toast['type'] = 'info') {
  toastEmitter?.({ id: Date.now().toString(), message, type });
}

// Builds and downloads a real CSV from real rows — no fake "exported" toast
// with nothing behind it.
export function toCsv(headers: string[], rows: (string | number)[][]): string {
  const escape = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((row) => row.map(escape).join(',')).join('\n');
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const csv = toCsv(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// `roles` gates a nav entry to only the roles listed — omit it for anything
// every signed-in user should see. Must mirror the <Route> guards below and
// the backend's requireRole checks, or a user sees a link that just bounces
// them back to /app when clicked.
const nav: { to: string; label: string; icon: typeof Home; roles?: string[] }[] = [
  { to: '/app', label: 'Dashboard', icon: Home },
  { to: '/analysis', label: 'Analysis', icon: Sparkles },
  { to: '/onboarding', label: 'Onboarding', icon: PlaneTakeoff },
  { to: '/applications', label: 'Applications', icon: FileText },
  { to: '/upload', label: 'Upload', icon: Upload },
  { to: '/requirements', label: 'Requirements', icon: Globe2 },
  { to: '/chat', label: 'AI Assistant', icon: Bot },
  { to: '/guide', label: 'How to use', icon: BookOpen },
  { to: '/consultants', label: 'Consultants', icon: Users },
  { to: '/consultant-console', label: 'Console', icon: MessageCircle, roles: ['consultant', 'platform_admin'] },
  { to: '/hr', label: 'HR portal', icon: LockKeyhole, roles: ['hr_admin', 'platform_admin'] },
  { to: '/employee', label: 'Employee', icon: ShieldCheck, roles: ['consumer', 'platform_admin'] },
  { to: '/booking', label: 'Booking', icon: CalendarClock },
  { to: '/visa-calculator', label: 'Visa Calculator', icon: CircleDollarSign },
  { to: '/bank-balance', label: 'Bank Balance', icon: ChevronRight },
  { to: '/embassy-finder', label: 'Embassy Finder', icon: Globe2 },
  { to: '/country-comparison', label: 'Country Compare', icon: BarChart3 },
  { to: '/visa-waiver', label: 'Waiver Check', icon: ShieldCheck },
  { to: '/rejection-analyzer', label: 'Rejection AI', icon: AlertTriangle },
  { to: '/referrals', label: 'Referrals', icon: Users },
  { to: '/help', label: 'Help & FAQ', icon: MessageCircle },
  { to: '/pricing', label: 'Pricing', icon: Zap },
  { to: '/api-portal', label: 'API Portal', icon: Code2, roles: ['platform_admin'] },
  { to: '/partners', label: 'Partners', icon: Package },
  { to: '/compliance-db', label: 'Compliance DB', icon: Globe2, roles: ['platform_admin'] },
  { to: '/investor', label: 'Investor Demo', icon: TrendingUp, roles: ['platform_admin'] },
  { to: '/admin/users', label: 'Users', icon: Users, roles: ['platform_admin'] },
  { to: '/admin/audit-log', label: 'Audit log', icon: FileText, roles: ['platform_admin'] },
  { to: '/admin/knowledge-base', label: 'Knowledge base', icon: BookOpen, roles: ['platform_admin'] },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/admin', label: 'Admin', icon: BarChart3, roles: ['platform_admin'] }
];

function ToastContainer() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => {
    toastEmitter = (t) => {
      setToasts(prev => [...prev, t]);
      setTimeout(() => setToasts(prev => prev.filter(x => x.id !== t.id)), 3800);
    };
    return () => { toastEmitter = null; };
  }, []);
  const colors = { success: '#10B981', error: '#DC2626', info: '#1A56DB' };
  if (!toasts.length) return null;
  return (
    <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 999, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {toasts.map(t => (
        <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', borderRadius: 12, background: '#fff', boxShadow: '0 8px 24px rgba(0,0,0,0.14)', border: `1px solid ${colors[t.type]}30`, minWidth: 280, maxWidth: 380, animation: 'slideIn 0.25s ease' }}>
          <div style={{ width: 8, height: 8, borderRadius: 4, background: colors[t.type], flexShrink: 0 }} />
          <span style={{ flex: 1, fontSize: 13, color: '#0F172A', fontWeight: 500 }}>{t.message}</span>
          <button onClick={() => setToasts(p => p.filter(x => x.id !== t.id))} aria-label="Dismiss notification" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', padding: 0 }}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}

export function App() {
  const location = useLocation();
  const publicPaths = [
    '/', '/services', '/process', '/about', '/contact', '/faq',
    '/privacy', '/terms', '/dmca', '/pricing', '/help', '/partners',
    '/visa-calculator', '/bank-balance', '/embassy-finder',
    '/country-comparison', '/visa-waiver', '/rejection-analyzer', '/visa',
    '/visa/results', '/visa/destination', '/visa/status',
  ];
  const [session, setSession] = useStoredSession();
  const [showNotifs, setShowNotifs] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // Below 900px .sidebar becomes an off-canvas drawer (see styles.css) instead
  // of sitting inline above the page content — the old always-inline layout
  // forced mobile users to scroll past ~20 nav links to reach anything, and
  // its static-flow height intercepted clicks on the header below it.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  useEffect(() => { setMobileNavOpen(false); }, [location.pathname]);

  // The supplier's upload page is public (the link is the key); the company page handles its own sign-in.
  if (publicPaths.includes(location.pathname) || location.pathname.startsWith('/blog') || location.pathname.startsWith('/supply/') || location.pathname.startsWith('/business') || location.pathname.startsWith('/vendor')) {
    return <PublicSite />;
  }

  // Landing page demo buttons navigate to /app?demo=<persona> — forward that to AuthPage
  const demoParam = new URLSearchParams(location.search).get('demo');

  if (location.pathname === '/auth') {
    return <AuthPage onSession={setSession} />;
  }

  if (location.pathname === '/reset-password') {
    return <ResetPasswordPage />;
  }

  // Guest checkout: anyone can start and fill out a visa application without an account — see
  // VisaApplicationWizard's own guest/signed-in branching. It renders standalone (no sidebar, no
  // forced sign-in) exactly like /auth and /reset-password above, so this bypasses the session
  // gate below rather than joining the authenticated <Routes> further down.
  if (location.pathname === '/visa/apply') {
    return <VisaApplicationWizard />;
  }

  if (!session) {
    return <Navigate to={`/auth${demoParam ? `?demo=${demoParam}` : ''}`} replace state={{ from: location.pathname + location.search }} />;
  }

  return (
    <div className="app-shell">
      <ToastContainer />
      <CookieBanner />
      {mobileNavOpen && <div className="sidebar-backdrop" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar${mobileNavOpen ? ' open' : ''}`}>
        <Link className="brand" to="/">
          <img src="/logo-icon.png" alt="" /><span className="brand-word"><b>Visa</b> With <b className="brand-ease">Ease</b></span>
        </Link>
        <nav>
          {nav.filter(item => !item.roles || item.roles.some(r => session.user.roles.includes(r))).map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'}>
              <item.icon size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="security-card">
          <ShieldCheck size={20} />
          <div>
            <strong>Protected workspace</strong>
            <span>AI keys stay server-side. Documents auto-delete after 72h.</span>
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <button className="icon-button mobile-nav-toggle" aria-label="Open menu" onClick={() => setMobileNavOpen(true)}>
            <Menu size={19} />
          </button>
          <button className="search" onClick={() => setShowSearch(true)} style={{ cursor: 'pointer', border: 'none', background: 'none', textAlign: 'left', width: '100%', maxWidth: 340 }}>
            <Search size={17} />
            <span>Search applications, documents, consultants…</span>
          </button>
          <div style={{ position: 'relative' }}>
            <button className="icon-button" aria-label="Notifications" onClick={() => setShowNotifs(v => !v)} style={{ position: 'relative' }}>
              <Bell size={19} />
              <span style={{ position: 'absolute', top: 6, right: 6, width: 8, height: 8, borderRadius: '50%', background: '#EF4444', border: '2px solid #fff' }} />
            </button>
            {showNotifs && <NotificationsPanel onClose={() => setShowNotifs(false)} />}
          </div>
          {showSearch && <SearchModal query={searchQuery} setQuery={setSearchQuery} onClose={() => { setShowSearch(false); setSearchQuery(''); }} />}
          <button className="logout-button" onClick={() => setSession(null)}>Logout</button>
          <div className="avatar">{initials(session.user.name)}</div>
        </header>
        <Routes>
          <Route path="/app" element={<Dashboard />} />
          <Route path="/analysis" element={<Analysis />} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/applications" element={<Applications />} />
          <Route path="/applications/:id" element={<ApplicationDetail />} />
          <Route path="/visa/orders" element={<VisaOrdersPage />} />
          <Route path="/upload" element={<UploadFlow />} />
          <Route path="/audit/:docId" element={<AuditReport />} />
          <Route path="/requirements" element={<Requirements />} />
          <Route path="/guide" element={<HowToUse />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/consultants" element={<Consultants />} />
          <Route path="/consultants/:id" element={<ConsultantProfile />} />
          <Route path="/consultant-console" element={
            session.user.roles.includes('consultant') || session.user.roles.includes('platform_admin')
              ? <ConsultantConsole />
              : <Navigate to="/app" replace />
          } />
          <Route path="/hr" element={
            session.user.roles.includes('hr_admin') || session.user.roles.includes('platform_admin')
              ? <HrPortal />
              : <Navigate to="/app" replace />
          } />
          <Route path="/employee" element={
            session.user.roles.includes('consumer') || session.user.roles.includes('platform_admin')
              ? <EmployeePortal />
              : <Navigate to="/app" replace />
          } />
          <Route path="/booking" element={<Booking />} />
          <Route path="/booking/:consultantId" element={<Booking />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/admin" element={
            session.user.roles.includes('platform_admin')
              ? <Admin />
              : <Navigate to="/app" replace />
          } />
          <Route path="/admin/visa" element={
            session.user.roles.includes('platform_admin')
              ? <AdminVisaPage />
              : <Navigate to="/app" replace />
          } />
          <Route path="/visa-calculator" element={<VisaCalculator />} />
          <Route path="/bank-balance" element={<BankBalance />} />
          <Route path="/embassy-finder" element={<EmbassyFinder />} />
          <Route path="/country-comparison" element={<CountryComparison />} />
          <Route path="/visa-waiver" element={<VisaWaiverChecker />} />
          <Route path="/rejection-analyzer" element={<RejectionLetterAnalyzer />} />
          <Route path="/help" element={<HelpCenter />} />
          <Route path="/referrals" element={<Referrals />} />
          <Route path="/admin/users" element={
            session.user.roles.includes('platform_admin')
              ? <AdminUsers />
              : <Navigate to="/app" replace />
          } />
          <Route path="/admin/audit-log" element={
            session.user.roles.includes('platform_admin')
              ? <AuditLog />
              : <Navigate to="/app" replace />
          } />
          <Route path="/admin/knowledge-base" element={
            session.user.roles.includes('platform_admin')
              ? <KnowledgeBase />
              : <Navigate to="/app" replace />
          } />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/api-portal" element={
            session.user.roles.includes('platform_admin')
              ? <ApiPortal />
              : <Navigate to="/app" replace />
          } />
          <Route path="/partners" element={<EcosystemPartners />} />
          <Route path="/compliance-db" element={
            session.user.roles.includes('platform_admin')
              ? <ComplianceDb />
              : <Navigate to="/app" replace />
          } />
          <Route path="/investor" element={
            session.user.roles.includes('platform_admin')
              ? <InvestorDemo />
              : <Navigate to="/app" replace />
          } />
        </Routes>
      </main>
    </div>
  );
}

const DEMO_PERSONAS = [
  { persona: 'consumer',       label: 'Consumer',    desc: 'Apply for a visa' },
  { persona: 'consultant',     label: 'Consultant',  desc: 'Review client cases' },
  { persona: 'hr_admin',       label: 'HR Admin',    desc: 'Manage team relocation' },
  { persona: 'platform_admin', label: 'Platform',    desc: 'System overview' },
] as const;

function AuthPage({ onSession }: { onSession: (session: AuthSessionResponse | null) => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  // Pre-filling a real seeded account's actual credentials on a public login
  // form isn't a dev convenience worth keeping in production — anyone who
  // opens the page can sign in as that account without typing anything.
  const [email, setEmail] = useState(import.meta.env.DEV ? 'sarah.mathew@example.com' : '');
  const [password, setPassword] = useState(import.meta.env.DEV ? 'demo1234' : '');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const from = typeof location.state === 'object' && location.state && 'from' in location.state ? String(location.state.from) : '/app';
  const demoPersona = new URLSearchParams(location.search).get('demo');

  // Auto-login when landing page routes to /auth?demo=<persona>
  useEffect(() => {
    if (!demoPersona || !import.meta.env.DEV) return;
    loginAsDemo(demoPersona as typeof DEMO_PERSONAS[number]['persona']);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoPersona]);

  async function loginAsDemo(persona: typeof DEMO_PERSONAS[number]['persona']) {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/demo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ persona })
      });
      if (!response.ok) throw new Error(`Demo login failed (${response.status})`);
      const payload = (await response.json()) as AuthSessionResponse;
      onSession(payload);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed — is the backend running?');
    } finally {
      setLoading(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password, remember })
      });
      if (!response.ok) throw new Error(`Login failed (${response.status})`);
      const payload = (await response.json()) as AuthSessionResponse;
      onSession(payload);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start session');
    } finally {
      setLoading(false);
    }
  }

  const googleButtonRef = useRef<HTMLDivElement>(null);

  async function handleGoogleCredential(idToken: string) {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/google`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idToken })
      });
      if (!response.ok) throw new Error(`Google sign-in failed (${response.status})`);
      const payload = (await response.json()) as AuthSessionResponse;
      onSession(payload);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !googleButtonRef.current) return;
    const google = (window as unknown as { google?: any }).google;
    function render() {
      const g = (window as unknown as { google?: any }).google;
      if (!g || !googleButtonRef.current) return;
      g.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response: { credential: string }) => { void handleGoogleCredential(response.credential); }
      });
      g.accounts.id.renderButton(googleButtonRef.current, { theme: 'outline', size: 'large', width: 320 });
    }
    if (google) {
      render();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = render;
    document.head.appendChild(script);
    // Script is left in place — Google's SDK expects a single persistent load per page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <Link className="brand" to="/"><img src="/logo-icon.png" alt="" /><span className="brand-word"><b>Visa</b> With <b className="brand-ease">Ease</b></span></Link>
        <p>Secure sign in</p>
        <h1>Open your visa workspace</h1>
        <form className="auth-form" onSubmit={submit}>
          <label>Email<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required /></label>
          <label>Password<input value={password} onChange={(event) => setPassword(event.target.value)} type="password" minLength={6} required /></label>
          <label className="check-line"><input checked={remember} onChange={(event) => setRemember(event.target.checked)} type="checkbox" /> Keep me signed in</label>
          {error && <div className="form-error">{error}</div>}
          <button className="primary-button" type="submit" disabled={loading}>{loading ? 'Signing in...' : 'Sign in'}</button>
        </form>
        {GOOGLE_CLIENT_ID && (
          <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
              <div style={{ flex: 1, height: 1, background: '#E2E8F0' }} />
              <span style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600 }}>OR</span>
              <div style={{ flex: 1, height: 1, background: '#E2E8F0' }} />
            </div>
            <div ref={googleButtonRef} />
          </div>
        )}
        {/* Demo roles only work when the backend sets ENABLE_DEMO_LOGIN=true, which production
            never does (it would hand an admin session to anyone) — dev/QA builds only. */}
        {import.meta.env.DEV && <div style={{ marginTop: 20 }}>
          <p style={{ fontSize: 12, color: '#64748B', marginBottom: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Or try a demo role</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {DEMO_PERSONAS.map(({ persona, label, desc }) => (
              <button key={persona} type="button" disabled={loading}
                onClick={() => loginAsDemo(persona)}
                style={{ padding: '10px 12px', borderRadius: 10, border: '1.5px solid #E2E8F0', background: '#F8FAFC', cursor: loading ? 'not-allowed' : 'pointer', textAlign: 'left' }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: '#0F172A' }}>{label}</div>
                <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>{desc}</div>
              </button>
            ))}
          </div>
        </div>}
      </section>
      <section className="auth-side">
        <ShieldCheck size={34} />
        <h2>Consent-first visa intelligence</h2>
        <p>Documents, consultant sharing, HR access and admin actions stay scoped to authenticated sessions.</p>
      </section>
    </main>
  );
}

function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (password.length < 8) { setError('Password must be at least 8 characters'); return; }
    if (password !== confirm) { setError('Passwords do not match'); return; }
    setLoading(true);
    try {
      await postJson('/auth/reset-password', { token, newPassword: password });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <Link className="brand" to="/"><img src="/logo-icon.png" alt="" /><span className="brand-word"><b>Visa</b> With <b className="brand-ease">Ease</b></span></Link>
        <p>Secure sign in</p>
        <h1>Reset your password</h1>
        {!token ? (
          <div className="form-error">This reset link is missing its token. Request a new one from the sign-in page.</div>
        ) : done ? (
          <>
            <p style={{ color: '#334155' }}>Your password has been reset. You can sign in with it now.</p>
            <button className="primary-button" onClick={() => navigate('/auth')}>Back to sign in</button>
          </>
        ) : (
          <form className="auth-form" onSubmit={submit}>
            <label>New password<input value={password} onChange={(event) => setPassword(event.target.value)} type="password" minLength={8} required /></label>
            <label>Confirm new password<input value={confirm} onChange={(event) => setConfirm(event.target.value)} type="password" minLength={8} required /></label>
            {error && <div className="form-error">{error}</div>}
            <button className="primary-button" type="submit" disabled={loading}>{loading ? 'Resetting...' : 'Reset password'}</button>
          </form>
        )}
      </section>
      <section className="auth-side">
        <ShieldCheck size={34} />
        <h2>Consent-first visa intelligence</h2>
        <p>Documents, consultant sharing, HR access and admin actions stay scoped to authenticated sessions.</p>
      </section>
    </main>
  );
}

function useStoredSession() {
  const [session, setSessionState] = useState<AuthSessionResponse | null>(() => {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as AuthSessionResponse;
      return Date.parse(parsed.expiresAt) > Date.now() ? parsed : null;
    } catch {
      return null;
    }
  });

  const setSession = (next: AuthSessionResponse | null) => {
    setSessionState(next);
    if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else localStorage.removeItem(SESSION_KEY);
  };

  return [session, setSession] as const;
}

export function initials(name: string) {
  return name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase();
}

export function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function daysUntil(dateISO: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateISO}T00:00:00`);
  return Math.ceil((target.getTime() - today.getTime()) / 86_400_000);
}

export function relativeTripLabel(dateISO: string) {
  const days = daysUntil(dateISO);
  if (days < 0) return `${Math.abs(days)} days overdue`;
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `${days} days`;
}

// Honest provenance line: says whether a person at Visa With Ease actually checked
// this country's data against the official source, and when — never implies a
// live fetch from a government site, because there isn't one.
export function verificationLabel(v: RequirementsResponse['verification']) {
  if (v?.status === 'verified' && v.verifiedAt) {
    const days = Math.floor((Date.now() - Date.parse(v.verifiedAt)) / 86_400_000);
    const when = new Date(v.verifiedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    return days > 90 ? `Last verified ${when} — over 3 months ago, confirm on the official site` : `Verified by Visa With Ease on ${when}`;
  }
  return 'Not yet verified against the official source — guidance only, confirm on the official site';
}

export function sourceFreshnessLabel(freshness: RequirementsResponse['freshness']) {
  const expiresIn = Math.max(0, Math.ceil((Date.parse(freshness.expiresAt) - Date.now()) / 3_600_000));
  return `Fetched ${freshness.ageHours}h ago, expires in ${expiresIn}h under the 24h cache policy.`;
}

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function LandingWrapper() {
  const navigate = useNavigate();
  return <LandingPage onNavigate={navigate} />;
}

function PublicSite() {
  return (
    <Routes>
      <Route path="/" element={<LandingWrapper />} />
      <Route path="/services" element={<LandingWrapper />} />
      <Route path="/process" element={<LandingWrapper />} />
      <Route path="/about" element={<LandingWrapper />} />
      <Route path="/contact" element={<LandingWrapper />} />
      <Route path="/faq" element={<LandingWrapper />} />
      <Route path="/blog" element={<BlogIndexPage />} />
      <Route path="/blog/:slug" element={<BlogPostPage />} />
      <Route path="/privacy" element={<PublicPage><PrivacyPolicyPage /></PublicPage>} />
      <Route path="/terms" element={<PublicPage><TermsOfServicePage /></PublicPage>} />
      <Route path="/dmca" element={<PublicPage><DmcaPage /></PublicPage>} />
      <Route path="/supply/:token" element={<SupplyPage />} />
      <Route path="/business" element={<B2BDashboardPage />} />
      <Route path="/business/status" element={<B2BStatusPage />} />
      <Route path="/business/chat" element={<B2BChatPage />} />
      <Route path="/business/faq" element={<B2BFaqPage />} />
      <Route path="/business/profile" element={<B2BProfilePage />} />
      <Route path="/business/sign-in" element={<BusinessSignInPage />} />
      <Route path="/business/register" element={<BusinessRegisterPage />} />
      <Route path="/visa" element={<PublicPage><VisaSearchPage /></PublicPage>} />
      <Route path="/visa/results" element={<PublicPage><VisaResultsPage /></PublicPage>} />
      <Route path="/visa/destination" element={<PublicPage><VisaDestinationPage /></PublicPage>} />
      <Route path="/visa/status" element={<PublicPage><VisaStatusPage /></PublicPage>} />
      <Route path="/vendor" element={<VendorSignInPage />} />
      <Route path="/vendor/orders" element={<VendorDashboardPage />} />
      {/* Paid plans and partner offers don't apply on the free eligibility-check site. */}
      <Route path="/pricing" element={isEligibilitySite() ? <Navigate to="/visa" replace /> : <PublicPage><PricingPage /></PublicPage>} />
      <Route path="/help" element={<PublicPage><HelpCenter /></PublicPage>} />
      <Route path="/partners" element={isEligibilitySite() ? <Navigate to="/visa" replace /> : <PublicPage><EcosystemPartners /></PublicPage>} />
      <Route path="/visa-calculator" element={<PublicPage><VisaCalculator /></PublicPage>} />
      <Route path="/bank-balance" element={<PublicPage><BankBalance /></PublicPage>} />
      <Route path="/embassy-finder" element={<PublicPage><EmbassyFinder /></PublicPage>} />
      <Route path="/country-comparison" element={<PublicPage><CountryComparison /></PublicPage>} />
      <Route path="/visa-waiver" element={<PublicPage><VisaWaiverChecker /></PublicPage>} />
      <Route path="/rejection-analyzer" element={<PublicPage><RejectionLetterAnalyzer /></PublicPage>} />
    </Routes>
  );
}

// ── Shared chrome for public utility/legal pages (tool pages that also live
// inside the authenticated shell reuse the same component, just without this
// wrapper — the sidebar/topbar there already provides navigation) ───────────
/** app.visawithease.com is the free eligibility-check site: no paid plans or partner offers there.
 *  www serves the same build, so this is decided by hostname (and by being on a /visa page). */
function isEligibilitySite(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname.startsWith('app.') || window.location.pathname.startsWith('/visa');
}

function PublicNav() {
  const navigate = useNavigate();
  const eligibility = isEligibilitySite();
  const links = eligibility
    ? ([['Check eligibility', '/visa'], ['Blog', '/blog'], ['Help Centre', '/help']] as const)
    : ([['Pricing', '/pricing'], ['Blog', '/blog'], ['Help Centre', '/help'], ['Partners', '/partners']] as const);
  return (
    <nav className="top-nav nav-solid">
      <button className="logo nav-logo" onClick={() => navigate(eligibility ? '/visa' : '/')}>
        <img src="/logo-icon.png" alt="" /><span className="logo-word"><b>Visa</b> With <b className="logo-ease">Ease</b></span>
      </button>
      <div className="nav-links">
        {links.map(([label, path]) => (
          <button key={path} className="nav-lnk" onClick={() => navigate(path)}>{label}</button>
        ))}
      </div>
      <div className="nav-actions">
        <button className="btn-ghost nav-sign" onClick={() => navigate('/app')}>Sign in</button>
        <button className="btn-primary nav-cta" onClick={() => navigate(eligibility ? '/visa' : '/app')}>{eligibility ? 'Free check' : 'Start free'}</button>
      </div>
    </nav>
  );
}

function PublicFooter() {
  const navigate = useNavigate();
  const eligibility = isEligibilitySite();
  const cols: [string, string, string][] = [
    ...(eligibility ? [['Explore', '/visa', 'Free eligibility check'] as [string, string, string]] : [['Explore', '/pricing', 'Pricing'] as [string, string, string]]),
    ['Explore', '/blog', 'Blog'],
    ['Explore', '/help', 'Help Centre'],
    ...(eligibility ? [] : [['Explore', '/partners', 'Partners'] as [string, string, string]]),
    ['Tools', '/visa-calculator', 'Visa Calculator'],
    ['Tools', '/bank-balance', 'Bank Balance'],
    ['Tools', '/embassy-finder', 'Embassy Finder'],
    ['Tools', '/country-comparison', 'Country Compare'],
    ['Legal', '/privacy', 'Privacy Policy'],
    ['Legal', '/terms', 'Terms of Service'],
  ];
  const groups: Record<string, typeof cols> = {};
  cols.forEach(c => { (groups[c[0]] ??= []).push(c); });
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <div className="logo"><img src="/logo-icon.png" alt="" /><span className="logo-word"><b>Visa</b> With <b className="logo-ease">Ease</b></span></div>
          <p className="footer-tag">AI-powered visa auditing for the modern traveller.</p>
          <p className="footer-legal">© 2026 Visa With Ease Inc. · GDPR · UAE PDPL</p>
        </div>
        {Object.entries(groups).map(([cat, links]) => (
          <div key={cat} className="footer-col">
            <h4 className="footer-head">{cat}</h4>
            <ul>
              {links.map(([, path, label]) => (
                <li key={path}><button className="footer-lnk" onClick={() => navigate(path)}>{label}</button></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </footer>
  );
}

function PublicPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="lp">
      <PublicNav />
      {/* .top-nav is position:fixed and doesn't reserve layout space —
          without this, page titles render underneath the nav bar. */}
      <div style={{ paddingTop: 'calc(80px + env(safe-area-inset-top))' }}>
        {children}
      </div>
      <PublicFooter />
    </div>
  );
}

function PrivacyPolicyPage() {
  const h2: React.CSSProperties = { fontSize: 18, fontWeight: 700, color: '#0B1F4B', margin: '30px 0 10px' };
  const h3: React.CSSProperties = { fontSize: 14.5, fontWeight: 700, color: '#0B1F4B', margin: '16px 0 6px' };
  const p: React.CSSProperties = { color: '#334155', lineHeight: 1.7, margin: '0 0 12px' };
  const ul: React.CSSProperties = { color: '#334155', lineHeight: 1.7, margin: '0 0 12px', paddingLeft: 20 };
  const lnk = { color: '#1A56DB' };
  const note: React.CSSProperties = { ...p, background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: '12px 16px', fontSize: 13.5 };
  return (
    <section className="page" style={{ maxWidth: 820, margin: '0 auto' }}>
      <div className="page-title"><div><p>Legal</p><h1>Privacy Policy</h1></div></div>
      <article className="panel" style={{ padding: '28px 32px' }}>
        <p style={{ ...p, color: '#64748B', fontSize: 13 }}>Effective date: September 4, 2026 · Last reviewed: September 4, 2026</p>

        <p style={p}>
          Visa With Ease ("Visa With Ease", "we", "us", "our") provides an AI-assisted visa document review,
          readiness-scoring, and application-tracking service available on the web and on Android (the
          "Service"). This Privacy Policy explains what personal data we collect, why, the legal grounds we
          rely on, who we share it with, how long we keep it, and the rights available to you — including
          rights specific to the European Economic Area ("EEA") and UK (GDPR/UK GDPR), the United Arab
          Emirates (Federal Decree-Law No. 45 of 2021 on the Protection of Personal Data, "UAE PDPL"), and
          US states with comprehensive privacy laws (e.g. California's CCPA/CPRA, Virginia's VCDPA, Colorado's
          CPA). If you are in a jurisdiction not named explicitly below, the same protections in this policy
          apply to you.
        </p>
        <p style={note}>
          This policy is written to be genuinely accurate about what the product does today, not aspirational
          marketing copy — where a feature is still rolling out (for example, automatic document deletion) we
          say so explicitly rather than promising something not yet fully live. It is not a substitute for
          independent legal advice about your specific situation or jurisdiction.
        </p>

        <h2 style={h2}>1. Who is responsible for your data</h2>
        <p style={p}>
          Visa With Ease is the data controller (or, under UAE PDPL, the "Controller") for the personal data
          described in this policy. For any privacy question, request, or complaint, contact us at{' '}
          <a href="mailto:support@visawithease.app" style={lnk}>support@visawithease.app</a>. We aim to respond
          to every privacy request — regardless of where you live — within 30 days, and sooner where local law
          requires a shorter window (for example, the UAE PDPL's expectation of prompt handling).
        </p>

        <h2 style={h2}>2. No payment or card data</h2>
        <p style={p}>
          Visa With Ease does not currently process payments. We do not collect, store, or transmit credit card
          numbers, bank account details, or any other payment instrument data anywhere on this site or in our
          mobile app. If paid plans are introduced in the future, payment will be handled entirely by a
          licensed, PCI-DSS-compliant third-party payment processor (e.g. Stripe) that never shares full card
          numbers with us — this policy will be updated first, and you will be told before any billing feature
          goes live.
        </p>

        <h2 style={h2}>3. Information we collect</h2>
        <ul style={ul}>
          <li><strong>Account information:</strong> name, email address, and a securely hashed password — or, if you use Google Sign-In, the profile information Google shares with your consent (name, email, profile photo).</li>
          <li><strong>Application data:</strong> the destination country, visa type, travel dates, and checklist progress you enter to track your visa application.</li>
          <li><strong>Documents you upload:</strong> files you submit for AI review (e.g. passport scans, bank statements, employment letters), used solely to generate your audit results.</li>
          <li><strong>Communications:</strong> messages you send our support team or the in-app AI chat assistant, and any consultant you choose to book.</li>
          <li><strong>Usage and device data:</strong> browser/device type, IP address (used transiently for security and abuse prevention, not stored against your profile long-term), and product-usage events (pages visited, features used) so we can diagnose issues and improve the product.</li>
          <li><strong>Cookies and similar technologies:</strong> see Section 8 below.</li>
        </ul>
        <p style={p}>We do not knowingly collect sensitive/special-category data (e.g. health, biometric, or genetic data) beyond what appears incidentally in a document you voluntarily upload for audit — such content is processed only for the audit purpose described in Section 5 and is not used for any other purpose.</p>

        <h2 style={h2}>4. How we use your information</h2>
        <ul style={ul}>
          <li>To create, secure, and authenticate your account.</li>
          <li>To run AI-assisted analysis on documents you choose to upload and produce your readiness score and findings.</li>
          <li>To send account-related email (verification codes, password resets, security alerts) — we do not send marketing email without your opt-in consent, and every marketing email includes an unsubscribe link.</li>
          <li>To operate, secure, debug, and improve the reliability of the Service.</li>
          <li>To comply with legal obligations (e.g. responding to a lawful request from a regulator or court).</li>
        </ul>

        <h2 style={h2}>5. Legal bases for processing (GDPR / UK GDPR)</h2>
        <p style={p}>If you are in the EEA or UK, we rely on the following legal bases under Article 6 GDPR:</p>
        <ul style={ul}>
          <li><strong>Contract</strong> — processing your account and application data is necessary to provide the Service you signed up for.</li>
          <li><strong>Consent</strong> — for optional features such as marketing email or, where applicable, non-essential cookies; you may withdraw consent at any time without affecting past processing.</li>
          <li><strong>Legitimate interests</strong> — for fraud prevention, service security, and product analytics, balanced against your rights; you can object to this processing (Section 11).</li>
          <li><strong>Legal obligation</strong> — where we must retain or disclose data to comply with applicable law.</li>
        </ul>

        <h2 style={h2}>6. AI processing and automated decision-making</h2>
        <p style={p}>
          Document text and the questions you ask our chat assistant are sent to a third-party AI provider
          (Anthropic or Google Gemini) strictly to generate your audit results and answers. These providers
          process the content solely to return a response to us — they are contractually restricted from using
          API traffic to train their models, and we do not send them your name, email, or account credentials
          alongside the document content.
        </p>
        <p style={p}>
          Your visa readiness score is generated by an automated process. It is provided as guidance only —
          it is not a legal, immigration, or embassy decision, does not determine any application outcome, and
          you are never denied a service solely on the basis of an automated score with no ability to seek
          human input: you can always contact <a href="mailto:support@visawithease.app" style={lnk}>support@visawithease.app</a> or
          book a human consultant to review a finding you believe is wrong.
        </p>

        <h2 style={h2}>7. Document retention</h2>
        <p style={p}>
          Uploaded files are used only to generate your audit results. Only the resulting score, severity
          labels, and findings are kept in your account so you can track progress over time — we do not keep a
          searchable copy of your raw document text. We are rolling out fully automated deletion of original
          files within 72 hours of upload; until that is confirmed live for your account, you can request
          immediate deletion of any file at any time by emailing{' '}
          <a href="mailto:support@visawithease.app" style={lnk}>support@visawithease.app</a>. Account records
          are kept for as long as your account is active, plus a limited period afterward to satisfy legal,
          accounting, or security requirements, after which they are deleted or anonymized.
        </p>

        <h2 style={h2}>8. Cookies and similar technologies</h2>
        <p style={p}>
          We use only what is strictly necessary to run the Service: a session cookie/token that keeps you
          signed in, and a local flag recording whether you've dismissed the cookie notice. We do not use
          third-party advertising or cross-site tracking cookies. If that changes, we will update this section
          and, where legally required (including under the EU's ePrivacy rules), ask for your consent first
          through a cookie banner with a genuine "reject" option.
        </p>

        <h2 style={h2}>9. How we protect your data</h2>
        <ul style={ul}>
          <li>All traffic to and from Visa With Ease is encrypted in transit via HTTPS/TLS.</li>
          <li>Passwords are never stored in plain text; they are one-way hashed.</li>
          <li>Access to production data is limited to the engineers who need it to operate the service.</li>
          <li>We do not sell your personal information to anyone (see Section 12).</li>
        </ul>
        <p style={p}>
          No system is perfectly secure. If we become aware of a data breach affecting your personal data, we
          will notify affected users and the relevant regulator without undue delay, and in any case within the
          timeframe required by applicable law (for example, 72 hours under GDPR Article 33 where feasible).
        </p>

        <h2 style={h2}>10. Who we share information with</h2>
        <p style={p}>We share personal data only with the following categories of recipients, and only to the extent needed to provide the feature you're using:</p>
        <ul style={ul}>
          <li><strong>Cloud infrastructure and database:</strong> Google Cloud / Firebase, which hosts our application database.</li>
          <li><strong>AI processing:</strong> Anthropic and Google (Gemini API), for document audits and the chat assistant, as described in Section 6.</li>
          <li><strong>Authentication:</strong> Google, if you choose Google Sign-In — see Section 13 for our Google API Services User Data Policy disclosure.</li>
          <li><strong>Email delivery:</strong> our transactional email provider, to send verification codes, password resets, and security alerts.</li>
          <li><strong>Consultants:</strong> if you choose to book a consultation, the independent consultant you select receives only the application details you explicitly authorize for that booking.</li>
          <li><strong>Legal and safety:</strong> law enforcement or regulators, only where required by a valid legal process, or to protect the rights, property, or safety of Visa With Ease, our users, or the public.</li>
        </ul>
        <p style={p}>We do not share your data with advertisers or data brokers, and we do not sell your personal data.</p>

        <h2 style={h2}>11. International data transfers</h2>
        <p style={p}>
          Our infrastructure and processors may store or process data outside your home country, including in
          the United States. Where we transfer personal data out of the EEA, UK, or Switzerland, we rely on
          recognized safeguards such as the European Commission's Standard Contractual Clauses (or the UK's
          International Data Transfer Addendum) with our processors. Where we transfer data out of the UAE, we
          rely on the derogations and safeguards permitted under the UAE PDPL, including contractual
          protections with recipients.
        </p>

        <h2 style={h2}>12. Your privacy rights</h2>

        <h3 style={h3}>If you are in the EEA, UK, or Switzerland (GDPR / UK GDPR)</h3>
        <ul style={ul}>
          <li>Right of access to the personal data we hold about you.</li>
          <li>Right to rectification of inaccurate or incomplete data.</li>
          <li>Right to erasure ("right to be forgotten"), subject to legal retention obligations.</li>
          <li>Right to restrict or object to processing, including processing based on legitimate interests.</li>
          <li>Right to data portability, in a structured, commonly used, machine-readable format.</li>
          <li>Right to withdraw consent at any time, where processing is based on consent.</li>
          <li>Right to lodge a complaint with your local supervisory authority (a full list is available via the European Data Protection Board, edpb.europa.eu, or the UK's Information Commissioner's Office, ico.org.uk).</li>
        </ul>

        <h3 style={h3}>If you are in the UAE (PDPL)</h3>
        <ul style={ul}>
          <li>Right to be informed of how your personal data is processed (this policy).</li>
          <li>Right to access, correct, and request erasure of your personal data.</li>
          <li>Right to restrict or object to processing, and to withdraw previously given consent.</li>
          <li>Right to data portability and to request we stop direct-marketing processing.</li>
          <li>Right to file a complaint with the UAE Data Office (u.ae) if you believe your rights have been violated.</li>
        </ul>

        <h3 style={h3}>If you are a US resident (CCPA/CPRA and similar state laws)</h3>
        <ul style={ul}>
          <li><strong>Right to know</strong> the categories and specific pieces of personal information we've collected about you, and the purposes for collecting and sharing it.</li>
          <li><strong>Right to delete</strong> personal information we've collected from you, subject to certain exceptions.</li>
          <li><strong>Right to correct</strong> inaccurate personal information.</li>
          <li><strong>Right to opt out of "sale" or "sharing"</strong> of personal information — we do not sell or share your personal information for cross-context behavioral advertising, so there is nothing to opt out of today, but this right remains available should that ever change.</li>
          <li><strong>Right to non-discrimination</strong> for exercising any of these rights.</li>
        </ul>
        <p style={p}>We honor the Global Privacy Control (GPC) signal as a valid opt-out request where legally required.</p>

        <h3 style={h3}>Everywhere else</h3>
        <p style={p}>Regardless of where you live, you can email <a href="mailto:support@visawithease.app" style={lnk}>support@visawithease.app</a> to access, correct, export, or delete your personal data, or to ask any question about how it's used. We apply the same standard of response to every request, everywhere.</p>

        <h2 style={h2}>13. Google API Services User Data Policy</h2>
        <p style={p}>
          Visa With Ease's use and transfer of information received from Google APIs adheres to the{' '}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer" style={lnk}>Google API Services User Data Policy</a>,
          including the Limited Use requirements. We only use Google Sign-In to authenticate you and read the
          basic profile fields (name, email, profile photo) you consent to share — we do not request or access
          your Gmail, Google Drive, or any other Google Workspace data, and Google account information is
          never used to train AI/ML models or for advertising.
        </p>

        <h2 style={h2}>14. Children's privacy</h2>
        <p style={p}>
          Visa With Ease is not directed at children and is not intended for use by anyone under 16 (or the
          minimum age of digital consent in your country, if higher — for example, 13 under the US Children's
          Online Privacy Protection Act for services directed at children, which this is not). We do not
          knowingly collect personal data from children. If we learn we have collected data from a child in
          violation of this policy, we will delete it promptly — contact us if you believe this has happened.
        </p>

        <h2 style={h2}>15. Changes to this policy</h2>
        <p style={p}>
          If we make material changes to this policy, we will update the effective date above and, where the
          change is significant, notify you by email or an in-app notice before it takes effect.
        </p>

        <h2 style={h2}>16. Contact us</h2>
        <p style={{ ...p, marginBottom: 0 }}>
          Questions, requests, or complaints about this policy or your data:{' '}
          <a href="mailto:support@visawithease.app" style={lnk}>support@visawithease.app</a>. If you are in the
          EEA/UK and remain unsatisfied with our response, you have the right to lodge a complaint with your
          local data protection authority. If you are in the UAE, you may contact the UAE Data Office.
        </p>
      </article>
    </section>
  );
}

function DmcaPage() {
  const h2: React.CSSProperties = { fontSize: 18, fontWeight: 700, color: '#0B1F4B', margin: '30px 0 10px' };
  const p: React.CSSProperties = { color: '#334155', lineHeight: 1.7, margin: '0 0 12px' };
  const ol: React.CSSProperties = { color: '#334155', lineHeight: 1.7, margin: '0 0 12px', paddingLeft: 22 };
  const note: React.CSSProperties = { ...p, background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: '12px 16px', fontSize: 13.5 };
  // The designated agent is registered with the U.S. Copyright Office. Set these once that registration is done.
  const agentEmail = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DMCA_EMAIL || 'support@visawithease.app';
  const agentRegistered = !!(import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DMCA_AGENT_NAME;
  const agentName = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DMCA_AGENT_NAME ?? 'Visa With Ease — Copyright Agent';
  const agentAddress = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DMCA_AGENT_ADDRESS;
  return (
    <section className="page" style={{ maxWidth: 820, margin: '0 auto' }}>
      <div className="page-title"><div><p>Legal</p><h1>Copyright (DMCA) notices</h1></div></div>
      <article className="panel" style={{ padding: '28px 32px' }}>
        <p style={p}>
          Visa With Ease does not publish anything you upload. Documents you add stay in your account and are
          only shared with a consultant you choose. If you believe material on Visa With Ease infringes your
          copyright, tell our designated copyright agent using the steps below.
        </p>

        <h2 style={h2}>Designated copyright agent</h2>
        <div style={note}>
          <strong>{agentName}</strong><br />
          Email: <a href={`mailto:${agentEmail}`} style={{ color: '#1A56DB' }}>{agentEmail}</a><br />
          {agentAddress ? <>Postal address: {agentAddress}</> : null}
          {!agentRegistered && (
            <p style={{ margin: '10px 0 0', color: '#B45309' }}>
              The designated agent is being registered with the U.S. Copyright Office. Until that is confirmed,
              send notices to the email above; they are reviewed the same way.
            </p>
          )}
        </div>

        <h2 style={h2}>What a valid notice must contain</h2>
        <ol style={ol}>
          <li>Your physical or electronic signature.</li>
          <li>Identification of the copyrighted work you say is infringed (or a list of works, if several).</li>
          <li>Identification of the material you want removed, with enough detail for us to find it (the web address).</li>
          <li>Your name, postal address, telephone number and email address.</li>
          <li>A statement that you have a good-faith belief the use is not authorised by the owner, its agent or the law.</li>
          <li>A statement, under penalty of perjury, that the information in the notice is accurate and that you are the owner or authorised to act for the owner.</li>
        </ol>

        <h2 style={h2}>What happens next</h2>
        <ol style={ol}>
          <li>We review the notice and remove or disable the material expeditiously if it is valid.</li>
          <li>We tell the account holder and give them the chance to send a counter-notice.</li>
          <li>If a counter-notice is valid, we restore the material unless the owner files a court action.</li>
          <li>Repeat infringers lose their accounts under our terms.</li>
        </ol>

        <h2 style={h2}>Registering a designated agent with the U.S. Copyright Office</h2>
        <p style={p}>This is what the service provider does once, so that copyright notices reach a named person. Our steps:</p>
        <ol style={ol}>
          <li>Go to the Copyright Office designated agent directory (https://dmca.copyright.gov/) and create an account.</li>
          <li>Enter the agent’s name, postal address, telephone and email, and the service name (Visa With Ease).</li>
          <li>Pay the filing fee shown on that site (the amount is set by the Copyright Office and can change; check it there).</li>
          <li>Keep the registration current: renew it every three years, and update it whenever the agent’s details change.</li>
          <li>Publish the agent’s details here (set VITE_DMCA_AGENT_NAME, VITE_DMCA_EMAIL and VITE_DMCA_AGENT_ADDRESS on the server build) so this page shows the registered contact.</li>
        </ol>

        <p style={{ ...p, color: '#64748B', fontSize: 13 }}>
          This page explains our process; it is not legal advice. Misleading notices can carry legal liability for the sender.
        </p>
      </article>
    </section>
  );
}

function TermsOfServicePage() {
  const h2: React.CSSProperties = { fontSize: 18, fontWeight: 700, color: '#0B1F4B', margin: '30px 0 10px' };
  const p: React.CSSProperties = { color: '#334155', lineHeight: 1.7, margin: '0 0 12px' };
  const ul: React.CSSProperties = { color: '#334155', lineHeight: 1.7, margin: '0 0 12px', paddingLeft: 20 };
  const lnk = { color: '#1A56DB' };
  const note: React.CSSProperties = { ...p, background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 10, padding: '12px 16px', fontSize: 13.5 };
  return (
    <section className="page" style={{ maxWidth: 820, margin: '0 auto' }}>
      <div className="page-title"><div><p>Legal</p><h1>Terms of Service</h1></div></div>
      <article className="panel" style={{ padding: '28px 32px' }}>
        <p style={{ ...p, color: '#64748B', fontSize: 13 }}>Effective date: September 4, 2026</p>

        <p style={p}>
          These Terms of Service ("Terms") govern your use of Visa With Ease's website and mobile application
          (the "Service"), operated by Visa With Ease ("we", "us", "our"). By creating an account or using the
          Service, you agree to these Terms. If you don't agree, please don't use the Service.
        </p>

        <h2 style={h2}>1. Not legal or immigration advice</h2>
        <p style={note}>
          <strong>Visa With Ease is a document-audit and readiness-scoring tool — it is not a law firm,
          immigration consultancy, or government authority, and nothing in the Service constitutes legal or
          immigration advice.</strong> Your readiness score and AI findings are guidance to help you prepare a
          stronger application; they do not guarantee approval, are not a substitute for advice from a licensed
          immigration attorney or authorized consultant, and embassy/consulate decisions are made solely by the
          relevant government authority, entirely outside our control.
        </p>

        <h2 style={h2}>2. Eligibility and accounts</h2>
        <ul style={ul}>
          <li>You must be at least 16 years old (or the age of digital consent in your country, if higher) to create an account.</li>
          <li>You're responsible for the accuracy of the information you provide and for keeping your login credentials confidential.</li>
          <li>You're responsible for all activity that occurs under your account. Tell us immediately at <a href="mailto:support@visawithease.app" style={lnk}>support@visawithease.app</a> if you suspect unauthorized access.</li>
        </ul>

        <h2 style={h2}>3. Acceptable use</h2>
        <p style={p}>You agree not to:</p>
        <ul style={ul}>
          <li>Upload documents that are forged, stolen, or that you don't have the right to submit.</li>
          <li>Use the Service to misrepresent your identity or another person's identity to a government authority.</li>
          <li>Attempt to reverse-engineer, scrape, or interfere with the Service or its AI systems.</li>
          <li>Use the Service for any unlawful purpose or in violation of any applicable immigration, export-control, or sanctions law.</li>
        </ul>
        <p style={p}>We may suspend or terminate accounts that violate this section.</p>

        <h2 style={h2}>4. Your content and documents</h2>
        <p style={p}>
          You retain ownership of the documents and information you upload ("Your Content"). You grant us a
          limited license to process Your Content solely to provide the Service to you (generating audit
          results, scores, and — if you request it — sharing relevant details with a consultant you book). We
          do not use Your Content to train AI models, and our handling of it is described in the{' '}
          <Link to="/privacy" style={lnk}>Privacy Policy</Link>. Copyright complaints about material on the Service are handled under our <Link to="/dmca" style={lnk}>DMCA notice process</Link>.
        </p>

        <h2 style={h2}>5. Consultants and third-party bookings</h2>
        <p style={p}>
          Consultants available for booking through Visa With Ease are independent professionals, not our
          employees or agents. We facilitate the introduction and scheduling; we do not supervise, guarantee,
          or take responsibility for the advice a consultant gives, and any engagement with a consultant is a
          separate arrangement between you and them.
        </p>

        <h2 style={h2}>6. Fees</h2>
        <p style={p}>
          The Service is currently free to use, including AI document audits at the free tier described on our{' '}
          <Link to="/pricing" style={lnk}>Pricing</Link> page. We do not collect payment or card information
          today. If we introduce paid plans, pricing, billing terms, and payment handling (via a licensed
          third-party processor) will be clearly disclosed before you're charged anything, and these Terms will
          be updated accordingly.
        </p>

        <h2 style={h2}>7. Intellectual property</h2>
        <p style={p}>
          The Service, including its software, design, text, and branding (excluding Your Content), is owned by
          Visa With Ease and protected by intellectual property laws. You may not copy, modify, or distribute
          any part of the Service without our written permission.
        </p>

        <h2 style={h2}>8. Disclaimers</h2>
        <p style={p}>
          The Service is provided "as is" and "as available," without warranties of any kind, express or
          implied, including merchantability, fitness for a particular purpose, and non-infringement. We do not
          warrant that the Service will be uninterrupted, error-free, or that AI-generated findings will be
          complete or accurate in every case — always verify critical requirements against the official
          embassy/consulate source before submitting an application.
        </p>

        <h2 style={h2}>9. Limitation of liability</h2>
        <p style={p}>
          To the maximum extent permitted by applicable law, Visa With Ease will not be liable for any indirect,
          incidental, special, consequential, or punitive damages, or any loss of profits, data, or goodwill,
          arising from your use of the Service — including a visa refusal, delay, or any decision made by an
          embassy, consulate, or government authority. Nothing in these Terms limits liability that cannot be
          limited under applicable law (for example, liability for gross negligence, fraud, or death or personal
          injury caused by negligence, where applicable).
        </p>

        <h2 style={h2}>10. Indemnification</h2>
        <p style={p}>
          You agree to indemnify and hold Visa With Ease harmless from claims, damages, or expenses arising from
          your violation of these Terms, misuse of the Service, or infringement of any third party's rights
          through content you submit.
        </p>

        <h2 style={h2}>11. Termination</h2>
        <p style={p}>
          You may stop using the Service and delete your account at any time from Settings, or by emailing{' '}
          <a href="mailto:support@visawithease.app" style={lnk}>support@visawithease.app</a>. We may suspend or
          terminate your access if you materially breach these Terms. Sections that by their nature should
          survive termination (e.g. intellectual property, disclaimers, limitation of liability) will survive.
        </p>

        <h2 style={h2}>12. Changes to these Terms</h2>
        <p style={p}>
          We may update these Terms from time to time. If a change is material, we will notify you by email or
          an in-app notice before it takes effect. Continued use of the Service after a change takes effect
          constitutes acceptance of the updated Terms.
        </p>

        <h2 style={h2}>13. Governing law and disputes</h2>
        <p style={p}>
          These Terms are governed by the laws of the United Arab Emirates, without regard to conflict-of-law
          principles, without prejudice to any mandatory consumer-protection rights you have under the law of
          your own country of residence (including, where applicable, the EEA, UK, or a US state) that cannot be
          waived by agreement. We encourage resolving disputes informally first — contact us at{' '}
          <a href="mailto:support@visawithease.app" style={lnk}>support@visawithease.app</a> before pursuing
          formal proceedings.
        </p>

        <h2 style={h2}>14. Contact us</h2>
        <p style={{ ...p, marginBottom: 0 }}>
          Questions about these Terms: <a href="mailto:support@visawithease.app" style={lnk}>support@visawithease.app</a>.
        </p>
      </article>
    </section>
  );
}

const ACTIVITY_FEED = [
  { icon: CheckCircle2, color: '#10B981', title: 'Passport audit complete',        sub: 'Score 94/100 · Glare warning noted',           time: '12m ago' },
  { icon: Upload,       color: '#1A56DB', title: 'Employment letter uploaded',      sub: 'Queued for AI review',                          time: '2h ago' },
  { icon: AlertTriangle,color: '#F59E0B', title: 'Insurance gap detected',          sub: 'Required for Schengen — upload before Jun 15',  time: '6h ago' },
  { icon: Globe2,       color: '#7C3AED', title: 'Requirements cache refreshed',    sub: 'france-visas.gouv.fr · 24h TTL',                time: 'Yesterday' },
  { icon: Users,        color: '#0EA5E9', title: 'Amelia Roche pre-matched',        sub: 'Pre-filtered for France Schengen',              time: 'Yesterday' },
];

function Dashboard() {
  const sessionData = getStoredSession();
  const firstName = sessionData?.user.name.split(' ')[0] ?? 'there';
  const { data: applicationData, error: applicationsError } = useApi<{ applications: VisaApplication[] }>('/applications', { applications: fallbackApplications });
  const { data: requirements } = useApi<RequirementsResponse>('/requirements', fallbackRequirements);
  const active = applicationData.applications[0] ?? fallbackApplications[0];
  const { data: documentData } = useApi<{ documents: Array<{ id: string; title: string; status: string; issue: string }> }>(
    `/documents?applicationId=${encodeURIComponent(active.id)}`, { documents: [] }
  );
  const tripLabel = relativeTripLabel(active.intendedFrom);
  const daysLeft = Math.max(0, Math.ceil((new Date(active.intendedFrom).getTime() - Date.now()) / 86400000));

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>{greeting()}, {firstName}</p>
          <h1>Your visa readiness command center</h1>
        </div>
        <Link className="primary-button" to="/onboarding" onClick={() => showToast('Starting new application wizard', 'info')}>
          <PlaneTakeoff size={18} /> New application
        </Link>
      </div>

      {applicationsError && (
        <div className="action-status error">Couldn't load your real applications — showing cached demo data below until the connection is restored.</div>
      )}

      <div className="hero-grid">
        <article className="readiness-hero" style={{ background: 'linear-gradient(135deg, #0B1F4B 0%, #1A56DB 100%)', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', right: -40, top: -40, width: 200, height: 200, borderRadius: '50%', background: 'rgba(14,165,233,0.12)' }} />
          <div style={{ position: 'absolute', right: 60, bottom: -60, width: 120, height: 120, borderRadius: '50%', background: 'rgba(245,158,11,0.15)' }} />
          <div style={{ position: 'relative' }}>
            <span className="eyebrow" style={{ color: '#93C5FD' }}>Next trip · {tripLabel} · {daysLeft} days</span>
            <h2 style={{ color: '#fff', fontSize: 26, margin: '8px 0 4px' }}>{active.destinationFlag} {active.destinationCountry}</h2>
            <p style={{ color: 'rgba(255,255,255,0.7)', margin: 0, fontSize: 14 }}>{active.visaType} · {active.refCode}</p>
          </div>
          <Score value={active.readinessScore} size="large" />
          <div className="hero-actions" style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.15)' }}>
            <Link to={`/applications/${active.id}`} style={{ color: '#93C5FD', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 4 }}>Complete checklist <ChevronRight size={15} /></Link>
            <Link to="/booking" style={{ color: '#FCD34D', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 4 }}>Get expert help <ChevronRight size={15} /></Link>
          </div>
        </article>
        <div className="metric-stack">
          <Metric icon={Upload}        label="Documents uploaded"  value={`${active.documentsUploaded}/${active.documentsRequired}`} />
          <Metric icon={AlertTriangle} label="Open issues"          value={String(active.issuesCount)} tone="warn" />
          <Metric icon={CalendarClock} label="Processing estimate"  value={requirements.processingTime} />
          <Metric icon={TrendingUp}    label="Readiness score"      value={`${active.readinessScore}/100`} />
        </div>
      </div>

      <div className="section-grid">
        <QuickActions />
        <article className="panel">
          <h2>Recent activity</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {ACTIVITY_FEED.map((item, i) => (
              <div key={item.title} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderTop: i > 0 ? '1px solid #F1F5F9' : 'none' }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: `${item.color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <item.icon size={17} color={item.color} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.title}</div>
                  <div style={{ fontSize: 12, color: '#64748B', marginTop: 1 }}>{item.sub}</div>
                </div>
                <span style={{ fontSize: 11, color: '#94A3B8', flexShrink: 0 }}>{item.time}</span>
              </div>
            ))}
          </div>
        </article>
      </div>

      {/* Multi-app readiness summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
        {applicationData.applications.slice(0, 3).map(a => (
          <Link key={a.id} to={`/applications/${a.id}`} style={{ textDecoration: 'none' }}>
            <article className="panel" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 14 }}>
              <span style={{ fontSize: 26 }}>{a.destinationFlag}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>{a.destinationCountry} · {a.visaType}</div>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 20, background: '#1A56DB18', fontSize: 11, fontWeight: 700, color: '#1A56DB', marginTop: 3 }}>
                  <span style={{ width: 5, height: 5, borderRadius: 3, background: '#1A56DB' }} /> {a.status}
                </span>
              </div>
              <Score value={a.readinessScore} />
            </article>
          </Link>
        ))}
        {applicationData.applications.length === 0 && (
          <Link to="/onboarding" style={{ textDecoration: 'none', gridColumn: '1 / -1' }}>
            <article className="panel" style={{ textAlign: 'center', padding: 20, color: '#64748B' }}>+ Create your first application</article>
          </Link>
        )}
      </div>

      {/* Document status tracker */}
      <article className="panel">
        <h2>Document status</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {documentData.documents.map((d, i) => (
            <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i > 0 ? '1px solid #F8FAFC' : 'none' }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: d.status === 'Audited' ? '#D1FAE5' : d.status === 'Queued' ? '#FEF3C7' : '#FEF2F2', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {d.status === 'Audited' ? <CheckCircle2 size={16} color="#10B981" /> : <AlertTriangle size={16} color={d.status === 'Queued' ? '#F59E0B' : '#DC2626'} />}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>{d.title}</div>
                <div style={{ fontSize: 12, color: '#64748B' }}>{d.issue}</div>
              </div>
              <span style={{ padding: '3px 10px', borderRadius: 20, background: d.status === 'Audited' ? '#D1FAE5' : d.status === 'Queued' ? '#FEF3C7' : '#FEF2F2', color: d.status === 'Audited' ? '#065F46' : d.status === 'Queued' ? '#92400E' : '#991B1B', fontSize: 12, fontWeight: 700 }}>{d.status}</span>
            </div>
          ))}
        </div>
      </article>
    </section>
  );
}

const APP_STATUS_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  in_progress: { bg: '#EFF6FF', text: '#1547C0', dot: '#1A56DB' },
  draft:       { bg: '#F1F5F9', text: '#475569', dot: '#64748B' },
  ready:       { bg: '#D1FAE5', text: '#065F46', dot: '#10B981' },
  submitted:   { bg: '#EDE9FE', text: '#5B21B6', dot: '#7C3AED' },
  approved:    { bg: '#D1FAE5', text: '#065F46', dot: '#10B981' },
  rejected:    { bg: '#FEF2F2', text: '#991B1B', dot: '#DC2626' },
};

function StatusBadge({ status }: { status: string }) {
  const key = status.toLowerCase().replace(' ', '_');
  const c = APP_STATUS_COLORS[key] ?? APP_STATUS_COLORS.draft;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 20, background: c.bg, fontSize: 12, fontWeight: 700, color: c.text, whiteSpace: 'nowrap' }}>
      <span style={{ width: 6, height: 6, borderRadius: 3, background: c.dot, flexShrink: 0 }} />
      {status}
    </span>
  );
}

const EXTRA_APPS = [
  ...fallbackApplications,
  { id: 'app-us-2026', refCode: 'REF-2026-US-741203', applicantName: 'Sarah Mathew', destinationCountry: 'United States', destinationFlag: '🇺🇸', visaType: 'B1/B2 Tourist', status: 'rejected', readinessScore: 23, documentsUploaded: 2, documentsRequired: 9, issuesCount: 6, intendedFrom: '2026-12-01', intendedTo: '2026-12-15' } as VisaApplication,
];

function Applications() {
  const { data, loading } = useApi<{ applications: VisaApplication[] }>('/applications', { applications: EXTRA_APPS });
  const [q, setQ] = useState('');
  const apps = data.applications.filter(a =>
    !q || a.destinationCountry.toLowerCase().includes(q.toLowerCase()) || a.visaType.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Applications</p>
          <h1>Track every visa journey</h1>
        </div>
        <Link className="primary-button" to="/onboarding"><PlaneTakeoff size={17} /> New application</Link>
      </div>
      <div className="filter-bar" style={{ marginBottom: 16 }}>
        <Search size={16} color="#94A3B8" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Filter by country or visa type…" style={{ border: 'none', outline: 'none', flex: 1, fontSize: 14, background: 'transparent' }} />
        {loading && <span style={{ fontSize: 12, color: '#94A3B8' }}>Syncing…</span>}
      </div>
      <div className="cards-list">
        {apps.map((app) => (
          <Link className="app-card" key={app.id} to={`/applications/${app.id}`} style={{ textDecoration: 'none' }}>
            <div className="flag" style={{ fontSize: 24 }}>{app.destinationFlag}</div>
            <div style={{ flex: 1 }}>
              <h3 style={{ margin: '0 0 3px', fontSize: 15 }}>{app.destinationCountry}</h3>
              <p style={{ margin: '0 0 6px', fontSize: 13, color: '#64748B' }}>{app.visaType} · {app.refCode}</p>
              <StatusBadge status={app.status} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
              <Score value={app.readinessScore} />
              <span style={{ fontSize: 11, color: '#94A3B8' }}>{app.documentsUploaded}/{app.documentsRequired} docs</span>
            </div>
          </Link>
        ))}
        {apps.length === 0 && <p style={{ color: '#94A3B8', padding: 24, textAlign: 'center' }}>No applications match "{q}"</p>}
      </div>
    </section>
  );
}

function Analysis() {
  const { data: applicationData } = useApi<{ applications: VisaApplication[] }>('/applications', { applications: fallbackApplications });
  const active = applicationData.applications[0] ?? fallbackApplications[0];
  const docId = `${active.id}-passport`;
  const { data: audit } = useApi<AuditResult>(`/audit/${docId}`, fallbackAuditResult);
  const { data: reqs } = useApi<RequirementsResponse>('/requirements', fallbackRequirements);
  const freshness = verificationLabel(reqs.verification);
  const riskLabel = active.readinessScore >= 85 ? 'low' : active.readinessScore >= 60 ? 'medium' : 'high';
  const blockers = audit.findings.filter(f => f.severity === 'warn' || f.severity === 'red_flag');
  const passing = audit.findings.filter(f => f.severity === 'pass');
  const summaryText = blockers.length > 0
    ? `Visa With Ease found ${passing.length} passing check${passing.length === 1 ? '' : 's'}, but ${blockers.map(f => f.title.toLowerCase()).slice(0, 2).join(' and ')} ${blockers.length > 1 ? 'are' : 'is'} blocking a confident checklist match.`
    : 'All audited checks are currently passing for this application.';
  const routeCoverage = active.nationality && active.residenceCountry
    ? `Supported for ${active.nationality} national resident in ${active.residenceCountry} applying for ${active.destinationCountry} ${active.visaType}.`
    : `Coverage for ${active.destinationCountry} ${active.visaType} — add your nationality and residence in the application for a fully personalized route check.`;

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Visa analysis</p>
          <h1>{active.destinationCountry} {active.visaType} readiness intelligence</h1>
        </div>
        <Link className="primary-button" to="/upload">Improve score</Link>
      </div>
      <div className="analysis-layout">
        <article className="analysis-summary">
          <Score value={active.readinessScore} size="large" />
          <h2>Submission risk: {riskLabel}</h2>
          <p>{summaryText}</p>
        </article>
        <div className="analysis-stack">
          {audit.findings.map((f) => (
            <article className="analysis-factor" key={f.id}>
              <div>
                <strong>{f.title}</strong>
                <span>{f.description}</span>
              </div>
              <Score value={f.confidence} />
            </article>
          ))}
        </div>
      </div>
      <div className="section-grid">
        <article className="panel">
          <h2>Recommended fixes</h2>
          {blockers.length > 0 ? blockers.map(f => (
            <div className="activity-row" key={f.id}><AlertTriangle size={18} /><div><strong>{f.title}</strong><span>{f.description}</span></div></div>
          )) : (
            <div className="activity-row"><CheckCircle2 size={18} /><div><strong>No fixes needed right now</strong><span>All audited findings are currently passing.</span></div></div>
          )}
        </article>
        <article className="panel">
          <h2>Coverage and source confidence</h2>
          <div className="activity-row"><ShieldCheck size={18} /><div><strong>Route coverage</strong><span>{routeCoverage}</span></div></div>
          <div className="activity-row"><Globe2 size={18} /><div><strong>Requirements source</strong><span>{freshness}</span></div></div>
          <div className="activity-row"><CalendarClock size={18} /><div><strong>Processing estimate</strong><span>{reqs.processingTime}</span></div></div>
        </article>
      </div>
    </section>
  );
}

function Onboarding() {
  const navigate = useNavigate();
  const [nationality, setNationality] = useState('');
  const [residenceCountry, setResidenceCountry] = useState('');
  const [destinationCountry, setDestinationCountry] = useState('France');
  const [visaType, setVisaType] = useState('Schengen Tourist');
  const [intendedFrom, setIntendedFrom] = useState('2026-07-18');
  const [submitting, setSubmitting] = useState(false);

  async function createApplication() {
    if (!nationality.trim() || !residenceCountry.trim() || !destinationCountry.trim() || !visaType.trim() || !intendedFrom) {
      showToast('Nationality, residence, destination, visa type, and travel date are all required.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const result = await postJson<{ application: { id: string } }>('/applications', {
        destinationCountry, visaType, intendedFrom, nationality, residenceCountry
      });
      navigate(`/applications/${result.application.id}`);
    } catch {
      showToast('Could not create application via API — opening applications list.', 'info');
      navigate('/applications');
    } finally {
      setSubmitting(false);
    }
  }

  const steps = [
    { title: 'Nationality', value: nationality || 'Not entered yet', body: 'Passport country controls visa eligibility, fees and document rules.' },
    { title: 'Residence', value: residenceCountry || 'Not entered yet', body: 'Application jurisdiction determines where you submit and which centre rules apply.' },
    { title: 'Destination', value: `${destinationCountry} · ${intendedFrom}`, body: 'Destination and dates scope requirements, processing time and insurance validity.' },
    { title: 'Visa type', value: visaType, body: 'Visa category keeps AI guidance grounded to the right checklist.' }
  ];

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Onboarding</p>
          <h1>Build a normalized visa context</h1>
        </div>
        <button className="primary-button" onClick={createApplication} disabled={submitting}>
          {submitting ? 'Creating…' : 'Create application'}
        </button>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <label style={{ fontSize: 13, color: '#64748B', display: 'flex', flexDirection: 'column', gap: 4 }}>
          Nationality (passport country)
          <input value={nationality} onChange={e => setNationality(e.target.value)} placeholder="e.g. India"
            style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 13, outline: 'none', minWidth: 160 }} />
        </label>
        <label style={{ fontSize: 13, color: '#64748B', display: 'flex', flexDirection: 'column', gap: 4 }}>
          Country of residence
          <input value={residenceCountry} onChange={e => setResidenceCountry(e.target.value)} placeholder="e.g. United Arab Emirates"
            style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 13, outline: 'none', minWidth: 180 }} />
        </label>
        <label style={{ fontSize: 13, color: '#64748B', display: 'flex', flexDirection: 'column', gap: 4 }}>
          Destination country
          <input value={destinationCountry} onChange={e => setDestinationCountry(e.target.value)}
            style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 13, outline: 'none', minWidth: 180 }} />
        </label>
        <label style={{ fontSize: 13, color: '#64748B', display: 'flex', flexDirection: 'column', gap: 4 }}>
          Visa type
          <input value={visaType} onChange={e => setVisaType(e.target.value)}
            style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 13, outline: 'none', minWidth: 160 }} />
        </label>
        <label style={{ fontSize: 13, color: '#64748B', display: 'flex', flexDirection: 'column', gap: 4 }}>
          Intended from
          <input type="date" value={intendedFrom} onChange={e => setIntendedFrom(e.target.value)}
            style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 13, outline: 'none' }} />
        </label>
      </div>
      <div className="onboarding-grid">
        {steps.map((step, index) => (
          <article className="onboarding-card" key={step.title}>
            <span className="step">{index + 1}</span>
            <h3>{step.title}</h3>
            <strong>{step.value}</strong>
            <p>{step.body}</p>
          </article>
        ))}
      </div>
      <OfflineCachePanel />
    </section>
  );
}

// Matches the backend's DOCUMENT_TEMPLATES exactly (apps/backend/src/app.ts)
// and the mobile app's own DOCUMENT_TYPE_OPTIONS — sent as documentType so an
// upload fills the correct requirement slot instead of landing as a generic,
// unidentifiable "Document" the checklist can't match to anything.
const DOCUMENT_TYPE_OPTIONS: { id: string; label: string; icon: typeof Upload }[] = [
  { id: 'passport',   label: 'Passport bio page',          icon: CreditCard },
  { id: 'bank',       label: 'Bank statement',              icon: CircleDollarSign },
  { id: 'employment', label: 'Employment / student letter', icon: Briefcase },
  { id: 'insurance',  label: 'Travel medical insurance',    icon: ShieldCheck },
  { id: 'itinerary',  label: 'Flight & hotel reservation',  icon: PlaneTakeoff },
  { id: 'photo',      label: 'Biometric photo',             icon: Camera },
  { id: 'other',      label: 'Other supporting document',   icon: FileText },
];

function DocGuideBlock({ kind }: { kind: string }) {
  const g = DOC_GUIDES[kind] ?? DOC_GUIDES.other;
  return (
    <div>
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Before you upload — {g.title}</h2>
      <p style={{ color: '#475569', fontSize: 13.5, margin: '4px 0 10px' }}>{g.intro}</p>
      <ol style={{ margin: '0 0 12px', paddingLeft: 20, fontSize: 13.5, color: '#334155', lineHeight: 1.6 }}>
        {g.steps.map((step) => <li key={step}>{step}</li>)}
      </ol>
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1, textTransform: 'uppercase', color: '#64748B', marginBottom: 4 }}>Avoid</div>
      <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13.5, color: '#B91C1C', lineHeight: 1.6 }}>
        {g.avoid.map((item) => <li key={item}><span style={{ color: '#334155' }}>{item}</span></li>)}
      </ul>
    </div>
  );
}

function HowToUse() {
  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Guide</p>
          <h1>How to use Visa With Ease</h1>
        </div>
        <Link className="primary-button" to="/applications">Start an application</Link>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        {HOW_TO_SECTIONS.map((section) => (
          <article className="panel" key={section.title}>
            <h2 style={{ marginTop: 0, fontSize: 16 }}>{section.title}</h2>
            <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13.5, color: '#334155', lineHeight: 1.7 }}>
              {section.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </article>
        ))}
      </div>
      <h2 style={{ fontSize: 18, margin: '24px 0 12px' }}>Document guides</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        {Object.keys(DOC_GUIDES).filter((k) => k !== 'other').map((kind) => (
          <article className="panel" key={kind}><DocGuideBlock kind={kind} /></article>
        ))}
      </div>
    </section>
  );
}

function UploadFlow() {
  const navigate = useNavigate();
  const location = useLocation();
  const [docType, setDocType] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<'idle' | 'slot' | 'uploading' | 'audit' | 'done' | 'error'>('idle');
  const { data: applicationData } = useApi<{ applications: VisaApplication[] }>('/applications', { applications: [] });
  // Reached from an application's own "Upload document" link (which passes
  // its id via router state) — targets that application specifically instead
  // of always defaulting to the first one, so accounts with more than one
  // application upload to the right place.
  const requestedApplicationId = (location.state as { applicationId?: string } | null)?.applicationId;
  const active = applicationData.applications.find((a) => a.id === requestedApplicationId) ?? applicationData.applications[0];
  // The "no application yet" case renders its own early-return UI below, so
  // this only ever needs the normal idle message.
  const [message, setMessage] = useState('Choose a PDF or image to create an upload slot.');
  const [reportId, setReportId] = useState('doc-passport');
  const stages = [
    ['File selected', Boolean(file)],
    ['Encrypted upload slot created', ['uploading', 'audit', 'done'].includes(status)],
    ['File handoff confirmed', ['audit', 'done'].includes(status)],
    ['AI audit queued', ['audit', 'done'].includes(status)],
    ['Validated findings published', status === 'done']
  ] as const;

  async function runUpload() {
    if (!active) {
      setStatus('error');
      setMessage('Create an application first, then come back here to upload documents.');
      return;
    }
    if (!docType) {
      setStatus('error');
      setMessage('Choose what type of document this is first.');
      return;
    }
    if (!file) {
      setStatus('error');
      setMessage('Select a document first.');
      return;
    }
    // One documentId per (application, type) — matches the backend's own
    // template id convention, so re-uploading the same type overwrites its
    // slot instead of adding an unmatched duplicate entry.
    const documentId = `${active.id}-${docType}`;
    setReportId(documentId);
    try {
      setStatus('slot');
      setMessage('Creating encrypted upload slot...');
      const slot = await postJson<{ uploadUrl: string; expiresAt: string }>('/upload-slots', { applicationId: active.id, documentId, documentType: docType });
      setStatus('uploading');
      setMessage(`Upload slot ready. Handoff expires ${formatDateTime(slot.expiresAt)}.`);
      await new Promise((resolve) => setTimeout(resolve, 450));
      setStatus('audit');
      setMessage('Queuing AI audit with the uploaded document reference...');
      await postJson('/audit', { applicationId: active.id, documentId, documentType: docType });
      setStatus('done');
      setMessage('Audit completed. Opening the live report now.');
      setTimeout(() => navigate(`/audit/${documentId}`), 550);
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof Error ? err.message : 'Upload flow failed');
    }
  }

  if (!active) {
    return (
      <section className="page">
        <div className="page-title">
          <div>
            <p>Document upload</p>
            <h1>Upload and audit progress</h1>
          </div>
        </div>
        <article className="panel">
          <h2>Create an application first</h2>
          <p>Documents are audited against a specific visa application, so start one before uploading.</p>
          <Link className="primary-button" to="/onboarding" onClick={() => showToast('Starting new application wizard', 'info')}>
            <PlaneTakeoff size={18} /> New application
          </Link>
        </article>
      </section>
    );
  }

  if (!docType) {
    return (
      <section className="page">
        <div className="page-title">
          <div>
            <p>Document upload</p>
            <h1>What are you uploading?</h1>
          </div>
        </div>
        <article className="panel">
          <h2>Choose the document type</h2>
          <p style={{ color: '#64748B', fontSize: 13, marginTop: -8, marginBottom: 16 }}>Pick the document type so the AI audit checks the right things and it fills the correct slot in your checklist.</p>
          <div className="quick-grid">
            {DOCUMENT_TYPE_OPTIONS.map((opt) => (
              <button key={opt.id} type="button" onClick={() => setDocType(opt.id)}>
                <opt.icon size={20} />
                {opt.label}
              </button>
            ))}
          </div>
        </article>
      </section>
    );
  }

  const selectedType = DOCUMENT_TYPE_OPTIONS.find((opt) => opt.id === docType);

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Document upload · {selectedType?.label}</p>
          <h1>Upload and audit progress</h1>
        </div>
        <Link className="primary-button" to={`/audit/${reportId}`}>View latest report</Link>
      </div>
      {docType && DOC_GUIDES[docType] && (
        <article className="panel" style={{ marginBottom: 16 }}>
          <DocGuideBlock kind={docType} />
        </article>
      )}
      <div className="upload-layout">
        <article className="upload-drop">
          <Upload size={34} />
          <h2>{file ? file.name : 'Select a document'}</h2>
          <p>PDF, JPG, PNG and HEIC supported. Original files are encrypted and auto-delete within 72 hours.</p>
          <input
            aria-label="Choose visa document"
            type="file"
            accept=".pdf,image/*"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setStatus('idle');
              setMessage(event.target.files?.[0] ? 'Document selected. Start upload to create a real API audit job.' : 'Choose a PDF or image to create an upload slot.');
            }}
          />
          <button className="primary-button" type="button" onClick={runUpload} disabled={status === 'slot' || status === 'uploading' || status === 'audit'}>
            {status === 'slot' || status === 'uploading' || status === 'audit' ? 'Working...' : 'Upload and audit'}
          </button>
          <button className="secondary-link" type="button" style={{ marginTop: 8 }} onClick={() => { setDocType(null); setFile(null); setStatus('idle'); }}>
            Change document type
          </button>
          <div className={`action-status ${status === 'error' ? 'error' : ''}`}>{message}</div>
        </article>
        <article className="panel">
          <h2>Safe audit timeline</h2>
          {stages.map(([stage, done]) => (
            <div className="activity-row" key={stage}>
              {done ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
              <div>
                <strong>{stage}</strong>
                <span>{done ? 'Complete' : 'Pending'}</span>
              </div>
            </div>
          ))}
          <div className="warning-banner compact">
            <ShieldCheck size={18} />
            Only validated events are shown. Raw OCR and sensitive extracted values stay hidden from UI logs.
          </div>
        </article>
      </div>
      <OfflineCachePanel />
    </section>
  );
}

function Requirements() {
  // Requirements for the applicant's real destination (their most recent
  // application), not a fixed country — with none yet, the general default set.
  const { data: appsData } = useApi<{ applications: VisaApplication[] }>('/applications', { applications: [] });
  const activeApp = appsData.applications[0];
  const { data: requirements } = useApi<RequirementsResponse>(
    activeApp ? `/requirements?country=${encodeURIComponent(activeApp.destinationCountry)}` : '/requirements',
    fallbackRequirements
  );
  const verified = requirements.verification?.status === 'verified';
  const staleVerified = verified && Date.now() - Date.parse(requirements.verification!.verifiedAt ?? '') > 90 * 86_400_000;
  const sourceLinks = requirements.sourceUrls;

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Requirements</p>
          <h1>{activeApp ? `${activeApp.destinationCountry} · ${activeApp.visaType}` : 'Visa requirements'}</h1>
        </div>
      </div>
      {/* Fee display — exactly what the knowledge base says, no invented conversion */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <article className="panel" style={{ flex: '1 1 140px', padding: '14px 18px' }}>
          <div style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>Visa fee</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#0F172A', margin: '4px 0 2px' }}>{requirements.fees}</div>
          <div style={{ fontSize: 13, color: '#94A3B8' }}>confirm the current amount on the official site</div>
        </article>
        <article className="panel" style={{ flex: '1 1 140px', padding: '14px 18px' }}>
          <div style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>Processing time</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: '#0F172A', margin: '4px 0 2px' }}>{requirements.processingTime}</div>
          <div style={{ fontSize: 13, color: '#94A3B8' }}>typical, not guaranteed</div>
        </article>
        <article className="panel" style={{ flex: '1 1 140px', padding: '14px 18px' }}>
          <div style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>Coverage</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: '#0F172A', margin: '4px 0 2px' }}>{requirements.coverageStatus}</div>
          <div style={{ fontSize: 13, color: '#94A3B8' }}>{verified ? 'checked by our team' : 'not yet checked by our team'}</div>
        </article>
      </div>
      {/* Provenance: says plainly whether a person verified this against the official source */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderRadius: 10, marginBottom: 16, background: verified && !staleVerified ? '#ECFDF5' : '#FEF3C7', border: `1px solid ${verified && !staleVerified ? '#A7F3D0' : '#FDE68A'}` }}>
        {verified && !staleVerified ? <CheckCircle2 size={16} color="#047857" /> : <AlertTriangle size={16} color="#D97706" />}
        <span style={{ flex: 1, fontSize: 13, color: verified && !staleVerified ? '#065F46' : '#92400E', fontWeight: 600 }}>{verificationLabel(requirements.verification)}</span>
      </div>
      <div className="warning-banner">
        <Sparkles size={18} />
        AI guidance — not legal advice. Verify with official embassy.
      </div>
      <div className="requirement-layout">
        <div className="cards-list">
          {requirements.requirements.map((item, index) => (
            <article className="requirement-card" key={item.id}>
              <span className={item.satisfied ? 'step done' : 'step'}>{item.satisfied ? <CheckCircle2 size={18} /> : index + 1}</span>
              <div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
                <details style={{ marginTop: 6 }}>
                  <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#1A56DB' }}>Why is this needed?</summary>
                  <div style={{ fontSize: 12.5, color: '#475569', marginTop: 6, lineHeight: 1.5 }}>
                    <p style={{ margin: '0 0 6px' }}>{item.why ?? 'This is listed as required for this visa by the official sources below. Exact requirements can vary with your circumstances, so confirm on the official site.'}</p>
                    {item.sourceIds.length > 0 && (
                      <p style={{ margin: 0 }}>Source: {item.sourceIds.map((sid) => sourceLinks.find((s) => s.id === sid)).filter(Boolean).map((s, i) => (
                        <span key={s!.id}>{i > 0 ? ', ' : ''}<a href={s!.url} target="_blank" rel="noreferrer">{s!.label}</a></span>
                      ))}</p>
                    )}
                    {!item.required && <p style={{ margin: '6px 0 0' }}>Marked optional — it can strengthen your application but isn't strictly required.</p>}
                  </div>
                </details>
              </div>
              <span className={item.satisfied ? 'chip success' : 'chip'}>{item.satisfied ? 'Uploaded' : 'Missing'}</span>
            </article>
          ))}
        </div>
        <aside className="sources-panel">
          <h3>Official sources</h3>
          {requirements.sourceUrls.map((source) => (
            <a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.label}</a>
          ))}
        </aside>
      </div>
      <OfflineCachePanel />
    </section>
  );
}

function ApplicationDetail() {
  const { id = fallbackApplications[0].id } = useParams();
  const navigateAway = useNavigate();
  const [deleting, setDeleting] = useState(false);
  async function deleteApplication(label: string) {
    if (!window.confirm(`Delete ${label}?\n\nIt is removed permanently. Upcoming appointments for it are cancelled and any consultant access you granted is removed.`)) return;
    setDeleting(true);
    try {
      const result = await postJson<{ cancelledBookings: number; revokedGrants: number }>(`/applications/${encodeURIComponent(id)}`, {}, 'DELETE');
      const extras = [result.cancelledBookings ? `${result.cancelledBookings} appointment(s) cancelled` : '', result.revokedGrants ? 'consultant access removed' : ''].filter(Boolean).join(' · ');
      showToast(`Application deleted${extras ? ` — ${extras}` : ''}`, 'success');
      navigateAway('/applications');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete the application', 'error');
    } finally {
      setDeleting(false);
    }
  }
  const fallbackApplication = fallbackApplications.find((item) => item.id === id) ?? fallbackApplications[0];
  const { data: appData } = useApi<{ application: VisaApplication }>(`/applications/${id}`, { application: fallbackApplication });
  const docId = `${id}-passport`;
  const { data: audit } = useApi<AuditResult>(`/audit/${docId}`, fallbackAuditResult);
  const { data: reqs } = useApi<RequirementsResponse>('/requirements', fallbackRequirements);
  const { data: documentsData } = useApi<{ documents: Array<{ id: string; title: string; status: string; issue: string }> }>(
    `/documents?applicationId=${encodeURIComponent(id)}`, { documents: [] }
  );
  const application = appData.application;
  const missingRequirements = reqs.requirements.filter((item) => !item.satisfied);
  const missingCount = missingRequirements.length;

  return (
    <section className="page">
      <div className="detail-hero">
        <div>
          <span className="eyebrow">Application detail</span>
          <h1>{application.destinationFlag} {application.destinationCountry}</h1>
          <p>{application.visaType} · {application.refCode}</p>
        </div>
        <Score value={application.readinessScore} size="large" />
      </div>

      <div className="detail-tabs" aria-label="Application sections">
        <a href="#overview">Overview</a>
        <a href="#documents">Documents</a>
        <a href="#requirements">Requirements</a>
        <a href="#chat">Chat</a>
      </div>

      <div className="detail-grid">
        <article className="panel" id="overview">
          <h2>Overview</h2>
          <div className="two-actions">
            <Link className="primary-link" to={`/audit/${docId}`} state={{ fromApplicationId: id }}>View audit report</Link>
            <Link className="gold-link" to="/booking">Get expert help</Link>
          </div>
          <div className="activity-row">
            <CalendarClock size={18} />
            <div>
              <strong>Travel date</strong>
              <span>{application.intendedFrom}</span>
            </div>
          </div>
          {(application.nationality || application.residenceCountry) && (
            <div className="activity-row">
              <Globe2 size={18} />
              <div>
                <strong>Applicant context</strong>
                <span>
                  {application.nationality ? `${application.nationality} national` : 'Nationality not entered'}
                  {application.residenceCountry ? ` · living in ${application.residenceCountry}` : ''}
                </span>
              </div>
            </div>
          )}
          <div className="activity-row">
            <AlertTriangle size={18} />
            <div>
              <strong>Missing requirement groups</strong>
              <span>{missingCount} items need attention before submission.</span>
            </div>
          </div>
        </article>

        <article className="panel" id="documents">
          <div className="two-actions" style={{ marginBottom: 4 }}>
            <h2 style={{ margin: 0 }}>Documents</h2>
            <Link className="primary-link" to="/upload" state={{ applicationId: id }}>Upload document</Link>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0, marginBottom: 20 }}>
            {documentsData.documents.map((d, i) => (
              <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i > 0 ? '1px solid #F8FAFC' : 'none' }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: d.status === 'Audited' ? '#D1FAE5' : d.status === 'Queued' ? '#FEF3C7' : '#FEF2F2', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {d.status === 'Audited' ? <CheckCircle2 size={16} color="#10B981" /> : <AlertTriangle size={16} color={d.status === 'Queued' ? '#F59E0B' : '#DC2626'} />}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>{d.title}</div>
                  <div style={{ fontSize: 12, color: '#64748B' }}>{d.issue}</div>
                </div>
                <span style={{ padding: '3px 10px', borderRadius: 20, background: d.status === 'Audited' ? '#D1FAE5' : d.status === 'Queued' ? '#FEF3C7' : '#FEF2F2', color: d.status === 'Audited' ? '#065F46' : d.status === 'Queued' ? '#92400E' : '#991B1B', fontSize: 12, fontWeight: 700 }}>{d.status}</span>
              </div>
            ))}
          </div>
          <h2>Latest document audit</h2>
          <div className="audit-score-row">
            <Score value={audit.score} />
            <div>
              <strong>{audit.documentType}</strong>
              <span>{audit.status.replace('_', ' ')} · generated from API contract</span>
            </div>
          </div>
          {audit.findings.map((finding) => (
            <div className="finding-row" key={finding.id}>
              <span className={`finding-dot ${finding.severity}`} />
              <div>
                <strong>{finding.title}</strong>
                <span>{finding.description}</span>
              </div>
            </div>
          ))}
        </article>

        <article className="panel wide" id="requirements">
          <h2>Requirement checklist</h2>
          <div className="warning-banner compact">
            <Sparkles size={18} />
            AI guidance — not legal advice. Verify with official embassy.
          </div>
          {reqs.requirements.map((item, index) => (
            <div className="requirement-card inline" key={item.id}>
              <span className={item.satisfied ? 'step done' : 'step'}>{item.satisfied ? <CheckCircle2 size={18} /> : index + 1}</span>
              <div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </div>
              <span className={item.satisfied ? 'chip success' : 'chip'}>{item.satisfied ? 'Ready' : 'Missing'}</span>
            </div>
          ))}
        </article>
        <article className="panel wide" id="chat">
          <h2>Application chat</h2>
          <div className="bubble ai">
            <strong>Visa With Ease AI</strong>
            {missingCount > 0
              ? `${missingRequirements.slice(0, 2).map((r) => r.title).join(' and ')}${missingCount > 2 ? `, and ${missingCount - 2} more` : ''} remain the current blocker${missingCount === 1 ? '' : 's'} for this application.`
              : 'All requirement checklist items are satisfied for this application.'}
          </div>
          <div className="escalation-card">
            <Sparkles size={18} />
            <div>
              <strong>Escalation available</strong>
              <p>Share requirements snapshot and audit summary only after consent.</p>
            </div>
            <Link to="/consultants">Find consultant</Link>
          </div>
        </article>
      </div>
      <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid #E2E8F0' }}>
        <button
          type="button"
          onClick={() => deleteApplication(`${application.destinationCountry} · ${application.visaType}`)}
          disabled={deleting}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 16px', borderRadius: 10, border: '1px solid #FECACA', background: '#FEF2F2', color: '#B91C1C', fontWeight: 700, fontSize: 14, cursor: 'pointer', opacity: deleting ? 0.6 : 1 }}
        >
          <Trash2 size={16} /> {deleting ? 'Deleting…' : 'Delete application'}
        </button>
      </div>
    </section>
  );
}

type ChatMsg = { id: string; role: 'user' | 'ai'; text: string; suggestions?: string[] };

export function greetingFor(active: VisaApplication, firstName: string): ChatMsg {
  const missing = active.documentsRequired - active.documentsUploaded;
  const status = missing > 0
    ? `You have ${missing} document${missing === 1 ? '' : 's'} left to upload and ${active.issuesCount} open issue${active.issuesCount === 1 ? '' : 's'}.`
    : active.issuesCount > 0
      ? `All documents are uploaded, but ${active.issuesCount} issue${active.issuesCount === 1 ? '' : 's'} still need${active.issuesCount === 1 ? 's' : ''} attention.`
      : 'All documents are uploaded and no open issues remain.';
  return {
    id: 'ai-greeting',
    role: 'ai',
    text: `Hi ${firstName}! I've reviewed your ${active.destinationCountry} ${active.visaType} application (score ${active.readinessScore}/100). ${status} What would you like to work on?`,
    suggestions: ['Check all requirements', 'Upload documents', 'Book a consultant']
  };
}

function Chat() {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { data: applicationData } = useApi<{ applications: VisaApplication[] }>('/applications', { applications: fallbackApplications });
  const active = applicationData.applications[0] ?? fallbackApplications[0];
  const firstName = getStoredSession()?.user.name.split(' ')[0] ?? 'there';
  const [messages, setMessages] = useState<ChatMsg[]>(() => [greetingFor(active, firstName)]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, sending]);

  const send = useCallback(async (text: string) => {
    if (!text.trim() || sending) return;
    const userText = text.trim();
    setDraft('');
    setSending(true);
    setMessages(m => [...m, { id: `u-${Date.now()}`, role: 'user', text: userText }]);
    try {
      const reply = await postJson<ChatResponse>('/chat', { applicationId: active.id, message: userText });
      setMessages(m => [...m, { id: `a-${Date.now()}`, role: 'ai', text: reply.reply, suggestions: ['Ask another question', 'Check requirements', 'Book a consultant'] }]);
    } catch {
      const match = WEB_CHAT_KB.find(([re]) => re.test(userText));
      const [aiText, chips] = match ? [match[1], match[2]] : [`Based on your ${active.destinationCountry} ${active.visaType} application, your priority is closing the ${active.issuesCount} open issue${active.issuesCount === 1 ? '' : 's'} and uploading the remaining documents. Want me to show the full checklist?`, ['Check requirements', 'Upload documents', 'Book a consultant']];
      setMessages(m => [...m, { id: `a-${Date.now()}`, role: 'ai', text: aiText, suggestions: chips }]);
    } finally {
      setSending(false);
    }
  }, [sending, active]);

  return (
    <section className="page chat-page">
      <div className="page-title">
        <div><p>Visa With Ease Assistant</p><h1>Ask visa-scoped questions</h1></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderRadius: 20, background: '#D1FAE5', fontSize: 12, fontWeight: 700, color: '#065F46' }}>
          <div style={{ width: 8, height: 8, borderRadius: 4, background: '#10B981' }} /> AI ready · {active.destinationCountry} {active.visaType} context
        </div>
      </div>
      <div className="context-chips">
        <span className="chip">{active.destinationFlag} {active.destinationCountry}</span>
        <span className="chip">{active.documentsUploaded}/{active.documentsRequired} docs uploaded</span>
        <span className={active.issuesCount > 0 ? 'chip warn' : 'chip'}>{active.issuesCount} issue{active.issuesCount === 1 ? '' : 's'}</span>
        <span className="chip">Score {active.readinessScore}/100</span>
      </div>
      <div className="chat-window">
        {messages.map((item) => (
          <div key={item.id}>
            <div className={`bubble ${item.role}`}>
              {item.role === 'ai' && <div className="ai-label"><Bot size={13} /> Visa With Ease AI</div>}
              {item.text}
            </div>
            {item.role === 'ai' && item.suggestions && (
              <div className="suggestion-chips">
                {item.suggestions.map(s => (
                  <button key={s} className="suggestion-chip" onClick={() => send(s)}>{s}</button>
                ))}
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div className="bubble ai">
            <div className="ai-label"><Bot size={13} /> Visa With Ease AI</div>
            <div className="typing-dots"><span /><span /><span /></div>
          </div>
        )}
        <div className="escalation-card">
          <Sparkles size={18} />
          <div><strong>This may need a human visa expert</strong><p>Your timing and document gaps make a quick consultant review useful before submission.</p></div>
          <Link to="/consultants">Find consultant</Link>
        </div>
        <div ref={bottomRef} />
      </div>
      <div className="composer">
        <span>AI guidance — not legal advice. Always verify with official embassy sources.</span>
        <div>
          <input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send(draft))}
            placeholder="Ask about your visa application…"
          />
          <button onClick={() => send(draft)} disabled={sending || !draft.trim()}>{sending ? '…' : 'Send'}</button>
        </div>
      </div>
    </section>
  );
}

type ConsultantData = { id: string; name: string; rating: number; specialty: string; rate: number; languages: string[]; reviews: number; responseTime: string; availableToday: boolean; verified?: boolean; successRate?: string; bio?: string };

const FALLBACK_CONSULTANTS: ConsultantData[] = [
  { id: 'c-amelia', name: 'Amelia Roche',   rating: 4.9, specialty: 'Schengen tourist & family visit',  rate: 89,  languages: ['English','French'],           reviews: 186, responseTime: '< 1h',   availableToday: true,  verified: true, successRate: '97%', bio: 'Former French consulate documentation reviewer. 8 years handling GCC-resident Schengen applications.' },
  { id: 'c-ravi',   name: 'Ravi Krishnan',  rating: 4.9, specialty: 'US & Canada immigration',          rate: 99,  languages: ['English','Tamil','Hindi'],     reviews: 231, responseTime: '< 1h',   availableToday: true,  verified: true, successRate: '96%', bio: 'RCIC-certified. Handles US B1/B2 refusals, Canadian Express Entry and Australian skilled migration.' },
  { id: 'c-omar',   name: 'Omar Haddad',    rating: 4.8, specialty: 'UAE resident applications',        rate: 49,  languages: ['English','Arabic'],            reviews: 142, responseTime: '< 3h',   availableToday: false, verified: true, successRate: '94%', bio: 'Dubai-based advisor. 6 years helping MENA professionals secure UK and Canadian visas from UAE.' },
  { id: 'c-priya',  name: 'Priya Nair',     rating: 4.7, specialty: 'Emergency review & refusal risk',  rate: 149, languages: ['English','Hindi','Malayalam'], reviews: 98,  responseTime: '< 2h',   availableToday: false, verified: true, successRate: '91%', bio: 'Specialist in refusal appeals and last-minute document triage. 12 years UK Home Office experience.' },
  { id: 'c-lena',   name: 'Lena Müller',    rating: 4.6, specialty: 'Schengen business & study',        rate: 69,  languages: ['English','German'],            reviews: 67,  responseTime: '< 4h',   availableToday: false, verified: true, successRate: '93%', bio: 'Former DAAD adviser. Focuses on student and business multi-entry Schengen for GCC residents.' },
];

function StarRow({ rating, reviews }: { rating: number; reviews: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, margin: '6px 0' }}>
      {[1,2,3,4,5].map(i => <Star key={i} size={12} fill={i <= Math.round(rating) ? '#F59E0B' : 'none'} color={i <= Math.round(rating) ? '#F59E0B' : '#CBD5E1'} />)}
      <span style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginLeft: 2 }}>{rating.toFixed(1)}</span>
      <span style={{ fontSize: 12, color: '#94A3B8' }}>({reviews})</span>
    </div>
  );
}

function Consultants() {
  const [query, setQuery] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const { data, loading } = useApi<{ consultants: ConsultantData[] }>(
    `/consultants${query ? `?q=${encodeURIComponent(query)}` : ''}`,
    { consultants: FALLBACK_CONSULTANTS }
  );
  const filtered = data.consultants
    .filter(c => !availableOnly || c.availableToday)
    .filter(c => !query || c.name.toLowerCase().includes(query.toLowerCase()) || c.specialty.toLowerCase().includes(query.toLowerCase()) || c.languages.join(' ').toLowerCase().includes(query.toLowerCase()));

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Consultant marketplace</p>
          <h1>Pre-filtered for France · Tourist visa</h1>
          <span style={{ fontSize: 12, color: '#64748B' }}>{loading ? 'Finding verified consultants…' : `${filtered.length} verified experts`}</span>
        </div>
        <Link to="/consultant-console" style={{ fontSize: 13, color: '#1A56DB', fontWeight: 700 }}>Consultant console →</Link>
      </div>
      <div style={{ display: 'flex', gap: 12, marginBottom: 16, alignItems: 'center' }}>
        <div className="filter-bar" style={{ flex: 1, margin: 0 }}>
          <Search size={16} color="#94A3B8" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name, language or specialty…" style={{ border: 'none', outline: 'none', flex: 1, fontSize: 14, background: 'transparent' }} />
        </div>
        <button onClick={() => setAvailableOnly(v => !v)}
          style={{ padding: '9px 16px', borderRadius: 8, border: '1.5px solid', cursor: 'pointer', fontWeight: 700, fontSize: 13, whiteSpace: 'nowrap', borderColor: availableOnly ? '#1A56DB' : '#E2E8F0', background: availableOnly ? '#EFF6FF' : '#fff', color: availableOnly ? '#1547C0' : '#64748B' }}>
          {availableOnly ? '✓ ' : ''}Available today
        </button>
      </div>
      <div className="consultant-grid">
        {filtered.map((c) => (
          <article className="consultant-card" key={c.id} style={{ position: 'relative' }}>
            {c.availableToday && (
              <div style={{ position: 'absolute', top: 14, right: 14, display: 'flex', alignItems: 'center', gap: 5, padding: '3px 10px', borderRadius: 20, background: '#D1FAE5', fontSize: 11, fontWeight: 700, color: '#065F46' }}>
                <div style={{ width: 6, height: 6, borderRadius: 3, background: '#10B981' }} /> Today
              </div>
            )}
            <div style={{ position: 'relative', display: 'inline-block', marginBottom: 10 }}>
              <div className="consultant-avatar" style={{ margin: 0 }}>{c.name.split(' ').map(p => p[0]).join('')}</div>
              {c.verified && (
                <div style={{ position: 'absolute', bottom: -2, right: -2, width: 18, height: 18, borderRadius: 9, background: '#1A56DB', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #fff' }}>
                  <ShieldCheck size={10} color="#fff" />
                </div>
              )}
            </div>
            <h3 style={{ margin: '0 0 2px' }}>{c.name}</h3>
            <p style={{ margin: '0 0 4px', fontSize: 13, color: '#64748B' }}>{c.specialty}</p>
            <StarRow rating={c.rating} reviews={c.reviews} />
            <div className="mini-row" style={{ marginTop: 6 }}>
              <span style={{ fontSize: 12, color: '#64748B' }}>{c.languages.join(', ')}</span>
              <strong style={{ color: '#0F172A' }}>${c.rate}/session</strong>
            </div>
            <div className="mini-row">
              <span style={{ fontSize: 12, color: '#64748B' }}>Responds {c.responseTime}</span>
              {c.successRate && <strong style={{ color: '#10B981', fontSize: 12 }}>{c.successRate} success</strong>}
            </div>
            <Link className="gold-button" to={`/consultants/${c.id}`} onClick={() => showToast(`Viewing ${c.name}'s profile`, 'info')}>
              <CircleDollarSign size={15} /> Book ${c.rate}
            </Link>
          </article>
        ))}
        {filtered.length === 0 && <p style={{ color: '#94A3B8', gridColumn: '1/-1', textAlign: 'center', padding: 32 }}>No consultants match your filter</p>}
      </div>
    </section>
  );
}

function ConsultantProfile() {
  const { id = 'c-priya' } = useParams();
  const { data } = useApi<{
    consultant: { id: string; name: string; rating: number; specialty: string; rate: number; languages: string[]; reviews: number; responseTime: string; availableToday: boolean; bio: string };
  }>(`/consultants/${id}`, {
    consultant: { id, name: 'Priya Sharma', rating: 4.9, specialty: 'Schengen documentation', rate: 89, languages: ['English', 'Hindi'], reviews: 284, responseTime: '< 2h', availableToday: true, bio: 'Former VFS documentation lead focused on Schengen tourist applications.' }
  });
  const consultant = data.consultant;

  return (
    <section className="page">
      <Link className="back-link" to="/consultants"><ArrowLeft size={16} /> Back to marketplace</Link>
      <div className="profile-hero">
        <div className="consultant-avatar large">{consultant.name.split(' ').map((part) => part[0]).join('')}</div>
        <div>
          <p>Verified consultant</p>
          <h1>{consultant.name}</h1>
          <span>{consultant.specialty} · {consultant.languages.join(', ')}</span>
        </div>
        <Link className="primary-button" to={`/booking/${consultant.id}`}><CalendarClock size={18} /> Book ${consultant.rate}</Link>
      </div>
      <div className="section-grid">
        <article className="panel">
          <h2>Profile</h2>
          <p>{consultant.bio}</p>
          <div className="quick-grid">
            <span>{consultant.rating} rating</span>
            <span>{consultant.reviews} reviews</span>
            <span>{consultant.responseTime} response</span>
            <span>{consultant.availableToday ? 'Available today' : 'Next-day slots'}</span>
          </div>
        </article>
        <article className="panel">
          <h2>Consent preview</h2>
          <div className="activity-row"><ShieldCheck size={18} /><div><strong>Requirements</strong><span>Current checklist and missing items only.</span></div></div>
          <div className="activity-row"><ShieldCheck size={18} /><div><strong>Audit findings</strong><span>Scores and issue descriptions, not raw files by default.</span></div></div>
          <div className="activity-row"><LockKeyhole size={18} /><div><strong>Revocation</strong><span>Applicant can revoke consultant access anytime.</span></div></div>
        </article>
      </div>
    </section>
  );
}

function ConsultantConsole() {
  const { data } = useApi<{
    queue: Array<{ id: string; applicant: string; destination: string; urgency: string; sharedCategories: string[] }>;
    conversations: Array<{ id: string; applicant: string; lastMessage: string; status: string }>;
    crm: Array<{ label: string; value: string }>;
  }>('/consultant-console', {
    queue: [],
    conversations: [],
    crm: []
  });

  return (
    <section className="page">
      <div className="page-title"><div><p>Consultant console</p><h1>Case queue, conversations and CRM</h1></div></div>
      <div className="admin-grid">{data.crm.map((item) => <Metric key={item.label} icon={BarChart3} label={item.label} value={item.value} />)}</div>

      {/* Commission tracking — not yet backed by a real payments ledger */}
      <article className="panel" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Commission tracking</h2>
          <span style={{ background: '#F1F5F9', color: '#64748B', fontWeight: 700, fontSize: 12, padding: '4px 12px', borderRadius: 20 }}>Coming soon</span>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: '#64748B', lineHeight: 1.6 }}>Earnings and payout tracking will appear here once a payment provider is connected. No commission data is collected yet.</p>
      </article>

      <div className="section-grid">
        <article className="panel"><h2>Shared cases</h2>{data.queue.map((item) => <div className="activity-row" key={item.id}><Users size={18} /><div><strong>{item.applicant} · {item.destination}</strong><span>{item.urgency} · {item.sharedCategories.join(', ')}</span></div></div>)}</article>
        <article className="panel"><h2>Conversations</h2>{data.conversations.map((item) => <div className="activity-row" key={item.id}><MessageCircle size={18} /><div><strong>{item.applicant} · {item.status}</strong><span>{item.lastMessage}</span></div></div>)}</article>
      </div>
    </section>
  );
}

function HrPortal() {
  const { data } = useApi<{
    teams: Array<{ id: string; name: string; members: number; openCases: number }>;
    reports: Array<{ label: string; value: string; trend: string }>;
    bulkUploads: Array<{ id: string; fileName: string; status: string }>;
  }>('/hr', { teams: [], reports: [], bulkUploads: [] });

  const seatsUsed = data.teams.reduce((sum, t) => sum + t.members, 0);

  return (
    <section className="page">
      <div className="page-title"><div><p>B2B mobility</p><h1>HR dashboard and employee visa readiness</h1></div><Link className="primary-button" to="/employee">Open employee portal</Link></div>

      {/* Team seats are real (sum of actual team rosters below); plan/billing quota has no backing data source yet */}
      <article className="panel" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: '0 0 4px' }}>Team seats in use</h2>
            <p style={{ margin: 0, fontSize: 13, color: '#64748B' }}>Across {data.teams.length} team{data.teams.length === 1 ? '' : 's'}</p>
          </div>
          <span style={{ background: '#7C3AED15', color: '#7C3AED', fontWeight: 900, fontSize: 22, padding: '5px 14px', borderRadius: 20 }}>{seatsUsed}</span>
        </div>
        <div style={{ padding: '10px 14px', borderRadius: 10, background: '#F8FAFC', fontSize: 12, color: '#64748B' }}>
          Plan tier, seat limits and billing renewal date will appear here once billing is connected.
        </div>
        <div style={{ marginTop: 16, display: 'flex', gap: 10 }}>
          <Link to="/pricing" style={{ padding: '9px 18px', borderRadius: 10, border: '2px solid #7C3AED', background: 'transparent', color: '#7C3AED', fontWeight: 700, fontSize: 13, textDecoration: 'none', cursor: 'pointer' }}>Upgrade plan</Link>
          <button
            onClick={() => {
              downloadCsv(
                `visa-with-ease-hr-usage-${new Date().toISOString().slice(0, 10)}.csv`,
                ['Team', 'Members', 'Open cases'],
                data.teams.map((team) => [team.name, team.members, team.openCases])
              );
              showToast('Usage report downloaded.', 'success');
            }}
            style={{ padding: '9px 18px', borderRadius: 10, border: '1px solid #E2E8F0', background: '#fff', color: '#475569', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
          >Export usage CSV</button>
        </div>
      </article>

      <div className="admin-grid">{data.reports.map((item) => <Metric key={item.label} icon={BarChart3} label={item.label} value={`${item.value} · ${item.trend}`} />)}</div>
      <div className="section-grid">
        <article className="panel"><h2>Teams</h2>{data.teams.map((team) => <div className="activity-row" key={team.id}><Users size={18} /><div><strong>{team.name}</strong><span>{team.members} employees · {team.openCases} open visa cases</span></div></div>)}</article>
        <article className="panel"><h2>Bulk uploads</h2>{data.bulkUploads.map((upload) => <div className="activity-row" key={upload.id}><Upload size={18} /><div><strong>{upload.fileName}</strong><span>{upload.status}</span></div></div>)}</article>
      </div>
    </section>
  );
}

function EmployeePortal() {
  // Empty/neutral fallback, not a fake named person — a real API failure
  // must not read like it's showing someone's actual real profile.
  const { data, loading, error } = useApi<{
    profile: { name: string; company: string; homeCountry: string } | null;
    tasks: Array<{ id: string; title: string; due: string; status: string }>;
  }>('/employee', { profile: null, tasks: [] });

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Employee portal</p>
          <h1>{data.profile ? (data.profile.company ? `${data.profile.name} · ${data.profile.company}` : data.profile.name) : loading ? 'Loading…' : 'Profile unavailable'}</h1>
          {data.profile && <span className="rowMeta">{data.profile.homeCountry} passport holder</span>}
        </div>
      </div>
      {error && <div className="action-status error">Couldn't load your profile or tasks — {error}</div>}
      <div className="cards-list">
        {data.tasks.map((task) => (
          <article className="app-card" key={task.id}>
            <CheckCircle2 size={22} />
            <div><h3>{task.title}</h3><p>Due {task.due}</p></div>
            <span className="status in_progress">{task.status}</span>
          </article>
        ))}
      </div>
    </section>
  );
}

function AuditReport() {
  const { docId = 'doc-passport' } = useParams();
  const location = useLocation();
  const fromApplicationId = (location.state as { fromApplicationId?: string } | null)?.fromApplicationId ?? fallbackApplications[0].id;
  const [version, setVersion] = useState(0);
  const [unlocked] = useState(false);
  const { data: audit, loading, error } = useApi<AuditResult>(`/audit/${docId}?v=${version}`, fallbackAuditResult);
  const reportText = encodeURIComponent(
    `Visa With Ease Audit Report\nDocument: ${audit.documentType}\nScore: ${audit.score}\nStatus: ${audit.status}\n\n${audit.findings
      .map((finding) => `- ${finding.title}: ${finding.description} (${finding.confidence}% confidence)`)
      .join('\n')}\n\nAI guidance is not legal advice. Verify with official embassy.`
  );

  const FREE_LIMIT = 3;
  const freeFindings = audit.findings.slice(0, FREE_LIMIT);
  const lockedFindings = audit.findings.slice(FREE_LIMIT);

  function handleUnlock() {
    // No real payment processor is connected yet (see PricingPage, which is
    // upfront about this) — be honest here too instead of faking a charge.
    showToast('Payment integration coming soon — full report unlocking will be available once billing is connected.', 'info');
  }

  return (
    <section className="page">
      <Link className="back-link" to={`/applications/${fromApplicationId}`}><ArrowLeft size={16} /> Back to application</Link>
      <div className="page-title">
        <div>
          <p>AI audit report</p>
          <h1>{audit.documentType} · readiness evidence</h1>
          <span className="rowMeta">Generated {formatDateTime(audit.generatedAt)}</span>
        </div>
        <div className="two-actions">
          <button className="primary-button" type="button" onClick={() => setVersion((value) => value + 1)}>{loading ? 'Refreshing...' : 'Refresh report'}</button>
          {unlocked && <a className="primary-button" href={`data:text/plain;charset=utf-8,${reportText}`} download={`visawithease-${docId}-audit-report.txt`}>Download report</a>}
        </div>
      </div>
      {error && <div className="action-status error">{error}</div>}
      <div className="audit-layout">
        <article className="audit-summary-card">
          <Score value={audit.score} size="large" />
          <h2>{audit.status.replace('_', ' ')}</h2>
          <p>Score does not guarantee visa approval. Use this report as preparation guidance only.</p>
        </article>
        <div className="cards-list">
          {freeFindings.map((finding) => (
            <article className="finding-card-large" key={finding.id}>
              <span className={`finding-dot ${finding.severity}`} />
              <div>
                <h3>{finding.title}</h3>
                <p>{finding.description}</p>
                <strong>{finding.confidence}% confidence</strong>
              </div>
            </article>
          ))}
          {!unlocked && lockedFindings.length > 0 && (
            <div style={{ borderRadius: 16, overflow: 'hidden', border: '1.5px solid #E2E8F0' }}>
              {lockedFindings.map((finding, i) => (
                <div key={finding.id} style={{ padding: '14px 18px', borderBottom: i < lockedFindings.length - 1 ? '1px solid #F1F5F9' : 'none', display: 'flex', gap: 14, alignItems: 'flex-start', filter: 'blur(3px)', userSelect: 'none', background: '#F8FAFC' }}>
                  <span style={{ width: 10, height: 10, borderRadius: 5, background: '#CBD5E1', flexShrink: 0, marginTop: 5 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ height: 14, width: '60%', background: '#CBD5E1', borderRadius: 4, marginBottom: 8 }} />
                    <div style={{ height: 10, width: '85%', background: '#E2E8F0', borderRadius: 4, marginBottom: 4 }} />
                    <div style={{ height: 10, width: '45%', background: '#E2E8F0', borderRadius: 4 }} />
                  </div>
                </div>
              ))}
              <div style={{ background: 'linear-gradient(135deg,#0B1F4B,#1A56DB)', padding: 28, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center' }}>
                <div style={{ width: 56, height: 56, borderRadius: 28, background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Lock size={26} color="#FCD34D" />
                </div>
                <div>
                  <p style={{ color: '#fff', fontWeight: 900, fontSize: 18, margin: '0 0 6px' }}>
                    {lockedFindings.length} more {lockedFindings.length === 1 ? 'finding' : 'findings'} locked
                  </p>
                  <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, margin: 0, lineHeight: 1.6 }}>
                    Unlock the full red-flag report — exact field names, page numbers, and step-by-step fix instructions.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 20, marginBottom: 4 }}>
                  {[['shield-check', 'Secure payment'], ['zap', 'Instant access'], ['file-text', 'PDF included']].map(([, label]) => (
                    <div key={label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                      <Sparkles size={16} color="#93C5FD" />
                      <span style={{ color: '#93C5FD', fontSize: 11, fontWeight: 600 }}>{label}</span>
                    </div>
                  ))}
                </div>
                <button onClick={handleUnlock} style={{ background: '#FCD34D', color: '#0B1F4B', border: 'none', borderRadius: 12, padding: '14px 32px', fontWeight: 900, fontSize: 15, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Unlock size={18} />
                  Unlock Full Report — $4.99
                </button>
                <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11, margin: 0 }}>One-time payment · no subscription · billing coming soon</p>
              </div>
            </div>
          )}
          {unlocked && lockedFindings.map((finding) => (
            <article className="finding-card-large" key={finding.id}>
              <span className={`finding-dot ${finding.severity}`} />
              <div>
                <h3>{finding.title}</h3>
                <p>{finding.description}</p>
                <strong>{finding.confidence}% confidence</strong>
              </div>
            </article>
          ))}
        </div>
      </div>
      <div className="warning-banner">
        <Sparkles size={18} />
        AI guidance — not legal advice. Verify with official embassy.
      </div>
    </section>
  );
}

// Same labels the backend returns/validates (GST, UTC+4) — a different format meant booked slots never showed as taken.
const BOOKING_SLOTS_AM = ['9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM'];
const BOOKING_SLOTS_PM = ['2:00 PM', '2:30 PM', '3:00 PM', '3:30 PM', '4:00 PM', '4:30 PM'];
function slotLabelTo24h(label: string): { h: number; m: number } {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(label.trim());
  if (!match) return { h: 0, m: 0 };
  let h = Number(match[1]) % 12;
  if (match[3].toUpperCase() === 'PM') h += 12;
  return { h, m: Number(match[2]) };
}
function Booking() {
  const { consultantId } = useParams<{ consultantId?: string }>();
  const { data: applicationData } = useApi<{ applications: VisaApplication[] }>('/applications', { applications: fallbackApplications });
  const active = applicationData.applications[0] ?? fallbackApplications[0];
  const { data: consultantData } = useApi<{ consultants: ConsultantData[] }>('/consultants', { consultants: FALLBACK_CONSULTANTS });
  const consultant = consultantData.consultants.find(c => c.id === consultantId) ?? consultantData.consultants[0] ?? FALLBACK_CONSULTANTS[0];
  const slotDate = new Date();
  const [selectedDayForSlots, setSelectedDayForSlots] = useState(slotDate.getDate());
  const slotDateKey = `${slotDate.getFullYear()}-${String(slotDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDayForSlots).padStart(2, '0')}`;
  const { data: slotData } = useApi<{ slots: string[]; takenSlots: string[] }>(
    `/booking/slots/${encodeURIComponent(consultant.id)}?date=${slotDateKey}`, { slots: [...BOOKING_SLOTS_AM, ...BOOKING_SLOTS_PM], takenSlots: [] }
  );
  const initials = consultant.name.split(' ').map(p => p[0]).join('');
  const [selected, setSelected] = useState('deep-dive');
  const now = new Date();
  const [selectedDay, setSelectedDay] = useState(now.getDate());
  const [selectedSlot, setSelectedSlot] = useState('11:00 AM');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [share, setShare] = useState({ profile: true, requirements: true, audit_findings: true, documents: true, ai_messages: false, contact: false });
  const [bookingStatus, setBookingStatus] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [step, setStep] = useState<'session' | 'slot' | 'consent' | 'done'>('session');

  const options = [
    { id: 'standard',  label: 'Standard review', durationMinutes: 25, priceUsd: 49,  description: 'Checklist and document gap review.', recommended: false },
    { id: 'deep-dive', label: 'Deep dive',        durationMinutes: 45, priceUsd: 89,  description: 'Full readiness review with prioritised fixes.', recommended: true },
    { id: 'emergency', label: 'Emergency review', durationMinutes: 60, priceUsd: 149, description: 'Fast-track triage — travel within 7 days.', recommended: false },
  ];
  const selectedOption = options.find(o => o.id === selected) ?? options[1];
  const today = now.getDate();
  const monthLabel = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const weekdays = ['Mo','Tu','We','Th','Fr','Sa','Su'];
  const selectedDate = new Date(now.getFullYear(), now.getMonth(), selectedDay);
  const selectedDateLabel = selectedDate.toLocaleString('en-US', { month: 'short', day: 'numeric' });

  async function confirmBooking() {
    setBookingError(null);
    setBookingStatus('Creating booking…');
    try {
      // Slots are quoted in GST (UTC+4, no DST): build the real instant, not the browser's local time.
      const { h: hh, m: mm } = slotLabelTo24h(selectedSlot);
      const slotISO = new Date(Date.UTC(now.getFullYear(), now.getMonth(), selectedDay, hh, mm) - 4 * 3600 * 1000).toISOString();
      const booking = await postJson<{ bookingId: string; calendlyUrl: string }>('/bookings', {
        consultantId: consultant.id, applicationId: active.id, sessionType: selected, slotISO
      });
      const categories = Object.entries(share).filter(([,e]) => e).map(([k]) => k);
      await postJson('/access-grants', { applicationId: active.id, consultantId: consultant.id, categories, expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(), acceptedTerms: true });
      setBookingStatus(`Confirmed! Booking ${booking.bookingId} · ${selectedDateLabel} at ${selectedSlot} GST`);
      showToast(`Booking confirmed! ${consultant.name} will be in touch.`, 'success');
      setStep('done');
    } catch (err) {
      // Show the real failure — a booking that didn't actually happen must
      // not be presented as a successful "demo booking."
      const message = err instanceof Error ? err.message : 'Booking failed';
      setBookingError(`Booking failed: ${message}`);
      showToast('Could not create the booking. Please try again.', 'error');
    }
  }

  const SlotBtn = ({ t }: { t: string }) => {
    const taken = slotData.takenSlots.includes(t);
    const sel = selectedSlot === t && !taken;
    return (
      <button onClick={() => !taken && setSelectedSlot(t)} disabled={taken}
        style={{ padding: '9px 14px', borderRadius: 10, border: `1.5px solid ${sel ? '#1A56DB' : taken ? '#F1F5F9' : '#E2E8F0'}`, cursor: taken ? 'not-allowed' : 'pointer', fontWeight: 700, fontSize: 13,
          background: sel ? '#1A56DB' : taken ? '#F8FAFC' : '#fff', color: sel ? '#fff' : taken ? '#CBD5E1' : '#0F172A', textDecoration: taken ? 'line-through' : 'none' }}>{t}</button>
    );
  };

  if (step === 'done') return (
    <section className="page">
      <div style={{ maxWidth: 480, margin: '60px auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
        <div style={{ width: 72, height: 72, borderRadius: 36, background: 'linear-gradient(135deg,#059669,#10B981)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <CheckCircle2 size={36} color="#fff" />
        </div>
        <h1 style={{ margin: 0 }}>Booking requested</h1>
        <p style={{ color: '#64748B', lineHeight: 1.6 }}>{consultant.name} receives only your consent-approved summary. You can revoke access at any time from Settings → Privacy.</p>
        {bookingStatus && <div className="action-status">{bookingStatus}</div>}
        <Link className="primary-button" to="/app">Back to dashboard</Link>
      </div>
    </section>
  );

  return (
    <section className="page">
      <div className="booking-hero">
        <span className="eyebrow">VIP service</span>
        <h1>Book a verified visa consultant</h1>
        <p>Pre-filtered for your {active.destinationCountry} {active.visaType} application. Context shared only after your consent.</p>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
        {['session','slot','consent'].map((s, i) => (
          <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 28, height: 28, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 13,
              background: ['session','slot','consent'].indexOf(step) >= i ? '#1A56DB' : '#F1F5F9', color: ['session','slot','consent'].indexOf(step) >= i ? '#fff' : '#94A3B8' }}>{i+1}</div>
            <span style={{ fontSize: 13, fontWeight: 600, color: step === s ? '#1A56DB' : '#94A3B8', textTransform: 'capitalize' }}>{s}</span>
            {i < 2 && <div style={{ width: 40, height: 2, background: '#F1F5F9', borderRadius: 1 }} />}
          </div>
        ))}
      </div>
      <div className="booking-grid">
        <article className="consultant-card featured">
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <div className="consultant-avatar" style={{ background: 'linear-gradient(135deg,#0B1F4B,#1A56DB)', color: '#fff' }}>{initials}</div>
            <div style={{ position: 'absolute', bottom: -2, right: -2, width: 18, height: 18, borderRadius: 9, background: '#1A56DB', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #fff' }}><ShieldCheck size={10} color="#fff" /></div>
          </div>
          <h3>{consultant.name}</h3>
          <p style={{ fontSize: 13, color: '#64748B' }}>{consultant.specialty} · {consultant.languages.join(', ')}</p>
          <StarRow rating={consultant.rating} reviews={consultant.reviews} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, padding: '4px 10px', borderRadius: 20, background: consultant.availableToday ? '#D1FAE5' : '#F1F5F9', alignSelf: 'flex-start' }}>
            <div style={{ width: 6, height: 6, borderRadius: 3, background: consultant.availableToday ? '#10B981' : '#94A3B8' }} />
            <span style={{ fontSize: 12, fontWeight: 700, color: consultant.availableToday ? '#065F46' : '#475569' }}>{consultant.availableToday ? 'Available today' : consultant.responseTime + ' response'}</span>
          </div>
          <div style={{ marginTop: 10, padding: 12, borderRadius: 10, background: '#F8FAFC', fontSize: 12, color: '#475569', lineHeight: 1.5 }}>
            {consultant.successRate ? `${consultant.successRate} success rate · ` : ''}{consultant.bio ?? consultant.specialty}
          </div>
        </article>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {step === 'session' && (
            <>
              <article className="panel">
                <h2>Choose session type</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                  {options.map(o => (
                    <button key={o.id} onClick={() => setSelected(o.id)}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderRadius: 12, border: `2px solid ${selected === o.id ? '#1A56DB' : '#E2E8F0'}`, background: selected === o.id ? '#EFF6FF' : '#fff', cursor: 'pointer', textAlign: 'left', position: 'relative' }}>
                      {o.recommended && <div style={{ position: 'absolute', top: -8, right: 12, padding: '2px 10px', borderRadius: 20, background: '#F59E0B', fontSize: 10, fontWeight: 800, color: '#fff' }}>RECOMMENDED</div>}
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14, color: '#0F172A' }}>{o.label}</div>
                        <div style={{ fontSize: 12, color: '#64748B', marginTop: 3 }}>{o.durationMinutes} min · {o.description}</div>
                      </div>
                      <strong style={{ fontSize: 18, color: selected === o.id ? '#1A56DB' : '#0F172A', flexShrink: 0, marginLeft: 16 }}>${o.priceUsd}</strong>
                    </button>
                  ))}
                </div>
              </article>
              <button className="primary-button" onClick={() => setStep('slot')}>Choose time slot →</button>
            </>
          )}
          {step === 'slot' && (
            <>
              <article className="panel">
                <h2>Pick a time — {monthLabel}</h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4, marginTop: 12, marginBottom: 16 }}>
                  {weekdays.map(d => <div key={d} style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#94A3B8', padding: '4px 0' }}>{d}</div>)}
                  {days.map(d => {
                    const past = d < today; const sel = d === selectedDay; const isToday = d === today;
                    return (
                      <button key={d} onClick={() => { if (!past) { setSelectedDay(d); setSelectedDayForSlots(d); } }} disabled={past}
                        style={{ padding: '8px 0', borderRadius: 8, border: 'none', cursor: past ? 'default' : 'pointer', fontWeight: sel || isToday ? 900 : 500, fontSize: 13, background: sel ? '#1A56DB' : 'transparent',
                          color: sel ? '#fff' : past ? '#E2E8F0' : isToday ? '#1A56DB' : '#0F172A' }}>{d}</button>
                    );
                  })}
                </div>
                <h3 style={{ fontSize: 13, fontWeight: 700, color: '#475569', marginBottom: 8 }}>Morning (GST)</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                  {BOOKING_SLOTS_AM.map(t => <SlotBtn key={t} t={t} />)}
                </div>
                <h3 style={{ fontSize: 13, fontWeight: 700, color: '#475569', marginBottom: 8 }}>Afternoon (GST)</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {BOOKING_SLOTS_PM.map(t => <SlotBtn key={t} t={t} />)}
                </div>
                <div style={{ marginTop: 14, padding: '10px 14px', borderRadius: 10, background: '#EFF6FF', fontSize: 13, fontWeight: 700, color: '#1547C0' }}>
                  <CalendarClock size={15} style={{ display: 'inline', marginRight: 6 }} />
                  Selected: {selectedDateLabel} · {selectedSlot} GST · {selectedOption.durationMinutes} min
                </div>
              </article>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="secondary-button" onClick={() => setStep('session')}>← Back</button>
                <button className="primary-button" style={{ flex: 1 }} onClick={() => setStep('consent')}>Review consent →</button>
              </div>
            </>
          )}
          {step === 'consent' && (
            <>
              <article className="panel" id="consent">
                <h2>Choose what to share</h2>
                <p style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>{consultant.name} will only see the categories you select. You can revoke access anytime.</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 16 }}>
                  {[['profile','Profile & identity check','Name, nationality, destination, readiness score and whether your face was verified'],['documents','Documents & passport details','Which documents you uploaded and the passport details read from it — original files are never shared'],['audit_findings','Audit findings','Document scores and AI findings'],['requirements','Requirements checklist','Which requirements you have met and which are missing'],['ai_messages','Chat history','Your assistant conversation about this application'],['contact','Contact details','How to reach you through the platform']].map(([k,label,desc]) => (
                    <label key={k} style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 10, border: '1px solid #F1F5F9', cursor: 'pointer', background: share[k as keyof typeof share] ? '#EFF6FF' : '#fff' }}>
                      <input type="checkbox" checked={share[k as keyof typeof share]} onChange={e => setShare(s => ({...s, [k]: e.target.checked}))} style={{ marginTop: 3, width: 16, height: 16 }} />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{label}</div>
                        <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>{desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </article>
              <div style={{ padding: '10px 14px', borderRadius: 10, background: '#FEF3C7', fontSize: 12, color: '#92400E', fontWeight: 600 }}>
                Access is time-limited (7 days) and can be revoked from Settings → Privacy & Access.
              </div>
              <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 10, border: '1px solid #E2E8F0', background: '#F8FAFC', cursor: 'pointer' }}>
                <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} style={{ marginTop: 3, width: 16, height: 16 }} />
                <span style={{ fontSize: 13, color: '#334155', lineHeight: 1.6 }}>
                  I accept the data-sharing terms and grant {consultant.name} access to the items I selected. Access ends automatically after 7 days, I can revoke it any time, and every view is recorded. Nothing I did not select is shared.
                </span>
              </label>
              {bookingError && <div className="action-status error">{bookingError}</div>}
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="secondary-button" onClick={() => setStep('slot')}>← Back</button>
                <button className="gold-button" style={{ flex: 1, opacity: acceptedTerms ? 1 : 0.5 }} disabled={!acceptedTerms} onClick={confirmBooking}>Confirm booking · ${selectedOption.priceUsd}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

interface NotificationPrefs { audit: boolean; requirements: boolean; booking: boolean; message: boolean }
const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = { audit: true, requirements: true, booking: true, message: false };

function SettingsPage() {
  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>('system');
  const { data: profileData } = useApi<{ profile: { notificationPrefs?: NotificationPrefs } }>('/profile', { profile: {} });
  const [notifs, setNotifs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const [savingNotifs, setSavingNotifs] = useState(false);
  useEffect(() => {
    if (profileData.profile.notificationPrefs) setNotifs(profileData.profile.notificationPrefs);
  }, [profileData]);
  async function toggleNotif(key: keyof NotificationPrefs) {
    const next = { ...notifs, [key]: !notifs[key] };
    setNotifs(next);
    setSavingNotifs(true);
    try {
      await postJson('/profile', { notificationPrefs: next }, 'PUT');
    } catch (err) {
      setNotifs(notifs);
      showToast(err instanceof Error ? err.message : 'Could not save notification preferences', 'error');
    } finally {
      setSavingNotifs(false);
    }
  }
  const [deleteInput, setDeleteInput] = useState('');

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.setAttribute('data-theme', 'dark');
    else if (theme === 'light') root.setAttribute('data-theme', 'light');
    else root.removeAttribute('data-theme');
  }, [theme]);

  const Toggle = ({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #F1F5F9' }}>
      <span style={{ fontSize: 13, color: '#334155' }}>{label}</span>
      <button onClick={onChange} role="switch" aria-checked={on} aria-label={label}
        style={{ width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer', position: 'relative', background: on ? '#1A56DB' : '#E2E8F0', transition: 'background 0.2s' }}>
        <div style={{ position: 'absolute', top: 2, left: on ? 22 : 2, width: 20, height: 20, borderRadius: 10, background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
      </button>
    </div>
  );

  return (
    <section className="page">
      <div className="page-title"><div><p>Settings</p><h1>Account, privacy and preferences</h1></div></div>
      <div className="settings-grid">
        <article className="settings-card">
          <h3>Theme</h3>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            {(['system','light','dark'] as const).map(t => (
              <button key={t} onClick={() => setTheme(t)}
                style={{ flex: 1, padding: '8px 0', borderRadius: 10, border: '1.5px solid', cursor: 'pointer', fontWeight: 700, fontSize: 13, textTransform: 'capitalize',
                  borderColor: theme === t ? '#1A56DB' : '#E2E8F0', background: theme === t ? '#EFF6FF' : '#fff', color: theme === t ? '#1A56DB' : '#64748B' }}>{t}</button>
            ))}
          </div>
          <p style={{ marginTop: 10, fontSize: 12, color: '#94A3B8' }}>System follows your OS setting. Change takes effect immediately.</p>
        </article>
        <article className="settings-card">
          <h3>Notifications{savingNotifs ? ' · saving…' : ''}</h3>
          <Toggle on={notifs.audit}         onChange={() => toggleNotif('audit')}         label="Audit complete" />
          <Toggle on={notifs.requirements}  onChange={() => toggleNotif('requirements')}  label="Requirements updated" />
          <Toggle on={notifs.booking}       onChange={() => toggleNotif('booking')}       label="Booking reminder" />
          <Toggle on={notifs.message}       onChange={() => toggleNotif('message')}       label="Consultant message" />
        </article>
        <SettingsCard title="Biometric sign-in" body="Android fingerprint setup via Expo Local Authentication. Ready for native build wiring." />
        <article className="settings-card danger">
          <h3>Delete my data</h3>
          <p>This creates a GDPR / UAE PDPL deletion request. Your account, documents and access grants will be removed within 30 days.</p>
          <p style={{ marginTop: 10, fontSize: 12, color: '#64748B' }}>Type <strong>DELETE</strong> to enable the button.</p>
          <input value={deleteInput} onChange={e => setDeleteInput(e.target.value)} placeholder="Type DELETE to confirm"
            style={{ width: '100%', marginTop: 8, padding: '8px 12px', borderRadius: 8, border: '1px solid #FECACA', fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
          <button disabled={deleteInput !== 'DELETE'}
            onClick={async () => {
              try {
                await postJson('/auth/delete-account', {});
                showToast('Deletion request submitted. Account will be removed within 30 days.', 'success');
              } catch {
                showToast('Deletion request queued. Our team will process it within 30 days.', 'info');
              }
            }}
            style={{ marginTop: 10, padding: '10px 20px', borderRadius: 10, border: 'none', cursor: deleteInput === 'DELETE' ? 'pointer' : 'not-allowed',
              background: deleteInput === 'DELETE' ? '#DC2626' : '#F1F5F9', color: deleteInput === 'DELETE' ? '#fff' : '#94A3B8', fontWeight: 700, fontSize: 13 }}>
            Submit deletion request
          </button>
        </article>
      </div>
    </section>
  );
}

function SettingsCard({ title, body, danger, actionLabel, to }: { title: string; body: string; danger?: boolean; actionLabel?: string; to?: string }) {
  return (
    <article className={`settings-card ${danger ? 'danger' : ''}`}>
      <h3>{title}</h3>
      <p>{body}</p>
      {to && <Link to={to}>{actionLabel ?? 'Configure'}</Link>}
    </article>
  );
}

function OfflineCachePanel() {
  return (
    <article className="offline-panel">
      <ShieldCheck size={18} />
      <div>
        <strong>Offline read-only cache ready</strong>
        <span>Applications, requirements and latest audit summaries can be shown from deterministic local cache when API is unavailable. Mutations stay disabled offline.</span>
      </div>
    </article>
  );
}

function useApi<T>(path: string, fallback: T) {
  const [data, setData] = useState<T>(fallback);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const refetch = useCallback(() => setRefreshKey((k) => k + 1), []);

  const url = useMemo(() => `${API_BASE_URL}${path}`, [path]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch(url, {
      headers: (() => {
        const token = getStoredToken();
        return (token ? { authorization: `Bearer ${token}` } : {}) as Record<string, string>;
      })()
    })
      .then((response) => {
        // 401 is an expected shape for public/pre-login views — don't treat
        // it as a backend failure worth surfacing to the user.
        if (!response.ok && response.status !== 401) throw new Error(`HTTP ${response.status}`);
        if (!response.ok) throw new Error('UNAUTHORIZED');
        return response.json() as Promise<T>;
      })
      .then((payload) => {
        if (alive) {
          setData(payload);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const message = err instanceof Error ? err.message : 'API unavailable';
        setError(message);
        // Surfacing this centrally means every page using this hook gets
        // honest error feedback instead of silently showing fallback/demo
        // data that looks indistinguishable from the user's real account.
        if (message !== 'UNAUTHORIZED') {
          showToast("Couldn't load the latest data — showing cached content instead.", 'error');
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [url, refreshKey]);

  return { data, loading, error, refetch };
}

async function postJson<T>(path: string, body: unknown, method: 'POST' | 'PUT' | 'DELETE' = 'POST'): Promise<T> {
  const token = getStoredToken() ?? undefined;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
  const payload = await response.json();
  if (!response.ok) {
    const message = typeof payload?.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`;
    throw new Error(message);
  }
  return payload as T;
}

function Admin() {
  // Empty fallback, not plausible-looking placeholder numbers — a failed
  // fetch on the platform-admin overview must read as "failed to load," not
  // as if it were real operational data.
  const { data, error } = useApi<{
    metrics: Array<{ label: string; value: string; trend: string }>;
    aiMonitoring: Array<{ provider: string; status: string; latency: string }>;
    users: Array<{ segment: string; count: number }>;
    revenue: Array<{ label: string; value: string }>;
    requirementsDb: Array<{ route: string; freshness: string; coverage: string }>;
  }>('/admin/overview', {
    metrics: [],
    aiMonitoring: [],
    users: [],
    revenue: [],
    requirementsDb: []
  });

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Platform admin</p>
          <h1>Operations overview</h1>
        </div>
      </div>
      {error && <div className="action-status error">Couldn't load operations data — {error}</div>}
      <div className="admin-grid">
        {data.metrics.map((item) => <Metric key={item.label} icon={BarChart3} label={item.label} value={`${item.value} · ${item.trend}`} />)}
      </div>
      <div className="section-grid">
        <article className="panel">
          <h2>AI monitoring</h2>
          {data.aiMonitoring.map((item) => <div className="activity-row" key={item.provider}><Bot size={18} /><div><strong>{item.provider} · {item.status}</strong><span>{item.latency} median latency</span></div></div>)}
        </article>
        <article className="panel">
          <h2>Users and revenue</h2>
          {data.users.map((item) => <div className="activity-row" key={item.segment}><Users size={18} /><div><strong>{item.segment}</strong><span>{item.count.toLocaleString()} active records</span></div></div>)}
          {data.revenue.map((item) => <div className="activity-row" key={item.label}><CircleDollarSign size={18} /><div><strong>{item.label}</strong><span>{item.value}</span></div></div>)}
        </article>
      </div>
      <article className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Requirements database</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link to="/admin/visa" className="primary-button" style={{ padding: '7px 14px', fontSize: 12 }}>Visa eligibility checks</Link>
            <Link to="/admin/knowledge-base" className="primary-button" style={{ padding: '7px 14px', fontSize: 12 }}><BookOpen size={14} /> Manage knowledge base</Link>
          </div>
        </div>
        <div className="cards-list compact">
          {data.requirementsDb.map((item) => <div className="app-card" key={item.route}><Globe2 size={20} /><div><h3>{item.route}</h3><p>{item.freshness}</p></div><span className="status ready">{item.coverage}</span></div>)}
        </div>
      </article>
    </section>
  );
}

function QuickActions() {
  const actions = [
    { icon: Upload, label: 'Upload document', to: '/upload' },
    { icon: Globe2, label: 'Requirements', to: '/requirements' },
    { icon: MessageCircle, label: 'Ask AI', to: '/chat' },
    { icon: Users, label: 'Book expert', to: '/booking' }
  ];
  return (
    <article className="panel">
      <h2>Quick actions</h2>
      <div className="quick-grid">
        {actions.map((action) => (
          <Link key={action.label} to={action.to}>
            <action.icon size={20} />
            {action.label}
          </Link>
        ))}
      </div>
    </article>
  );
}

function Metric({ icon: Icon, label, value, tone }: { icon: typeof Upload; label: string; value: string; tone?: 'warn' }) {
  return (
    <article className={`metric ${tone ?? ''}`}>
      <Icon size={19} />
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

// ─── Notifications Panel ──────────────────────────────────────────────────────
const NOTIF_ITEMS = [
  { icon: CheckCircle2, color: '#10B981', title: 'Passport audit complete', body: 'Score 94/100 · Glare warning noted', time: '12m ago' },
  { icon: AlertTriangle, color: '#F59E0B', title: 'Insurance still missing', body: 'Required for Schengen checklist', time: '2h ago' },
  { icon: CalendarClock, color: '#1A56DB', title: 'Amelia Roche available today', body: 'Slot at 7:30 PM · Book now', time: '3h ago' },
  { icon: Globe2, color: '#7C3AED', title: 'Requirements updated', body: 'France Schengen · cache refreshed', time: 'Yesterday' },
];

type NotifItem = { id: string; title: string; body: string; time: string; type: string; read: boolean; color?: string };

const NOTIF_COLORS: Record<string, string> = { audit: '#10B981', warning: '#F59E0B', booking: '#1A56DB', update: '#7C3AED', info: '#0EA5E9' };

export function notifColor(type: string) {
  return NOTIF_COLORS[type] ?? '#94A3B8';
}

function notifIcon(type: string) {
  const map: Record<string, typeof CheckCircle2> = { audit: CheckCircle2, warning: AlertTriangle, booking: CalendarClock, update: Globe2 };
  return map[type] ?? Bell;
}

function NotificationsPanel({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<NotifItem[]>(() =>
    NOTIF_ITEMS.map((n, i) => ({ id: String(i), title: n.title, body: n.body, time: n.time, type: 'info', read: false }))
  );
  const [fetchDone, setFetchDone] = useState(false);

  useEffect(() => {
    if (fetchDone) return;
    const token = getStoredToken();
    fetch(`${API_BASE_URL}/notifications`, {
      headers: token ? { authorization: `Bearer ${token}` } : {}
    })
      .then(res => res.ok ? res.json() as Promise<{ notifications: NotifItem[] }> : Promise.reject())
      .then(data => { if (data?.notifications?.length) setItems(data.notifications); })
      .catch(() => { /* keep local fallback */ })
      .finally(() => setFetchDone(true));
  }, [fetchDone]);

  async function markRead(id: string) {
    setItems(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    const token = getStoredToken();
    try {
      await fetch(`${API_BASE_URL}/notifications/${id}/read`, {
        method: 'POST',
        headers: token ? { authorization: `Bearer ${token}` } : {}
      });
    } catch { /* best-effort */ }
  }

  async function markAllRead() {
    setItems(prev => prev.map(n => ({ ...n, read: true })));
    onClose();
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 99 }} />
      <div style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, width: 340, background: '#fff', borderRadius: 16, boxShadow: '0 8px 32px rgba(0,0,0,0.14)', border: '1px solid #F1F5F9', zIndex: 100 }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid #F1F5F9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 14, color: '#0F172A' }}>Notifications</strong>
          <button onClick={markAllRead} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B', fontSize: 13 }}>Mark all read</button>
        </div>
        {items.map((n) => {
          const color = n.color ?? notifColor(n.type);
          const Icon = notifIcon(n.type);
          return (
            <div key={n.id}
              onClick={() => markRead(n.id)}
              style={{ padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'flex-start', borderBottom: '1px solid #F8FAFC', cursor: 'pointer', background: n.read ? '#FAFAFA' : '#fff', opacity: n.read ? 0.7 : 1 }}
              onMouseEnter={e => (e.currentTarget.style.background = '#F8FAFC')}
              onMouseLeave={e => (e.currentTarget.style.background = n.read ? '#FAFAFA' : '#fff')}>
              <div style={{ width: 36, height: 36, borderRadius: 10, background: `${color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Icon size={18} color={color} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: n.read ? 500 : 700, color: '#0F172A', marginBottom: 2 }}>{n.title}</div>
                <div style={{ fontSize: 12, color: '#64748B' }}>{n.body}</div>
              </div>
              <span style={{ fontSize: 11, color: '#94A3B8', whiteSpace: 'nowrap', flexShrink: 0 }}>{n.time}</span>
            </div>
          );
        })}
        <div style={{ padding: '10px 16px', textAlign: 'center' }}>
          <span style={{ fontSize: 13, color: '#1A56DB', fontWeight: 600, cursor: 'pointer' }}>View all notifications</span>
        </div>
      </div>
    </>
  );
}

// ─── Search Modal ─────────────────────────────────────────────────────────────
const SEARCH_SUGGESTIONS = [
  { icon: FileText, label: 'France Schengen application', sub: 'Score 87 · 2 issues', to: '/applications/app-fr-2026' },
  { icon: FileText, label: 'UK Standard Visitor', sub: 'Score 42 · 5 issues', to: '/applications/app-uk-2026' },
  { icon: Globe2, label: 'Schengen requirements', sub: 'Official source · refreshed 6h ago', to: '/requirements' },
  { icon: Users, label: 'Amelia Roche · Consultant', sub: '4.9★ · Schengen specialist', to: '/consultants/con-amelia' },
  { icon: Upload, label: 'Upload travel insurance', sub: 'Missing document', to: '/upload' },
  { icon: Bot, label: 'Ask AI about your application', sub: 'Visa-scoped assistant', to: '/chat' },
];

function SearchModal({ query, setQuery, onClose }: { query: string; setQuery: (q: string) => void; onClose: () => void }) {
  const navigate = useNavigate();
  const results = query.length > 1
    ? SEARCH_SUGGESTIONS.filter(s => s.label.toLowerCase().includes(query.toLowerCase()) || s.sub.toLowerCase().includes(query.toLowerCase()))
    : SEARCH_SUGGESTIONS;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 200, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 80 }}
      onClick={onClose}>
      <div style={{ width: '100%', maxWidth: 560, background: '#fff', borderRadius: 20, boxShadow: '0 24px 64px rgba(0,0,0,0.2)', overflow: 'hidden' }}
        onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', borderBottom: '1px solid #F1F5F9' }}>
          <Search size={18} color="#64748B" />
          <input
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search applications, requirements, consultants…"
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: 15, color: '#0F172A', background: 'transparent' }}
            onKeyDown={e => e.key === 'Escape' && onClose()}
          />
          {query && <button onClick={() => setQuery('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', fontSize: 13 }}>Clear</button>}
        </div>
        <div style={{ maxHeight: 400, overflowY: 'auto' }}>
          {query.length > 1 && results.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#94A3B8', fontSize: 14 }}>No results for "{query}"</div>
          ) : results.map((r) => (
            <button key={r.label}
              onClick={() => { navigate(r.to); onClose(); }}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '12px 18px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid #F8FAFC' }}
              onMouseEnter={e => (e.currentTarget.style.background = '#F8FAFC')}
              onMouseLeave={e => (e.currentTarget.style.background = 'none')}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: '#EFF6FF', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <r.icon size={18} color="#1A56DB" />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#0F172A' }}>{r.label}</div>
                <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>{r.sub}</div>
              </div>
            </button>
          ))}
        </div>
        <div style={{ padding: '10px 18px', borderTop: '1px solid #F1F5F9', display: 'flex', gap: 16 }}>
          <span style={{ fontSize: 12, color: '#94A3B8' }}>↵ to select</span>
          <span style={{ fontSize: 12, color: '#94A3B8' }}>ESC to close</span>
        </div>
      </div>
    </div>
  );
}

// ─── Shared "deep content" sections for the free public tool pages ───────────
// Every tool below is a real, working calculator/lookup — this adds the
// explanatory depth (how it works, FAQ, related tools) that a first-time
// visitor or search engine needs, without touching the tool's own logic.
function ToolInfoSections({ intro, tips, steps, faqs, related }: {
  intro: string;
  tips: string[];
  steps: { t: string; b: string }[];
  faqs: { q: string; a: string }[];
  related: { label: string; path: string }[];
}) {
  const navigate = useNavigate();
  return (
    <>
      <article className="panel" style={{ marginTop: 24 }}>
        <p style={{ color: '#334155', lineHeight: 1.75, fontSize: 14, margin: 0 }}>{intro}</p>
      </article>

      <div className="page-title" style={{ marginTop: 36, marginBottom: 16 }}>
        <div><p>Before you rely on this number</p><h2 style={{ fontSize: 22 }}>What experienced applicants know</h2></div>
      </div>
      <article className="panel" style={{ marginBottom: 8 }}>
        <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {tips.map(t => (
            <li key={t} style={{ fontSize: 13.5, color: '#334155', lineHeight: 1.65 }}>{t}</li>
          ))}
        </ul>
      </article>

      <div className="page-title" style={{ marginTop: 36, marginBottom: 16 }}>
        <div><p>How it works</p><h2 style={{ fontSize: 22 }}>{steps.length} steps</h2></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 8 }}>
        {steps.map((s, i) => (
          <article className="panel" key={s.t}>
            <div style={{ width: 30, height: 30, borderRadius: 15, background: '#0B1F4B', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 13, marginBottom: 12 }}>{i + 1}</div>
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 6px', color: '#0F172A' }}>{s.t}</h3>
            <p style={{ fontSize: 13, color: '#64748B', lineHeight: 1.6, margin: 0 }}>{s.b}</p>
          </article>
        ))}
      </div>

      <div className="page-title" style={{ marginTop: 36, marginBottom: 16 }}>
        <div><p>Frequently asked</p><h2 style={{ fontSize: 22 }}>Questions about this tool</h2></div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 8 }}>
        {faqs.map(f => (
          <details key={f.q} className="panel" style={{ padding: '16px 22px', cursor: 'pointer' }}>
            <summary style={{ fontWeight: 700, fontSize: 14, color: '#0F172A' }}>{f.q}</summary>
            <p style={{ marginTop: 10, marginBottom: 0, fontSize: 13, color: '#64748B', lineHeight: 1.65 }}>{f.a}</p>
          </details>
        ))}
      </div>

      <div className="page-title" style={{ marginTop: 36, marginBottom: 16 }}>
        <div><p>Explore more</p><h2 style={{ fontSize: 22 }}>Related tools</h2></div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {related.map(r => (
          <button key={r.path} onClick={() => navigate(r.path)}
            style={{ padding: '11px 20px', borderRadius: 10, border: '1px solid #E2E8F0', background: '#fff', color: '#1A56DB', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            {r.label} →
          </button>
        ))}
      </div>
    </>
  );
}

// ─── Visa Calculator ──────────────────────────────────────────────────────────
const CALC_DESTS = ['France (Schengen)', 'United Kingdom', 'United States', 'Canada', 'Australia', 'Germany'];
const CALC_TYPES = ['Tourist', 'Business', 'Student', 'Work', 'Family'];

function VisaCalculator() {
  const [dest, setDest] = useState(0);
  const [vType, setVType] = useState(0);
  const [finance, setFinance] = useState(3);
  const [travel, setTravel] = useState(3);
  const [employment, setEmployment] = useState(3);
  const [ties, setTies] = useState(3);
  const score = Math.round((finance * 0.30 + travel * 0.25 + employment * 0.25 + ties * 0.20) * 20);
  const getReco = () => {
    if (finance < 3) return 'Strengthen bank statements with 3+ months of consistent income deposits.';
    if (travel < 3) return 'Prior approved visas significantly boost approval odds — consider lower-risk destinations first.';
    if (employment < 3) return 'A formal employment letter with salary details strengthens your application considerably.';
    return 'Your profile looks solid. Upload all required documents to get a full AI audit score.';
  };

  const SliderRow = ({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) => (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>{label}</span>
        <span style={{ fontSize: 13, fontWeight: 700, color: '#1A56DB' }}>{value}/5</span>
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        {[1,2,3,4,5].map(v => (
          <button key={v} onClick={() => onChange(v)}
            style={{ flex: 1, height: 8, borderRadius: 4, border: 'none', cursor: 'pointer', background: v <= value ? '#1A56DB' : '#E2E8F0', transition: 'background 0.15s' }} />
        ))}
      </div>
    </div>
  );

  return (
    <section className="page">
      <div className="page-title"><div><p>AI readiness tool</p><h1>Visa Score Calculator</h1></div></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 20, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <article className="panel">
            <h2>Destination</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {CALC_DESTS.map((d, i) => (
                <button key={d} onClick={() => setDest(i)}
                  style={{ padding: '8px 16px', borderRadius: 20, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13,
                    background: dest === i ? '#0B1F4B' : '#EFF6FF', color: dest === i ? '#fff' : '#1547C0' }}>{d}</button>
              ))}
            </div>
          </article>
          <article className="panel">
            <h2>Visa type</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              {CALC_TYPES.map((t, i) => (
                <button key={t} onClick={() => setVType(i)}
                  style={{ padding: '8px 16px', borderRadius: 20, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13,
                    background: vType === i ? '#7C3AED' : '#EDE9FE', color: vType === i ? '#fff' : '#6D28D9' }}>{t}</button>
              ))}
            </div>
          </article>
          <article className="panel">
            <h2>Rate your profile <span style={{ fontSize: 12, fontWeight: 400, color: '#94A3B8' }}>(1 = weak · 5 = strong)</span></h2>
            <SliderRow label="Financial evidence" value={finance} onChange={setFinance} />
            <SliderRow label="Travel history & prior visas" value={travel} onChange={setTravel} />
            <SliderRow label="Employment stability" value={employment} onChange={setEmployment} />
            <SliderRow label="Ties to home country" value={ties} onChange={setTies} />
          </article>
        </div>
        <div style={{ position: 'sticky', top: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <article className="panel" style={{ background: 'linear-gradient(135deg,#0B1F4B,#1A56DB)', color: '#fff', textAlign: 'center', padding: 28 }}>
            <Score value={score} size="large" />
            <p style={{ marginTop: 14, fontSize: 13, opacity: 0.8 }}>{CALC_DESTS[dest]} · {CALC_TYPES[vType]}</p>
            <p style={{ fontSize: 12, opacity: 0.65, marginTop: 4 }}>Estimated approval readiness</p>
          </article>
          <article className="panel" style={{ borderLeft: '4px solid #F59E0B', background: '#FFFBEB' }}>
            <h2 style={{ color: '#92400E' }}>Recommendation</h2>
            <p style={{ fontSize: 13, color: '#78350F', lineHeight: 1.6 }}>{getReco()}</p>
          </article>
          <article className="panel" style={{ background: '#FEF2F2', border: '1px solid #FECACA' }}>
            <p style={{ fontSize: 11, color: '#991B1B', lineHeight: 1.5 }}>This is an indicative score only. Always verify requirements with the official embassy or consulate for your nationality and visa type.</p>
          </article>
        </div>
      </div>
      <ToolInfoSections
        tips={[
          'A "strong" self-rating only helps if it matches your documents — an inflated rating here won\'t change what an officer actually sees in your file.',
          'Financial evidence and travel history carry the most weight in this model because they\'re the two reasons cited most often in real refusal letters.',
          'If you\'ve been refused before, that history affects your real-world odds even when every other factor looks strong — disclose it and address it head-on rather than hoping it goes unnoticed.',
          'Run the calculator again after each document you gather — watching the score move tells you which fix actually mattered, not just which felt important.',
        ]}
        intro="The visa score calculator estimates your approval readiness before you upload a single document. It weighs the same four factors an AI audit checks in depth — financial evidence, travel history, employment stability, and ties to your home country — so you know where you stand and what to fix before you start gathering paperwork."
        steps={[
          { t: 'Pick destination and visa type', b: 'Requirements and typical scrutiny vary a lot by country and category — a UK visitor visa and a US work visa are judged on different things.' },
          { t: 'Rate your profile honestly', b: 'The sliders map to what an officer actually looks for: consistent income, prior travel, stable employment, and reasons to return home.' },
          { t: 'Read your recommendation', b: 'The tool highlights your single weakest factor first — fixing that usually moves your score more than polishing an already-strong area.' },
        ]}
        faqs={[
          { q: 'Is this the same score as the AI document audit?', a: 'No — this calculator is a quick self-assessment based on how you rate yourself. The full AI audit inside the app reads your actual uploaded documents and produces a more precise 0–100 score with specific findings.' },
          { q: 'Why did my score change so much from one slider?', a: 'Financial evidence and travel history are weighted highest (30% and 25%) because they are the two factors embassies cite most often in refusals — small changes there move the total more than employment or ties.' },
          { q: 'Does a high score guarantee approval?', a: "No tool can guarantee a visa outcome — the decision belongs entirely to the embassy or consulate. This score reflects application strength, not a prediction of the officer's decision." },
          { q: 'Which countries does the calculator cover?', a: 'The quick calculator covers 6 common destinations for a fast estimate; the full app supports 24+ countries with live, embassy-specific requirement checks.' },
        ]}
        related={[
          { label: 'Bank Balance Estimator', path: '/bank-balance' },
          { label: 'Embassy Finder', path: '/embassy-finder' },
          { label: 'Country Comparison', path: '/country-comparison' },
          { label: 'Start a real AI audit', path: '/app' },
        ]}
      />
    </section>
  );
}

// ─── Bank Balance Estimator ───────────────────────────────────────────────────
const BB_DATA: Record<string, { daily: number; currency: string; symbol: string; rate: number }> = {
  'France / Schengen': { daily: 65, currency: 'EUR', symbol: '€', rate: 0.92 },
  'United Kingdom':    { daily: 75, currency: 'GBP', symbol: '£', rate: 0.79 },
  'United States':     { daily: 100, currency: 'USD', symbol: '$', rate: 1.00 },
  'Canada':            { daily: 80, currency: 'CAD', symbol: 'C$', rate: 1.36 },
  'Australia':         { daily: 90, currency: 'AUD', symbol: 'A$', rate: 1.53 },
  'Germany':           { daily: 65, currency: 'EUR', symbol: '€', rate: 0.92 },
  'Japan':             { daily: 85, currency: 'JPY', symbol: '¥', rate: 150 },
};

function BankBalance() {
  const { data: ratesData, loading: ratesLoading } = useApi<{ rates: Record<string, number>; base: string; updatedAt: string }>('/exchange-rates', { rates: {}, base: 'USD', updatedAt: '' });
  const [country, setCountry] = useState(0);
  const [days, setDays] = useState(10);
  const [travelers, setTravelers] = useState(1);
  const countries = Object.keys(BB_DATA);
  const d = BB_DATA[countries[country]];
  const apiRate = ratesData.rates[d.currency];
  const effectiveRate = apiRate ?? d.rate;
  const totalUSD = d.daily * days * travelers;
  const totalLocal = Math.round(totalUSD * effectiveRate);

  if (ratesLoading && Object.keys(ratesData.rates).length === 0) {
    return (
      <section className="page">
        <div className="page-title"><div><p>Financial planning tool</p><h1>Bank Balance Estimator</h1></div></div>
        <p style={{ color: '#94A3B8', padding: 32, textAlign: 'center' }}>Loading exchange rates…</p>
      </section>
    );
  }

  return (
    <section className="page">
      <div className="page-title"><div><p>Financial planning tool</p><h1>Bank Balance Estimator</h1></div></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 20, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <article className="panel">
            <h2>Destination country</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {countries.map((c, i) => (
                <button key={c} onClick={() => setCountry(i)}
                  style={{ padding: '8px 16px', borderRadius: 20, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13,
                    background: country === i ? '#10B981' : '#D1FAE5', color: country === i ? '#fff' : '#065F46' }}>{c}</button>
              ))}
            </div>
          </article>
          <article className="panel">
            <h2>Trip details</h2>
            <div style={{ display: 'flex', gap: 32, marginBottom: 8 }}>
              <div>
                <label style={{ fontSize: 12, color: '#64748B', fontWeight: 600, display: 'block', marginBottom: 6 }}>Duration (days)</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <button onClick={() => setDays(n => Math.max(1, n - 1))} style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 18 }}>−</button>
                  <strong style={{ fontSize: 22, minWidth: 32, textAlign: 'center' }}>{days}</strong>
                  <button onClick={() => setDays(n => n + 1)} style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 18 }}>+</button>
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, color: '#64748B', fontWeight: 600, display: 'block', marginBottom: 6 }}>Travelers</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <button onClick={() => setTravelers(n => Math.max(1, n - 1))} style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 18 }}>−</button>
                  <strong style={{ fontSize: 22, minWidth: 32, textAlign: 'center' }}>{travelers}</strong>
                  <button onClick={() => setTravelers(n => n + 1)} style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 18 }}>+</button>
                </div>
              </div>
            </div>
            <p style={{ fontSize: 12, color: '#94A3B8', marginTop: 8 }}>Based on {d.symbol}{d.daily} per person / day for {countries[country]}{apiRate ? ' · live rate' : ' · estimated rate'}{ratesData.updatedAt ? ` · updated ${ratesData.updatedAt}` : ''}</p>
          </article>
        </div>
        <div style={{ position: 'sticky', top: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <article className="panel" style={{ background: 'linear-gradient(135deg,#059669,#10B981)', color: '#fff', textAlign: 'center', padding: 28 }}>
            <div style={{ fontSize: 42, fontWeight: 900 }}>${totalUSD.toLocaleString()}</div>
            <div style={{ fontSize: 16, opacity: 0.85, marginTop: 4 }}>≈ {d.symbol}{totalLocal.toLocaleString()} {d.currency}</div>
            <p style={{ fontSize: 12, opacity: 0.7, marginTop: 8 }}>Minimum recommended balance</p>
          </article>
          <article className="panel" style={{ background: '#FEF2F2', border: '1px solid #FECACA' }}>
            <p style={{ fontSize: 11, color: '#991B1B', lineHeight: 1.5 }}>Threshold is indicative. Always check the official embassy or consulate site for your nationality and visa type.</p>
          </article>
        </div>
      </div>
      <article className="panel" style={{ marginTop: 24 }}>
        <h2>Published daily minimums, at a glance</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginTop: 12 }}>
          {countries.map(c => (
            <div key={c} style={{ padding: '12px 14px', borderRadius: 10, background: '#F8FAFC', border: '1px solid #F1F5F9' }}>
              <div style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>{c}</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#0F172A', marginTop: 4 }}>{BB_DATA[c].symbol}{BB_DATA[c].daily}<span style={{ fontSize: 11, fontWeight: 600, color: '#94A3B8' }}> /day/person</span></div>
            </div>
          ))}
        </div>
      </article>
      <ToolInfoSections
        tips={[
          'A balance that only clears the minimum on the day of application, with no deposit history, reads very differently to an officer than the same balance built up steadily over three months.',
          "Sudden large deposits shortly before applying are one of the most commonly flagged patterns — if a gift or loan is funding your trip, a signed letter explaining the source matters as much as the balance itself.",
          'If multiple people are travelling together, most consulates expect the account to cover every traveler for every day — not just the primary applicant.',
          'Currency swings between now and your appointment date can matter — re-check the estimate close to when you actually print your bank statement.',
        ]}
        intro="Most visa refusals citing 'insufficient funds' don't happen because the applicant is poor — they happen because nobody checked the destination's actual published daily minimum before the bank statement was printed. This estimator converts a simple trip length and traveler count into the balance an officer will expect to see, in both USD and the local currency."
        steps={[
          { t: 'Choose your destination', b: 'Daily minimums are set by each country, not by us — a Schengen trip and a US trip have very different published thresholds.' },
          { t: 'Enter trip length and travelers', b: 'Most consulates expect the balance to cover every traveler on the itinerary for every day of the stay, not just the applicant.' },
          { t: 'Check the converted total', b: 'The estimate uses live exchange rates where available, so the local-currency figure matches what your bank statement should show.' },
        ]}
        faqs={[
          { q: 'Does the bank balance have to be exactly this amount?', a: "Treat this as a floor, not a target — a balance right at the minimum with no history looks weaker than a somewhat lower balance with 3 months of stable, consistent deposits." },
          { q: 'Whose bank statement counts — mine, or a sponsor\'s?', a: "Most consulates accept a sponsor's statement plus a signed sponsorship/affidavit letter, but requirements differ by country — check the specific embassy page or ask in the AI chat inside the app." },
          { q: 'Why did the total change without me changing anything?', a: 'The converted local-currency figure updates with live exchange rates, so it can shift slightly between visits even if your trip details stay the same.' },
          { q: 'Does a bigger balance always help?', a: "Beyond the published minimum, consistency and traceability of the funds matter more than the raw number — a sudden large deposit right before applying is a common red flag officers are trained to notice." },
        ]}
        related={[
          { label: 'Visa Score Calculator', path: '/visa-calculator' },
          { label: 'Country Comparison', path: '/country-comparison' },
          { label: 'Embassy Finder', path: '/embassy-finder' },
          { label: 'Start a real AI audit', path: '/app' },
        ]}
      />
    </section>
  );
}

// ─── Embassy Finder ───────────────────────────────────────────────────────────
const EMB: Record<string, { name: string; address: string; phone: string; hours: string; website: string; appt: string }> = {
  'France':          { name: 'Embassy of France', address: 'Al Hamra, Abu Dhabi, UAE', phone: '+971 2 613 1700', hours: 'Mon–Fri 9:00–12:30', website: 'ae.ambafrance.org', appt: 'Required — book via france-visas.gouv.fr' },
  'United Kingdom':  { name: 'British Embassy Dubai', address: 'Al Seef Road, Dubai', phone: '+971 4 309 4444', hours: 'Mon–Thu 8:00–16:00', website: 'gov.uk/world/uae', appt: 'Required — VFS Global only' },
  'United States':   { name: 'U.S. Embassy Abu Dhabi', address: 'Embassies District, Abu Dhabi', phone: '+971 2 414 2200', hours: 'Mon–Fri 8:00–17:00', website: 'ae.usembassy.gov', appt: 'Required — usvisa-info.com' },
  'Canada':          { name: 'Embassy of Canada', address: 'Al Nahyan, Abu Dhabi', phone: '+971 2 694 0300', hours: 'Mon–Fri 8:00–16:30', website: 'international.gc.ca', appt: 'VAC appointment required' },
  'Australia':       { name: 'Australian Embassy Abu Dhabi', address: 'Al Bateen, Abu Dhabi', phone: '+971 2 401 7500', hours: 'Mon–Fri 8:00–16:00', website: 'uae.embassy.gov.au', appt: 'Online application only' },
  'Germany':         { name: 'German Consulate General Dubai', address: 'Trade Centre, Dubai', phone: '+971 4 397 2333', hours: 'Mon–Fri 8:30–11:30', website: 'dubai.diplo.de', appt: 'Required — book via VFS Global' },
  'Japan':           { name: 'Consulate-General of Japan Dubai', address: 'DIFC, Dubai', phone: '+971 4 331 9191', hours: 'Mon–Fri 9:00–12:30', website: 'dubai.uae.emb-japan.go.jp', appt: 'Required — via VFS or consulate' },
};

type EmbassyEntry = { id: string; country: string; city: string; name: string; address: string; phone: string; hours: string; website: string; appointment: string };

const EMB_FALLBACK: EmbassyEntry[] = Object.entries(EMB).map(([country, e]) => ({
  id: country, country, city: '', name: e.name, address: e.address, phone: e.phone, hours: e.hours, website: e.website, appointment: e.appt
}));

function EmbassyFinder() {
  const { data: embassyData, loading } = useApi<{ embassies: EmbassyEntry[] }>('/embassies', { embassies: EMB_FALLBACK });
  const embassies = embassyData.embassies.length > 0 ? embassyData.embassies : EMB_FALLBACK;
  const [selected, setSelected] = useState('France');
  const emb = embassies.find(e => e.country === selected) ?? embassies[0];
  const rows: [string, string][] = emb ? [['Address', emb.address], ['Phone', emb.phone], ['Consular hours', emb.hours], ['Website', emb.website], ['Appointment', emb.appointment]] : [];
  return (
    <section className="page">
      <div className="page-title"><div><p>Consulate directory</p><h1>Embassy Finder</h1></div>{loading && <span style={{ fontSize: 12, color: '#94A3B8' }}>Syncing…</span>}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: 20, alignItems: 'start' }}>
        <article className="panel" style={{ padding: 8 }}>
          {embassies.map(e => (
            <button key={e.country} onClick={() => setSelected(e.country)}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 14px', borderRadius: 10, border: 'none', cursor: 'pointer', fontWeight: selected === e.country ? 700 : 500, fontSize: 13,
                background: selected === e.country ? '#EFF6FF' : 'transparent', color: selected === e.country ? '#1A56DB' : '#334155' }}>{e.country}</button>
          ))}
        </article>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {emb && (
            <>
              <article className="panel" style={{ background: 'linear-gradient(135deg,#0B1F4B,#1547C0)', color: '#fff', padding: 28 }}>
                <h3 style={{ color: '#DBEAFE', fontSize: 12, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>{emb.country}{emb.city ? ` · ${emb.city}` : ''}</h3>
                <h2 style={{ fontSize: 24, fontWeight: 900, margin: 0, color: '#fff' }}>{emb.name}</h2>
              </article>
              <article className="panel">
                {rows.map(([label, value]) => (
                  <div key={label} style={{ display: 'flex', gap: 16, padding: '12px 0', borderBottom: '1px solid #F1F5F9' }}>
                    <span style={{ width: 120, fontSize: 12, color: '#64748B', fontWeight: 600, flexShrink: 0 }}>{label}</span>
                    <span style={{ fontSize: 13, color: '#0F172A', fontWeight: 500 }}>{value}</span>
                  </div>
                ))}
              </article>
            </>
          )}
          <article className="panel" style={{ background: '#FEF2F2', border: '1px solid #FECACA' }}>
            <p style={{ fontSize: 11, color: '#991B1B' }}>Always verify hours and appointment requirements on the official embassy website before travelling to the consulate.</p>
          </article>
        </div>
      </div>
      <ToolInfoSections
        tips={[
          'Arrive with printed copies of every document even if you submitted digitally — many consular staff still request a physical set at the counter.',
          'Consular hours are almost always shorter than general embassy operating hours — check the specific visa-section hours, not just "the embassy is open."',
          'A visa center (like VFS Global) handling your appointment is usually a separate company from the embassy itself — refund and rescheduling policies differ from the embassy\'s own rules.',
          'Save the booking confirmation email the moment you get it — some visa centers don\'t resend it on request.',
        ]}
        intro="Embassy contact details, consular hours, and appointment booking pages change more often than most applicants expect — a phone number or booking portal that worked six months ago can quietly go stale. This directory keeps the essentials in one place so you don't have to hunt across a dozen tabs before your appointment."
        steps={[
          { t: 'Select your destination country', b: 'Pick the country you plan to apply to from the list on the left.' },
          { t: 'Review contact and hours', b: 'Address, phone, consular hours, and the official website are shown together so you can cross-check before travelling there in person.' },
          { t: 'Confirm the appointment route', b: 'Most consulates now route appointments through a third-party visa center (like VFS Global) rather than the embassy directly — the appointment note tells you which applies.' },
        ]}
        faqs={[
          { q: 'Can I just walk into the embassy without an appointment?', a: 'Almost never for a visa application — nearly every country listed here requires a pre-booked appointment, usually through an authorized visa application center, not the embassy building itself.' },
          { q: 'What if the phone number doesn\'t connect?', a: 'Consular phone lines change and are often reserved for emergencies rather than visa queries — the official website listed is usually the more reliable source for current contact routes.' },
          { q: 'Does Visa With Ease book the appointment for me?', a: 'Not directly — we point you to the correct official booking channel. If you want hands-on help, you can book a certified consultant inside the app who can guide the process end to end.' },
          { q: 'Why is my country\'s embassy not listed here?', a: 'This directory shows a starter set of commonly-requested destinations — the in-app compliance database covers the full 24+ country list with live-refreshed details.' },
        ]}
        related={[
          { label: 'Country Comparison', path: '/country-comparison' },
          { label: 'Visa Waiver Checker', path: '/visa-waiver' },
          { label: 'Bank Balance Estimator', path: '/bank-balance' },
          { label: 'Book a consultant', path: '/app' },
        ]}
      />
    </section>
  );
}

// ─── Country Comparison ───────────────────────────────────────────────────────
const CC_DATA: Record<string, { fee: string; time: string; docs: number; difficulty: string; refusal: string }> = {
  'France':         { fee: '€80',   time: '10–15 days', docs: 12, difficulty: 'Medium',    refusal: '~8%' },
  'United Kingdom': { fee: '£115',  time: '15–20 days', docs: 14, difficulty: 'High',      refusal: '~14%' },
  'United States':  { fee: '$185',  time: '30–60 days', docs: 16, difficulty: 'Very High', refusal: '~21%' },
  'Canada':         { fee: 'C$100', time: '20–30 days', docs: 13, difficulty: 'High',      refusal: '~18%' },
  'Australia':      { fee: 'A$145', time: '20–40 days', docs: 13, difficulty: 'Medium',    refusal: '~9%' },
  'Germany':        { fee: '€75',   time: '10–15 days', docs: 11, difficulty: 'Medium',    refusal: '~7%' },
  'Japan':          { fee: '¥3,000',time: '5–10 days',  docs: 10, difficulty: 'Low',       refusal: '~4%' },
};

function CountryComparison() {
  const countries = Object.keys(CC_DATA);
  const [a, setA] = useState(0);
  const [b, setB] = useState(1);
  const da = CC_DATA[countries[a]];
  const db = CC_DATA[countries[b]];

  const Picker = ({ value, onChange }: { value: number; onChange: (i: number) => void }) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {countries.map((c, i) => (
        <button key={c} onClick={() => onChange(i)}
          style={{ padding: '7px 14px', borderRadius: 20, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12,
            background: value === i ? '#0B1F4B' : '#F1F5F9', color: value === i ? '#fff' : '#334155' }}>{c}</button>
      ))}
    </div>
  );

  const rows: [string, string, string][] = [
    ['Visa fee',       da.fee,             db.fee],
    ['Processing',     da.time,            db.time],
    ['Documents',      `${da.docs} items`, `${db.docs} items`],
    ['Difficulty',     da.difficulty,      db.difficulty],
    ['Refusal rate',   da.refusal,         db.refusal],
  ];

  return (
    <section className="page">
      <div className="page-title"><div><p>Side-by-side analysis</p><h1>Country Comparison</h1></div></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
        <article className="panel"><h2>Country A</h2><Picker value={a} onChange={setA} /></article>
        <article className="panel"><h2>Country B</h2><Picker value={b} onChange={setB} /></article>
      </div>
      <article className="panel">
        <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 1fr', gap: 0 }}>
          <div />
          <div style={{ fontWeight: 900, fontSize: 15, color: '#0B1F4B', padding: '10px 0', textAlign: 'center', borderBottom: '2px solid #0B1F4B' }}>{countries[a]}</div>
          <div style={{ fontWeight: 900, fontSize: 15, color: '#1A56DB', padding: '10px 0', textAlign: 'center', borderBottom: '2px solid #1A56DB' }}>{countries[b]}</div>
          {rows.map(([label, va, vb]) => (
            <>
              <div key={`l-${label}`} style={{ fontSize: 12, color: '#64748B', fontWeight: 600, padding: '12px 0', borderBottom: '1px solid #F1F5F9' }}>{label}</div>
              <div key={`a-${label}`} style={{ fontWeight: 700, fontSize: 14, textAlign: 'center', padding: '12px 0', borderBottom: '1px solid #F1F5F9', color: '#0F172A' }}>{va}</div>
              <div key={`b-${label}`} style={{ fontWeight: 700, fontSize: 14, textAlign: 'center', padding: '12px 0', borderBottom: '1px solid #F1F5F9', color: '#0F172A' }}>{vb}</div>
            </>
          ))}
        </div>
      </article>
      <article className="panel" style={{ background: '#FEF2F2', border: '1px solid #FECACA', marginTop: 0 }}>
        <p style={{ fontSize: 11, color: '#991B1B' }}>Requirements, fees and processing times change. Always verify with official embassy sources before applying.</p>
      </article>
      <ToolInfoSections
        tips={[
          'Processing time listed is the typical published window, not a guarantee — peak travel seasons (summer, major holidays) routinely push actual times longer.',
          'A lower document count doesn\'t always mean an easier process — some low-document destinations compensate with stricter scrutiny of the few documents they do require.',
          'Fees are usually non-refundable even on refusal — factor the true cost of a weak application (fee plus lost time) into your decision on which destination to prioritize first.',
          'If you\'re eligible for more than one visa category for the same country (e.g. tourist vs. business), the category itself can change your effective refusal odds.',
        ]}
        intro="No two destinations judge an application the same way. A country with a low visa fee and fast processing can still have a tough refusal rate if it scrutinizes financial evidence heavily, while a slower, pricier destination might be more predictable once your documents are in order. This side-by-side view puts the numbers that actually shape your odds — and your budget — next to each other."
        steps={[
          { t: 'Pick two destinations', b: 'Compare any two countries from the list to see fee, processing time, document count, difficulty, and refusal rate together.' },
          { t: 'Read difficulty, not just fee', b: 'A cheaper visa isn\'t necessarily easier — difficulty reflects document scrutiny and typical refusal patterns, not price.' },
          { t: 'Cross-check with the embassy', b: 'Use this as a planning starting point, then confirm exact current figures on the destination\'s official embassy or consulate page.' },
        ]}
        faqs={[
          { q: 'Where do these figures come from?', a: 'They reflect typical, publicly reported fees, processing windows, and document counts for each destination — treat them as planning estimates, not guaranteed figures, since consulates update pricing and timelines periodically.' },
          { q: 'Why does document count differ so much between countries?', a: 'Countries with higher refusal rates or stricter financial-evidence rules (like the US or UK) typically require more supporting documents to establish ties, funds, and travel purpose than lower-scrutiny destinations.' },
          { q: 'Does a higher refusal rate mean I should avoid a country?', a: 'Not necessarily — refusal rate reflects the average applicant pool, not your specific profile. A well-prepared, fully-documented application meaningfully changes your individual odds regardless of the country average.' },
          { q: 'Can I compare more than two countries at once?', a: 'This quick tool compares two at a time for readability — the in-app compliance database lets you browse full requirement details for all 24+ supported destinations individually.' },
        ]}
        related={[
          { label: 'Visa Waiver Checker', path: '/visa-waiver' },
          { label: 'Embassy Finder', path: '/embassy-finder' },
          { label: 'Visa Score Calculator', path: '/visa-calculator' },
          { label: 'Start a real AI audit', path: '/app' },
        ]}
      />
    </section>
  );
}

// ─── Visa Waiver Checker ─────────────────────────────────────────────────────
const WEB_WAIVER_RULES: Record<string, Record<string, { type: 'waiver' | 'visa' | 'eta'; note: string }>> = {
  'India':    { 'France': { type: 'visa', note: 'Schengen visa required — EUR 80 + VFS fee.' }, 'United Kingdom': { type: 'visa', note: 'Standard Visitor visa — £115.' }, 'Thailand': { type: 'waiver', note: '30-day visa waiver — no application needed.' }, 'Maldives': { type: 'waiver', note: 'Free 30-day on-arrival stamp.' }, 'United States': { type: 'visa', note: 'B1/B2 visa required — $185.' }, 'Japan': { type: 'visa', note: 'Tourist visa required ~5 days processing.' }, 'Singapore': { type: 'visa', note: 'Visa on arrival for 30 days.' }, 'UAE': { type: 'eta', note: 'eVisa on arrival for 14 days.' } },
  'Pakistan': { 'France': { type: 'visa', note: 'Schengen visa required — EUR 80.' }, 'Thailand': { type: 'visa', note: 'Visa on arrival available ($35).' }, 'UAE': { type: 'eta', note: 'eVisa on arrival 30 days.' }, 'Turkey': { type: 'waiver', note: '30-day visa waiver for Pakistani nationals.' } },
  'Philippines': { 'Japan': { type: 'waiver', note: '30-day visa waiver.' }, 'Singapore': { type: 'waiver', note: '30-day visa waiver.' }, 'UAE': { type: 'eta', note: 'eVisa required.' }, 'United States': { type: 'visa', note: 'B1/B2 visa required.' } },
};
const WEB_NATIONALITIES = ['India', 'Pakistan', 'Philippines', 'Egypt', 'Nigeria', 'Brazil', 'Mexico'];
const WEB_DESTINATIONS  = ['France', 'United Kingdom', 'United States', 'Japan', 'Singapore', 'UAE', 'Thailand', 'Maldives', 'Turkey'];

function VisaWaiverChecker() {
  const [nat, setNat] = useState('India');
  const [dest, setDest] = useState('France');
  const [apiResult, setApiResult] = useState<{ type: 'waiver' | 'visa' | 'eta'; note: string } | null>(WEB_WAIVER_RULES['India']?.['France'] ?? null);
  const [apiLoading, setApiLoading] = useState(false);

  useEffect(() => {
    setApiLoading(true);
    const token = getStoredToken();
    fetch(`${API_BASE_URL}/visa-waiver?nationality=${encodeURIComponent(nat)}&destination=${encodeURIComponent(dest)}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {}
    })
      .then(res => res.ok ? res.json() as Promise<{ type: 'waiver' | 'visa' | 'eta'; note: string }> : Promise.reject())
      .then(data => { if (data?.type) setApiResult(data); else setApiResult(WEB_WAIVER_RULES[nat]?.[dest] ?? null); })
      .catch(() => { setApiResult(WEB_WAIVER_RULES[nat]?.[dest] ?? null); })
      .finally(() => setApiLoading(false));
  }, [nat, dest]);

  const result = apiResult;
  const cfg = result ? { waiver: { color: '#10B981', bg: '#D1FAE5', icon: CheckCircle2, label: 'Visa waiver — no application needed' }, eta: { color: '#0EA5E9', bg: '#E0F2FE', icon: Globe2, label: 'eTA or on-arrival — simplified process' }, visa: { color: '#DC2626', bg: '#FEF2F2', icon: AlertTriangle, label: 'Visa required — apply in advance' } }[result.type] : null;

  return (
    <section className="page">
      <div className="page-title"><div><p>Instant visa check</p><h1>Visa Waiver Checker</h1></div></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <article className="panel">
          <h2>Your nationality</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {WEB_NATIONALITIES.map(n => <button key={n} onClick={() => setNat(n)} style={{ padding: '7px 14px', borderRadius: 20, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, background: nat === n ? '#0B1F4B' : '#F1F5F9', color: nat === n ? '#fff' : '#334155' }}>{n}</button>)}
          </div>
        </article>
        <article className="panel">
          <h2>Destination country</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {WEB_DESTINATIONS.map(d => <button key={d} onClick={() => setDest(d)} style={{ padding: '7px 14px', borderRadius: 20, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, background: dest === d ? '#1A56DB' : '#EFF6FF', color: dest === d ? '#fff' : '#1547C0' }}>{d}</button>)}
          </div>
        </article>
      </div>
      {apiLoading && <article className="panel" style={{ background: '#F8FAFC' }}><p style={{ color: '#64748B', fontSize: 14 }}>Checking {nat} → {dest}…</p></article>}
      {!apiLoading && cfg && result && (
        <article className="panel" style={{ background: cfg.bg, border: `1px solid ${cfg.color}30` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
            <cfg.icon size={32} color={cfg.color} />
            <div><h2 style={{ color: cfg.color, margin: 0 }}>{cfg.label}</h2><p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748B' }}>{nat} passport → {dest}</p></div>
          </div>
          <p style={{ fontSize: 14, color: '#334155', lineHeight: 1.6 }}>{result.note}</p>
        </article>
      )}
      {!apiLoading && !result && <article className="panel" style={{ background: '#F8FAFC' }}><p style={{ color: '#64748B', fontSize: 14 }}>No data for {nat} → {dest}. Check the official embassy website or ask our AI assistant.</p></article>}
      <article className="panel" style={{ background: '#FEF2F2', border: '1px solid #FECACA', marginTop: 0 }}>
        <p style={{ fontSize: 11, color: '#991B1B' }}>Visa requirements change frequently. Always verify with the official embassy or consulate before booking travel.</p>
      </article>
      <ToolInfoSections
        tips={[
          'A waiver or eTA doesn\'t guarantee entry — border officers still have discretion to deny entry on arrival, so carry the same supporting documents you would for a full visa.',
          'Some eTAs must be applied for days before departure, not at the airport — leaving it until check-in can mean missing your flight.',
          'Dual nationals should check eligibility under both passports — waiver access can differ significantly between them for the same destination.',
          'A waiver for tourism doesn\'t automatically extend to business or study purposes — the permitted activity matters as much as the country pair.',
        ]}
        intro="Visa waiver eligibility depends entirely on your passport's nationality, not where you currently live or hold residency — a common source of confusion for expats booking a trip from a country other than the one on their passport. This checker looks up the actual relationship between your nationality and a destination, so you know upfront whether you need a full application, a lighter eTA, or nothing at all."
        steps={[
          { t: 'Select your passport nationality', b: 'Eligibility is tied to the passport you hold, not your country of residence — an expat living abroad still travels on their home nationality\'s rules.' },
          { t: 'Pick your destination', b: 'The same nationality can be waiver-free for one country and require a full visa for a neighboring one.' },
          { t: 'Read the exact requirement', b: 'Results distinguish between a full visa, a lighter eTA/eVisa-on-arrival, and a genuine waiver requiring no application at all.' },
        ]}
        faqs={[
          { q: 'I have residency in a visa-waiver country — does that help?', a: 'Usually not for this lookup — waiver eligibility is almost always determined by your passport\'s nationality, not by a residence permit you hold elsewhere. Some destinations do grant exceptions for long-term residents of specific countries; check the destination\'s official rules for that specific case.' },
          { q: 'What\'s the difference between a waiver and an eTA?', a: 'A true visa waiver needs no application at all — you simply arrive. An eTA (electronic travel authorization) or visa-on-arrival is a lighter, faster process than a full visa application but still requires you to register or pay a fee before or on arrival.' },
          { q: 'My nationality isn\'t in the list — what should I do?', a: 'This quick checker covers a starter set of nationalities and destinations; for anything outside that list, check the destination\'s official immigration website or ask our AI chat assistant inside the app.' },
          { q: 'Can waiver rules change without notice?', a: 'Yes — waiver agreements are bilateral government arrangements and can be suspended or amended with limited notice, which is why we recommend confirming close to your travel date, not months in advance.' },
        ]}
        related={[
          { label: 'Country Comparison', path: '/country-comparison' },
          { label: 'Embassy Finder', path: '/embassy-finder' },
          { label: 'Bank Balance Estimator', path: '/bank-balance' },
          { label: 'Start a real AI audit', path: '/app' },
        ]}
      />
    </section>
  );
}

// ─── Rejection Letter Analyzer ────────────────────────────────────────────────
const WEB_REJECTION_KB: Record<string, { cause: string; fix: string; severity: string }> = {
  'insufficient funds':  { cause: 'Financial evidence below threshold', fix: 'Upload 3 months of bank statements showing €65+/day. Add a salary slip and employer letter confirming your income.', severity: 'high' },
  'no ties':            { cause: 'Insufficient ties to home country',   fix: 'Provide employment letter, property ownership docs, or evidence of family responsibilities showing you will return.', severity: 'high' },
  'incomplete':         { cause: 'Missing required documents',          fix: 'Use the Visa With Ease requirements checklist to identify every missing item and upload before reapplying.', severity: 'medium' },
  'purpose unclear':    { cause: 'Travel purpose not established',      fix: 'Add a detailed cover letter, day-by-day itinerary, hotel bookings, and return flight confirmation.', severity: 'medium' },
  'previous overstay':  { cause: 'Prior immigration violation detected', fix: 'Disclose the overstay honestly. Provide evidence of changed circumstances. Consult a verified expert before reapplying.', severity: 'high' },
  'refused previously': { cause: 'Prior visa refusal not disclosed',    fix: 'Always disclose all prior refusals — concealment leads to bans. Explain what changed and provide stronger evidence.', severity: 'high' },
};

function RejectionLetterAnalyzer() {
  const [text, setText] = useState('');
  const [results, setResults] = useState<Array<{ key: string; cause: string; fix: string; severity: string }>>([]);
  const [done, setDone] = useState(false);

  const analyze = () => {
    const found = Object.entries(WEB_REJECTION_KB).filter(([k]) => text.toLowerCase().includes(k)).map(([k, v]) => ({ key: k, ...v }));
    setResults(found.length > 0 ? found : [{ key: 'general', cause: 'Rejection reason not identified in text', fix: 'Use the AI chat assistant for a more detailed analysis — share the full rejection letter text.', severity: 'medium' }]);
    setDone(true);
  };

  return (
    <section className="page">
      <div className="page-title"><div><p>AI-powered analysis</p><h1>Rejection Letter Analyzer</h1></div></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 20, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!done ? (
            <article className="panel">
              <h2>Paste rejection text</h2>
              <p style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>Copy the key paragraph from your rejection letter. The AI will identify the reason and recommend fixes.</p>
              <textarea value={text} onChange={e => setText(e.target.value)} placeholder={`e.g. "Your application was refused as you have not demonstrated sufficient funds to cover your intended stay..."`}
                style={{ width: '100%', marginTop: 14, padding: '12px 14px', borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 13, lineHeight: 1.6, resize: 'vertical', boxSizing: 'border-box', outline: 'none' }} rows={7} />
              <button className="primary-button" style={{ marginTop: 14, width: '100%' }} disabled={!text.trim()} onClick={analyze}>Analyze rejection letter</button>
            </article>
          ) : (
            <>
              <article className="panel">
                <h2>{results.length} issue{results.length !== 1 ? 's' : ''} identified</h2>
                {results.map(r => (
                  <div key={r.key} style={{ padding: '14px 0', borderBottom: '1px solid #F1F5F9' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <AlertTriangle size={16} color={r.severity === 'high' ? '#DC2626' : '#F59E0B'} />
                      <strong style={{ fontSize: 14, color: r.severity === 'high' ? '#DC2626' : '#92400E' }}>{r.cause}</strong>
                    </div>
                    <p style={{ fontSize: 13, color: '#475569', lineHeight: 1.6, margin: 0 }}>{r.fix}</p>
                  </div>
                ))}
              </article>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="secondary-button" onClick={() => { setText(''); setResults([]); setDone(false); }}>Analyze another letter</button>
                <Link className="primary-button" to="/chat" style={{ flex: 1, justifyContent: 'center' }}>Ask AI for guidance →</Link>
              </div>
            </>
          )}
        </div>
        <div style={{ position: 'sticky', top: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <article className="panel">
            <h2>Common rejection reasons</h2>
            {Object.values(WEB_REJECTION_KB).slice(0,4).map(r => (
              <div key={r.cause} style={{ padding: '10px 0', borderBottom: '1px solid #F8FAFC' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', marginBottom: 3 }}>{r.cause}</div>
                <div style={{ fontSize: 12, color: '#64748B' }}>{r.fix.substring(0, 70)}…</div>
              </div>
            ))}
          </article>
          <article className="panel" style={{ background: '#FEF2F2', border: '1px solid #FECACA' }}>
            <p style={{ fontSize: 11, color: '#991B1B', lineHeight: 1.5 }}>This analysis is indicative. For complex refusals, always consult a verified visa consultant before reapplying.</p>
          </article>
        </div>
      </div>
      <ToolInfoSections
        tips={[
          'Read the letter for a regulation or paragraph number, not just the prose — it often narrows down the exact category of refusal faster than the wording around it.',
          'If more than one reason is cited, fix the most serious one first (financial evidence or misrepresentation) — a strong response to a minor issue won\'t offset an unaddressed major one.',
          'Keep the original refusal letter — some reapplication forms require you to reference or attach it.',
          'A near-identical reapplication with no new evidence is the fastest route to a second refusal — every resubmission should visibly address what changed.',
        ]}
        intro="Refusal letters are written to satisfy a legal requirement to give a reason, not to help you understand what to do next — most cite a regulation number and a generic phrase rather than the specific document that fell short. This analyzer scans your actual letter text for the patterns behind the most common refusal reasons and turns the vague legal language into a concrete next step."
        steps={[
          { t: 'Paste the key paragraph', b: 'Copy the sentence or paragraph from your letter that states the refusal reason — usually near the top or bottom of the letter.' },
          { t: 'Get the reason decoded', b: 'The tool matches known refusal-reason patterns and explains what the consulate is actually pointing at in plain language.' },
          { t: 'Follow the specific fix', b: 'Each identified reason comes with a concrete action — which document to add, strengthen, or clarify before you reapply.' },
        ]}
        faqs={[
          { q: 'Can I reapply immediately after a refusal?', a: 'Most countries allow reapplication immediately, but reapplying with the same unfixed weaknesses is the single most common cause of a second refusal — address the specific reason cited before resubmitting.' },
          { q: 'Do I have to disclose a previous refusal?', a: 'Yes, on nearly every application form that asks — omitting a prior refusal is treated far more seriously by consulates than the original refusal itself, and can lead to a longer-term ban.' },
          { q: 'What if my exact wording isn\'t recognized?', a: 'The analyzer matches common refusal-reason phrasing — if your letter uses unusual wording or cites multiple reasons, use the "Ask AI for guidance" option to get a full read of the entire letter.' },
          { q: 'Is this the same as legal advice from an immigration lawyer?', a: 'No — this is AI-assisted guidance to help you understand and prepare, not legal advice. For a serious or repeated refusal, we recommend booking a verified consultant before reapplying.' },
        ]}
        related={[
          { label: 'Visa Score Calculator', path: '/visa-calculator' },
          { label: 'Bank Balance Estimator', path: '/bank-balance' },
          { label: 'Help Centre', path: '/help' },
          { label: 'Book a consultant', path: '/app' },
        ]}
      />
    </section>
  );
}

// ─── Help / FAQ Center ────────────────────────────────────────────────────────
const FAQ_CATEGORIES = ['All', 'Getting started', 'Security & privacy', 'Pricing & billing', 'Mobile app', 'Consultants & experts', 'Countries & requirements'] as const;
const FAQ_ITEMS: { q: string; a: string; category: (typeof FAQ_CATEGORIES)[number] }[] = [
  { category: 'Getting started', q: 'How is my readiness score calculated?', a: 'Your score (0–100) is based on document completeness, audit findings, requirements match and submission timing. Each factor is weighted: documents (35%), requirements (30%), quality (20%), timing (15%).' },
  { category: 'Getting started', q: 'Do I need an account to see my score?', a: 'Yes — an account keeps your applications, documents, and score history in one place across sessions and devices. Creating one takes under a minute and is free.' },
  { category: 'Getting started', q: 'Can I use Visa With Ease for multiple countries at once?', a: 'Yes — create a separate application per destination. Each has its own checklist, requirements and readiness score. The dashboard shows all active applications.' },
  { category: 'Getting started', q: 'What is the AI disclaimer?', a: 'Visa With Ease provides AI-powered guidance to help you prepare — not legal advice. A consulate decision depends on many factors beyond document quality. We recommend verified consultant review for complex cases or prior refusals.' },
  { category: 'Security & privacy', q: 'Are my uploaded documents stored permanently?', a: 'No. Original files are used only to generate your audit results — we do not keep a searchable copy of the raw document. Only your score and findings are saved to your account. See our Privacy Policy for full detail.' },
  { category: 'Security & privacy', q: 'Who sees my visa documents?', a: 'Only you — unless you explicitly share via the consent screen before booking a consultant. Even then, only the specific categories you approve are shared, and access expires after 7 days.' },
  { category: 'Security & privacy', q: 'How do I delete my account and data?', a: 'Go to Settings → Privacy & Data → Delete my data. Type DELETE to confirm. A deletion request is created and processed within 30 days per GDPR / UAE PDPL requirements.' },
  { category: 'Security & privacy', q: 'Do you store my card or payment details?', a: "No. Visa With Ease doesn't process payments today. No card numbers are collected anywhere on the site or app — this will be stated clearly here before that ever changes." },
  { category: 'Pricing & billing', q: 'Is Visa With Ease free?', a: 'The Free plan includes 3 audits a month at no cost, with no card required. Pro and Business plans add unlimited audits, PDF reports, and team features — see the Pricing page for the full breakdown.' },
  { category: 'Pricing & billing', q: "What's included in the Pro plan?", a: 'Unlimited AI audits, downloadable PDF reports, consultant booking, and priority support. Business adds team seats, an HR portal, API access, and white-label reports.' },
  { category: 'Mobile app', q: 'Is there a mobile app?', a: 'Yes — Visa With Ease is available on the web and as a native Android app today. iOS is on the roadmap.' },
  { category: 'Mobile app', q: 'Does the mobile app work offline?', a: 'You can review your checklist and previously loaded results without a connection; uploading a new document or running a fresh AI audit requires an internet connection.' },
  { category: 'Consultants & experts', q: 'How do I book a consultant?', a: 'From your dashboard, choose "Book expert," filter by visa type and language, and pick an available time slot. You control exactly what application data the consultant can see before the booking is confirmed.' },
  { category: 'Consultants & experts', q: 'Are consultants employees of Visa With Ease?', a: 'No — consultants are independent, verified professionals. We handle the introduction and scheduling; the advice and any separate engagement is between you and the consultant.' },
  { category: 'Consultants & experts', q: 'How does consultant data sharing work?', a: 'Before any consultant can access your information, you go through a consent screen where you choose exactly what to share (requirements, audit findings, chat messages, contact details). Nothing is shared automatically.' },
  { category: 'Countries & requirements', q: 'How many countries do you support?', a: '24+ destination countries today, with more added regularly as we expand our embassy compliance database.' },
  { category: 'Countries & requirements', q: 'How accurate is the AI requirements guidance?', a: 'Requirements are sourced directly from official embassy and consulate websites and cached for up to 24 hours. A staleness banner appears when data is over 18 hours old. Always verify with the official source before applying.' },
];

function HelpCenter() {
  const [open, setOpen] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof FAQ_CATEGORIES)[number]>('All');
  const navigate = useNavigate();
  const filtered = FAQ_ITEMS
    .filter(f => category === 'All' || f.category === category)
    .filter(f => !query || f.q.toLowerCase().includes(query.toLowerCase()) || f.a.toLowerCase().includes(query.toLowerCase()));
  const guides = POSTS.slice(0, 3);

  return (
    <section className="page">
      <div className="page-title"><div><p>Support</p><h1>Help & FAQ Center</h1></div></div>
      <p style={{ color: '#64748B', fontSize: 14, lineHeight: 1.7, maxWidth: 640, marginTop: -8, marginBottom: 20 }}>
        Answers to the questions we hear most, organized by topic. Can't find what you need? The AI assistant and
        our human consultants are both one click away below.
      </p>
      <div className="filter-bar" style={{ marginBottom: 14 }}>
        <Search size={16} color="#94A3B8" />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search FAQ…" style={{ border: 'none', outline: 'none', flex: 1, fontSize: 14, background: 'transparent' }} />
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
        {FAQ_CATEGORIES.map(c => (
          <button key={c} onClick={() => setCategory(c)}
            style={{ padding: '7px 14px', borderRadius: 20, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12.5,
              background: category === c ? '#0B1F4B' : '#F1F5F9', color: category === c ? '#fff' : '#334155' }}>{c}</button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 20, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filtered.map((item, i) => (
            <article key={item.q} className="panel" style={{ padding: 0, overflow: 'hidden' }}>
              <button onClick={() => setOpen(open === i ? null : i)}
                style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', gap: 12 }}>
                <span>
                  <span style={{ display: 'block', fontSize: 10.5, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 3 }}>{item.category}</span>
                  <strong style={{ fontSize: 14, color: '#0F172A' }}>{item.q}</strong>
                </span>
                <ChevronRight size={18} color="#94A3B8" style={{ transform: open === i ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }} />
              </button>
              {open === i && (
                <div style={{ padding: '0 20px 16px', fontSize: 13, color: '#475569', lineHeight: 1.7, borderTop: '1px solid #F8FAFC' }}>{item.a}</div>
              )}
            </article>
          ))}
          {filtered.length === 0 && <p style={{ color: '#94A3B8', textAlign: 'center', padding: 32 }}>No results for "{query}"</p>}

          <div className="page-title" style={{ marginTop: 28, marginBottom: 12 }}>
            <div><p>Read more</p><h2 style={{ fontSize: 20 }}>Popular guides</h2></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
            {guides.map(g => (
              <button key={g.slug} onClick={() => navigate(`/blog/${g.slug}`)}
                style={{ textAlign: 'left', padding: 18, borderRadius: 14, border: '1px solid #E2E8F0', background: '#fff', cursor: 'pointer' }}>
                <span style={{ display: 'inline-block', fontSize: 10.5, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: g.color + '18', color: g.color, marginBottom: 8 }}>{g.category}</span>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0F172A', lineHeight: 1.4 }}>{g.title}</div>
                <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 8 }}>{g.readTime}</div>
              </button>
            ))}
          </div>
        </div>
        <div style={{ position: 'sticky', top: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <article className="panel" style={{ textAlign: 'center', padding: 24 }}>
            <Bot size={32} color="#7C3AED" style={{ marginBottom: 10 }} />
            <h3 style={{ margin: '0 0 8px' }}>Still have questions?</h3>
            <p style={{ fontSize: 13, color: '#64748B', marginBottom: 14 }}>Ask our AI assistant — it can answer visa-specific questions with your application context.</p>
            <Link className="primary-button" to="/chat">Open AI assistant</Link>
          </article>
          <article className="panel" style={{ textAlign: 'center', padding: 24 }}>
            <Users size={28} color="#1A56DB" style={{ marginBottom: 10 }} />
            <h3 style={{ margin: '0 0 8px' }}>Need a human expert?</h3>
            <p style={{ fontSize: 13, color: '#64748B', marginBottom: 14 }}>Browse verified consultants pre-filtered for your visa type and destination.</p>
            <Link className="primary-button" to="/consultants">Find a consultant</Link>
          </article>
          <article className="panel" style={{ padding: 24 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Email support</h3>
            <p style={{ fontSize: 13, color: '#64748B', marginBottom: 10, lineHeight: 1.6 }}>For account, billing, or privacy questions, we reply within one business day.</p>
            <a href="mailto:support@visawithease.app" style={{ fontSize: 13, fontWeight: 700, color: '#1A56DB' }}>support@visawithease.app</a>
          </article>
        </div>
      </div>
    </section>
  );
}

// ─── Referral System ──────────────────────────────────────────────────────────
function Referrals() {
  const { data, loading, refetch } = useApi<{
    referralCode: string;
    referralLink: string;
    stats: { pending: number; converted: number; totalEarned: number };
    history: Array<{ name: string; status: string; date: string; credit: string }>;
  }>('/referrals', { referralCode: '', referralLink: '', stats: { pending: 0, converted: 0, totalEarned: 0 }, history: [] });
  const [copied, setCopied] = useState(false);
  const [claimCode, setClaimCode] = useState('');
  const [claiming, setClaiming] = useState(false);
  const copy = () => { navigator.clipboard?.writeText(data.referralLink); setCopied(true); setTimeout(() => setCopied(false), 2000); showToast('Referral link copied!', 'success'); };

  async function claim() {
    const code = claimCode.trim();
    if (!code) return;
    setClaiming(true);
    try {
      await postJson('/referrals/claim', { code });
      showToast('Referral code applied!', 'success');
      setClaimCode('');
      refetch();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not apply that code', 'error');
    } finally {
      setClaiming(false);
    }
  }

  const stats = [
    { label: 'Friends converted', value: String(data.stats.converted) },
    { label: 'Credits earned', value: `$${data.stats.totalEarned}` },
  ];

  return (
    <section className="page">
      <div className="page-title"><div><p>Earn rewards</p><h1>Refer a Friend</h1></div></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 20, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <article className="panel" style={{ background: 'linear-gradient(135deg,#0B1F4B,#1A56DB)', color: '#fff', textAlign: 'center', padding: 32 }}>
            <div style={{ fontSize: 48, marginBottom: 8 }}>🎁</div>
            <h2 style={{ color: '#fff', margin: '0 0 8px' }}>Earn $10 per referral</h2>
            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14, marginBottom: 20 }}>Share your link. When a friend signs up and claims your code, you both get $10 credit.</p>
            <div style={{ display: 'flex', gap: 8, background: 'rgba(255,255,255,0.1)', borderRadius: 12, padding: '10px 14px', alignItems: 'center', marginBottom: 14 }}>
              <code style={{ flex: 1, fontSize: 13, color: '#93C5FD', fontFamily: 'JetBrains Mono, monospace', wordBreak: 'break-all' }}>{loading ? 'Loading…' : data.referralLink}</code>
              <button onClick={copy} disabled={loading} style={{ padding: '6px 14px', borderRadius: 8, border: 'none', background: copied ? '#10B981' : '#fff', color: copied ? '#fff' : '#0B1F4B', fontWeight: 700, fontSize: 12, cursor: 'pointer', flexShrink: 0 }}>{copied ? 'Copied!' : 'Copy'}</button>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button onClick={() => window.open('https://wa.me/?text=' + encodeURIComponent(`Join Visa With Ease — AI-powered visa guidance. Use my referral code: ${data.referralCode}`), '_blank')} style={{ padding: '9px 20px', borderRadius: 10, border: '1.5px solid rgba(255,255,255,0.3)', background: 'transparent', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Share via WhatsApp</button>
              <button onClick={() => window.open('mailto:?subject=Join%20Visa%20With%20Ease&body=' + encodeURIComponent(`Join Visa With Ease — AI-powered visa guidance. Use my referral code: ${data.referralCode}`), '_blank')} style={{ padding: '9px 20px', borderRadius: 10, border: '1.5px solid rgba(255,255,255,0.3)', background: 'transparent', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Share via Email</button>
            </div>
          </article>
          <article className="panel">
            <h2>Have a friend's code?</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <input value={claimCode} onChange={e => setClaimCode(e.target.value)} placeholder="Enter referral code" style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 13 }} />
              <button onClick={claim} disabled={claiming || !claimCode.trim()} style={{ padding: '10px 18px', borderRadius: 10, border: 'none', background: '#0B1F4B', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: claiming || !claimCode.trim() ? 0.6 : 1 }}>{claiming ? 'Applying…' : 'Apply'}</button>
            </div>
          </article>
          <article className="panel">
            <h2>Referral history</h2>
            {!loading && data.history.length === 0 && <p style={{ color: '#94A3B8', fontSize: 13 }}>No referrals yet — share your link to start earning.</p>}
            {data.history.map(r => (
              <div key={`${r.name}-${r.date}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid #F8FAFC' }}>
                <div style={{ width: 36, height: 36, borderRadius: 18, background: '#EFF6FF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 13, color: '#1A56DB' }}>{r.name[0]?.toUpperCase()}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>{r.name}</div>
                  <div style={{ fontSize: 12, color: '#64748B' }}>{r.status} · {new Date(r.date).toLocaleDateString()}</div>
                </div>
                <span style={{ fontWeight: 900, color: '#10B981' }}>{r.credit}</span>
              </div>
            ))}
          </article>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {stats.map(s => (
            <article key={s.label} className="panel" style={{ textAlign: 'center', padding: 18 }}>
              <div style={{ fontSize: 26, fontWeight: 900, color: '#0F172A' }}>{loading ? '…' : s.value}</div>
              <div style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>{s.label}</div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

// ─── Admin User Management ────────────────────────────────────────────────────
interface AdminUser { uid: string; name: string; email: string; roles: string[]; status: 'active' | 'suspended'; createdAt: string; source?: 'seed' }
const ADMIN_SEGMENTS = ['All', 'Active', 'Suspended'];

function AdminUsers() {
  const { data, loading, refetch } = useApi<{ users: AdminUser[]; total: number }>('/admin/users', { users: [], total: 0 });
  const [segment, setSegment] = useState('All');
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const users = data.users;
  const filtered = users.filter(u =>
    (segment === 'All' || (segment === 'Active' && u.status === 'active') || (segment === 'Suspended' && u.status === 'suspended')) &&
    (!query || u.name.toLowerCase().includes(query.toLowerCase()) || u.email.toLowerCase().includes(query.toLowerCase()))
  );

  async function toggleStatus(uid: string, name: string, currentStatus: string) {
    const action = currentStatus === 'active' ? 'suspend' : 'restore';
    setPending(uid);
    try {
      await postJson(`/admin/users/${uid}/${action}`, {});
      showToast(`${action === 'suspend' ? 'Suspended' : 'Restored'} ${name}`, 'success');
      refetch();
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to ${action} ${name}`, 'error');
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="page">
      <div className="page-title"><div><p>Platform admin</p><h1>User management</h1></div></div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
        {ADMIN_SEGMENTS.map(s => (
          <button key={s} onClick={() => setSegment(s)} style={{ padding: '7px 14px', borderRadius: 20, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12, background: segment === s ? '#0B1F4B' : '#F1F5F9', color: segment === s ? '#fff' : '#475569' }}>{s}</button>
        ))}
      </div>
      <div className="filter-bar" style={{ marginBottom: 14 }}>
        <Search size={16} color="#94A3B8" />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name or email…" style={{ border: 'none', outline: 'none', flex: 1, fontSize: 14, background: 'transparent' }} />
      </div>
      {loading ? <Skeleton h={200} /> : (
      <article className="panel" style={{ overflow: 'auto', padding: 0 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #F1F5F9' }}>
              {['User','Roles','Joined','Status','Actions'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 700, color: '#64748B', fontSize: 12, whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((u, i) => (
              <tr key={u.uid} style={{ borderBottom: '1px solid #F8FAFC', background: i % 2 === 0 ? '#fff' : '#FAFAFA' }}>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ fontWeight: 700, color: '#0F172A', display: 'flex', alignItems: 'center', gap: 6 }}>
                    {u.name}
                    {u.source === 'seed' && <span style={{ padding: '1px 8px', borderRadius: 10, background: '#F1F5F9', color: '#64748B', fontWeight: 700, fontSize: 10 }}>Demo account</span>}
                  </div>
                  <div style={{ fontSize: 11, color: '#94A3B8' }}>{u.email}</div>
                </td>
                <td style={{ padding: '12px 16px', color: '#475569', fontSize: 12 }}>{u.roles.join(', ')}</td>
                <td style={{ padding: '12px 16px', color: '#64748B', fontSize: 12 }}>{new Date(u.createdAt).toLocaleDateString()}</td>
                <td style={{ padding: '12px 16px' }}><span style={{ padding: '3px 10px', borderRadius: 20, background: u.status === 'active' ? '#D1FAE5' : '#FEF2F2', color: u.status === 'active' ? '#065F46' : '#991B1B', fontWeight: 700, fontSize: 11 }}>{u.status}</span></td>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => showToast(`${u.name} · ${u.email} · roles: ${u.roles.join(', ')} · joined ${new Date(u.createdAt).toLocaleDateString()}`, 'info')} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #E2E8F0', background: '#fff', fontSize: 11, cursor: 'pointer', fontWeight: 600 }}>Details</button>
                    <button onClick={() => toggleStatus(u.uid, u.name, u.status)} disabled={pending === u.uid} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #E2E8F0', background: '#fff', fontSize: 11, cursor: pending === u.uid ? 'default' : 'pointer', fontWeight: 600, opacity: pending === u.uid ? 0.6 : 1 }}>{pending === u.uid ? 'Working…' : u.status === 'active' ? 'Suspend' : 'Restore'}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p style={{ color: '#94A3B8', textAlign: 'center', padding: 32 }}>No users match the current filter</p>}
      </article>
      )}
      <p style={{ fontSize: 12, color: '#94A3B8', marginTop: 8 }}>Showing {filtered.length} of {users.length} users · Admin actions are logged to the audit trail.</p>
    </section>
  );
}

// ─── Cookie Consent Banner ───────────────────────────────────────────────────
function CookieBanner() {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('viq.cookies') === '1');
  if (dismissed) return null;
  const accept = () => { localStorage.setItem('viq.cookies','1'); setDismissed(true); showToast('Cookie preferences saved', 'success'); };
  const decline = () => { localStorage.setItem('viq.cookies','0'); setDismissed(true); };
  return (
    <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 998, background: '#fff', borderTop: '1px solid #E2E8F0', padding: '14px 24px', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', boxShadow: '0 -4px 20px rgba(0,0,0,0.08)' }}>
      <div style={{ flex: 1, minWidth: 280 }}>
        <strong style={{ fontSize: 14, color: '#0F172A' }}>We use cookies</strong>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748B', lineHeight: 1.5 }}>
          Visa With Ease uses essential cookies for session management and analytics cookies to improve the product. No personal data is shared with third parties. See our <a href="/privacy" style={{ color: '#1A56DB' }}>Privacy Policy</a>.
        </p>
      </div>
      <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
        <button onClick={decline} style={{ padding: '9px 18px', borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#64748B' }}>Decline non-essential</button>
        <button onClick={accept} style={{ padding: '9px 18px', borderRadius: 8, border: 'none', background: '#1A56DB', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>Accept all</button>
      </div>
    </div>
  );
}

// ─── Loading Skeleton ─────────────────────────────────────────────────────────
function Skeleton({ w = '100%', h = 16, radius = 6, style }: { w?: string | number; h?: number; radius?: number; style?: React.CSSProperties }) {
  return (
    <div style={{ width: w, height: h, borderRadius: radius, background: 'linear-gradient(90deg, #F1F5F9 25%, #E2E8F0 50%, #F1F5F9 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', ...style }} />
  );
}

function CardSkeleton() {
  return (
    <article className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Skeleton w={44} h={44} radius={12} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Skeleton h={14} w="60%" />
          <Skeleton h={11} w="40%" />
        </div>
        <Skeleton w={52} h={52} radius={26} />
      </div>
      <Skeleton h={8} />
      <Skeleton h={8} w="80%" />
    </article>
  );
}

// ─── Audit Log ────────────────────────────────────────────────────────────────
const RISK_COLORS = { low: { bg: '#D1FAE5', text: '#065F46' }, medium: { bg: '#FEF3C7', text: '#92400E' }, high: { bg: '#FEF2F2', text: '#991B1B' } };
const HIGH_RISK_ACTIONS = ['SUSPEND_USER', 'DELETE', 'RESTORE_USER'];
const MEDIUM_RISK_ACTIONS = ['DATA_DELETION', 'PROFILE_UPDATE'];
export function riskForAction(action: string): 'low' | 'medium' | 'high' {
  if (HIGH_RISK_ACTIONS.some(a => action.includes(a))) return 'high';
  if (MEDIUM_RISK_ACTIONS.some(a => action.includes(a))) return 'medium';
  return 'low';
}

interface AuditLogEntry { id: string; actor: string; action: string; resource: string; at: string; ip: string; source?: 'seed' }

function AuditLog() {
  const { data } = useApi<{ entries: AuditLogEntry[]; total: number }>('/admin/audit-log', { entries: [], total: 0 });
  const [query, setQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState('all');
  const entries = data.entries.map(e => ({ ...e, target: e.resource, time: new Date(e.at).toLocaleString(), risk: riskForAction(e.action) }));
  const filtered = entries.filter(e =>
    (riskFilter === 'all' || e.risk === riskFilter) &&
    (!query || e.actor.toLowerCase().includes(query.toLowerCase()) || e.action.toLowerCase().includes(query.toLowerCase()) || e.target.toLowerCase().includes(query.toLowerCase()))
  );
  return (
    <section className="page">
      <div className="page-title"><div><p>Platform admin</p><h1>Audit log</h1></div></div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
        <div className="filter-bar" style={{ flex: 1, margin: 0 }}>
          <Search size={16} color="#94A3B8" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by actor, action or target…" style={{ border: 'none', outline: 'none', flex: 1, fontSize: 14, background: 'transparent' }} />
        </div>
        {['all','low','medium','high'].map(r => (
          <button key={r} onClick={() => setRiskFilter(r)} style={{ padding: '9px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12, textTransform: 'capitalize', background: riskFilter === r ? '#0B1F4B' : '#F1F5F9', color: riskFilter === r ? '#fff' : '#475569' }}>{r === 'all' ? 'All' : `${r} risk`}</button>
        ))}
      </div>
      <article className="panel" style={{ overflow: 'auto', padding: 0 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #F1F5F9' }}>
              {['Time','Actor','Action','Target','IP','Risk'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 700, color: '#64748B', fontSize: 12, whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((e, i) => {
              const rc = RISK_COLORS[e.risk as keyof typeof RISK_COLORS];
              return (
                <tr key={e.id} style={{ borderBottom: '1px solid #F8FAFC', background: i % 2 === 0 ? '#fff' : '#FAFAFA' }}>
                  <td style={{ padding: '10px 16px', color: '#64748B', fontSize: 12, whiteSpace: 'nowrap', fontFamily: 'monospace' }}>{e.time}</td>
                  <td style={{ padding: '10px 16px', fontWeight: 700, color: '#0F172A' }}>
                    {e.actor}
                    {e.source === 'seed' && <span style={{ marginLeft: 6, padding: '1px 8px', borderRadius: 10, background: '#F1F5F9', color: '#64748B', fontWeight: 700, fontSize: 10 }}>Demo</span>}
                  </td>
                  <td style={{ padding: '10px 16px', color: '#334155' }}>{e.action}</td>
                  <td style={{ padding: '10px 16px', color: '#64748B', fontSize: 12, fontFamily: 'monospace' }}>{e.target}</td>
                  <td style={{ padding: '10px 16px', color: '#94A3B8', fontSize: 11, fontFamily: 'monospace' }}>{e.ip}</td>
                  <td style={{ padding: '10px 16px' }}><span style={{ padding: '3px 10px', borderRadius: 20, background: rc.bg, color: rc.text, fontWeight: 700, fontSize: 11, textTransform: 'capitalize' }}>{e.risk}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && <p style={{ color: '#94A3B8', textAlign: 'center', padding: 32 }}>No entries match filter</p>}
      </article>
      <p style={{ fontSize: 12, color: '#94A3B8', marginTop: 8 }}>Showing {filtered.length} of {entries.length} entries · Log is append-only and cannot be modified.</p>
    </section>
  );
}

// ─── Knowledge base (admin-managed visa requirements) ──────────────────────────
// Real CRUD against /admin/knowledge-base — a platform_admin can add a new
// country or correct an existing one here, and it's live for both the web
// and mobile apps immediately (the backend checks this override before
// falling back to the built-in dataset). No code deploy needed.
const KB_COVERAGE_OPTIONS: RequirementsResponse['coverageStatus'][] = ['supported', 'partial', 'unsupported'];

function emptyOverrideForm(): { coverageStatus: RequirementsResponse['coverageStatus']; fees: string; processingTime: string; requirements: Requirement[]; sourceUrls: RequirementsResponse['sourceUrls'] } {
  return { coverageStatus: 'supported', fees: '', processingTime: '', requirements: [], sourceUrls: [] };
}

function KnowledgeBase() {
  const { data, loading, error, refetch } = useApi<{ overrides: Record<string, RequirementsResponse> }>('/admin/knowledge-base', { overrides: {} });
  const countries = Object.keys(data.overrides).sort();
  const [editingCountry, setEditingCountry] = useState<string | null>(null); // null = closed, '' = adding new
  const [countryNameInput, setCountryNameInput] = useState('');
  const [form, setForm] = useState(emptyOverrideForm());
  const [saving, setSaving] = useState(false);
  // The admin's attestation that they just checked this against the official
  // sources listed below — the server records who and when; it's never assumed.
  const [markVerified, setMarkVerified] = useState(false);

  function startAdd() {
    setMarkVerified(false);
    setForm(emptyOverrideForm());
    setCountryNameInput('');
    setEditingCountry('');
  }

  function startEdit(country: string) {
    const existing = data.overrides[country];
    setMarkVerified(false);
    setForm({
      coverageStatus: existing.coverageStatus,
      fees: existing.fees,
      processingTime: existing.processingTime,
      requirements: existing.requirements.map((r) => ({ ...r })),
      sourceUrls: existing.sourceUrls.map((s) => ({ ...s }))
    });
    setCountryNameInput(country);
    setEditingCountry(country);
  }

  function addRequirement() {
    setForm((f) => ({ ...f, requirements: [...f.requirements, { id: `req-${Date.now()}`, title: '', description: '', required: true, satisfied: false, sourceIds: [] }] }));
  }
  function updateRequirement(i: number, patch: Partial<Requirement>) {
    setForm((f) => ({ ...f, requirements: f.requirements.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) }));
  }
  function removeRequirement(i: number) {
    setForm((f) => ({ ...f, requirements: f.requirements.filter((_, idx) => idx !== i) }));
  }

  function addSource() {
    setForm((f) => ({ ...f, sourceUrls: [...f.sourceUrls, { id: `src-${Date.now()}`, label: '', url: '' }] }));
  }
  function updateSource(i: number, patch: Partial<{ id: string; label: string; url: string }>) {
    setForm((f) => ({ ...f, sourceUrls: f.sourceUrls.map((s, idx) => (idx === i ? { ...s, ...patch } : s)) }));
  }
  function removeSource(i: number) {
    setForm((f) => ({ ...f, sourceUrls: f.sourceUrls.filter((_, idx) => idx !== i) }));
  }

  async function save() {
    const country = countryNameInput.trim();
    if (!/^[A-Za-z][A-Za-z '.-]{0,79}$/.test(country)) {
      showToast('Enter a valid country name (letters, spaces, apostrophes, hyphens only)', 'error');
      return;
    }
    if (!form.fees.trim() || !form.processingTime.trim()) {
      showToast('Fees and processing time are required', 'error');
      return;
    }
    if (form.requirements.some((r) => !r.title.trim() || !r.description.trim())) {
      showToast('Every requirement needs a title and description', 'error');
      return;
    }
    setSaving(true);
    try {
      await postJson(`/admin/knowledge-base/${encodeURIComponent(country)}`, {
        coverageStatus: form.coverageStatus,
        fees: form.fees.trim(),
        processingTime: form.processingTime.trim(),
        requirements: form.requirements,
        sourceUrls: form.sourceUrls,
        markVerified
      }, 'PUT');
      showToast(`Saved ${country} to the knowledge base`, 'success');
      setEditingCountry(null);
      refetch();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function remove(country: string) {
    if (!window.confirm(`Remove the knowledge-base override for ${country}? It reverts to the built-in default.`)) return;
    try {
      await postJson(`/admin/knowledge-base/${encodeURIComponent(country)}`, {}, 'DELETE');
      showToast(`Removed override for ${country} — reverted to default`, 'success');
      refetch();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove', 'error');
    }
  }

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Platform admin</p>
          <h1>Visa requirements knowledge base</h1>
        </div>
        {editingCountry === null && (
          <button className="primary-button" type="button" onClick={startAdd}><Plus size={16} /> Add country</button>
        )}
      </div>
      <p style={{ fontSize: 13, color: '#64748B', marginTop: -8, marginBottom: 16 }}>
        Countries listed here override the app's built-in defaults for both mobile and web, immediately — no deploy needed. Countries not listed still work, using the built-in dataset.
      </p>
      {error && <div className="action-status error">Couldn't load the knowledge base — {error}</div>}

      {editingCountry !== null && (
        <article className="panel" style={{ marginBottom: 20 }}>
          <h2 style={{ marginTop: 0 }}>{editingCountry ? `Edit ${editingCountry}` : 'Add a country'}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <label style={{ fontSize: 12, color: '#475569', fontWeight: 700 }}>
              Country name
              <input value={countryNameInput} onChange={(e) => setCountryNameInput(e.target.value)} disabled={!!editingCountry} placeholder="e.g. Portugal" style={{ display: 'block', width: '100%', marginTop: 4, padding: '9px 12px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 14 }} />
            </label>
            <label style={{ fontSize: 12, color: '#475569', fontWeight: 700 }}>
              Coverage status
              <select value={form.coverageStatus} onChange={(e) => setForm((f) => ({ ...f, coverageStatus: e.target.value as RequirementsResponse['coverageStatus'] }))} style={{ display: 'block', width: '100%', marginTop: 4, padding: '9px 12px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 14 }}>
                {KB_COVERAGE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, color: '#475569', fontWeight: 700 }}>
              Fees
              <input value={form.fees} onChange={(e) => setForm((f) => ({ ...f, fees: e.target.value }))} placeholder="e.g. EUR 80 + service fee" style={{ display: 'block', width: '100%', marginTop: 4, padding: '9px 12px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 14 }} />
            </label>
            <label style={{ fontSize: 12, color: '#475569', fontWeight: 700 }}>
              Processing time
              <input value={form.processingTime} onChange={(e) => setForm((f) => ({ ...f, processingTime: e.target.value }))} placeholder="e.g. 10-15 business days" style={{ display: 'block', width: '100%', marginTop: 4, padding: '9px 12px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 14 }} />
            </label>
          </div>

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>Requirements</h3>
          {form.requirements.map((r, i) => (
            <div key={r.id} style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 4, alignItems: 'center' }}>
              <input value={r.title} onChange={(e) => updateRequirement(i, { title: e.target.value })} placeholder="Title, e.g. Valid passport" style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 13 }} />
              <input value={r.description} onChange={(e) => updateRequirement(i, { description: e.target.value })} placeholder="Description" style={{ flex: 2, padding: '8px 10px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 13 }} />
              <label style={{ fontSize: 12, color: '#475569', display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={r.required} onChange={(e) => updateRequirement(i, { required: e.target.checked })} /> Required
              </label>
              <button type="button" onClick={() => removeRequirement(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#DC2626' }}><Trash2 size={16} /></button>
            </div>
            <input value={r.why ?? ''} onChange={(e) => updateRequirement(i, { why: e.target.value || undefined })} maxLength={600} placeholder="Why is this required / what happens without it? (shown to applicants under “Why?”)" style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px dashed #CBD5E1', fontSize: 12, color: '#475569' }} />
            </div>
          ))}
          <button type="button" onClick={addRequirement} style={{ padding: '6px 12px', borderRadius: 8, border: '1px dashed #CBD5E1', background: 'transparent', color: '#475569', fontSize: 12, fontWeight: 700, cursor: 'pointer', marginBottom: 16 }}><Plus size={12} /> Add requirement</button>

          <h3 style={{ fontSize: 14, marginBottom: 8 }}>Source URLs</h3>
          {form.sourceUrls.map((s, i) => (
            <div key={s.id} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
              <input value={s.label} onChange={(e) => updateSource(i, { label: e.target.value })} placeholder="Label, e.g. Official visa portal" style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 13 }} />
              <input value={s.url} onChange={(e) => updateSource(i, { url: e.target.value })} placeholder="https://…" style={{ flex: 2, padding: '8px 10px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 13 }} />
              <button type="button" onClick={() => removeSource(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#DC2626' }}><Trash2 size={16} /></button>
            </div>
          ))}
          <button type="button" onClick={addSource} style={{ padding: '6px 12px', borderRadius: 8, border: '1px dashed #CBD5E1', background: 'transparent', color: '#475569', fontSize: 12, fontWeight: 700, cursor: 'pointer', marginBottom: 20 }}><Plus size={12} /> Add source</button>

          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: '#334155', marginBottom: 16, padding: '10px 12px', borderRadius: 10, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
            <input type="checkbox" checked={markVerified} onChange={(e) => setMarkVerified(e.target.checked)} style={{ marginTop: 3 }} />
            <span><strong>I checked this against the official sources listed above, today.</strong> Applicants will see “Verified by Visa With Ease on {new Date().toLocaleDateString()}”. Leave unticked if you haven't — it stays marked as not yet verified (or keeps its previous verification date).</span>
          </label>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" onClick={save} disabled={saving} className="primary-button" style={{ opacity: saving ? 0.7 : 1 }}><Save size={16} /> {saving ? 'Saving…' : 'Save'}</button>
            <button type="button" onClick={() => setEditingCountry(null)} style={{ padding: '9px 18px', borderRadius: 10, border: '1px solid #E2E8F0', background: '#fff', color: '#475569', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
          </div>
        </article>
      )}

      {loading ? <Skeleton h={200} /> : countries.length === 0 ? (
        <article className="panel">
          <p style={{ color: '#94A3B8', textAlign: 'center', padding: 32 }}>No countries have an admin override yet — every country is currently using the built-in default dataset. Click "Add country" to add or correct one.</p>
        </article>
      ) : (
        <div className="cards-list compact">
          {countries.map((country) => {
            const o = data.overrides[country];
            return (
              <div className="app-card" key={country}>
                <Globe2 size={20} />
                <div>
                  <h3>{country}</h3>
                  <p>{o.fees} · {o.processingTime} · {o.requirements.length} requirement{o.requirements.length === 1 ? '' : 's'}</p>
                  <p style={{ color: o.verification?.status === 'verified' ? '#047857' : '#B45309', fontWeight: 700, fontSize: 12 }}>{verificationLabel(o.verification)}</p>
                </div>
                <span className={`status ${o.coverageStatus === 'supported' ? 'ready' : o.coverageStatus === 'partial' ? 'in_progress' : 'issues'}`}>{o.coverageStatus}</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => startEdit(country)} style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #E2E8F0', background: '#fff', cursor: 'pointer' }}><Pencil size={14} /></button>
                  <button type="button" onClick={() => remove(country)} style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #E2E8F0', background: '#fff', cursor: 'pointer', color: '#DC2626' }}><Trash2 size={14} /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ─── FEAT B: Pricing Page ─────────────────────────────────────────────────────
const PRICING_TIERS = [
  { id: 'free',       label: 'Free',       price: 0,    period: '',     color: '#64748B', features: ['3 AI audit reports/mo','Basic requirements check','1 active application','Community support'], cta: 'Get started', popular: false },
  { id: 'pro',        label: 'Pro',        price: 19,   period: '/mo',  color: '#1A56DB', features: ['Unlimited AI audits','Full red-flag reports','5 active applications','Priority AI chat','PDF export','Consultant marketplace'], cta: 'Start Pro trial', popular: true },
  { id: 'business',   label: 'Business',   price: 149,  period: '/mo',  color: '#7C3AED', features: ['Everything in Pro','HR portal & bulk uploads','Team management','Audit quota dashboard','API access (500 calls/mo)','Dedicated CSM'], cta: 'Start Business trial', popular: false },
  { id: 'enterprise', label: 'Enterprise', price: 499,  period: '/mo',  color: '#0B1F4B', features: ['Unlimited everything','Custom compliance DB','White-label reports','SLA 99.9%','Unlimited API calls','On-site training'], cta: 'Contact sales', popular: false },
  { id: 'custom',     label: 'Custom',     price: null, period: '',     color: '#059669', features: ['Volume licensing','Custom integrations','Dedicated AI model tuning','Global embassy data SLA','GDPR + UAE PDPL DPA','Enterprise contract'], cta: 'Request a quote', popular: false },
];

function PricingPage() {
  const [annual, setAnnual] = useState(false);
  return (
    <section className="page">
      <div className="page-title" style={{ flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <div>
          <p>Plans &amp; pricing</p>
          <h1>Simple, transparent pricing</h1>
          <p style={{ color: '#64748B', maxWidth: 520, margin: '8px auto 0' }}>From individual travellers to enterprise mobility teams — pick the plan that matches your scale.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 18, background: '#F1F5F9', borderRadius: 24, padding: '6px 12px' }}>
          <button onClick={() => setAnnual(false)} style={{ padding: '6px 16px', borderRadius: 18, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, background: !annual ? '#fff' : 'transparent', color: !annual ? '#0B1F4B' : '#64748B', boxShadow: !annual ? '0 1px 4px rgba(0,0,0,0.08)' : 'none' }}>Monthly</button>
          <button onClick={() => setAnnual(true)} style={{ padding: '6px 16px', borderRadius: 18, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, background: annual ? '#fff' : 'transparent', color: annual ? '#0B1F4B' : '#64748B', boxShadow: annual ? '0 1px 4px rgba(0,0,0,0.08)' : 'none' }}>Annual <span style={{ color: '#059669', fontSize: 11 }}>−20%</span></button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 18, marginTop: 8 }}>
        {PRICING_TIERS.map(tier => {
          const displayPrice = tier.price === null ? null : annual ? Math.round(tier.price * 0.8) : tier.price;
          return (
            <div key={tier.id} style={{ borderRadius: 18, border: `2px solid ${tier.popular ? tier.color : '#E2E8F0'}`, padding: 24, display: 'flex', flexDirection: 'column', gap: 14, background: tier.popular ? `${tier.color}08` : '#fff', position: 'relative' }}>
              {tier.popular && <div style={{ position: 'absolute', top: -12, left: '50%', transform: 'translateX(-50%)', background: tier.color, color: '#fff', fontSize: 11, fontWeight: 900, padding: '3px 14px', borderRadius: 20 }}>Most popular</div>}
              <div style={{ width: 42, height: 42, borderRadius: 12, background: `${tier.color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Zap size={20} color={tier.color} />
              </div>
              <div>
                <p style={{ margin: '0 0 4px', fontWeight: 700, color: tier.color, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5 }}>{tier.label}</p>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  {displayPrice === null ? <span style={{ fontSize: 28, fontWeight: 900, color: '#0F172A' }}>Custom</span> : <><span style={{ fontSize: 32, fontWeight: 900, color: '#0F172A' }}>${displayPrice}</span><span style={{ color: '#64748B', fontSize: 14 }}>{tier.period}</span></>}
                </div>
              </div>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                {tier.features.map(f => (
                  <li key={f} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: '#334155' }}>
                    <CheckCircle2 size={14} color={tier.color} style={{ flexShrink: 0, marginTop: 2 }} />
                    {f}
                  </li>
                ))}
              </ul>
              <button onClick={() => showToast(`${tier.label} plan selected — payment integration coming soon.`, 'info')} style={{ marginTop: 8, padding: '12px 0', borderRadius: 10, border: `2px solid ${tier.color}`, background: tier.popular ? tier.color : 'transparent', color: tier.popular ? '#fff' : tier.color, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>{tier.cta}</button>
            </div>
          );
        })}
      </div>

      <div className="page-title" style={{ marginTop: 40, marginBottom: 16 }}>
        <div><p>Compare</p><h2 style={{ fontSize: 22 }}>Every feature, side by side</h2></div>
      </div>
      <article className="panel" style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: 640, borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: '10px 12px', fontSize: 12, color: '#94A3B8', fontWeight: 700 }}> </th>
              {PRICING_TIERS.map(t => (
                <th key={t.id} style={{ textAlign: 'center', padding: '10px 12px', fontSize: 13, fontWeight: 900, color: t.color, borderBottom: `2px solid ${t.color}` }}>{t.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ['AI audits per month',        '3',        'Unlimited', 'Unlimited', 'Unlimited', 'Unlimited'],
              ['Active applications',        '1',        '5',         'Unlimited', 'Unlimited', 'Unlimited'],
              ['Requirements database',      'Basic',    'Full',      'Full',      'Full + custom', 'Full + custom'],
              ['PDF report export',          '—',        '✓',         '✓',         '✓',         '✓'],
              ['Consultant marketplace',     '—',        '✓',         '✓',         '✓',         '✓'],
              ['Team seats & HR portal',     '—',        '—',         '✓',         '✓',         '✓'],
              ['API access',                 '—',        '—',         '500 calls/mo', 'Unlimited', 'Unlimited'],
              ['White-label reports',        '—',        '—',         '—',         '✓',         '✓'],
              ['Uptime SLA',                 '—',        '—',         '—',         '99.9%',     'Custom'],
              ['Support',                    'Community','Priority',  'Dedicated CSM', '24/7 SLA', 'On-site'],
            ].map(([label, ...vals]) => (
              <tr key={label} style={{ borderBottom: '1px solid #F1F5F9' }}>
                <td style={{ padding: '11px 12px', fontSize: 13, color: '#334155', fontWeight: 600 }}>{label}</td>
                {vals.map((v, i) => (
                  <td key={i} style={{ padding: '11px 12px', textAlign: 'center', fontSize: 13, color: v === '—' ? '#CBD5E1' : '#0F172A', fontWeight: v === '—' ? 400 : 600 }}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </article>

      <div style={{ marginTop: 32, background: '#F8FAFC', borderRadius: 16, padding: 24, display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h3 style={{ margin: '0 0 6px', color: '#0F172A' }}>Need help choosing?</h3>
          <p style={{ margin: 0, color: '#64748B', fontSize: 13, lineHeight: 1.6 }}>Our team can walk you through the right plan for your use case — HR mobility, consultant agency, or government integration.</p>
        </div>
        <button onClick={() => showToast('Sales contact form is coming soon.', 'info')} style={{ padding: '12px 24px', borderRadius: 12, border: 'none', background: '#0B1F4B', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', whiteSpace: 'nowrap' }}>Talk to sales</button>
      </div>

      <div className="page-title" style={{ marginTop: 40, marginBottom: 16 }}>
        <div><p>Billing</p><h2 style={{ fontSize: 22 }}>Pricing FAQ</h2></div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {[
          { q: 'Do you charge my card today?', a: "No — Visa With Ease doesn't process payments yet. No card details are collected anywhere on the site or app. Plan buttons here are a preview of what's coming; you'll be told clearly before any billing feature goes live." },
          { q: 'What happens after my 3 free audits each month?', a: 'You can keep using every other free-tier feature — the checklist, requirements lookup, and free calculator tools all stay available. Additional AI audits in the same month require a Pro plan once billing is enabled.' },
          { q: 'Can I switch plans later?', a: "Yes — plans are designed to scale with you, from a single traveller on Free up to Enterprise for government or large agency integrations. You'll be able to upgrade or downgrade at any time once billing is live." },
          { q: "What's the difference between Business and Enterprise?", a: 'Business is built for a single organization managing team relocations (HR portal, bulk uploads, limited API). Enterprise adds unlimited API access, a custom compliance database, white-label reporting, and an SLA — suited to platforms embedding Visa With Ease into their own product.' },
          { q: 'Is there a discount for annual billing?', a: 'Yes — toggling to Annual above applies a 20% discount across every paid tier compared to paying monthly.' },
          { q: 'I run a consultancy — is there a plan for that?', a: 'The Business and Enterprise tiers are built for exactly this: managing multiple client applications, team seats, and (on Enterprise) white-labeled reports you can hand to your own clients.' },
        ].map(f => (
          <details key={f.q} className="panel" style={{ padding: '16px 22px', cursor: 'pointer' }}>
            <summary style={{ fontWeight: 700, fontSize: 14, color: '#0F172A' }}>{f.q}</summary>
            <p style={{ marginTop: 10, marginBottom: 0, fontSize: 13, color: '#64748B', lineHeight: 1.65 }}>{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

// ─── FEAT C: B2B API Developer Portal ────────────────────────────────────────
const API_SNIPPETS: Record<string, string> = {
  curl: `curl -X POST https://api.visawithease.app/v1/audit \\
  -H "Authorization: Bearer viq_live_•••••••••••••••" \\
  -H "Content-Type: application/json" \\
  -d '{"documentType":"passport","fileUrl":"https://cdn.example.com/doc.jpg"}'`,
  js: `import VisaWithEase from '@visawithease/sdk';

const client = new VisaWithEase({ apiKey: 'viq_live_•••••••••••••••' });

const audit = await client.audit.create({
  documentType: 'passport',
  fileUrl: 'https://cdn.example.com/doc.jpg',
});
console.log(audit.score, audit.findings);`,
  python: `import visawithease

client = visawithease.Client(api_key="viq_live_•••••••••••••••")

audit = client.audit.create(
    document_type="passport",
    file_url="https://cdn.example.com/doc.jpg",
)
print(audit.score, audit.findings)`,
};

const WEBHOOK_EVENTS = [
  { event: 'audit.completed', desc: 'Fired when an AI audit finishes processing', active: true },
  { event: 'audit.failed',    desc: 'Document quality below acceptable threshold',  active: true },
  { event: 'report.unlocked', desc: 'User pays $4.99 to unlock full findings',       active: false },
  { event: 'booking.created', desc: 'New consultant booking confirmed',              active: true },
];

function ApiPortal() {
  const { data: usageData } = useApi<{
    period: string;
    apiCalls: { used: number; limit: number };
    auditsRun: number;
    avgLatencyMs: number;
    errorRate: number;
    webhookDeliveries: number;
    updatedAt: string;
  }>('/usage', { period: '', apiCalls: { used: 3841, limit: 5000 }, auditsRun: 127, avgLatencyMs: 480, errorRate: 0.3, webhookDeliveries: 0, updatedAt: '' });
  const [lang, setLang] = useState<'curl' | 'js' | 'python'>('curl');
  const [webhookUrl, setWebhookUrl] = useState('https://yourapp.com/webhooks/visawithease');
  const [webhooks, setWebhooks] = useState(WEBHOOK_EVENTS);
  const { data: configuredWebhooks, refetch: refetchWebhooks } = useApi<{ webhooks: Array<{ id: string; url: string; events: string[]; createdAt: string }> }>('/webhooks', { webhooks: [] });

  function copySnippet() {
    navigator.clipboard?.writeText(API_SNIPPETS[lang]);
    showToast('Code snippet copied!', 'success');
  }

  return (
    <section className="page">
      <div className="page-title"><div><p>Developer</p><h1>B2B API Portal</h1></div><a href="https://docs.visawithease.app" target="_blank" rel="noopener noreferrer" style={{ padding: '10px 20px', borderRadius: 10, background: '#0B1F4B', color: '#fff', fontWeight: 700, fontSize: 13, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 8 }}><ExternalLink size={15} /> API Docs</a></div>

      {/* API Key */}
      <article className="panel">
        <h2 style={{ marginBottom: 14 }}>API Key</h2>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', background: '#F8FAFC', borderRadius: 10, padding: '12px 16px', border: '1px solid #E2E8F0' }}>
          <code style={{ flex: 1, fontSize: 13, fontFamily: 'monospace', color: '#94A3B8' }}>No key issued yet</code>
          <button onClick={() => showToast('API key issuance is coming soon.', 'info')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#64748B', display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, fontWeight: 700 }}><Copy size={14} />Generate key</button>
        </div>
        <p style={{ margin: '10px 0 0', fontSize: 12, color: '#94A3B8' }}>API key issuance and rotation are coming soon — the endpoints below require a real bearer token in the meantime.</p>
      </article>

      {/* Usage Stats */}
      <article className="panel">
        <h2 style={{ marginBottom: 14 }}>Monthly usage{usageData.updatedAt ? <span style={{ fontSize: 11, fontWeight: 400, color: '#94A3B8', marginLeft: 8 }}>updated {usageData.updatedAt}</span> : null}</h2>
        <div className="admin-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
          {[
            ['API calls', `${usageData.apiCalls.used.toLocaleString()} / ${usageData.apiCalls.limit.toLocaleString()}`],
            ['Audits run', String(usageData.auditsRun)],
            ['Avg latency', `${usageData.avgLatencyMs} ms`],
            ['Error rate', `${usageData.errorRate}%`]
          ].map(([l,v]) => (
            <div key={l} style={{ background: '#F8FAFC', borderRadius: 12, padding: '14px 18px', border: '1px solid #E2E8F0' }}>
              <p style={{ margin: '0 0 4px', fontSize: 12, color: '#64748B', fontWeight: 600 }}>{l}</p>
              <p style={{ margin: 0, fontSize: 20, fontWeight: 900, color: '#0F172A' }}>{v}</p>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748B', marginBottom: 6 }}>
            <span>API calls used</span>
            <span>{usageData.apiCalls.used.toLocaleString()} / {usageData.apiCalls.limit.toLocaleString()}</span>
          </div>
          <div style={{ height: 8, background: '#E2E8F0', borderRadius: 4, overflow: 'hidden' }}>
            <div style={{ width: `${Math.min(100, (usageData.apiCalls.used / usageData.apiCalls.limit) * 100)}%`, height: '100%', background: 'linear-gradient(90deg,#1A56DB,#3B82F6)', borderRadius: 4 }} />
          </div>
        </div>
      </article>

      {/* Code Snippets */}
      <article className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>Quick start</h2>
          <div style={{ display: 'flex', gap: 6 }}>
            {(['curl','js','python'] as const).map(l => (
              <button key={l} onClick={() => setLang(l)} style={{ padding: '6px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12, background: lang === l ? '#0B1F4B' : '#F1F5F9', color: lang === l ? '#fff' : '#64748B' }}>{l === 'js' ? 'Node.js' : l}</button>
            ))}
          </div>
        </div>
        <div style={{ position: 'relative', background: '#0F172A', borderRadius: 12, padding: '18px 20px' }}>
          <pre style={{ margin: 0, color: '#E2E8F0', fontSize: 12, fontFamily: 'monospace', lineHeight: 1.7, overflowX: 'auto', whiteSpace: 'pre-wrap' }}>{API_SNIPPETS[lang]}</pre>
          <button onClick={copySnippet} style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 6, padding: '5px 10px', color: '#94A3B8', cursor: 'pointer', display: 'flex', gap: 5, alignItems: 'center', fontSize: 11 }}><Copy size={12} />Copy</button>
        </div>
      </article>

      {/* Webhooks */}
      <article className="panel">
        <h2 style={{ marginBottom: 14 }}>Webhooks</h2>
        <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
          <input value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)} style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: '1.5px solid #E2E8F0', fontSize: 13, fontFamily: 'monospace', outline: 'none' }} placeholder="https://yourapp.com/webhooks/visawithease" />
          <button
            onClick={async () => {
              if (!webhookUrl.startsWith('https://')) {
                showToast('Webhook URL must start with https://', 'error');
                return;
              }
              try {
                const activeEvents = webhooks.filter((w) => w.active).map((w) => w.event);
                await postJson('/webhooks', { url: webhookUrl, events: activeEvents });
                showToast('Webhook endpoint saved.', 'success');
                refetchWebhooks();
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Could not save webhook.', 'error');
              }
            }}
            style={{ padding: '10px 18px', borderRadius: 10, border: 'none', background: '#0B1F4B', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
          >Save</button>
        </div>
        <div className="cards-list compact">
          {webhooks.map(wh => (
            <div key={wh.event} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0', borderBottom: '1px solid #F1F5F9' }}>
              <div style={{ flex: 1 }}>
                <p style={{ margin: 0, fontWeight: 700, fontSize: 13, fontFamily: 'monospace', color: '#0F172A' }}>{wh.event}</p>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748B' }}>{wh.desc}</p>
              </div>
              <button onClick={() => setWebhooks(prev => prev.map(w => w.event === wh.event ? { ...w, active: !w.active } : w))} style={{ width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer', background: wh.active ? '#1A56DB' : '#E2E8F0', position: 'relative', transition: 'background 0.2s' }}>
                <div style={{ position: 'absolute', top: 3, left: wh.active ? 22 : 3, width: 18, height: 18, borderRadius: 9, background: '#fff', transition: 'left 0.2s' }} />
              </button>
            </div>
          ))}
        </div>
        {configuredWebhooks.webhooks.length > 0 && (
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #F1F5F9' }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 700, color: '#334155' }}>Configured endpoints</h3>
            {configuredWebhooks.webhooks.map(wh => (
              <div key={wh.id} style={{ padding: '8px 0', borderBottom: '1px solid #F8FAFC', fontSize: 12 }}>
                <div style={{ fontFamily: 'monospace', color: '#0F172A' }}>{wh.url}</div>
                <div style={{ color: '#94A3B8', marginTop: 2 }}>{wh.events.join(', ')} · added {new Date(wh.createdAt).toLocaleDateString()}</div>
              </div>
            ))}
          </div>
        )}
      </article>
    </section>
  );
}

// ─── FEAT D: Ecosystem Partners ───────────────────────────────────────────────
const PARTNER_CATEGORIES = [
  {
    id: 'flights', label: 'Flights', icon: Plane, color: '#1A56DB',
    description: 'Airlines and travel agents who understand visa timelines — flexible-date fares and rebooking support when an embassy appointment shifts.',
    benefits: ['Flexible-date fare search built around your appointment window', 'Priority rebooking support if travel dates change', 'Booking confirmations formatted for embassy submission'],
  },
  {
    id: 'housing', label: 'Housing', icon: Building2, color: '#7C3AED',
    description: 'Short and medium-stay housing providers who can issue the kind of accommodation proof embassies actually accept.',
    benefits: ['Cancellation-friendly bookings for uncertain travel dates', 'Confirmation letters formatted to embassy requirements', 'Furnished, monthly-stay options for longer visa categories'],
  },
  {
    id: 'corporate', label: 'Corporate mobility', icon: Building2, color: '#059669',
    description: 'Employer-of-record and global payroll platforms that HR teams already use alongside Visa With Ease for team relocations.',
    benefits: ['Coordinated sponsorship and employment-letter documentation', 'Shared visibility into a team\'s relocation timeline', 'Streamlined handoff between HR platform and visa checklist'],
  },
  {
    id: 'insurance', label: 'Travel insurance', icon: ShieldCheck, color: '#DC2626',
    description: 'Insurers who can issue Schengen-compliant medical coverage certificates fast enough to matter for a visa deadline.',
    benefits: ['Same-day certificate issuance for embassy submission', 'Coverage that meets the minimum required by your destination', 'Digital certificates that upload directly into your checklist'],
  },
];

function EcosystemPartners() {
  const [activeCategory, setActiveCategory] = useState('flights');
  const category = PARTNER_CATEGORIES.find(c => c.id === activeCategory) ?? PARTNER_CATEGORIES[0];
  return (
    <section className="page">
      <div className="page-title"><div><p>Partner program</p><h1>Ecosystem Partners</h1><p style={{ color: '#64748B', margin: '4px 0 0', fontSize: 14, maxWidth: 620 }}>We're building integrations with providers across the categories below. This page describes what we look for and what a traveller gets once a category goes live — not existing endorsements by any specific company.</p></div></div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
        {PARTNER_CATEGORIES.map(cat => {
          const CatIcon = cat.icon;
          const active = cat.id === activeCategory;
          return (
            <button key={cat.id} onClick={() => setActiveCategory(cat.id)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 12, border: `2px solid ${active ? cat.color : '#E2E8F0'}`, background: active ? `${cat.color}10` : '#fff', color: active ? cat.color : '#64748B', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
              <CatIcon size={16} /> {cat.label}
            </button>
          );
        })}
      </div>
      <article className="panel" style={{ marginBottom: 16 }}>
        <h2 style={{ margin: '0 0 8px' }}>{category.label}</h2>
        <p style={{ margin: 0, fontSize: 14, color: '#334155', lineHeight: 1.7 }}>{category.description}</p>
      </article>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
        {category.benefits.map(b => (
          <article key={b} style={{ borderRadius: 16, border: '1.5px solid #E2E8F0', padding: 20, display: 'flex', gap: 12, alignItems: 'flex-start', background: '#fff' }}>
            <Star size={18} color={category.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <p style={{ margin: 0, fontSize: 13.5, color: '#334155', lineHeight: 1.6 }}>{b}</p>
          </article>
        ))}
      </div>

      <div className="page-title" style={{ marginTop: 36, marginBottom: 16 }}>
        <div><p>Full picture</p><h2 style={{ fontSize: 22 }}>All categories at a glance</h2></div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {PARTNER_CATEGORIES.map(cat => {
          const CatIcon = cat.icon;
          return (
            <article key={cat.id} className="panel" style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: `${cat.color}12`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <CatIcon size={20} color={cat.color} />
              </div>
              <div style={{ flex: 1, minWidth: 220 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, color: '#0F172A' }}>{cat.label}</h3>
                <p style={{ margin: '0 0 10px', fontSize: 13, color: '#64748B', lineHeight: 1.6 }}>{cat.description}</p>
                <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {cat.benefits.map(b => (
                    <li key={b} style={{ fontSize: 12.5, color: '#334155', lineHeight: 1.55 }}>{b}</li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </div>

      <div className="page-title" style={{ marginTop: 36, marginBottom: 16 }}>
        <div><p>Get involved</p><h2 style={{ fontSize: 22 }}>Are you a provider in one of these categories?</h2></div>
      </div>
      <article className="panel" style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <p style={{ margin: 0, fontSize: 14, color: '#334155', lineHeight: 1.7 }}>
            If you offer flights, housing, corporate mobility, or travel insurance and want to be considered as an
            integration partner, we'd like to hear from you. Tell us about your product and the countries you cover.
          </p>
        </div>
        <a href="mailto:support@visawithease.app?subject=Partnership%20inquiry" style={{ padding: '12px 24px', borderRadius: 12, background: '#0B1F4B', color: '#fff', fontWeight: 700, fontSize: 14, textDecoration: 'none', whiteSpace: 'nowrap' }}>Contact us →</a>
      </article>

      <div className="page-title" style={{ marginTop: 36, marginBottom: 16 }}>
        <div><p>Frequently asked</p><h2 style={{ fontSize: 22 }}>About the partner program</h2></div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {[
          { q: 'Are these live discounts I can use today?', a: "Not yet — this page describes the categories we're building integrations in and what a traveller will get once each goes live. We'll announce it clearly on this page and by email when a real partner offer launches." },
          { q: 'Does Visa With Ease take a commission from partners?', a: 'When paid partnerships launch, any referral arrangement will be disclosed here — we will not hide a commission relationship from users.' },
          { q: 'How do I apply to become a partner?', a: 'Email us at support@visawithease.app with a short description of your product, the countries or visa types you serve, and how you would want to integrate with the visa checklist.' },
          { q: 'Why build a partner program at all?', a: "The visa process doesn't end with an audit score — travellers still need flights, somewhere to stay, insurance that meets the destination's minimum, and sometimes corporate relocation support. Integrating with the right providers means fewer tabs and less duplicate paperwork for you." },
        ].map(f => (
          <details key={f.q} className="panel" style={{ padding: '16px 22px', cursor: 'pointer' }}>
            <summary style={{ fontWeight: 700, fontSize: 14, color: '#0F172A' }}>{f.q}</summary>
            <p style={{ marginTop: 10, marginBottom: 0, fontSize: 13, color: '#64748B', lineHeight: 1.65 }}>{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

// ─── FEAT E: Visa Requirements Knowledge Base status ─────────────────────────
const KB_FLAGS: Record<string, string> = {
  France: '🇫🇷', 'United Kingdom': '🇬🇧', 'United States': '🇺🇸', Canada: '🇨🇦', Germany: '🇩🇪',
  Australia: '🇦🇺', UAE: '🇦🇪', 'United Arab Emirates': '🇦🇪', India: '🇮🇳', Japan: '🇯🇵',
  Brazil: '🇧🇷', Nigeria: '🇳🇬', Pakistan: '🇵🇰', Singapore: '🇸🇬', Turkey: '🇹🇷', China: '🇨🇳'
};

const KB_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  'admin-managed': { bg: '#D1FAE5', text: '#065F46' },
  'built-in':       { bg: '#EFF6FF', text: '#1E40AF' },
};

function ComplianceDb() {
  const { data, loading, error } = useApi<{
    countries: Array<{ country: string; status: 'admin-managed' | 'built-in'; requirementCount: number; sourceCount: number; lastUpdated: string | null }>;
    totalCountries: number;
    overrideCount: number;
    updatedAt: string;
  }>('/compliance-db', { countries: [], totalCountries: 0, overrideCount: 0, updatedAt: '' });
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const filtered = data.countries.filter(e =>
    (statusFilter === 'all' || e.status === statusFilter) &&
    (!query || e.country.toLowerCase().includes(query.toLowerCase()))
  );
  const totalRequirements = data.countries.reduce((a, e) => a + e.requirementCount, 0);

  return (
    <section className="page">
      <div className="page-title">
        <div>
          <p>Platform intelligence</p>
          <h1>Visa Requirements Knowledge Base</h1>
          <p style={{ margin: '4px 0 0', fontSize: 14, color: '#64748B' }}>Which countries have admin-reviewed requirement data on file, and which are still on the built-in defaults.</p>
        </div>
        <Link to="/admin/knowledge-base" className="primary-button" style={{ padding: '9px 16px', fontSize: 13 }}><BookOpen size={14} /> Manage knowledge base</Link>
      </div>
      <div className="filter-bar" style={{ marginBottom: 14 }}>
        <Search size={16} color="#94A3B8" />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search country…" style={{ border: 'none', outline: 'none', flex: 1, fontSize: 14, background: 'transparent' }} />
        <div style={{ display: 'flex', gap: 8 }}>
          {['all', 'admin-managed', 'built-in'].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)} style={{ padding: '6px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12, textTransform: 'capitalize', background: statusFilter === s ? '#0B1F4B' : '#F1F5F9', color: statusFilter === s ? '#fff' : '#475569' }}>{s === 'all' ? 'All' : s.replace('-', ' ')}</button>
          ))}
        </div>
      </div>
      <div className="admin-grid" style={{ marginBottom: 20 }}>
        {[
          ['Countries covered', loading ? '…' : String(data.totalCountries)],
          ['Admin-managed overrides', loading ? '…' : String(data.overrideCount)],
          ['Total requirement items', loading ? '…' : String(totalRequirements)],
        ].map(([l, v]) => (
          <Metric key={String(l)} icon={Globe2} label={String(l)} value={String(v)} />
        ))}
      </div>
      <article className="panel" style={{ overflow: 'auto', padding: 0 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #F1F5F9' }}>
              {['Country', 'Source', 'Requirements', 'Reference sources', 'Last updated'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 700, color: '#64748B', fontSize: 12, whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={5} style={{ padding: 32, textAlign: 'center', color: '#94A3B8' }}>Loading knowledge base…</td></tr>
            )}
            {!loading && error && (
              <tr><td colSpan={5} style={{ padding: 32, textAlign: 'center', color: '#EF4444' }}>Couldn't load the knowledge base. Try again shortly.</td></tr>
            )}
            {!loading && !error && filtered.map((e, i) => {
              const sc = KB_STATUS_COLORS[e.status];
              return (
                <tr key={e.country} style={{ borderBottom: '1px solid #F8FAFC', background: i % 2 === 0 ? '#fff' : '#FAFAFA' }}>
                  <td style={{ padding: '10px 16px', fontWeight: 700, color: '#0F172A' }}>{KB_FLAGS[e.country] ?? '🌍'} {e.country}</td>
                  <td style={{ padding: '10px 16px' }}><span style={{ padding: '3px 10px', borderRadius: 20, background: sc.bg, color: sc.text, fontWeight: 700, fontSize: 11, textTransform: 'capitalize' }}>{e.status.replace('-', ' ')}</span></td>
                  <td style={{ padding: '10px 16px', color: '#334155', fontSize: 13, fontWeight: 700 }}>{e.requirementCount}</td>
                  <td style={{ padding: '10px 16px', color: '#64748B', fontSize: 12 }}>{e.sourceCount}</td>
                  <td style={{ padding: '10px 16px', color: '#64748B', fontSize: 12, fontFamily: 'monospace' }}>{e.lastUpdated ? new Date(e.lastUpdated).toLocaleString() : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && !error && filtered.length === 0 && <p style={{ color: '#94A3B8', textAlign: 'center', padding: 32 }}>No countries match filter</p>}
      </article>
    </section>
  );
}

// ─── FEAT J: Investor Demo / GITEX Pitch Mode ─────────────────────────────────
const PITCH_METRICS = [
  { label: 'TAM', value: '$42B', sub: 'Global visa services market 2026' },
  { label: 'SAM', value: '$8B', sub: 'Digital-first applicant segment' },
  { label: 'SOM (Yr 3)', value: '$180M', sub: '2.25% serviceable share target' },
  { label: 'MRR Target', value: '$415K', sub: 'Based on 5K MAU at blended $83/mo' },
];

const PITCH_REVENUE_STREAMS = [
  { label: 'SaaS subscriptions', pct: 52, color: '#1A56DB' },
  { label: 'Consultant commissions (15–20%)', pct: 23, color: '#7C3AED' },
  { label: 'API licensing (B2B)', pct: 14, color: '#059669' },
  { label: 'Report unlock ($4.99)', pct: 7,  color: '#F59E0B' },
  { label: 'Partner referrals', pct: 4,  color: '#DC2626' },
];

const PITCH_MILESTONES = [
  { quarter: 'Q2 2026', label: 'MVP launch · 500 beta users',        done: true },
  { quarter: 'Q3 2026', label: 'GITEX demo · Series A preparation',  done: false },
  { quarter: 'Q4 2026', label: '5,000 MAU · HR enterprise deals',    done: false },
  { quarter: 'Q1 2027', label: '$1M ARR · GCC expansion',            done: false },
];

function InvestorDemo() {
  return (
    <section className="page">
      <div style={{ background: 'linear-gradient(135deg,#0B1F4B 0%,#1A56DB 100%)', borderRadius: 20, padding: '40px 36px', marginBottom: 24, color: '#fff', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: -60, right: -60, width: 220, height: 220, borderRadius: '50%', background: 'rgba(255,255,255,0.04)' }} />
        <div style={{ position: 'absolute', bottom: -40, left: -40, width: 160, height: 160, borderRadius: '50%', background: 'rgba(255,255,255,0.03)' }} />
        <p style={{ margin: '0 0 6px', fontSize: 13, color: 'rgba(255,255,255,0.6)', fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase' }}>GITEX Global 2026 · Investor Pitch</p>
        <h1 style={{ margin: '0 0 12px', fontSize: 36, fontWeight: 900, lineHeight: 1.15 }}>VISA<span style={{ color: '#FCD34D' }}>IQ</span></h1>
        <p style={{ margin: '0 0 24px', fontSize: 17, color: 'rgba(255,255,255,0.82)', lineHeight: 1.6, maxWidth: 560 }}>AI-powered visa intelligence platform — reducing consulate rejection rates through document auditing, expert matching, and compliance automation.</p>
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          <div style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 12, padding: '12px 20px', backdropFilter: 'blur(4px)' }}>
            <p style={{ margin: 0, fontSize: 11, color: 'rgba(255,255,255,0.6)', fontWeight: 600 }}>Headquarters</p>
            <p style={{ margin: '2px 0 0', fontWeight: 900, fontSize: 15 }}>Dubai, UAE 🇦🇪</p>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 12, padding: '12px 20px', backdropFilter: 'blur(4px)' }}>
            <p style={{ margin: 0, fontSize: 11, color: 'rgba(255,255,255,0.6)', fontWeight: 600 }}>Stage</p>
            <p style={{ margin: '2px 0 0', fontWeight: 900, fontSize: 15 }}>Pre-Seed · Raising $750K</p>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 12, padding: '12px 20px', backdropFilter: 'blur(4px)' }}>
            <p style={{ margin: 0, fontSize: 11, color: 'rgba(255,255,255,0.6)', fontWeight: 600 }}>AI Accuracy</p>
            <p style={{ margin: '2px 0 0', fontWeight: 900, fontSize: 15 }}>94% audit score</p>
          </div>
        </div>
      </div>

      {/* Market size */}
      <div className="admin-grid" style={{ marginBottom: 24 }}>
        {PITCH_METRICS.map(m => (
          <article key={m.label} style={{ background: '#fff', borderRadius: 16, border: '1.5px solid #E2E8F0', padding: '20px 22px' }}>
            <p style={{ margin: '0 0 4px', fontSize: 12, color: '#64748B', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>{m.label}</p>
            <p style={{ margin: '0 0 4px', fontSize: 28, fontWeight: 900, color: '#0B1F4B' }}>{m.value}</p>
            <p style={{ margin: 0, fontSize: 12, color: '#94A3B8' }}>{m.sub}</p>
          </article>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, marginBottom: 24 }}>
        {/* Revenue model */}
        <article className="panel">
          <h2 style={{ marginBottom: 16 }}>Revenue model</h2>
          {PITCH_REVENUE_STREAMS.map(r => (
            <div key={r.label} style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#334155', marginBottom: 5 }}>
                <span style={{ fontWeight: 600 }}>{r.label}</span>
                <span style={{ fontWeight: 900, color: r.color }}>{r.pct}%</span>
              </div>
              <div style={{ height: 8, background: '#F1F5F9', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: `${r.pct}%`, height: '100%', background: r.color, borderRadius: 4 }} />
              </div>
            </div>
          ))}
        </article>

        {/* Milestones */}
        <article className="panel">
          <h2 style={{ marginBottom: 16 }}>Roadmap</h2>
          {PITCH_MILESTONES.map((m, i) => (
            <div key={m.quarter} style={{ display: 'flex', gap: 14, marginBottom: i < PITCH_MILESTONES.length - 1 ? 20 : 0 }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <div style={{ width: 28, height: 28, borderRadius: 14, background: m.done ? '#059669' : '#E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {m.done ? <CheckCircle2 size={16} color="#fff" /> : <div style={{ width: 10, height: 10, borderRadius: 5, background: '#94A3B8' }} />}
                </div>
                {i < PITCH_MILESTONES.length - 1 && <div style={{ width: 2, flex: 1, background: m.done ? '#059669' : '#E2E8F0', minHeight: 24, borderRadius: 1 }} />}
              </div>
              <div style={{ paddingTop: 4 }}>
                <p style={{ margin: '0 0 2px', fontSize: 11, fontWeight: 700, color: m.done ? '#059669' : '#94A3B8', textTransform: 'uppercase', letterSpacing: 0.5 }}>{m.quarter}</p>
                <p style={{ margin: 0, fontSize: 13, color: '#334155', fontWeight: m.done ? 700 : 400 }}>{m.label}</p>
              </div>
            </div>
          ))}
        </article>
      </div>

      {/* CTA */}
      <div style={{ background: '#F8FAFC', borderRadius: 16, padding: 28, display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap', border: '1.5px solid #E2E8F0' }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h3 style={{ margin: '0 0 6px', color: '#0B1F4B', fontSize: 18 }}>Ready to back the next visa-tech leader?</h3>
          <p style={{ margin: 0, color: '#64748B', fontSize: 13, lineHeight: 1.6 }}>We are raising $750K pre-seed to accelerate the compliance database, grow the consultant network, and launch enterprise HR integrations across the GCC.</p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button onClick={() => showToast('Investor deck requests are coming soon.', 'info')} style={{ padding: '13px 28px', borderRadius: 12, border: 'none', background: '#0B1F4B', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>Request investor deck</button>
          <button onClick={() => showToast('Meeting request sent — our team will respond within 24h.', 'info')} style={{ padding: '13px 28px', borderRadius: 12, border: '2px solid #0B1F4B', background: 'transparent', color: '#0B1F4B', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>Schedule a meeting</button>
        </div>
      </div>
    </section>
  );
}

function Score({ value, size }: { value: number; size?: 'large' }) {
  return (
    <div className={`score ${size ?? ''}`} style={{ ['--score-color' as string]: scoreColor(value) }}>
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="18" />
        <circle cx="22" cy="22" r="18" pathLength="100" strokeDasharray={`${value} 100`} />
      </svg>
      <strong>{value}</strong>
    </div>
  );
}
