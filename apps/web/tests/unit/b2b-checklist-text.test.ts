import { describe, expect, it } from 'vitest';
import { parseChecklistLines, serializeChecklistLine } from '../../src/b2b/checklistText';
import { STARTER_TEMPLATES, starterTemplateText } from '../../src/b2b/starterTemplates';

describe('parseChecklistLines', () => {
  it('treats a plain line as a required item with no guidance', () => {
    expect(parseChecklistLines('Trade licence')).toEqual([{ title: 'Trade licence', description: '', required: true }]);
  });

  it('marks a line ending "(optional)" as not required', () => {
    expect(parseChecklistLines('Bank details (optional)')).toEqual([{ title: 'Bank details', description: '', required: false }]);
  });

  it('reads guidance after an em dash, and keeps it separate from the optional flag', () => {
    expect(parseChecklistLines('Insurance certificate — covers loss or damage in transit (optional)')).toEqual([
      { title: 'Insurance certificate', description: 'covers loss or damage in transit', required: false },
    ]);
  });

  it('does not mistake an ordinary hyphen in a title for the guidance separator', () => {
    expect(parseChecklistLines('Non-EU invoice')).toEqual([{ title: 'Non-EU invoice', description: '', required: true }]);
  });

  it('skips blank lines and trims whitespace', () => {
    expect(parseChecklistLines('  Passport  \n\n   \nVisa photo (optional) ')).toEqual([
      { title: 'Passport', description: '', required: true },
      { title: 'Visa photo', description: '', required: false },
    ]);
  });
});

describe('serializeChecklistLine', () => {
  it('round-trips through parseChecklistLines for a required item with guidance', () => {
    const item = { title: 'Certificate of Origin', description: 'States which country the goods were made in.', required: true };
    expect(parseChecklistLines(serializeChecklistLine(item))).toEqual([{ ...item }]);
  });

  it('round-trips an optional item with no guidance', () => {
    const item = { title: 'Letter of Credit', required: false };
    expect(parseChecklistLines(serializeChecklistLine(item))).toEqual([{ title: 'Letter of Credit', description: '', required: false }]);
  });
});

describe('STARTER_TEMPLATES (Import / Export Documents)', () => {
  it('has at least one starter whose generated text parses back into exactly its own items', () => {
    const starter = STARTER_TEMPLATES.find((s) => s.id === 'import-export');
    expect(starter).toBeTruthy();
    if (!starter) return;
    expect(starter.items.length).toBeGreaterThan(5);
    expect(parseChecklistLines(starterTemplateText(starter))).toEqual(starter.items);
  });

  it('every starter item has a non-empty title and description', () => {
    for (const starter of STARTER_TEMPLATES) {
      for (const item of starter.items) {
        expect(item.title.length).toBeGreaterThan(0);
        expect(item.description.length).toBeGreaterThan(0);
      }
    }
  });
});
