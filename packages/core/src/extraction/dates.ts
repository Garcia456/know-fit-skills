const OFFSETS: { keywords: string[]; days: number }[] = [
  { keywords: ['前天'], days: -2 },
  { keywords: ['昨天', '昨日', '昨'], days: -1 },
  { keywords: ['今天', '今日', '刚刚', '刚才', '今'], days: 0 },
];

export function toLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function monthsSince(startDate: string, now: Date): number {
  const [y, m] = startDate.split('-').map(Number);
  if (!y || !m) return 0;
  return Math.max(0, (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m));
}

function makeDate(year: number, month: number, day: number): string | null {
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return toLocalDate(d);
}

export function isValidDateKey(value: string): boolean {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  return makeDate(Number(match[1]), Number(match[2]), Number(match[3])) === value;
}

export function tryResolveDate(
  dayHint: string | null,
  now: Date = new Date(),
  reference: string | null = null,
): string | null {
  const hint = dayHint?.replace(/\s+/g, '') ?? '';
  if (!hint) return null;

  const iso = hint.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return makeDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const full = hint.match(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[号日]?/);
  if (full) {
    return makeDate(full[1] ? Number(full[1]) : now.getFullYear(), Number(full[2]), Number(full[3]));
  }

  const dayOnly = hint.match(/^(\d{1,2})[号日]$/);
  if (dayOnly) {
    const [y, m] = reference
      ? reference.split('-').map(Number)
      : [now.getFullYear(), now.getMonth() + 1];
    return makeDate(y!, m!, Number(dayOnly[1]));
  }

  const hit = OFFSETS.find((o) => o.keywords.some((k) => hint.includes(k)));
  if (hit) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    d.setDate(d.getDate() + hit.days);
    return toLocalDate(d);
  }
  return null;
}

export function resolveDate(dayHint: string | null, now: Date = new Date()): string {
  return tryResolveDate(dayHint, now) ?? toLocalDate(now);
}

export function shiftDateKey(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toLocalDate(d);
}

export function mondayOfDate(d: Date): Date {
  const c = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  c.setDate(c.getDate() - ((c.getDay() + 6) % 7));
  return c;
}

export function weekStartOf(dateKey: string): string {
  return toLocalDate(mondayOfDate(new Date(`${dateKey}T00:00:00`)));
}

export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function spanDays(from: string, to: string): number {
  return daysBetween(from, to) + 1;
}
