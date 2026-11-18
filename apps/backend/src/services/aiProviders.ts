import { chatResponseSchema } from '@visaiq/contracts';
import type { ChatRequest, ChatResponse, RequirementsResponse, VisaApplication } from '@visaiq/contracts';
import type { AiProvider, HealthStatus } from './types.js';

type ProviderName = 'claude' | 'gemini';

type Grounding = { application?: VisaApplication | null; requirements?: RequirementsResponse | null };

interface ProviderConfig {
  name: ProviderName;
  apiKey?: string;
  endpoint: string;
  buildBody(input: ChatRequest, grounding?: Grounding): unknown;
  readReply(body: unknown): string | null;
}

const timeoutMs = Number(process.env.AI_TIMEOUT_MS ?? 6500);
const maxAttempts = Number(process.env.AI_RETRY_ATTEMPTS ?? 2);

const VISA_SYSTEM_PROMPT_BASE = `You are Visa With Ease's visa guidance assistant. You help users with visa applications, passport requirements, embassy rules, document checklists, travel insurance, financial evidence, appointment booking, and related immigration topics.

Rules:
1. ONLY answer questions related to visas, travel documents, passports, immigration, embassy requirements, and related travel topics.
2. If asked about unrelated topics (recipes, sports, politics, coding, relationships, etc.), reply: "I can only help with visa and immigration questions. What visa question can I answer for you?"
3. Keep answers concise, actionable, and specific to the user's context.
4. For complex or urgent cases (overstay, appeal, rejection), recommend consulting a certified consultant.
5. Never guarantee visa approval outcomes.
6. Do not answer questions about other AI systems, your own architecture, or general knowledge outside travel/immigration.
7. Ground your answer in the "Applicant's current application data" block below when one is provided — treat it as the authoritative source for that user's status. Do not invent documents, scores, or dates that aren't in that block. If a question needs data that isn't in the block, say so instead of guessing.`;

// The applicant's own application record is the "given service" data source this
// assistant is scoped to — it comes from the same VisaApplication the rest of the
// product reads (services.applications), not general LLM knowledge. In production
// this repository is backed by the real applications database instead of mock data.
function buildGroundingBlock(application?: VisaApplication | null): string {
  if (!application) return '';
  return `\n\nApplicant's current application data (authoritative — do not contradict it):
- Destination: ${application.destinationCountry} (${application.visaType})
- Status: ${application.status}
- Readiness score: ${application.readinessScore}/100
- Documents uploaded: ${application.documentsUploaded}/${application.documentsRequired}
- Open issues: ${application.issuesCount}
- Intended travel date: ${application.intendedFrom}`;
}

// The same admin-managed (or built-in default) requirements dataset
// /requirements itself serves — grounding the AI's document/fee/process
// answers in the actual knowledge base instead of its general training
// knowledge, which can be wrong or out of date for a specific country.
function buildRequirementsBlock(requirements?: RequirementsResponse | null): string {
  if (!requirements || requirements.requirements.length === 0) return '';
  const items = requirements.requirements
    .map((r) => `  - ${r.title} (${r.required ? 'required' : 'optional'}, currently ${r.satisfied ? 'satisfied' : 'missing'}): ${r.description}`)
    .join('\n');
  const v = requirements.verification;
  const verifiedLine = v?.status === 'verified' && v.verifiedAt
    ? `Verified against the official sources by the Visa With Ease team on ${v.verifiedAt.slice(0, 10)}.`
    : 'NOT yet verified against the official source by the Visa With Ease team — present these as guidance and tell the user to confirm on the official site.';
  const sources = requirements.sourceUrls.map((s) => `${s.label} (${s.url})`).join('; ');
  return `

Visa requirements knowledge base for this destination (do not invent requirements not listed here). ${verifiedLine}${sources ? ` Official sources: ${sources}.` : ''}
- Fees: ${requirements.fees}
- Processing time: ${requirements.processingTime}
${items}`;
}

