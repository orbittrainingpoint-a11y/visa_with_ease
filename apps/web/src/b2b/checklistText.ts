// The company types one checklist item per line in a plain textarea. This is the one place that
// line format is parsed and written, so the manual-entry form and the starter templates
// (starterTemplates.ts) always agree on the same syntax:
//
//   Title                                   -> required, no guidance shown to the supplier
//   Title — what the supplier should know   -> required, with guidance
//   Title (optional)                        -> optional
//   Title — guidance (optional)             -> optional, with guidance
//
// The dash must be the em dash "—" with a space on each side, so an ordinary hyphen inside a
// title (e.g. "Non-EU invoice") is never mistaken for the separator.

export interface ParsedChecklistItem {
  title: string;
  description: string;
  required: boolean;
}

const OPTIONAL_SUFFIX = /\(optional\)\s*$/i;
const DASH = ' — ';

export function parseChecklistLines(text: string): ParsedChecklistItem[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const required = !OPTIONAL_SUFFIX.test(line);
      const withoutFlag = line.replace(OPTIONAL_SUFFIX, '').trim();
      const dashAt = withoutFlag.indexOf(DASH);
      const title = dashAt === -1 ? withoutFlag : withoutFlag.slice(0, dashAt).trim();
      const description = dashAt === -1 ? '' : withoutFlag.slice(dashAt + DASH.length).trim();
      return { title, description, required };
    });
}

export function serializeChecklistLine(item: { title: string; description?: string; required: boolean }): string {
  const base = item.description ? `${item.title}${DASH}${item.description}` : item.title;
  return item.required ? base : `${base} (optional)`;
}
