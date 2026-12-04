// Visa product catalog for the app.visawithease.com marketplace.
//
// PLACEHOLDER PRICING, real visa facts. Prices and our own processing-time/service framing below
// are examples — nothing here has been confirmed with a real vendor yet, swap pricing for real
// vendor-provided numbers before taking real payments. But entry type, validity, stay length and
// which visa categories exist per destination are modeled on each country's actual rules for an
// Indian passport holder (TOURIST_CONTENT/STUDENT_CONTENT below); every other nationality (see
// NATIONALITY_CODES) starts from that same template, then gets a real, researched override
// wherever its actual treatment differs materially (NATIONALITY_OVERRIDES below — visa-free
// exemptions India doesn't have, e-visa routes that don't work the same way, or documented much
// higher refusal rates). That override set is deliberately not exhaustive: research covered the
// highest-likelihood cases (Gulf e-visa eligibility, ASEAN exemptions, Schengen/UK/Gulf scrutiny
// patterns), not all 17 nationalities × 23 destinations — a pair with no override listed is still
// an unverified template copy of India's numbers, not a confirmed match. Not every destination
// offers every category: a short-stay e-visa country
// (UAE, Thailand, …) realistically can't offer a "Super Express" option on an embassy-route
// destination (Schengen, UK, …), and student visas only exist for the handful of countries people
// actually study in. Getting these distinctions right matters more than the pricing does — this
// is the part a real user could be misled by. Re-verify against the destination's actual
// immigration authority before this goes anywhere near real money.
//
// Images are real photographs served from Wikimedia Commons (stable, verified URLs — not
// generated or guessed), used under their original Commons licence. Swap for licensed photography
// whenever the business has its own.
//
// Not Firestore-backed: there's no catalog admin UI in this phase, so editing destinations/prices
// means editing this file and redeploying.

export type VisaCategory = 'tourist' | 'business' | 'student';

export interface VisaSku {
  skuCode: string;
  destination: string;       // display name, matches what the search form sends
  region: string;
  nationality: string;       // who this SKU is for
  category: VisaCategory;
  categoryLabel: string;
  tier: string;              // a category-specific variant key: speed tier for tourist, entry type for business, 'standard' for student
  tierLabel: string;
  stayDays: number;
  validityDays: number;
  entryType: 'single' | 'multiple';
  processingDays: string;    // e.g. "3-4" or "15-20" — a range in days, not always a single number
  price: number;
  currency: string;
  documents: string[];
  howToApply: string[];
  importantThings: string[];
  imageUrl: string;          // card-sized photo
  imageUrlLarge: string;     // hero-banner-sized photo
}

type RouteType = 'evisa' | 'embassy';

interface TouristTier {
  tier: string;
  label: string;
  processingDays: string;
  price: number;
}

interface DestinationProfile {
  code: string;
  name: string;
  region: string;
  routeType: RouteType;
  imageUrl: string;
  imageUrlLarge: string;
  tourist: {
    tiers: TouristTier[];
    stayDays: number;
    validityDays: number;
    entryType: 'single' | 'multiple';
  };
  business: {
    processingDays: string;
    stayDays: number;
    validityDays: number;
    /** Some destinations' consumer business-visa product only comes one way (e.g. the US/Canada
     *  routes below already issue long-validity multi-entry visas — there's no separate
     *  "single entry" product to sell alongside it). */
    entry: { single?: number; multiple?: number };
  };
  student?: {
    price: number;
    processingDays: string;
    validityDays: number;
  };
}

interface CategoryContent {
  documents: string[];
  howToApply: string[];
  importantThings: string[];
}

const TOURIST_DOCS = ['First page of passport', 'Last page of passport (if applicable)', 'A passport-style photograph'];
const STUDENT_DOCS = [
  'First page of passport',
  'A passport-style photograph',
  'Offer/admission letter from the institution',
  'Proof of funds (bank statement or sponsor letter)',
  'Academic transcripts',
  'English proficiency test result (IELTS/TOEFL), where required',
];