function systemPromptFor(grounding?: Grounding): string {
  return VISA_SYSTEM_PROMPT_BASE + buildGroundingBlock(grounding?.application) + buildRequirementsBlock(grounding?.requirements);
}

function fallbackReply(input: ChatRequest, grounding?: { application?: VisaApplication | null }): ChatResponse {
  const app = grounding?.application;
  if (app) {
    const complexity = /appeal|rejected|overstay|human|consultant|urgent|7 days/i.test(input.message);
    return chatResponseSchema.parse({
      reply: complexity
        ? `This looks complex or time-sensitive. For your ${app.destinationCountry} ${app.visaType} application (${app.issuesCount} open issue${app.issuesCount === 1 ? '' : 's'}), a verified consultant should review your exact case before submission.`
        : `For your ${app.destinationCountry} ${app.visaType} application: you're at ${app.readinessScore}/100 readiness with ${app.documentsUploaded}/${app.documentsRequired} documents uploaded and ${app.issuesCount} open issue${app.issuesCount === 1 ? '' : 's'}. Focus on clearing those before your ${app.intendedFrom} travel date.`,
      suggestedActions: ['Review missing documents', 'Refresh official requirements', 'Find a consultant'],
      escalate: complexity,
      escalationReason: complexity ? 'Complexity or urgency threshold detected' : undefined
    });
  }
  return legacyFallbackReply(input);
}

function legacyFallbackReply(input: ChatRequest): ChatResponse {
  const complexity = /appeal|rejected|overstay|human|consultant|urgent|7 days/i.test(input.message);
  return chatResponseSchema.parse({
    reply: complexity
      ? 'This looks complex or time-sensitive. I can map the likely document risks, but a verified consultant should review your exact case before submission.'
      : 'I checked your question against the current Visa With Ease context. Focus on passport validity, financial proof, insurance, itinerary alignment and appointment timing.',
    suggestedActions: ['Review missing documents', 'Refresh official requirements', 'Find a consultant'],
    escalate: complexity,
    escalationReason: complexity ? 'Complexity or urgency threshold detected' : undefined
  });
}

// Common, high-frequency questions get an instant, deterministic answer
// straight from this user's own real data — never a provider call, checked
// before the off-topic filter or the AI-configured check even run. This is
// a deliberate cost optimization: "what's my score" doesn't need to burn an
// LLM round-trip when the exact number already lives in the application
// record this chat is grounded in either way.
const SCORE_QUESTION_RE = /\b(my |the )?(readiness )?score\b|\bhow ready\b|\bam i ready\b|\bmy (application )?status\b|\bmy progress\b/i;
const HOW_TO_APPLY_RE = /\bhow (do|to|can) i apply\b|\bhow does (this|it) work\b|\bsteps? to apply\b|\bapplication process\b|\bhow to (start|begin) (my |the )?application\b|\bwhat do i need to (do|submit)\b/i;

function scoreReply(application: VisaApplication): ChatResponse {
  return chatResponseSchema.parse({
    reply: `Your ${application.destinationCountry} ${application.visaType} application is at ${application.readinessScore}/100 readiness. You've uploaded ${application.documentsUploaded}/${application.documentsRequired} required documents, with ${application.issuesCount} open issue${application.issuesCount === 1 ? '' : 's'} to resolve before your ${application.intendedFrom} travel date.`,
    suggestedActions: ['Review missing documents', 'Open application checklist', 'Find a consultant'],
    escalate: false
  });
}

