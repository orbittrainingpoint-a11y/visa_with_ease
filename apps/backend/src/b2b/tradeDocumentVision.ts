import type { AuditResult, Finding } from '@visaiq/contracts';

// Real multimodal document analysis for the business product, via Gemini — the model
// actually looks at the uploaded file (not just a filename or MIME type) and checks it
// against what a document of that kind conventionally contains. Same approach and same
// AuditResult shape as the consumer app's services/geminiVision.ts (deliberately not
// shared code with it — this is a different domain with a different prompt, and keeping
// them independent means a change to one can never silently affect visa document checks).
//
// What this is, and isn't: a completeness and plausibility check against general,
// widely-used conventions for each document type (what a commercial invoice usually
// states, what a bill of lading usually states, and so on) — not a ruling on whether the
// shipment clears customs. Exact requirements vary by country, product and trade
// agreement, which this cannot know from an image alone, and it says so in its own
// findings when relevant. The requesting company decides what to accept; this never
// approves or certifies a supplier or a shipment.

const VISION_TIMEOUT_MS = Number(process.env.GEMINI_VISION_TIMEOUT_MS ?? 20000);
const VISION_MODEL = process.env.GEMINI_VISION_MODEL ?? process.env.GEMINI_MODEL ?? 'gemini-3.6-flash';

export function isTradeDocumentVisionConfigured(): boolean {
  return process.env.AI_MOCK !== 'true' && Boolean(process.env.GOOGLE_GEMINI_API_KEY);
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    documentTypeMatches: { type: 'BOOLEAN', description: 'Whether the image genuinely appears to be the claimed document type.' },
    score: { type: 'INTEGER', description: '0-100: how complete and legible this single document is for its claimed type.' },
    status: { type: 'STRING', enum: ['excellent', 'attention_needed', 'issues_to_fix'] },
    findings: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING', description: 'short kebab-case slug, e.g. "missing-consignee"' },
          severity: { type: 'STRING', enum: ['pass', 'info', 'warn', 'red_flag'] },
          title: { type: 'STRING' },
          description: { type: 'STRING' },
          confidence: { type: 'INTEGER', description: '0-100' }
        },
        required: ['id', 'severity', 'title', 'description', 'confidence']
      }
    }
  },
  required: ['documentTypeMatches', 'score', 'status', 'findings']
};

const SYSTEM_PROMPT = `You are a document-completeness checker for a business-to-business document collection platform. A company has asked a supplier to upload a specific document as part of an international trade or shipping checklist. You are given the uploaded file, the name of the checklist item, and (if the company wrote one) a short note describing what that item is for.

Look at the actual content of the file and assess it honestly:
- Does it genuinely look like the claimed document? If it's clearly the wrong file (a selfie, a screenshot of something unrelated, a blank page), say so plainly as a red_flag finding.
- Is it legible and complete — not blurry, not cut off, all corners/pages visible?
- Does it contain the information that kind of document conventionally carries? Use these as a guide, not a rigid checklist — adapt to what the checklist item and its note actually describe:
  - Commercial invoice: seller and buyer names/addresses, a description of the goods, quantities, unit prices, a total value and currency, a date.
  - Packing list: a breakdown of what's in each package or container (item, quantity, weight or dimensions), ideally matching an invoice.
  - Bill of lading / airway bill: shipper, consignee, carrier, vessel or flight reference, port or airport of loading and discharge, a container or waybill number.
  - Certificate of origin: exporter, consignee, a statement of the country of origin, and typically a stamp or signature from the issuing body.
  - Customs declaration: a declarant, a description and value of the goods, and a signature or official stamp.
  - Insurance certificate: the insured party, what's covered, an insured value, a policy or certificate number.
  - Licence or permit: the licence/permit number, who it's issued to, and what it authorises.
  - Any other document type: general legibility and whether it plausibly matches what the checklist item and note describe.
- Look for visible signs of digital editing or internal inconsistency — not to make a forgery ruling (you can't; you're not a forensic tool and must never claim to have authenticated anything), but to flag anything a human reviewer should look at more closely: mismatched fonts or alignment between fields, a region with different resolution or compression than the rest of the page, visible editing-software artifacts, or a photo of a screen where a physical original would be expected. If you see none of these, don't invent one.

Never invent or guess a value you cannot actually see — if a field isn't visible or legible, say that in a finding instead of assuming it's present. This is an automated completeness and plausibility check only. It is never a ruling on customs clearance, regulatory compliance, or HS/tariff code accuracy — those depend on the exact country, product and trade agreement involved, which cannot be determined from an image alone. If the document type itself makes this especially relevant (e.g. a certificate of origin or customs declaration), say so explicitly in a finding rather than silently omitting it. The requesting company makes the final call on whether to accept the document.

Return findings as a short, specific list (3-6 items is typical). Score and status must be consistent with the findings you list.`;