// Real, destination-specific tourist-visa content for an Indian passport holder — researched
// against official e-visa/immigration portals, embassy and VFS checklists, and reputable
// visa-information sources (not every figure below could be checked against a primary source;
// where something is genuinely disputed between sources, that uncertainty is called out directly
// in "important things" rather than presented as settled fact). Business and student content is
// derived from this by contentFor() below, not duplicated per destination — see its comment.
const TOURIST_CONTENT: Record<string, CategoryContent> = {
  AE: {
    documents: [
      'Passport valid at least 6 months from the arrival date, with 2 blank pages',
      'Two recent passport-size photos on a white background',
      'Confirmed return or onward flight ticket',
    ],
    howToApply: [
      'Apply through an authorized e-visa channel, registered travel agent, or airline portal',
      'Upload your passport and photo, then pay the government fee online',
      "The e-visa is emailed to you, usually within the tier's stated processing window",
    ],
    importantThings: [
      'Carry both a printed and a digital copy of the e-visa alongside your passport',
      'Incomplete or incorrect submissions are a common cause of rejection, and the fee is not refunded',
      'Apply at least 2-4 weeks before travel for standard processing',
    ],
  },
  SA: {
    documents: [
      'Passport valid at least 6 months with 2 blank pages',
      'A recent passport-style photo',
      'Confirmed travel itinerary and hotel reservation',
      'Bank statement showing sufficient funds',
    ],
    howToApply: [
      'If you hold a valid US, UK, or Schengen visa with an entry stamp: apply online, upload documents, and pay the fee — approval is usually emailed within a few days',
      'If not: apply for a regular visit visa through your nearest Saudi Embassy or Consulate instead, which is a slower, non-instant process',
    ],
    importantThings: [
      "Direct e-visa eligibility is generally limited to applicants who already hold a valid US, UK, or Schengen visa with an entry stamp — most first-time Indian applicants won't qualify for the instant e-visa route",
      'Without one of those visas, you typically need a regular visit visa through the embassy/consulate, which takes longer and is not self-serve online',
      'A tourist visa permits Umrah but not Hajj, which has its own separate process',
    ],
  },
  QA: {
    documents: [
      'Passport valid at least 6 months from arrival',
      'Recent passport-size photo on a white background',
      'Proof of accommodation (hotel booking)',
      'Proof of funds (bank statement) and a return ticket',
    ],
    howToApply: [
      'Many travelers qualify for visa-free entry or visa-on-arrival for short tourist stays — check current eligibility for your nationality first',
      'If pre-approval is needed, register on the official Hayya platform, upload documents, and pay the fee',
      'Approval is typically emailed within 3-7 business days',
    ],
    importantThings: [
      'Confirm current visa-free/visa-on-arrival eligibility for your nationality before assuming pre-approval is required — rules have changed more than once in recent years',
      'Carry both digital and printed copies of any approval',
    ],
  },
  OM: {
    documents: [
      'Passport valid at least 6 months beyond entry',
      'Scanned passport bio page and a recent photo',
      'Confirmed travel itinerary',
      'Bank statements (last 3-6 months) showing sufficient funds',
    ],
    howToApply: [
      'Apply online via the official Oman e-visa portal',
      'Create an account, complete the form, upload documents and photo, then pay the fee',
      'Approval arrives by email — print it to carry with your passport, and track the application online with your passport number',
    ],
    importantThings: [
      'Visa-on-arrival is no longer available for most nationalities, so the e-visa must be arranged before travel',
      'Applications are online-only — the embassy does not accept physical/paper tourist visa applications',
    ],
  },
  BH: {
    documents: [
      'Passport valid at least 6 months',
      'Passport-size photo',
      'Return flight ticket and proof of accommodation',
      'Bank statement showing sufficient funds',
    ],
    howToApply: [
      'Complete the application on the official Bahrain eVisa portal',
      'Upload documents and pay the fee by card',
      'The eVisa is emailed once approved, typically within 3-5 business days (minimum around 72 hours) — apply at least two weeks before departure',
    ],
    importantThings: [
      'There is no visa-free entry for most nationalities — a visa is mandatory',
      'Travelers who already hold a valid Schengen/US visa or US green card may instead qualify for visa-on-arrival',
      'Keep both digital and printed copies of the approval',
    ],
  },
  TR: {
    documents: [
      'Passport valid at least 180 days beyond the intended stay',
      'Two recent 2.5x2.5cm white-background photos',
      'Travel/medical insurance (minimum EUR 30,000 coverage is commonly required)',
      'Confirmed itinerary or return ticket',
    ],
    howToApply: [
      'Complete the online e-visa form, upload documents, and complete identity/security verification',
      'Pay the fee online — approval is typically emailed within 4-10 business days',
      'Some applicants are instead routed to a sticker visa processed through a visa application center rather than the pure e-visa',
    ],
    importantThings: [
      'There is no visa-on-arrival for Indian citizens — the visa must be secured before departure',
      'Exact permitted stay length and multi-entry validity are decided case-by-case by the issuing consulate',
      'Transiting Istanbul airport onward may separately require an e-Transit visa',
    ],
  },
  EU: {
    documents: [
      'Passport valid at least 3 months beyond the trip, with 2 blank pages, plus any previous passports showing prior Schengen visas',
      'One recent 5x3.5cm color photo on a white background',
      'Travel medical insurance covering the whole Schengen area, minimum EUR 30,000, for the full trip duration',
      'Confirmed round-trip flight itinerary and accommodation bookings for every night of the stay',
      'Last 3-6 months of bank statements, income tax returns, and an employer NOC/leave letter (or business proof if self-employed)',
      'An invitation letter if staying with family or friends',
    ],
    howToApply: [
      'Apply at the Visa Application Centre for the country that is your main destination (or first entry point if time is split evenly), ideally 15+ days before travel and no more than 6 months ahead',
      'Complete the online application form and pay the visa fee plus the centre’s service fee',
      'Book and attend an in-person biometrics appointment (fingerprints are reusable for 59 months from a prior Schengen application)',
      'Submit your documents in person — they are not accepted by email or fax',
      'Track the application online, then collect your passport in person or by courier',
    ],
    importantThings: [
      'The 90/180-day rule applies: no more than 90 days in the Schengen area within any rolling 180-day period',
      'Apply through the consulate of the country you’ll spend the most nights in, not any Schengen country of convenience',
      'The visa fee is non-refundable even if the application is rejected',
      'First-time applicants are typically issued a single or double-entry visa; frequent, visa-compliant travelers may later get multi-entry visas valid up to 5 years',
      'Processing is commonly around 15 business days but can extend to 30-45 days in peak season',
    ],
  },
  GB: {
    documents: [
      'Valid passport (and all previous passports) with at least one blank page',
      'A recent digital photo meeting UK photo specifications, uploaded during the online application',
      'Bank statements and payslips/income tax returns showing sufficient funds',
      'Proof of accommodation and a day-by-day travel itinerary',
      'Proof of ties to India: an employer leave-approval letter, property documents, or business registration if self-employed',
    ],
    howToApply: [
      'Apply online at the UK government’s own visa portal, no earlier than 3 months before travel — each family member needs a separate application',
      'Pay the visa fee online in advance',
      'Book and attend a biometrics appointment at a UK Visa Application Centre',
      'Standard processing is 15-20 working days; a paid Priority (5-day) or Super Priority (next-day) service is available',
    ],
    importantThings: [
      'A Standard Visitor visa is commonly issued for 6 months, though longer multi-entry validity (2, 5 or 10 years) can be granted at the caseworker’s discretion',
      'Documents not already in English/Welsh need a certified translation',
      'The UK High Commission itself does not process applications — the Visa Application Centre handles submission and biometrics only',
      'A visitor visa does not permit work, long-term study, or claiming public funds',
    ],
  },
  CH: {
    documents: [
      'Passport, photo, and travel insurance meeting the same Schengen-wide requirements as other Schengen applications',
      'A signed statement covering your travel dates and purpose',
      'A list of all co-travelers plus confirmed intra-Schengen transport bookings if visiting multiple countries',
      'Confirmed hotel bookings or package-tour confirmation for the full stay',
      'A formal invitation letter from the host if visiting family or friends',
    ],
    howToApply: [
      'Complete the online Visa Application Form before an appointment can be booked',
      'Book and attend biometrics in person — fingerprints are required at every application regardless of prior captures',
      'Submit only the documents on the official checklist for your specific visa category',
      'Processing is typically 7-10 working days after submission; apply at least 2 weeks ahead, and no more than 180 days before travel',
    ],
    importantThings: [
      'The same 90/180-day Schengen rule applies',
      'The embassy can request additional documents or a personal interview — a complete checklist doesn’t guarantee approval',
      'The visa fee is non-refundable regardless of outcome',
    ],
  },
  TH: {
    documents: [
      'Passport valid at least 6 months beyond the travel date',
      'Recent digital passport-style photo',
      'Confirmed round-trip or onward flight ticket',
      'Proof of accommodation for the full stay and proof of sufficient funds',
    ],
    howToApply: [
      'Apply only via the official e-visa portal or an authorized visa service — not third-party sites',
      'Upload documents and pay the fee online; processing commonly takes up to 14 working days, so apply 3-4 weeks ahead',
      'Separately complete Thailand’s Digital Arrival Card online within 3 days before arrival',
    ],
    importantThings: [
      'Entry requirements have shifted more than once recently for several nationalities — confirm current visa-free/e-visa/visa-on-arrival status for your nationality before assuming an e-visa is required',
      'Visa-on-arrival remains available at some entry points as an alternative for eligible travelers',
    ],
  },
  VN: {
    documents: [
      'Passport valid at least 6 months with at least one blank page (the physical original is needed at entry, not just the scan)',
      'Passport bio-data page scan and a portrait photo',
      'Your accommodation address in Vietnam',
      'Proof of onward travel',
    ],
    howToApply: [
      'Apply at the official e-visa portal',
      'Enter your personal, passport, travel and accommodation details, upload the passport scan and photo, and pay online by card',
      'Processing is typically 3-5 working days after submission and payment',
    ],
    importantThings: [
      'There is no visa-free entry for Indian citizens on mainland Vietnam',
      'Entry type and exact validity can vary by the specific e-visa issued — confirm single vs multiple entry on your approval before travel',
      'Entry must be through an approved port of entry — check the current list before finalizing your itinerary',
    ],
  },
  MY: {
    documents: [
      'Passport scan and a recent photo',
      'Proof of onward/return travel via an approved route',
      'Proof of accommodation and proof of sufficient funds',
    ],
    howToApply: [
      "Apply online via Malaysia's official immigration e-visa system",
      'Choose eNTRI or eVisa depending on your planned stay and entry point (see Important things)',
      'The outcome is delivered electronically — print and carry it with your passport',
    ],
    importantThings: [
      'eNTRI allows a shorter stay (up to 15 days) and restricts entry/exit to specific points — confirm the current approved list before booking flights',
      'eVisa allows a longer stay (up to 30 days) without that entry-point restriction',
      'Returning via a non-approved route is a common cause of problems at the border on an eNTRI entry',
    ],
  },
  SG: {
    documents: [
      'Passport valid at least 6 months',
      'Two recent passport-size photographs',
      'Proof of sufficient funds (bank or salary statements; salary slips and employment ID if employed)',
      'Onward/return air ticket and accommodation proof',
      'English translations for any non-English supporting documents',
    ],
    howToApply: [
      'Visa-on-arrival generally isn’t available — a visa must be arranged before travel',
      'Apply through an authorized visa agent rather than a self-serve government portal — check the current authorized-agent list',
      'Apply no earlier than 30 days before travel; processing is typically 3-5 working days once documents are complete',
    ],
    importantThings: [
      'This is an agent-mediated process, not an instant self-serve e-visa, so build in extra time compared to other destinations',
      "The government fee is separate from the visa agent's own service fee",
    ],
  },
  LK: {
    documents: [
      'Regular passport valid at least 6 months from arrival',
      'Confirmed return or onward flight ticket',
      'Proof of accommodation for the stay',
    ],
    howToApply: [
      'Apply online at the official ETA portal before travel — avoid third-party sites',
      'The tourist ETA is currently free for eligible nationalities including India',
      'Approval is typically issued within minutes to a few hours by email',
    ],
    importantThings: [
      'The ETA is double-entry, not unlimited multiple-entry — a second visit is allowed within the original 30-day window, not a fresh 30 days each time',
      'Stay extensions beyond 30 days are possible for a fee, filed in Sri Lanka',
    ],
  },
  JP: {
    documents: [
      'Passport with at least 2 blank pages',
      "One recent passport photo meeting the visa application centre's exact size specification (confirm locally — it varies slightly by centre)",
      'Bank statements for the last 3-6 months and income tax returns',
      'Confirmed flight itinerary and hotel booking',
    ],
    howToApply: [
      'Applications go through a Japan Visa Application Centre rather than a self-serve portal, for both the e-visa and the traditional sticker visa',
      "Book an appointment, submit the document set, and pay the visa fee plus the centre's service fee",
      'The e-visa route covers single-entry stays up to 90 days for short-term tourism',
    ],
    importantThings: [
      'The e-visa is single-entry only — frequent travelers needing multiple entries still need the traditional sticker-visa route',
      'Exact document requirements vary by which visa application centre you use — confirm the current checklist for your city',
    ],
  },
  KR: {
    documents: [
      'Passport, passport photos, and a signed application form',
      'Bank statement for the last 6 months',
      'Income tax returns or business proof if self-employed',
      'Flight itinerary and hotel booking',
    ],
    howToApply: [
      'Submitted in person at an authorized visa application centre — there is no e-visa or visa-on-arrival for most nationalities',
      'Standard processing is commonly around 10 working days, though it can run longer',
    ],
    importantThings: [
      "India is not eligible for Korea's K-ETA — this is a standard visa application requiring physical document submission, not an electronic travel authorization",
      "The consulate can request additional documents beyond the standard checklist at its discretion",
    ],
  },
  AU: {
    documents: [
      'Valid passport and passport-size photographs',
      'Evidence of ties to India (family, job, property) and funds for the trip',
      'A genuine temporary entrant intent, demonstrated through the application itself',
    ],
    howToApply: [
      "Apply fully online through Australia's ImmiAccount portal — there's no paper or consulate submission for most applicants",
      'Lodge the application, pay the fee, and upload supporting documents; a biometric appointment is only requested case-by-case',
    ],
    importantThings: [
      'Processing time is highly variable, from under two weeks to several weeks in peak season — apply well ahead of your travel dates rather than expecting a fixed turnaround',
      'Often issued multi-entry, with validity commonly up to a year, decided case-by-case by the visa officer',
      'Genuine Temporary Entrant intent is a real assessment factor — weak ties to your home country are a genuine rejection risk',
    ],
  },
  EG: {
    documents: [
      'Passport valid at least 6 months with 2 blank pages',
      'A digital passport-style photo',
      'Confirmed return or onward flight ticket and hotel booking',
      'Bank statement or other proof of funds',
    ],
    howToApply: [
      'Apply via the official e-visa portal at least 7 days before departure',
      'Upload your passport bio page and photo, then pay the fee online',
      'The e-visa is emailed — print it to carry with your passport',
    ],
    importantThings: [
      'Confirm current e-visa eligibility for Indian passport holders on the official portal before applying — sources differ on whether individual (non-group) Indian applicants are currently eligible',
      'There is no visa-on-arrival for Indian citizens',
    ],
  },
  KE: {
    documents: [
      'Passport valid at least 6 months with one blank page',
      'A digital passport photo',
      'Proof of travel arrangements (flights) and proof of funds',
    ],
    howToApply: [
      "Apply through Kenya's official eTA portal at least 2 weeks before travel",
      'Submit the application and pay online — the eTA is emailed once approved',
    ],
    importantThings: [
      'Kenya replaced both its e-visa and visa-on-arrival with this single eTA system — there is no other entry route for ordinary passport holders',
      'Confirm the current validity window and fee on the official portal, as both have changed more than once recently',
    ],
  },
  TZ: {
    documents: [
      'Passport valid at least 6 months with one blank page',
      'A digital passport photo and passport scan',
      'Proof of travel reason/itinerary',
    ],
    howToApply: [
      'Apply online, choosing single or multiple entry',
      'Pay the visa fee online and receive approval by email',
    ],
    importantThings: [
      'The e-visa cannot be extended once issued — a new application is needed to stay longer',
      'Confirm the current fee on the official portal before applying, as third-party figures vary widely',
    ],
  },
  US: {
    documents: [
      'Passport valid well beyond the intended stay',
      'Completed DS-160 online form confirmation page (printed, with barcode)',
      'Visa appointment confirmation letter',
      'A visa photo meeting the US specification, if not already uploaded in the DS-160',
    ],
    howToApply: [
      'Complete the DS-160 form online and pay the visa fee',
      'Schedule an interview at your nearest US Embassy or Consulate',
      'Attend the in-person interview and biometrics — the consular officer decides on the spot in most cases',
    ],
    importantThings: [
      "This is not an e-visa — it's an in-person embassy interview process, and interview wait times can vary enormously by consulate and season, so factor this into trip planning well in advance",
      'Visa validity and permitted multiple-entry duration vary by nationality under US reciprocity schedules — check the current reciprocity table for your passport',
      'Holding a visa does not guarantee entry — the final decision is made at the port of entry',
    ],
  },
  CA: {
    documents: [
      'Passport valid at least 6 months beyond the planned stay',
      'Completed visitor visa application form',
      'Proof of funds and a travel itinerary',
      'Biometrics (fingerprints and photo)',
    ],
    howToApply: [
      "Apply online through Canada's official immigration portal",
      'Pay the visa fee and the biometrics fee, then book a biometrics appointment at a nearby visa application centre',
      'The visa must be obtained before departure — it cannot be arranged on arrival',
    ],
    importantThings: [
      'Applicants who currently hold a valid US visa, or held a Canadian visitor visa within the past 10 years, may qualify for a lighter electronic authorization instead of the full visa — check eligibility before applying for the standard route',
      'Biometrics given in the last 10 years may be reusable',
      'Often issued multi-entry, valid up to 10 years or passport expiry, whichever comes first',
    ],
  },
  BR: {
    documents: [
      'Passport valid at least 6 months beyond the stay',
      'Passport photos',
      'Confirmed travel itinerary and proof of funds',
      'Any prior Indian visa history, if requested',
    ],
    howToApply: [
      "Submit the application through the Brazilian Embassy's e-consular system or the relevant Consulate-General for your location — this is not a self-serve e-visa for most passport holders",
      'Processing takes longer than a typical e-visa destination — confirm the current timeline with the embassy',
    ],
    importantThings: [
      'Confirm current visa requirements directly with the embassy before applying — some e-visa services advertised online are not actually available to Indian citizens',
      'Stay is typically capped at 90 days, and no paid local work is permitted',
    ],
  },
};