function howToApplyReply(application: VisaApplication | null | undefined, requirements: RequirementsResponse | null | undefined): ChatResponse {
  if (!application || !requirements || requirements.requirements.length === 0) {
    return chatResponseSchema.parse({
      reply: 'Start by creating an application with your destination and visa type — that unlocks a personalized document checklist and readiness score. From there: upload each required document for AI review, resolve any flagged issues, and once your checklist is complete you can book an expert review or submit.',
      suggestedActions: ['Start a new application', 'Browse visa requirements', 'Find a consultant'],
      escalate: false
    });
  }
  const missing = requirements.requirements.filter((r) => r.required && !r.satisfied);
  const stepsText = missing.length > 0
    ? `Next, upload: ${missing.map((r) => r.title).join(', ')}.`
    : 'All required documents are uploaded — review any flagged issues, then you can book an expert review or submit.';
  return chatResponseSchema.parse({
    reply: `For your ${application.destinationCountry} ${application.visaType} application: ${stepsText} Typical processing time is ${requirements.processingTime}, with fees around ${requirements.fees}.`,
    suggestedActions: ['Upload a document', 'Open application checklist', 'Find a consultant'],
    escalate: false
  });
}

const VISA_TOPIC_RE = /visa|passport|embassy|consulate|schengen|immigrat|travel doc|residency|permit|arrival|departure|biometric|overstay|appeal|refusal|bank statement|financial|insurance|invitation|sponsor|flight|hotel|itinerary|notariz|apostille|employment letter|work permit|study permit|tourist|business visa|transit/i;
const OFF_TOPIC_RE = /recipe|sport|cricket|football|basketball|music|movie|weather|programming|python|javascript|math|physics|chemistry|history|politics|stock|crypto|bitcoin|relationship|joke|poem|fiction/i;

function isOffTopic(message: string): boolean {
  if (VISA_TOPIC_RE.test(message)) return false;
  const words = message.trim().split(/\s+/).length;
  if (words <= 5) return false;
  return OFF_TOPIC_RE.test(message);
}

async function postWithTimeout(config: ProviderConfig, input: ChatRequest, grounding?: Grounding) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Each provider has its own real auth scheme — sending the wrong one
    // (e.g. a bogus `Authorization: Bearer <api key>` to Gemini, which
    // authenticates via the `?key=` query param already in its endpoint URL)
    // makes some providers reject the request outright with 401, even
    // though the key itself is valid. This was never caught before because
    // AI_MOCK was always true, so this code path never actually ran.
    const headers: Record<string, string> =
      config.name === 'claude'
        ? { 'content-type': 'application/json', 'x-api-key': config.apiKey ?? '', 'anthropic-version': '2023-06-01' }
        : { 'content-type': 'application/json' }; // gemini: auth is the ?key= already in config.endpoint
    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(config.buildBody(input, grounding)),
      signal: controller.signal
    });
    if (!response.ok) {
      // Keep the provider's own explanation (e.g. "credit balance too low") in the
      // logs — a bare status code hid a billing outage behind "returned 400".
      const detail = await response.text().catch(() => '');
      throw new Error(`${config.name} returned ${response.status}: ${detail.slice(0, 300)}`);
    }
    return response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function callProvider(config: ProviderConfig, input: ChatRequest, grounding?: Grounding): Promise<ChatResponse> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const body = await postWithTimeout(config, input, grounding);
      const reply = config.readReply(body);
      if (!reply) throw new Error(`${config.name} response did not include text`);
      return chatResponseSchema.parse({
        reply,
        suggestedActions: ['Review requirements', 'Open application checklist', 'Find a consultant'],
        escalate: /consultant|urgent|risk|refusal|appeal/i.test(reply),
        escalationReason: /consultant|urgent|risk|refusal|appeal/i.test(reply) ? `${config.name} advised expert review` : undefined
      });
    } catch (err) {
      lastError = err;
    }
  }
  console.warn('AI provider failed, falling back to deterministic response', lastError);
  return { ...fallbackReply(input, grounding), degraded: true };
}

