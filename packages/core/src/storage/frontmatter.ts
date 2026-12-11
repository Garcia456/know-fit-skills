import { parse, stringify } from 'yaml';

export interface ParsedFrontmatter {
  data: unknown;
  body: string;
}

export function parseFrontmatter(markdown: string): ParsedFrontmatter {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    throw new Error('Missing YAML frontmatter opening delimiter');
  }

  const endMarker = '\n---';
  const closingIndex = normalized.indexOf(endMarker, 4);
  if (closingIndex === -1) {
    throw new Error('Missing YAML frontmatter closing delimiter');
  }

  const afterClosing = closingIndex + endMarker.length;
  const nextChar = normalized[afterClosing];
  if (nextChar !== undefined && nextChar !== '\n') {
    throw new Error('Invalid YAML frontmatter closing delimiter');
  }

  const yamlSource = normalized.slice(4, closingIndex);
  const body = normalized.slice(afterClosing).replace(/^\n+/, '');
  const data: unknown = parse(yamlSource);
  return { data, body };
}

export function stringifyFrontmatter(data: Record<string, unknown>, body: string): string {
  const yamlText = stringify(data, { lineWidth: 0 }).trimEnd();
  const trimmedBody = body.trim();
  if (!trimmedBody) {
    return `---\n${yamlText}\n---\n`;
  }
  return `---\n${yamlText}\n---\n\n${trimmedBody}\n`;
}