// Student-visa content for the 5 destinations people actually study in — a genuinely different
// product from the tourist visa above (different documents, different process), not a relabeled
// copy of it.
const STUDENT_CONTENT: Record<string, CategoryContent> = {
  EU: {
    documents: [
      'Letter of admission from the institution',
      'Proof of accommodation for the study period',
      'Proof of financial means covering tuition and living costs for the course duration',
      'Academic transcripts and qualification certificates',
      'Health/travel insurance valid for the full stay',
    ],
    howToApply: [
      "Apply for a national (type D) student visa through the consulate of the specific country where you'll study, not a generic Schengen visa",
      'Book a visa appointment, submit the document set, and attend biometrics',
      'Processing varies by country — apply several weeks before your course start date',
    ],
    importantThings: [
      'Each Schengen country runs its own national student-visa process with its own document checklist beyond this general list — confirm specifics with that country’s consulate',
      'A student visa is for the specific course and institution named in your application — a change requires informing the authorities',
    ],
  },
  GB: {
    documents: [
      'Confirmation of Acceptance for Studies (CAS) reference number from the licensed sponsor institution, used within 6 months of issue',
      'Proof of funds for tuition and living costs',
      'A negative TB test certificate (mandatory for Indian applicants on courses longer than 6 months)',
      'Academic transcripts and, where required, an English-proficiency test result',
    ],
    howToApply: [
      'Apply online once you have your CAS number',
      'Pay the Immigration Health Surcharge as part of the application',
      'Book and attend a biometrics appointment at a visa application centre',
    ],
    importantThings: [
      "This is a genuinely different product from the Visitor visa — don't reuse visitor-visa document expectations",
      'The TB test is specifically required for Indian applicants on longer courses — confirm the current validity period for the certificate',
    ],
  },
  US: {
    documents: [
      "Form I-20, signed by the student and the school's Designated School Official",
      'SEVIS I-901 fee payment receipt',
      'DS-160 confirmation page',
      'Proof of financial support covering tuition and living costs',
      'Academic transcripts and admission letter',
    ],
    howToApply: [
      'Get the I-20 from your SEVP-certified school first',
      'Pay the SEVIS fee only after receiving the I-20, then complete the DS-160 and pay the separate visa fee',
      'Schedule and attend the visa interview',
    ],
    importantThings: [
      'The SEVIS fee and the visa (MRV) fee are two separate payments — both are required',
      'Do not pay the SEVIS fee before you have your I-20 in hand',
    ],
  },
  // Note: a full/partial US entry suspension currently applies to some nationalities (see
  // NATIONALITY_OVERRIDES — US|Myanmar, US|Nigeria) and overrides this content with a much more
  // prominent caveat for those specific passport holders.
  CA: {
    documents: [
      'Unconditional letter of acceptance from a Designated Learning Institution',
      'A Provincial Attestation Letter (mandatory since January 2025, with limited exceptions)',
      'Proof of funds covering tuition and living costs (a Guaranteed Investment Certificate or equivalent bank proof)',
      'Biometrics, and an upfront medical exam if applicable',
    ],
    howToApply: [
      "Secure your institution's acceptance and the Provincial Attestation Letter first",
      'Apply online with the full document set',
      'Complete biometrics at a visa application centre, unless reusing a valid set from the last 10 years',
    ],
    importantThings: [
      'The Provincial Attestation Letter requirement is recent — confirm your institution and province currently require it',
      'Apply at least 3 months before your course start date',
      'Study-permit approval rates have fallen sharply and become more volatile across most nationalities since 2025 — a well-documented, complete application matters more than ever, and approval is far from guaranteed regardless of nationality',
    ],
  },
  AU: {
    documents: [
      'Confirmation of Enrolment (CoE) from a CRICOS-registered institution',
      'A Genuine Temporary Entrant statement',
      'Overseas Student Health Cover (OSHC), purchased for the full intended stay before applying',
      'Proof of financial capacity for tuition and living costs',
      'English-proficiency test results and academic transcripts',
    ],
    howToApply: [
      'Apply online through ImmiAccount, the same portal as the visitor visa, once you have your CoE',
      'Purchase OSHC before submitting the application',
    ],
    importantThings: [
      'This is a genuinely different product from the Visitor visa — document list, fees, and the evidentiary bar for genuine study intent are all distinct',
      'Cost-of-living and tuition-fund thresholds are reviewed periodically — confirm the current figure before applying',
      'Australia assigns each source country an evidence level under its Simplified Student Visa Framework, which sets how much financial/English-proficiency evidence is expected — India was moved to the highest-scrutiny level in January 2026 alongside Nepal, Bangladesh and Bhutan, so a thorough, well-documented application matters more than it used to',
    ],
  },
};