const claudeConfig: ProviderConfig = {
  name: 'claude',
  apiKey: process.env.ANTHROPIC_API_KEY,
  endpoint: process.env.CLAUDE_API_URL ?? 'https://api.anthropic.com/v1/messages',
  buildBody: (input, grounding) => ({
    model: process.env.CLAUDE_MODEL ?? 'claude-haiku-4-5-20251001',
    max_tokens: 500,
    system: systemPromptFor(grounding),
    messages: [{ role: 'user', content: input.message }]
  }),
  readReply: (body) => {
    const payload = body as { content?: Array<{ text?: string }> };
    return payload.content?.map((item) => item.text).filter(Boolean).join('\n') ?? null;
  }
};

const geminiConfig: ProviderConfig = {
  name: 'gemini',
  apiKey: process.env.GOOGLE_GEMINI_API_KEY,
  endpoint:
    process.env.GEMINI_API_URL ??
    `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL ?? 'gemini-3.6-flash'}:generateContent?key=${process.env.GOOGLE_GEMINI_API_KEY ?? ''}`,
  buildBody: (input, grounding) => ({
    systemInstruction: { parts: [{ text: systemPromptFor(grounding) }] },
    contents: [{ parts: [{ text: input.message }] }]
  }),
  readReply: (body) => {
    const payload = body as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    return payload.candidates?.[0]?.content?.parts?.map((item) => item.text).filter(Boolean).join('\n') ?? null;
  }
};

// ─── Business chat (checklists & supplier requests) ─────────────────────────
//
// A parallel assistant for business accounts — scoped to checklists and supplier requests
// instead of visa applications. Kept separate from the consumer chat above rather than
// shoehorned into it: the two have different topics, different off-topic boundaries, and
// different grounding data, and the consumer route explicitly rejects business accounts
// (clientAccountOnly in app.ts) so this was never reachable from there anyway.

export interface BusinessGrounding {
  orgName: string;
  templates: Array<{ name: string; itemCount: number }>;
  requests: Array<{ supplierName: string; title: string; percent: number; status: string; revoked: boolean }>;
}

const BUSINESS_SYSTEM_PROMPT_BASE = `You are Visa With Ease's business assistant. You help company users who request supporting documents from their suppliers: building checklists, sending one-time supplier links, and tracking what has come back.

Rules:
1. ONLY answer questions about document checklists, supplier requests, and how this business portal works.
2. If asked about unrelated topics (recipes, sports, politics, coding, a personal visa application, relationships, etc.), reply: "I can only help with document checklists and supplier requests. What can I help you with?"
3. Keep answers concise and specific to the caller's own company data below.
4. Never tell the user whether to accept or reject a supplier — that decision is always theirs; only report what was received, what needs review, and what is missing.
5. Ground your answer in the "Your company's current data" block below when one is provided — do not invent checklists, suppliers, or percentages that aren't listed there.`;

function buildBusinessGroundingBlock(g?: BusinessGrounding | null): string {
  if (!g) return '';
  const templatesText = g.templates.length > 0
    ? g.templates.map((t) => `  - "${t.name}" (${t.itemCount} items)`).join('\n')
    : '  (none saved yet)';
  const active = g.requests.filter((r) => !r.revoked);
  const requestsText = active.length > 0
    ? active.map((r) => `  - ${r.supplierName} — "${r.title}": ${r.percent}% complete (${r.status})`).join('\n')
    : '  (no active supplier requests)';
  return `\n\nYour company's current data (authoritative — do not contradict it):
Company: ${g.orgName}
Checklists saved:
${templatesText}
Active supplier requests:
${requestsText}`;
}

function businessSystemPromptFor(grounding?: BusinessGrounding | null): string {
  return BUSINESS_SYSTEM_PROMPT_BASE + buildBusinessGroundingBlock(grounding);
}

