// Starter checklists a company can begin from instead of typing items from scratch.
// Clicking "Use this starter" fills the checklist form — it still goes through the ordinary
// create-template flow, so the company reviews and edits it before saving, and nothing here is
// trusted or required by Visa With Ease itself: which documents actually apply to a given
// shipment, trade lane or set of goods is the company's call, not ours. We mark the items that
// only apply in some cases ("needed only when…") as optional for that reason, not because they
// rarely matter.

import { serializeChecklistLine } from './checklistText';

export interface StarterItem {
  title: string;
  description: string;
  required: boolean;
}

export interface StarterTemplate {
  id: string;
  name: string;
  summary: string;
  items: StarterItem[];
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'import-export',
    name: 'Import / Export Documents',
    summary: 'The documents most internationally traded shipments involve. Review and edit before saving — not every item applies to every shipment, trade lane or type of goods.',
    items: [
      { title: 'Commercial Invoice', description: 'States the goods, quantity, price and terms of sale between buyer and seller.', required: true },
      { title: 'Packing List', description: 'Lists exactly what is in each package or container, matching the commercial invoice.', required: true },
      { title: 'Bill of Lading or Airway Bill', description: "The carrier's receipt and proof of shipment, by sea or by air.", required: true },
      { title: 'Certificate of Origin', description: 'States which country the goods were manufactured or produced in.', required: true },
      { title: 'Customs Declaration', description: 'The declaration filed with customs authorities for import or export clearance.', required: true },
      { title: 'Import or Export Licence', description: 'Needed only when the goods or destination require one.', required: false },
      { title: 'Insurance Certificate', description: 'Shows the shipment is insured against loss or damage in transit.', required: false },
      { title: 'Letter of Credit', description: 'The payment instrument agreed between buyer and seller, where one is used.', required: false },
      { title: 'Inspection or Quality Certificate', description: 'Confirms the goods meet an agreed quality or inspection standard.', required: false },
      { title: 'Dangerous Goods Declaration', description: 'Needed only when the shipment contains hazardous or regulated materials.', required: false },
      { title: 'Phytosanitary or Health Certificate', description: 'Needed only for plant, food or animal-origin goods, confirming they meet health standards.', required: false },
      { title: "Supplier's Declaration of Conformity", description: 'The supplier’s own statement that the goods meet the agreed specification or standard.', required: false },
    ],
  },
];

export function starterTemplateText(t: StarterTemplate): string {
  return t.items.map(serializeChecklistLine).join('\n');
}