/** A handful of destinations need one extra business-specific document or caveat beyond the
 *  generic set (invitation letter, company ID/registration, cover letter) — only where research
 *  actually surfaced something different, not invented for every destination. */
const BUSINESS_EXTRA_DOCS: Record<string, string[]> = {
  SA: ['Employer no-objection certificate (NOC), in addition to the standard business documents'],
};
const BUSINESS_EXTRA_IMPORTANT: Record<string, string[]> = {
  MY: ['A business visit beyond a short meeting may need a separate, non-e-visa process — confirm with the Malaysian High Commission.'],
};
const GENERIC_BUSINESS_NOTE = 'A business visa does not permit taking up paid local employment — it covers meetings, conferences and other short-term business activity only.';

// ── Per-nationality overrides ──────────────────────────────────────────────────────────────────
// Everything above (TOURIST_CONTENT etc.) was researched for an Indian passport holder; the file's
// own disclaimer says every other nationality just mirrors that as an unverified template. These
// overrides are the result of actually researching the other 17 nationalities against India's
// content and keeping only what came back as a real, reasonably-confident difference — not
// filling in all 17 × 23 destination pairs (that would need far more research than was practical
// in one pass; see each research batch's own "not checked" lists). Anywhere not listed here still
// honestly falls back to the unverified India-based template, exactly as before.
//
// Three kinds of finding, three override shapes. Each carries its own `categories` list rather
// than a kind-wide default, because the same destination+nationality pair can need a DIFFERENT
// note per category — a tourist visa-free exemption says nothing about the student-visa process,
// and a tourist/business refusal-rate statistic shouldn't be silently reused as if it measured
// student-visa refusals too (different visa class, different applicant pool).
//  - visaFree: the destination is genuinely visa-free (or near enough — an arrival card, no visa
//    at all) for this nationality, unlike India. We still sell the product (someone might want a
//    longer stay or a different purpose than what's visa-free), but it would be dishonest to NOT
//    say so up front — this prepends a prominent, un-missable first bullet. Tourist only, almost
//    always: a visa-free tourism exemption doesn't carry over to business or study.
//  - eligibility: the e-visa/self-serve route plain doesn't work the way it does for India — a
//    different, usually slower, sponsor-mediated, or differently-documented process applies.
//  - scrutiny: same process and documents as India, but a documented, materially higher refusal
//    rate or heavier screening — doesn't change what to do, but it's dishonest to leave out.
type OverrideKind = 'visaFree' | 'eligibility' | 'scrutiny';
interface NationalityOverride { kind: OverrideKind; note: string; categories: VisaCategory[] }
// Key: "<destCode>|<nationality>" — value: one or more overrides for that pair (one per category
// they apply to, since the right wording often differs by category even for the same underlying fact).
const NATIONALITY_OVERRIDES: Record<string, NationalityOverride[]> = {
  // China: several mutual visa-free exemptions India doesn't have.
  'AE|China': [{ kind: 'visaFree', categories: ['tourist'], note: 'UAE and China have a mutual visa-free exemption for ordinary passports (up to 90 days within 180) — most Chinese travelers won’t need to buy a visa for this trip at all. This product is only useful for a stay or purpose beyond what’s visa-free; confirm your plans don’t already qualify before purchasing.' }],
  'QA|China': [{ kind: 'visaFree', categories: ['tourist'], note: 'Qatar and China have a mutual visa-free exemption (up to 30 days) — most Chinese travelers won’t need this product. Confirm your trip doesn’t already qualify for visa-free entry before purchasing.' }],
  'SG|China': [{ kind: 'visaFree', categories: ['tourist'], note: 'Singapore and China have had a mutual visa exemption since February 2024 (up to 30 days) — most Chinese travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'TH|China': [{ kind: 'visaFree', categories: ['tourist'], note: 'Thailand and China have had a mutual visa exemption since March 2024 (up to 30 days, within a 90-in-180 cap) — most Chinese travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'MY|China': [{ kind: 'visaFree', categories: ['tourist'], note: 'Malaysia and China have had a mutual visa exemption since July 2025 (up to 30 days, within a 90-in-180 cap) — most Chinese travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  // Philippines: ASEAN visa-free access.
  'TH|Philippines': [{ kind: 'visaFree', categories: ['tourist'], note: 'Philippine passport holders get visa-free entry to Thailand under the ASEAN arrangement (commonly 30 days, sometimes longer — confirm the current allowance) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'VN|Philippines': [{ kind: 'visaFree', categories: ['tourist'], note: 'Philippine passport holders get visa-free entry to Vietnam under the ASEAN arrangement (commonly up to 21 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'MY|Philippines': [{ kind: 'visaFree', categories: ['tourist'], note: 'Philippine passport holders get visa-free entry to Malaysia under the ASEAN arrangement (up to 30 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'SG|Philippines': [{ kind: 'visaFree', categories: ['tourist'], note: 'Philippine passport holders get visa-free entry to Singapore under the ASEAN arrangement (up to 30 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  // Bhutan: visa-free/lighter access at a couple of Southeast Asian destinations.
  'TH|Bhutan': [{ kind: 'visaFree', categories: ['tourist'], note: 'Bhutanese passport holders get visa-free entry to Thailand (up to 60 days, since July 2024, extendable locally) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'SG|Bhutan': [{ kind: 'visaFree', categories: ['tourist'], note: 'Bhutanese passport holders only need Singapore’s online SG Arrival Card, not a visa — this product is not needed for an ordinary tourist visit. Confirm this before purchasing.' }],
  // Indonesia: ASEAN visa-free access.
  'TH|Indonesia': [{ kind: 'visaFree', categories: ['tourist'], note: 'Indonesian passport holders get visa-free entry to Thailand under the ASEAN arrangement (around 30 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'MY|Indonesia': [{ kind: 'visaFree', categories: ['tourist'], note: 'Indonesian passport holders get visa-free entry to Malaysia under the ASEAN arrangement (around 30 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'SG|Indonesia': [{ kind: 'visaFree', categories: ['tourist'], note: 'Indonesian passport holders get visa-free entry to Singapore under the ASEAN arrangement (around 30 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  // Vietnam (as a nationality): ASEAN visa-free access.
  'TH|Vietnam': [{ kind: 'visaFree', categories: ['tourist'], note: 'Vietnamese passport holders get visa-free entry to Thailand under the ASEAN arrangement (around 30 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'MY|Vietnam': [{ kind: 'visaFree', categories: ['tourist'], note: 'Vietnamese passport holders get visa-free entry to Malaysia under the ASEAN arrangement (around 30 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'SG|Vietnam': [{ kind: 'visaFree', categories: ['tourist'], note: 'Vietnamese passport holders get visa-free entry to Singapore under the ASEAN arrangement (around 30 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  // Myanmar: visa-free/lighter access at a few Southeast Asian destinations.
  'TH|Myanmar': [{ kind: 'visaFree', categories: ['tourist'], note: 'Myanmar passport holders get visa-free entry to Thailand (up to 14 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'SG|Myanmar': [{ kind: 'visaFree', categories: ['tourist'], note: 'Myanmar passport holders get visa-free entry to Singapore (around 30 days) — most travelers won’t need this product. Confirm your trip doesn’t already qualify before purchasing.' }],
  'MY|Myanmar': [{ kind: 'visaFree', categories: ['tourist'], note: 'Myanmar passport holders have had visa-free entry to Malaysia for short social visits (up to 14 days) since October 2025 — this is at the immigration officer’s discretion and doesn’t guarantee entry, and only covers social visits, not business. Confirm your trip qualifies before purchasing this product.' }],

  // Conditional/sponsor-mediated e-visa eligibility — the self-serve route India gets doesn't
  // apply the same way for these nationalities. Tourist + business: both go through the same
  // government channel, so the same restriction applies to both.
  'SA|Nigeria': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Nigerian passport holders are reported excluded from Saudi Arabia’s tourist eVisa entirely, regardless of any other visa held — apply for a regular visit visa through the Saudi Embassy or Consulate instead of expecting the instant e-visa route.' }],
  'SA|Egypt': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Egyptian passport holders are reported excluded from Saudi Arabia’s tourist eVisa entirely — apply for a regular visit visa through the Saudi Embassy or Consulate instead of expecting the instant e-visa route.' }],
  'QA|Nigeria': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Nigerian passport holders need a Yellow Fever vaccination certificate in addition to the standard Hayya documents, and should expect Hayya pre-approval to be mandatory rather than optional (unlike some nationalities who can use visa-on-arrival).' }],
  'QA|Sri Lanka': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Sri Lankan passport holders are not eligible for Qatar’s visa-on-arrival — Hayya pre-approval before travel is the only route, with no on-arrival fallback.' }],
  'TR|Pakistan': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Pakistani passport holders can only use Turkey’s e-visa if they already hold a valid Schengen, US, UK, or Ireland visa or residence permit — without one, a sticker visa from a visa application center (15-20 working days) is required instead.' }],
  'OM|Pakistan': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Pakistani passport holders generally cannot get Oman’s e-visa by applying directly — eligibility is usually conditional on already holding a valid residence permit in a GCC country (UAE, Saudi Arabia, Kuwait, Bahrain, or Qatar).' }],
  'MY|Pakistan': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Pakistani passport holders are not eligible for Malaysia’s eNTRI tier — only the standard eVisa (up to 30 days) is available.' }],
  'AE|Ghana': [
    { kind: 'eligibility', categories: ['tourist', 'business'], note: 'Ghanaian passport holders are reported excluded from the UAE’s standard e-visa eligibility expansions — entry is typically arranged through a UAE-based sponsor (hotel, airline, or tour operator), not a self-serve e-visa, and is less predictable than for e-visa-eligible nationalities.' },
    { kind: 'eligibility', categories: ['business'], note: 'Ghana’s own Ministry of Foreign Affairs must approve/stamp a document before it’s submitted to the UAE mission for a business visa — an extra attestation step beyond the generic business document set.' },
  ],
  'AE|Kenya': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Kenyan passport holders generally need either a valid residence permit from a qualifying country (US, an EU state, UK, Singapore, Japan, South Korea, Australia, New Zealand, or Canada) to use the UAE’s simpler e-visa category, or UAE-based sponsor-arranged entry (hotel, airline, or tour operator) otherwise.' }],
  'AE|Ethiopia': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Ethiopian passport holders typically need UAE-based sponsor-arranged entry (hotel, airline, or tour operator) rather than a self-serve e-visa.' }],

  // Documented, materially higher refusal rates — same process and documents, different real
  // odds. Tourist/business figures are visitor-visa statistics specifically, so they're scoped to
  // those two categories only, not silently reused for the different student-visa applicant pool.
  'EU|Morocco': [
    { kind: 'scrutiny', categories: ['tourist', 'business'], note: 'Schengen refusal rates for Moroccan applicants run noticeably above the Schengen-wide average, most often over insufficient proof of funds or unclear ties to Morocco — a complete, well-documented application matters more than usual.' },
    { kind: 'eligibility', categories: ['business'], note: 'A Schengen business visa for Moroccan applicants may need invitation letters from both the host company abroad and your own employer in Morocco, rather than just one — confirm with the specific consulate.' },
  ],
  'EU|Ethiopia': [{ kind: 'scrutiny', categories: ['tourist', 'business'], note: 'Schengen refusal rates for Ethiopian applicants run substantially above the Schengen-wide average — a complete, well-documented application (funds, ties to Ethiopia, itinerary) matters more than usual.' }],
  'EU|Nigeria': [
    { kind: 'scrutiny', categories: ['tourist', 'business'], note: 'Schengen refusal rates for Nigerian applicants run substantially above the Schengen-wide average — a complete, well-documented application (funds, ties to Nigeria, itinerary) matters more than usual.' },
    { kind: 'eligibility', categories: ['business'], note: 'A Schengen business visa for Nigerian applicants typically also needs a Tax Clearance Certificate and a Certificate of Business Incorporation, plus a recent company bank statement — beyond the generic business document set.' },
  ],
  'GB|Nigeria': [
    { kind: 'scrutiny', categories: ['tourist', 'business'], note: 'UK visitor-visa refusal rates for Nigerian applicants run well above average — a complete, well-documented application (funds, ties to Nigeria, itinerary) matters more than usual.' },
    { kind: 'scrutiny', categories: ['student'], note: 'UK student visa refusal rates for Nigerian applicants run well above average, and applicants called for a credibility interview face a notably high refusal rate at that stage — prepare thoroughly for a possible interview.' },
  ],
  'CA|Nigeria': [
    { kind: 'scrutiny', categories: ['tourist', 'business'], note: 'Canadian visitor-visa refusal rates for Nigerian applicants run well above average — a complete, well-documented application (funds, ties to Nigeria, itinerary) matters more than usual.' },
    { kind: 'scrutiny', categories: ['student'], note: 'Canada study-permit approval rates for Nigerian applicants have been reported among the lowest of any nationality — a complete, well-documented application (funds, ties, genuine study intent) matters more than usual, and approval is far from guaranteed.' },
  ],

  // US visa validity/multi-entry length is set per-nationality under US reciprocity schedules —
  // the generic US content deliberately doesn't claim a specific duration; this is the one
  // nationality (India) where a specific, well-documented figure was confirmed. B1/B2-specific,
  // so tourist/business only — F-1 student visas are a different visa class with their own rules.
  'US|India': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Indian passport holders are commonly issued a 10-year multiple-entry B1/B2 visa, though each visit’s permitted stay is set by the border officer, typically up to 6 months.' }],

  // US entry restrictions under Presidential Proclamation 10998 (effective 1 January 2026) —
  // confirmed directly against university international-student-office summaries (Brown, Columbia,
  // Stony Brook, Northeastern), not just commercial sources. These affect every visa class this
  // catalog sells for the US (B1/B2 tourist and business, F-1 student), not just one category —
  // this is as serious a finding as this file contains, so it's worded plainly rather than softened.
  'US|Myanmar': [{ kind: 'eligibility', categories: ['tourist', 'business', 'student'], note: 'The United States has fully suspended visa issuance and entry for Myanmar (Burma) passport holders since 1 January 2026, with only narrow case-by-case national-interest exceptions — a new applicant should not expect to be able to get this visa at all right now. If you already hold a valid US visa issued before that date, it’s reported to still be usable, but confirm your specific situation on travel.state.gov before paying for anything.' }],
  'US|Nigeria': [{ kind: 'eligibility', categories: ['tourist', 'business', 'student'], note: 'Under a US entry restriction in effect since 1 January 2026, Nigerian passport holders are reported to have B-1, B-2, F, and J visas suspended — covering tourist, business, and student visas alike. Confirm your specific situation on travel.state.gov before paying for anything; a valid visa issued before that date is reported to generally still be usable.' }],

  // UK Student visa refusal rates vary sharply by nationality (UK Home Office data, 2025-2026
  // reporting — figures are volatile and reported inconsistently across sources, so treat as
  // "directionally confirmed, not a stable exact number"). Student-visa-specific, not reused from
  // the general tourist/business refusal patterns.
  'GB|Pakistan': [{ kind: 'scrutiny', categories: ['student'], note: 'UK student visa refusal rates for Pakistani applicants have run several times higher than the UK average in recent reporting periods — a complete, well-documented application (funds, ties, genuine study intent) matters more than usual.' }],
  'GB|Bangladesh': [{ kind: 'scrutiny', categories: ['student'], note: 'UK student visa refusal rates for Bangladeshi applicants run well above average — a complete, well-documented application (funds, ties, genuine study intent) matters more than usual.' }],
  'GB|Ghana': [{ kind: 'scrutiny', categories: ['student'], note: 'UK student visa refusal rates for Ghanaian applicants are among the highest of any nationality in recent reporting — a complete, well-documented application matters more than usual.' }],
  'GB|Sri Lanka': [{ kind: 'scrutiny', categories: ['student'], note: 'UK student visa refusal rates for Sri Lankan applicants run above average — a complete, well-documented application matters more than usual.' }],
  'GB|Kenya': [{ kind: 'scrutiny', categories: ['student'], note: 'Some reporting puts UK student visa refusal rates for Kenyan applicants very high, though on lower application volume than larger markets — treat this as a real risk to prepare for, not a precise fixed figure.' }],
  'GB|Nepal': [{ kind: 'scrutiny', categories: ['student'], note: 'Nepali applicants have had one of the lowest UK student visa refusal rates of any nationality in recent data — a genuinely favorable starting position, though a complete application still matters.' }],

  // Schengen student visa, China: a real, specific document requirement beyond the generic list
  // (confirmed via multiple VFS Global Schengen-country financial-means checklists for China).
  'EU|China': [{ kind: 'eligibility', categories: ['student'], note: 'If your financial sponsor is not a parent, their guarantee letter must be notarized and apostilled, and a fixed-deposit account is not accepted as proof of funds — personal bank statements covering the last 3 months are required from every applicant aged 18 or over regardless of sponsorship.' }],

  // US F-1, China: a more specific, student-visa-particular version of the general China/US
  // scrutiny pattern — named fields under extra consular screening, and a 2026 rule change.
  'US|China': [{ kind: 'scrutiny', categories: ['student'], note: 'Chinese nationals studying in sensitive fields (e.g. semiconductors, AI, quantum computing, aerospace, advanced materials) face additional consular-stage screening that can add weeks to months of delay — factor this into how early you apply, especially for STEM graduate programs. A US rule effective September 2026 also limits F-1 status to your program’s approved length rather than an open-ended "duration of status."' }],

  // Canada study permit: real, large approval-rate gaps by nationality (IRCC-sourced figures via
  // third-party trackers — IRCC doesn't publish a standing public table by country, and figures
  // have been volatile quarter to quarter through 2025, so treat exact percentages as indicative).
  'CA|Bangladesh': [{ kind: 'scrutiny', categories: ['student'], note: 'Canada study-permit approval rates for Bangladeshi applicants have been reported among the lowest of any nationality — a complete, well-documented application matters more than usual, and approval is far from guaranteed.' }],
  'CA|Ghana': [{ kind: 'scrutiny', categories: ['student'], note: 'Canada study-permit approval rates for Ghanaian applicants have been reported well below average, though figures have moved sharply from quarter to quarter — treat this as a real risk to prepare for, not a fixed number.' }],
  'CA|China': [{ kind: 'eligibility', categories: ['student'], note: 'Canada study-permit approval rates for Chinese applicants have been reported well above the national average in recent data — a comparatively favorable starting position, though a complete application still matters.' }],

  // Australia student visa (subclass 500): the Simplified Student Visa Framework's country
  // evidence levels aren't officially published as a stable table (Home Affairs revises them
  // periodically) — Sri Lanka's move is the clearest confirmed direction-of-change found.
  'AU|Sri Lanka': [{ kind: 'eligibility', categories: ['student'], note: 'Sri Lanka was moved into Australia’s lower-scrutiny student-visa evidence group in an October 2025 revision — a genuinely more favorable position than several other nationalities, though a complete application still matters.' }],
  'AU|Pakistan': [{ kind: 'scrutiny', categories: ['student'], note: 'Pakistan has historically been placed in Australia’s higher-scrutiny student-visa evidence tier — confirm the current classification, but expect to provide more extensive financial and English-proficiency evidence than for a lower-tier country.' }],
  'AU|Nepal': [{ kind: 'scrutiny', categories: ['student'], note: 'Nepali applicants had one of the lowest Australian student-visa approval rates of any nationality in recent Home Affairs data, even lower than India’s — a thorough, well-documented application matters more than usual.' }],

  // Business-visa-specific findings beyond the generic document set and the tourist-inherited
  // eligibility notes above.
  'SA|Kenya': [{ kind: 'eligibility', categories: ['business'], note: 'Saudi Arabia’s business visa for Kenyan applicants requires an invitation letter specifically from a Saudi-based sponsor, not just any inviting party.' }],
  'SA|Ethiopia': [{ kind: 'eligibility', categories: ['tourist', 'business'], note: 'Saudi Arabia only resumed issuing visas to Ethiopian nationals in September 2025 after a prior suspension — confirm current eligibility before applying, and note that the business visa specifically requires sponsorship by a Saudi-based company or organization.' }],
};

/** A handful of destinations sell multiple tourist tiers (e.g. Malaysia's eNTRI vs eVisa) where
 *  research found one tier genuinely isn't available to a given nationality — rather than just
 *  caveat it in importantThings while still selling it, the tier itself is left out. Key:
 *  "<destCode>|<nationality>", value: the tier keys (VisaSku.tier) to drop for that pair. */
const TIER_SUPPRESSIONS: Record<string, string[]> = {
  'MY|Pakistan': ['entri'],
};

/** Tourist content is real and destination-specific (see TOURIST_CONTENT above). Business reuses
 *  that destination's real application procedure and caveats (true in every case research
 *  covered — business travel to a given country goes through the same channel as tourism, just a
 *  different purpose-of-visit category) and adds only the generic business document/caveat set,
 *  plus the handful of real per-destination deltas above. Student is fully distinct content for
 *  the 5 destinations that actually offer it. Nationality overrides (above) are applied last, on
 *  top of whichever category content was built, filtered to the ones that declare this category. */
function contentFor(code: string, category: VisaCategory, nationality: string): CategoryContent {
  const tourist = TOURIST_CONTENT[code] ?? { documents: TOURIST_DOCS, howToApply: [], importantThings: [] };
  let content: CategoryContent;
  if (category === 'tourist') {
    content = tourist;
  } else if (category === 'student') {
    content = STUDENT_CONTENT[code] ?? { documents: STUDENT_DOCS, howToApply: tourist.howToApply, importantThings: tourist.importantThings };
  } else {
    content = {
      documents: [
        ...tourist.documents,
        ...(BUSINESS_EXTRA_DOCS[code] ?? ['Invitation letter from the host company', "Applicant's company ID or business registration", 'Cover letter stating the purpose of travel']),
      ],
      howToApply: tourist.howToApply,
      importantThings: [...tourist.importantThings, ...(BUSINESS_EXTRA_IMPORTANT[code] ?? []), GENERIC_BUSINESS_NOTE],
    };
  }

  const overrides = (NATIONALITY_OVERRIDES[`${code}|${nationality}`] ?? []).filter((o) => o.categories.includes(category));
  if (overrides.length === 0) return content;
  return { ...content, importantThings: [...overrides.map((o) => o.note), ...content.importantThings] };
}

const DESTINATIONS: DestinationProfile[] = [
  {
    code: 'AE', name: 'United Arab Emirates', region: 'Middle East', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/en/thumb/c/c7/Burj_Khalifa_2021.jpg/330px-Burj_Khalifa_2021.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/en/thumb/c/c7/Burj_Khalifa_2021.jpg/1600px-Burj_Khalifa_2021.jpg',
    tourist: {
      entryType: 'single', stayDays: 14, validityDays: 60,
      tiers: [
        { tier: 'standard', label: 'Standard', processingDays: '3-4', price: 399 },
        { tier: 'express', label: 'Express', processingDays: '1-2', price: 525 },
        { tier: 'super_express', label: 'Super Express', processingDays: '1', price: 699 },
      ],
    },
    business: { processingDays: '2-3', stayDays: 30, validityDays: 60, entry: { single: 450, multiple: 650 } },
  },
  {
    code: 'SA', name: 'Saudi Arabia', region: 'Middle East', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Riyadh_Skyline.jpg/330px-Riyadh_Skyline.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Riyadh_Skyline.jpg/1600px-Riyadh_Skyline.jpg',
    tourist: {
      entryType: 'multiple', stayDays: 90, validityDays: 365,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '3-6', price: 895 }],
    },
    business: { processingDays: '5-7', stayDays: 90, validityDays: 365, entry: { single: 950, multiple: 1400 } },
  },
  {
    code: 'QA', name: 'Qatar', region: 'Middle East', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/26/The_Pearl_Marina_in_Nov_2013.jpg/330px-The_Pearl_Marina_in_Nov_2013.jpg',
    imageUrlLarge: 'https://upload.wikimedia.org/wikipedia/commons/2/26/The_Pearl_Marina_in_Nov_2013.jpg',
    tourist: {
      entryType: 'single', stayDays: 30, validityDays: 30,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '3-5', price: 195 }],
    },
    business: { processingDays: '3-5', stayDays: 30, validityDays: 30, entry: { single: 240, multiple: 380 } },
  },
  {
    code: 'OM', name: 'Oman', region: 'Middle East', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/Al_Alam_Palace.jpg/330px-Al_Alam_Palace.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/Al_Alam_Palace.jpg/1600px-Al_Alam_Palace.jpg',
    tourist: {
      entryType: 'single', stayDays: 30, validityDays: 30,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '3-5', price: 150 }],
    },
    business: { processingDays: '3-5', stayDays: 30, validityDays: 30, entry: { single: 220, multiple: 340 } },
  },
  {
    code: 'BH', name: 'Bahrain', region: 'Middle East', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2d/Manama%2C_Bahrain_Decembre_2014.jpg/330px-Manama%2C_Bahrain_Decembre_2014.jpg',
    imageUrlLarge: 'https://upload.wikimedia.org/wikipedia/commons/2/2d/Manama%2C_Bahrain_Decembre_2014.jpg',
    tourist: {
      entryType: 'single', stayDays: 30, validityDays: 90,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '3-5', price: 220 }],
    },
    business: { processingDays: '3-5', stayDays: 30, validityDays: 90, entry: { single: 280, multiple: 420 } },
  },
  {
    code: 'TR', name: 'Turkey', region: 'Middle East', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Historical_peninsula_and_modern_skyline_of_Istanbul.jpg/330px-Historical_peninsula_and_modern_skyline_of_Istanbul.jpg',
    imageUrlLarge: 'https://upload.wikimedia.org/wikipedia/commons/c/cb/Historical_peninsula_and_modern_skyline_of_Istanbul.jpg',
    tourist: {
      entryType: 'multiple', stayDays: 30, validityDays: 180,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '1-3', price: 210 }],
    },
    business: { processingDays: '1-3', stayDays: 30, validityDays: 180, entry: { single: 260, multiple: 400 } },
  },
  {
    code: 'EU', name: 'Schengen area', region: 'Europe', routeType: 'embassy',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4b/La_Tour_Eiffel_vue_de_la_Tour_Saint-Jacques%2C_Paris_ao%C3%BBt_2014_%282%29.jpg/330px-La_Tour_Eiffel_vue_de_la_Tour_Saint-Jacques%2C_Paris_ao%C3%BBt_2014_%282%29.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4b/La_Tour_Eiffel_vue_de_la_Tour_Saint-Jacques%2C_Paris_ao%C3%BBt_2014_%282%29.jpg/1600px-La_Tour_Eiffel_vue_de_la_Tour_Saint-Jacques%2C_Paris_ao%C3%BBt_2014_%282%29.jpg',
    tourist: {
      entryType: 'single', stayDays: 90, validityDays: 180,
      tiers: [
        { tier: 'standard', label: 'Standard', processingDays: '15-20', price: 480 },
        { tier: 'priority', label: 'Priority', processingDays: '5-7', price: 650 },
      ],
    },
    business: { processingDays: '10-15', stayDays: 90, validityDays: 180, entry: { single: 550, multiple: 780 } },
    student: { price: 1200, processingDays: '28-42', validityDays: 365 },
  },
  {
    code: 'GB', name: 'United Kingdom', region: 'Europe', routeType: 'embassy',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/67/London_Skyline_%28125508655%29.jpeg/330px-London_Skyline_%28125508655%29.jpeg',
    imageUrlLarge: 'https://upload.wikimedia.org/wikipedia/commons/6/67/London_Skyline_%28125508655%29.jpeg',
    tourist: {
      entryType: 'multiple', stayDays: 180, validityDays: 180,
      tiers: [
        { tier: 'standard', label: 'Standard', processingDays: '15-21', price: 650 },
        { tier: 'priority', label: 'Priority', processingDays: '3-5', price: 950 },
      ],
    },
    business: { processingDays: '15-21', stayDays: 180, validityDays: 180, entry: { single: 680, multiple: 980 } },
    student: { price: 1450, processingDays: '21-56', validityDays: 365 },
  },
  {
    code: 'CH', name: 'Switzerland', region: 'Europe', routeType: 'embassy',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/14/Goldswil-Viadukt_Panorama_mit_Interlaken_im_Hintergrund_2.jpg/330px-Goldswil-Viadukt_Panorama_mit_Interlaken_im_Hintergrund_2.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/14/Goldswil-Viadukt_Panorama_mit_Interlaken_im_Hintergrund_2.jpg/1600px-Goldswil-Viadukt_Panorama_mit_Interlaken_im_Hintergrund_2.jpg',
    tourist: {
      entryType: 'single', stayDays: 90, validityDays: 180,
      tiers: [
        { tier: 'standard', label: 'Standard', processingDays: '15-20', price: 480 },
        { tier: 'priority', label: 'Priority', processingDays: '5-7', price: 680 },
      ],
    },
    business: { processingDays: '10-15', stayDays: 90, validityDays: 180, entry: { single: 550, multiple: 780 } },
  },
  {
    code: 'TH', name: 'Thailand', region: 'Asia Pacific', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7d/4Y1A1159_Bangkok_%2833536795515%29.jpg/330px-4Y1A1159_Bangkok_%2833536795515%29.jpg',
    imageUrlLarge: 'https://upload.wikimedia.org/wikipedia/commons/7/7d/4Y1A1159_Bangkok_%2833536795515%29.jpg',
    tourist: {
      entryType: 'single', stayDays: 60, validityDays: 90,
      tiers: [
        { tier: 'standard', label: 'Standard', processingDays: '3-5', price: 180 },
        { tier: 'express', label: 'Express', processingDays: '1-2', price: 260 },
      ],
    },
    business: { processingDays: '3-5', stayDays: 60, validityDays: 90, entry: { single: 230, multiple: 360 } },
  },
  {
    code: 'VN', name: 'Vietnam', region: 'Asia Pacific', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/79/Ha_Long_Bay_in_2019.jpg/330px-Ha_Long_Bay_in_2019.jpg',
    imageUrlLarge: 'https://upload.wikimedia.org/wikipedia/commons/7/79/Ha_Long_Bay_in_2019.jpg',
    tourist: {
      entryType: 'multiple', stayDays: 90, validityDays: 90,
      tiers: [
        { tier: 'standard', label: 'Standard', processingDays: '5-7', price: 195 },
        { tier: 'express', label: 'Express', processingDays: '2-3', price: 280 },
      ],
    },
    business: { processingDays: '5-7', stayDays: 90, validityDays: 90, entry: { single: 260, multiple: 400 } },
  },
  {
    code: 'MY', name: 'Malaysia', region: 'Asia Pacific', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1a/Bukit_Bintang_junction_in_2024_2.jpg/330px-Bukit_Bintang_junction_in_2024_2.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1a/Bukit_Bintang_junction_in_2024_2.jpg/1600px-Bukit_Bintang_junction_in_2024_2.jpg',
    // eNTRI and eVisa are genuinely different products, not one generic tier: eNTRI is a shorter
    // 15-day stay restricted to specific entry/exit points, eVisa a longer 30-day stay without
    // that restriction. stayDays/entryType below describe the less-restricted eVisa; the
    // eNTRI-specific restriction is called out in TOURIST_CONTENT.MY's importantThings instead of
    // modeled as a separate stayDays, since tiers don't carry their own stay length in this schema.
    tourist: {
      entryType: 'single', stayDays: 30, validityDays: 90,
      tiers: [
        { tier: 'entri', label: 'eNTRI', processingDays: '1-2', price: 95 },
        { tier: 'evisa', label: 'eVisa', processingDays: '2-3', price: 140 },
      ],
    },
    business: { processingDays: '2-3', stayDays: 30, validityDays: 90, entry: { single: 140, multiple: 220 } },
  },
  {
    code: 'SG', name: 'Singapore', region: 'Asia Pacific', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/16/Marina_Bay_Singapore-3499.jpg/330px-Marina_Bay_Singapore-3499.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/16/Marina_Bay_Singapore-3499.jpg/1600px-Marina_Bay_Singapore-3499.jpg',
    tourist: {
      entryType: 'single', stayDays: 30, validityDays: 30,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '2-3', price: 140 }],
    },
    business: { processingDays: '2-3', stayDays: 30, validityDays: 30, entry: { single: 190, multiple: 300 } },
  },
  {
    code: 'LK', name: 'Sri Lanka', region: 'Asia Pacific', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e6/Sigiriya_%28141688197%29.jpeg/330px-Sigiriya_%28141688197%29.jpeg',
    imageUrlLarge: 'https://upload.wikimedia.org/wikipedia/commons/e/e6/Sigiriya_%28141688197%29.jpeg',
    tourist: {
      entryType: 'multiple', stayDays: 30, validityDays: 180,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '1', price: 90 }],
    },
    business: { processingDays: '1', stayDays: 30, validityDays: 180, entry: { single: 130, multiple: 210 } },
  },
  {
    code: 'JP', name: 'Japan', region: 'Asia Pacific', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f8/View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg/330px-View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f8/View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg/1600px-View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg',
    tourist: {
      entryType: 'single', stayDays: 90, validityDays: 90,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '5-7', price: 150 }],
    },
    business: { processingDays: '5-7', stayDays: 90, validityDays: 90, entry: { single: 220, multiple: 340 } },
  },
  {
    code: 'KR', name: 'South Korea', region: 'Asia Pacific', routeType: 'embassy',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/30/%EC%A4%91%ED%99%94%EC%A0%84%EC%9D%98_%EB%82%AE.jpg/330px-%EC%A4%91%ED%99%94%EC%A0%84%EC%9D%98_%EB%82%AE.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/30/%EC%A4%91%ED%99%94%EC%A0%84%EC%9D%98_%EB%82%AE.jpg/1600px-%EC%A4%91%ED%99%94%EC%A0%84%EC%9D%98_%EB%82%AE.jpg',
    tourist: {
      entryType: 'single', stayDays: 90, validityDays: 90,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '7-10', price: 230 }],
    },
    business: { processingDays: '7-10', stayDays: 90, validityDays: 90, entry: { single: 280, multiple: 420 } },
  },
  {
    code: 'AU', name: 'Australia', region: 'Asia Pacific', routeType: 'embassy',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Sydney_Opera_House_and_Harbour_Bridge_Dusk_%282%29_2019-06-21.jpg/330px-Sydney_Opera_House_and_Harbour_Bridge_Dusk_%282%29_2019-06-21.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Sydney_Opera_House_and_Harbour_Bridge_Dusk_%282%29_2019-06-21.jpg/1600px-Sydney_Opera_House_and_Harbour_Bridge_Dusk_%282%29_2019-06-21.jpg',
    tourist: {
      entryType: 'multiple', stayDays: 90, validityDays: 365,
      tiers: [
        { tier: 'standard', label: 'Standard', processingDays: '20-29', price: 340 },
        { tier: 'priority', label: 'Priority', processingDays: '10-15', price: 520 },
      ],
    },
    business: { processingDays: '20-29', stayDays: 90, validityDays: 365, entry: { single: 420, multiple: 640 } },
    student: { price: 1600, processingDays: '28-42', validityDays: 365 },
  },
  {
    code: 'EG', name: 'Egypt', region: 'Africa', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/Pyramids_of_the_Giza_Necropolis.jpg/330px-Pyramids_of_the_Giza_Necropolis.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/Pyramids_of_the_Giza_Necropolis.jpg/1600px-Pyramids_of_the_Giza_Necropolis.jpg',
    tourist: {
      entryType: 'single', stayDays: 30, validityDays: 90,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '5-7', price: 170 }],
    },
    business: { processingDays: '5-7', stayDays: 30, validityDays: 90, entry: { single: 230, multiple: 350 } },
  },
  {
    code: 'KE', name: 'Kenya', region: 'Africa', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/Sunset_and_clouds_over_Maasai_Mara_savanna_landscape%2C_Kenya.jpg/330px-Sunset_and_clouds_over_Maasai_Mara_savanna_landscape%2C_Kenya.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/Sunset_and_clouds_over_Maasai_Mara_savanna_landscape%2C_Kenya.jpg/1600px-Sunset_and_clouds_over_Maasai_Mara_savanna_landscape%2C_Kenya.jpg',
    tourist: {
      entryType: 'single', stayDays: 90, validityDays: 90,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '3-5', price: 200 }],
    },
    business: { processingDays: '3-5', stayDays: 90, validityDays: 90, entry: { single: 260, multiple: 390 } },
  },
  {
    code: 'TZ', name: 'Tanzania', region: 'Africa', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0b/Serengeti-Landscape-2012.JPG/330px-Serengeti-Landscape-2012.JPG',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0b/Serengeti-Landscape-2012.JPG/1600px-Serengeti-Landscape-2012.JPG',
    tourist: {
      entryType: 'single', stayDays: 90, validityDays: 90,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '5-7', price: 220 }],
    },
    business: { processingDays: '5-7', stayDays: 90, validityDays: 90, entry: { single: 280, multiple: 420 } },
  },
  {
    code: 'US', name: 'United States', region: 'Americas', routeType: 'embassy',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/View_of_Empire_State_Building_from_Rockefeller_Center_New_York_City_dllu_%28cropped%29.jpg/330px-View_of_Empire_State_Building_from_Rockefeller_Center_New_York_City_dllu_%28cropped%29.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/View_of_Empire_State_Building_from_Rockefeller_Center_New_York_City_dllu_%28cropped%29.jpg/1600px-View_of_Empire_State_Building_from_Rockefeller_Center_New_York_City_dllu_%28cropped%29.jpg',
    tourist: {
      entryType: 'multiple', stayDays: 180, validityDays: 3650,
      tiers: [{ tier: 'standard', label: 'B1/B2 visitor visa', processingDays: '21-42', price: 780 }],
    },
    // B1 (business) and B2 (tourist) are the same visa class for Indian nationals and are
    // commonly issued multi-entry for up to 10 years — there's no separate "single entry"
    // business product to sell alongside it, unlike the e-visa destinations above.
    business: { processingDays: '21-42', stayDays: 180, validityDays: 3650, entry: { multiple: 820 } },
    student: { price: 1800, processingDays: '14-28', validityDays: 1825 },
  },
  {
    code: 'CA', name: 'Canada', region: 'Americas', routeType: 'embassy',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8b/Toronto_Skyline_from_Snake_Island%2C_September_11_2026_%2801%29.jpg/330px-Toronto_Skyline_from_Snake_Island%2C_September_11_2026_%2801%29.jpg',
    imageUrlLarge: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8b/Toronto_Skyline_from_Snake_Island%2C_September_11_2026_%2801%29.jpg/1600px-Toronto_Skyline_from_Snake_Island%2C_September_11_2026_%2801%29.jpg',
    tourist: {
      entryType: 'multiple', stayDays: 180, validityDays: 3650,
      tiers: [{ tier: 'standard', label: 'Visitor visa (TRV)', processingDays: '14-28', price: 420 }],
    },
    business: { processingDays: '14-28', stayDays: 180, validityDays: 3650, entry: { multiple: 460 } },
    student: { price: 1500, processingDays: '28-56', validityDays: 1825 },
  },
  {
    // Research corrected this from 'evisa': Indian nationals generally have no e-visa, visa-on-
    // arrival, or visa-waiver route for Brazil — applications go through the Embassy/Consulate's
    // own e-consular system, a slower, non-instant process. routeType + processingDays below
    // reflect that; see TOURIST_CONTENT.BR for the real procedure.
    code: 'BR', name: 'Brazil', region: 'Americas', routeType: 'embassy',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/Cidade_Maravilhosa.jpg/330px-Cidade_Maravilhosa.jpg',
    imageUrlLarge: 'https://upload.wikimedia.org/wikipedia/commons/9/98/Cidade_Maravilhosa.jpg',
    tourist: {
      entryType: 'multiple', stayDays: 90, validityDays: 365,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '15-20', price: 240 }],
    },
    business: { processingDays: '15-20', stayDays: 90, validityDays: 365, entry: { single: 300, multiple: 450 } },
  },
];