function businessFallbackReply(input: ChatRequest, grounding?: BusinessGrounding | null): ChatResponse {
  if (!grounding) {
    return chatResponseSchema.parse({
      reply: 'Build a checklist, send it to a supplier as a one-time link, and track what comes back here. No account is needed on the supplier’s side.',
      suggestedActions: ['Save a checklist', 'Send a request'],
      escalate: false
    });
  }
  const active = grounding.requests.filter((r) => !r.revoked);
  if (active.length === 0) {
    return chatResponseSchema.parse({
      reply: `${grounding.orgName} doesn’t have any active supplier requests yet. Save a checklist, then send a request to get started.`,
      suggestedActions: ['Save a checklist', 'Send a request'],
      escalate: false
    });
  }
  const needsAttention = active.filter((r) => r.status !== 'Complete');
  const reply = needsAttention.length === 0
    ? `All ${active.length} active supplier request${active.length === 1 ? '' : 's'} for ${grounding.orgName} ${active.length === 1 ? 'is' : 'are'} complete.`
    : `${needsAttention.length} of ${active.length} active supplier request${active.length === 1 ? '' : 's'} for ${grounding.orgName} still need${needsAttention.length === 1 ? 's' : ''} attention: ${needsAttention.map((r) => `${r.supplierName} (${r.percent}%)`).join(', ')}.`;
  return chatResponseSchema.parse({
    reply,
    suggestedActions: ['Check status', 'Send a new request'],
    escalate: false
  });
}

// Deliberately narrower than the consumer off-topic filter: a business account's chat
// has no "visa topics are always on-topic" allowance (there is no business-specific visa
// topic regex to match against), so anything that looks like a different domain entirely
// — including personal visa/embassy questions, which belong on the consumer product — is
// treated as off-topic once the message is long enough to likely be about something else.
const BUSINESS_OFF_TOPIC_RE = /recipe|sport|cricket|football|basketball|music|movie|weather|programming|python|javascript|math|physics|chemistry|history|politics|stock|crypto|bitcoin|relationship|joke|poem|fiction|passport|embassy|schengen|personal visa|visa application/i;

function isBusinessOffTopic(message: string): boolean {
  const words = message.trim().split(/\s+/).length;
  if (words <= 4) return false;
  return BUSINESS_OFF_TOPIC_RE.test(message);
}

interface BusinessProviderConfig {
  name: ProviderName;
  apiKey?: string;
  endpoint: string;
  buildBody(input: ChatRequest, grounding?: BusinessGrounding | null): unknown;
  readReply(body: unknown): string | null;
}

async function businessPostWithTimeout(config: BusinessProviderConfig, input: ChatRequest, grounding?: BusinessGrounding | null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> =
      config.name === 'claude'
        ? { 'content-type': 'application/json', 'x-api-key': config.apiKey ?? '', 'anthropic-version': '2023-06-01' }
        : { 'content-type': 'application/json' };
    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(config.buildBody(input, grounding)),
      signal: controller.signal
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`${config.name} returned ${response.status}: ${detail.slice(0, 300)}`);
    }
    return response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function businessCallProvider(config: BusinessProviderConfig, input: ChatRequest, grounding?: BusinessGrounding | null): Promise<ChatResponse> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const body = await businessPostWithTimeout(config, input, grounding);
      const reply = config.readReply(body);
      if (!reply) throw new Error(`${config.name} response did not include text`);
      return chatResponseSchema.parse({
        reply,
        suggestedActions: ['Check status', 'Send a new request'],
        escalate: false
      });
    } catch (err) {
      lastError = err;
    }
  }
  console.warn('Business AI provider failed, falling back to deterministic response', lastError);
  return { ...businessFallbackReply(input, grounding), degraded: true };
}

const businessClaudeConfig: BusinessProviderConfig = {
  name: 'claude',
  apiKey: process.env.ANTHROPIC_API_KEY,
  endpoint: process.env.CLAUDE_API_URL ?? 'https://api.anthropic.com/v1/messages',
  buildBody: (input, grounding) => ({
    model: process.env.CLAUDE_MODEL ?? 'claude-haiku-4-5-20251001',
    max_tokens: 500,
    system: businessSystemPromptFor(grounding),
    messages: [{ role: 'user', content: input.message }]
  }),
  readReply: (body) => {
    const payload = body as { content?: Array<{ text?: string }> };
    return payload.content?.map((item) => item.text).filter(Boolean).join('\n') ?? null;
  }
};

