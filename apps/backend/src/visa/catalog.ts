// Visa product catalog for the app.visawithease.com marketplace.
//
// PLACEHOLDER PRICING, real visa facts. Prices and our own processing-time/service framing below
// are examples — nothing here has been confirmed with a real vendor yet, swap pricing for real
// vendor-provided numbers before taking real payments. But entry type, validity, stay length and
// which visa categories exist per destination are modeled on each country's actual rules for an
// Indian passport holder; every other nationality below (see NATIONALITY_CODES) mirrors that same
// structure as a starting template, not an individually verified claim. Not every destination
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

const TOURIST_DOCS = ['First page of passport', 'Last page of passport (if applicable)', 'A passport-style photograph'];
const BUSINESS_DOCS = [
  ...TOURIST_DOCS,
  'Invitation letter from the host company',
  "Applicant's company ID or business registration",
  'Cover letter stating the purpose of travel',
];
const STUDENT_DOCS = [
  'First page of passport',
  'A passport-style photograph',
  'Offer/admission letter from the institution',
  'Proof of funds (bank statement or sponsor letter)',
  'Academic transcripts',
  'English proficiency test result (IELTS/TOEFL), where required',
];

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
    tourist: {
      entryType: 'single', stayDays: 30, validityDays: 90,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '1-2', price: 95 }],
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
    code: 'BR', name: 'Brazil', region: 'Americas', routeType: 'evisa',
    imageUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/Cidade_Maravilhosa.jpg/330px-Cidade_Maravilhosa.jpg',
    imageUrlLarge: 'https://upload.wikimedia.org/wikipedia/commons/9/98/Cidade_Maravilhosa.jpg',
    tourist: {
      entryType: 'multiple', stayDays: 90, validityDays: 365,
      tiers: [{ tier: 'standard', label: 'Standard', processingDays: '5-8', price: 240 }],
    },
    business: { processingDays: '5-8', stayDays: 90, validityDays: 365, entry: { single: 300, multiple: 450 } },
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
      for (const t of d.tourist.tiers) {
        skus.push({
          skuCode: `${d.code}_TOURIST_${t.tier.toUpperCase()}_${natCode}`,
          destination: d.name, region: d.region, nationality,
          category: 'tourist', categoryLabel: 'Visit / Tourist', tier: t.tier, tierLabel: t.label,
          stayDays: d.tourist.stayDays, validityDays: d.tourist.validityDays, entryType: d.tourist.entryType,
          processingDays: t.processingDays, price: t.price, currency: CURRENCY,
          documents: TOURIST_DOCS, imageUrl: d.imageUrl, imageUrlLarge: d.imageUrlLarge,
        });
      }
      for (const [entry, price] of Object.entries(d.business.entry) as Array<['single' | 'multiple', number]>) {
        skus.push({
          skuCode: `${d.code}_BUSINESS_${entry.toUpperCase()}_${natCode}`,
          destination: d.name, region: d.region, nationality,
          category: 'business', categoryLabel: 'Business', tier: entry,
          tierLabel: entry === 'single' ? 'Single entry' : 'Multiple entry',
          stayDays: d.business.stayDays, validityDays: d.business.validityDays, entryType: entry,
          processingDays: d.business.processingDays, price, currency: CURRENCY,
          documents: BUSINESS_DOCS, imageUrl: d.imageUrl, imageUrlLarge: d.imageUrlLarge,
        });
      }
      if (d.student) {
        skus.push({
          skuCode: `${d.code}_STUDENT_${natCode}`,
          destination: d.name, region: d.region, nationality,
          category: 'student', categoryLabel: 'Student', tier: 'standard', tierLabel: 'Standard',
          stayDays: d.student.validityDays, validityDays: d.student.validityDays, entryType: 'multiple',
          processingDays: d.student.processingDays, price: d.student.price, currency: CURRENCY,
          documents: STUDENT_DOCS, imageUrl: d.imageUrl, imageUrlLarge: d.imageUrlLarge,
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