// Nationalities this catalog covers. Picked to be broadly defensible as a set — all of these
// generally DO need a real visa for most destinations below (unlike, say, most EU/UK/US/Japanese
// passports, which are visa-exempt or e-visa/ETA-eligible for a very different set of countries
// and would need their own, not-yet-modeled ruleset). Only India's numbers were individually
// fact-checked against each destination (see the comment at the top of this file); every other
// nationality mirrors that same pricing/processing/document structure as a starting template, not
// a verified claim — re-check per nationality+destination pair before this goes near real money.
const NATIONALITY_CODES: Array<[string, string]> = [
  ['IN', 'India'], ['PK', 'Pakistan'], ['BD', 'Bangladesh'], ['NP', 'Nepal'], ['LK', 'Sri Lanka'],
  ['BT', 'Bhutan'], ['PH', 'Philippines'], ['ID', 'Indonesia'], ['VN', 'Vietnam'], ['MM', 'Myanmar'],
  ['KH', 'Cambodia'], ['NG', 'Nigeria'], ['EG', 'Egypt'], ['KE', 'Kenya'], ['GH', 'Ghana'],
  ['ET', 'Ethiopia'], ['MA', 'Morocco'], ['CN', 'China'],
];
const CURRENCY = 'AED';

function buildCatalog(): VisaSku[] {
  const skus: VisaSku[] = [];
  for (const [natCode, nationality] of NATIONALITY_CODES) {
    for (const d of DESTINATIONS) {
      if (d.name === nationality) continue; // nobody needs a tourist/business/student visa for their own country
      const touristContent = contentFor(d.code, 'tourist', nationality);
      const suppressedTiers = TIER_SUPPRESSIONS[`${d.code}|${nationality}`] ?? [];
      for (const t of d.tourist.tiers) {
        if (suppressedTiers.includes(t.tier)) continue;
        skus.push({
          skuCode: `${d.code}_TOURIST_${t.tier.toUpperCase()}_${natCode}`,
          destination: d.name, region: d.region, nationality,
          category: 'tourist', categoryLabel: 'Visit / Tourist', tier: t.tier, tierLabel: t.label,
          stayDays: d.tourist.stayDays, validityDays: d.tourist.validityDays, entryType: d.tourist.entryType,
          processingDays: t.processingDays, price: t.price, currency: CURRENCY,
          ...touristContent, imageUrl: d.imageUrl, imageUrlLarge: d.imageUrlLarge,
        });
      }
      const businessContent = contentFor(d.code, 'business', nationality);
      for (const [entry, price] of Object.entries(d.business.entry) as Array<['single' | 'multiple', number]>) {
        skus.push({
          skuCode: `${d.code}_BUSINESS_${entry.toUpperCase()}_${natCode}`,
          destination: d.name, region: d.region, nationality,
          category: 'business', categoryLabel: 'Business', tier: entry,
          tierLabel: entry === 'single' ? 'Single entry' : 'Multiple entry',
          stayDays: d.business.stayDays, validityDays: d.business.validityDays, entryType: entry,
          processingDays: d.business.processingDays, price, currency: CURRENCY,
          ...businessContent, imageUrl: d.imageUrl, imageUrlLarge: d.imageUrlLarge,
        });
      }
      if (d.student) {
        skus.push({
          skuCode: `${d.code}_STUDENT_${natCode}`,
          destination: d.name, region: d.region, nationality,
          category: 'student', categoryLabel: 'Student', tier: 'standard', tierLabel: 'Standard',
          stayDays: d.student.validityDays, validityDays: d.student.validityDays, entryType: 'multiple',
          processingDays: d.student.processingDays, price: d.student.price, currency: CURRENCY,
          ...contentFor(d.code, 'student', nationality), imageUrl: d.imageUrl, imageUrlLarge: d.imageUrlLarge,
        });
      }
    }
  }
  return skus;
}

export const VISA_CATALOG: VisaSku[] = buildCatalog();

export function listCatalog(nationality?: string, destination?: string, category?: string): VisaSku[] {
  return VISA_CATALOG.filter(
    (sku) =>
      (!nationality || sku.nationality.toLowerCase() === nationality.toLowerCase()) &&
      (!destination || sku.destination.toLowerCase() === destination.toLowerCase()) &&
      (!category || sku.category === category)
  );
}

export function getSku(skuCode: string): VisaSku | null {
  return VISA_CATALOG.find((sku) => sku.skuCode === skuCode) ?? null;
}

export function listRegions(): string[] {
  return Array.from(new Set(DESTINATIONS.map((d) => d.region)));
}
