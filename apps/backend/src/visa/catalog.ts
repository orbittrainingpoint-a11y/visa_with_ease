// Visa product catalog for the app.visawithease.com marketplace.
//
// PLACEHOLDER DATA. Prices, processing times and validity periods below are examples (modeled on
// a UAE/India tourist e-visa listing) so the search → apply → pay flow has something real to show
// end to end. None of this has been confirmed with a real vendor yet — swap it for real
// vendor-provided pricing before taking real payments. Not Firestore-backed: there's no catalog
// admin UI in this phase, so editing prices means editing this file and redeploying.

export interface VisaSku {
  skuCode: string;
  destination: string;      // ISO-ish country name, matches what the search form sends
  nationality: string;      // who this SKU is for
  tier: 'standard' | 'express' | 'super_express';
  tierLabel: string;
  stayDays: number;
  validityDays: number;
  entryType: 'single' | 'multiple';
  processingDays: string;   // e.g. "3-4" — a range, not always a single number
  price: number;
  currency: string;
}

export const VISA_CATALOG: VisaSku[] = [
  {
    skuCode: 'AE_EV_TO_SGL_STD_D14D_V60D_IN',
    destination: 'UAE',
    nationality: 'India',
    tier: 'standard',
    tierLabel: 'Standard',
    stayDays: 14,
    validityDays: 60,
    entryType: 'single',
    processingDays: '3-4',
    price: 399,
    currency: 'AED',
  },
  {
    skuCode: 'AE_EV_TO_SGL_EXP_D14D_V60D_IN',
    destination: 'UAE',
    nationality: 'India',
    tier: 'express',
    tierLabel: 'Express',
    stayDays: 14,
    validityDays: 60,
    entryType: 'single',
    processingDays: '1-2',
    price: 525,
    currency: 'AED',
  },
  {
    skuCode: 'AE_EV_TO_SGL_SUP_D14D_V60D_IN',
    destination: 'UAE',
    nationality: 'India',
    tier: 'super_express',
    tierLabel: 'Super Express',
    stayDays: 14,
    validityDays: 60,
    entryType: 'single',
    processingDays: '1',
    price: 699,
    currency: 'AED',
  },
];

export function listCatalog(nationality?: string, destination?: string): VisaSku[] {
  return VISA_CATALOG.filter(
    (sku) =>
      (!nationality || sku.nationality.toLowerCase() === nationality.toLowerCase()) &&
      (!destination || sku.destination.toLowerCase() === destination.toLowerCase())
  );
}

export function getSku(skuCode: string): VisaSku | null {
  return VISA_CATALOG.find((sku) => sku.skuCode === skuCode) ?? null;
}