const businessGeminiConfig: BusinessProviderConfig = {
  name: 'gemini',
  apiKey: process.env.GOOGLE_GEMINI_API_KEY,
  endpoint:
    process.env.GEMINI_API_URL ??
    `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL ?? 'gemini-3.6-flash'}:generateContent?key=${process.env.GOOGLE_GEMINI_API_KEY ?? ''}`,
  buildBody: (input, grounding) => ({
    systemInstruction: { parts: [{ text: businessSystemPromptFor(grounding) }] },
    contents: [{ parts: [{ text: input.message }] }]
  }),
  readReply: (body) => {
    const payload = body as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    return payload.candidates?.[0]?.content?.parts?.map((item) => item.text).filter(Boolean).join('\n') ?? null;
  }
};

export interface BusinessAiProvider {
  chat(input: ChatRequest, grounding?: BusinessGrounding | null): Promise<ChatResponse>;
  health(): HealthStatus;
}

export function createBusinessAiProvider(): BusinessAiProvider {
  // Same gate as the consumer provider below: AI_MOCK=true (the default everywhere this
  // app has been tested this session) always takes the deterministic fallback branch,
  // so a business chat request is exactly as safe to test as everything else — never a
  // real network call to Claude/Gemini unless AI_MOCK is explicitly set to 'false' with
  // a real key present.
  const configured = process.env.AI_MOCK === 'false' && !!(process.env.ANTHROPIC_API_KEY || process.env.GOOGLE_GEMINI_API_KEY);
  return {
    async chat(input, grounding) {
      if (isBusinessOffTopic(input.message)) {
        return chatResponseSchema.parse({
          reply: 'I can only help with document checklists and supplier requests. What can I help you with?',
          suggestedActions: ['Check status', 'Save a checklist'],
          escalate: false
        });
      }
      if (!configured) return { ...businessFallbackReply(input, grounding), degraded: true };
      if (process.env.ANTHROPIC_API_KEY) return businessCallProvider(businessClaudeConfig, input, grounding);
      return businessCallProvider(businessGeminiConfig, input, grounding);
    },
    health: () => (configured ? 'configured' : 'mock')
  };
}

export function createAiProvider(): AiProvider {
  const configured = process.env.AI_MOCK === 'false' && (process.env.ANTHROPIC_API_KEY || process.env.GOOGLE_GEMINI_API_KEY);
  const health = (): HealthStatus => (configured ? 'configured' : 'mock');

  return {
    async chat(input, grounding) {
      // Instant, free answers for the highest-frequency questions — checked
      // first, ahead of the off-topic filter and the AI-configured check, so
      // they never cost a provider call even once AI is live.
      if (grounding?.application && SCORE_QUESTION_RE.test(input.message)) {
        return scoreReply(grounding.application);
      }
      if (HOW_TO_APPLY_RE.test(input.message)) {
        return howToApplyReply(grounding?.application, grounding?.requirements);
      }
      // Reject off-topic queries before spending any AI tokens
      if (isOffTopic(input.message)) {
        return chatResponseSchema.parse({
          reply: "I can only help with visa and immigration questions — things like document requirements, embassy rules, application timelines, and travel eligibility. What visa question can I help you with?",
          suggestedActions: ['Review missing documents', 'Check visa requirements', 'Find a consultant'],
          escalate: false
        });
      }
      if (!configured) return { ...fallbackReply(input, grounding), degraded: true };
      if (process.env.ANTHROPIC_API_KEY) return callProvider(claudeConfig, input, grounding);
      return callProvider(geminiConfig, input, grounding);
    },
    health
  };
}