interface TradeVisionResult {
  documentTypeMatches: boolean;
  score: number;
  status: AuditResult['status'];
  findings: Finding[];
}

async function callTradeDocumentVision(itemTitle: string, itemNote: string | undefined, imageBase64: string, mimeType: string): Promise<TradeVisionResult> {
  const apiKey = process.env.GOOGLE_GEMINI_API_KEY;
  const endpoint = process.env.GEMINI_API_URL
    ?? `https://generativelanguage.googleapis.com/v1beta/models/${VISION_MODEL}:generateContent?key=${apiKey ?? ''}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);
  try {
    const promptText = itemNote
      ? `Checklist item: "${itemTitle}". What the company says this is for: "${itemNote}". Analyze this file.`
      : `Checklist item: "${itemTitle}". Analyze this file.`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{
          parts: [
            { text: promptText },
            { inline_data: { mime_type: mimeType, data: imageBase64 } }
          ]
        }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          temperature: 0.1
        }
      }),
      signal: controller.signal
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Gemini trade-document vision returned ${response.status}: ${body.slice(0, 300)}`);
    }
    const body = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join('') ?? '';
    if (!text) throw new Error('Gemini trade-document vision response had no text content');
    const parsed = JSON.parse(text) as TradeVisionResult;
    if (typeof parsed.score !== 'number' || !Array.isArray(parsed.findings)) {
      throw new Error('Gemini trade-document vision response did not match the expected shape');
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Returns a real AuditResult from Gemini's actual look at the document, or null if vision
 * isn't configured or the call failed — callers should treat null as "no automated check
 * ran" (shown as such to the user), never as a fabricated pass.
 */
export async function analyzeTradeDocument(input: {
  documentId: string;
  itemTitle: string;
  itemNote?: string;
  imageBase64: string;
  mimeType: string;
}): Promise<AuditResult | null> {
  if (!isTradeDocumentVisionConfigured()) return null;
  try {
    const result = await callTradeDocumentVision(input.itemTitle, input.itemNote, input.imageBase64, input.mimeType);
    const score = Math.max(0, Math.min(100, Math.round(result.score)));
    const findings: Finding[] = result.findings.map((f, i) => ({
      id: f.id || `trade-finding-${i}`,
      severity: f.severity,
      title: f.title,
      description: f.description,
      confidence: Math.max(0, Math.min(100, Math.round(f.confidence)))
    }));
    if (!result.documentTypeMatches && !findings.some((f) => f.severity === 'red_flag')) {
      findings.unshift({
        id: 'document-type-mismatch',
        severity: 'red_flag',
        title: `Doesn't look like "${input.itemTitle}"`,
        description: 'The uploaded file does not appear to match this checklist item. Double-check the right file was selected.',
        confidence: 80
      });
    }
    return {
      documentId: input.documentId,
      documentType: input.itemTitle,
      score,
      status: result.status,
      findings,
      generatedAt: new Date().toISOString()
    };
  } catch (err) {
    console.warn('Gemini trade-document vision failed — no automated check for this upload', err);
    return null;
  }
}
