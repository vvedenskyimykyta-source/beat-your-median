import type { Post } from './read';

export function median(list: number[]): number {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export type Base = 'all' | 'before';
export const WINDOW = 20; // "before" compares a post with the 20 posts before it
export const MIN = 5; // fewer than 5 posts is not a usual result yet
const DAY = 86400000;
export const FRESH_DAYS = 3;

export interface Scored { post: Post; value: number; usual: number; times: number; fresh: boolean }
export interface Result { scored: Scored[]; usual: number; noHistory: number; fresh: number }

/** Every post against your own median. Posts younger than 3 days are shown but do not count in the median. */
export function score(posts: Post[], metric: string, base: Base, now: number): Result {
  const has = posts.filter((p) => metric in p.values);
  const isFresh = (p: Post) => p.date !== null && now - p.date < FRESH_DAYS * DAY;
  const settled = has.filter((p) => !isFresh(p));
  const all = median(settled.map((p) => p.values[metric]));
  const scored: Scored[] = [];
  let noHistory = 0;
  for (const post of has) {
    let usual = all;
    if (base === 'before') {
      const before = settled.filter((p) => p.id < post.id).slice(-WINDOW);
      if (before.length < MIN) { noHistory++; continue; }
      usual = median(before.map((p) => p.values[metric]));
    }
    if (usual <= 0) continue;
    const value = post.values[metric];
    scored.push({ post, value, usual, times: value / usual, fresh: isFresh(post) });
  }
  return { scored, usual: all, noHistory, fresh: has.length - settled.length };
}

/** An account that grew or fell 2 times inside the period. Then old and new posts can not share 1 median. */
export function shift(scored: Scored[]): { from: number; to: number } | null {
  const v = scored.filter((s) => !s.fresh && s.post.date !== null).map((s) => s.value);
  if (v.length < 20) return null;
  const old = v.slice(0, v.length >> 1);
  const now = v.slice(v.length >> 1);
  const [from, to] = [median(old), median(now)];
  return Math.min(from, to) > 0 && Math.max(from / to, to / from) >= 2 && chance(old, now) < 0.01 ? { from, to } : null;
}

/** Weekdays are compared day by day: 5 posts on 1 lucky Thursday are 1 day and not 5 proofs. */
export interface Trait { name: string; yes: number; no: number; nYes: number; nNo: number; unit: 'posts' | 'days'; p: number; real: boolean }

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const firstLine = (t: string) => t.split(/\n/)[0];

interface Question { name: string; ask: (p: Post) => boolean | null; byDay?: boolean }

/** Yes or no questions about a post. null means the file does not know. */
export function questions(posts: Post[]): Question[] {
  const texts = posts.filter((p) => p.text);
  const mid = median(texts.map((p) => p.text.length));
  const t = (f: (s: string) => boolean) => (p: Post) => (p.text ? f(p.text) : null);
  const list: Question[] = [
    { name: 'Start with "I"', ask: t((s) => /^["“']?I\b/.test(s)) },
    { name: 'A number in the first line', ask: t((s) => /\d/.test(firstLine(s))) },
    { name: 'Ask a question', ask: t((s) => s.includes('?')) },
    { name: 'Have a link in the text', ask: t((s) => /https?:\/\/|www\./i.test(s)) },
    { name: 'Have an emoji', ask: t((s) => /\p{Extended_Pictographic}/u.test(s)) },
    { name: 'Have a hashtag', ask: t((s) => /(^|\s)#\p{L}/u.test(s)) },
    { name: `Longer than ${Math.round(mid)} characters`, ask: t((s) => s.length > mid) },
    { name: 'Published before noon', ask: (p) => (p.hasTime ? new Date(p.date!).getUTCHours() < 12 : null) },
    { name: 'Published on a weekend', byDay: true, ask: (p) => (p.date === null ? null : [0, 6].includes(new Date(p.date).getUTCDay())) },
  ];
  for (let d = 1; d <= 5; d++) list.push({ name: `Published on a ${DAYS[d]}`, byDay: true, ask: (p) => (p.date === null ? null : new Date(p.date).getUTCDay() === d) });
  for (const f of new Set(posts.map((p) => p.format).filter(Boolean))) list.push({ name: `Format: ${f}`, ask: (p) => (p.format ? p.format === f : null) });
  return list;
}

/** Mann-Whitney test: the chance to see a gap like this when there is no real difference. */
export function chance(a: number[], b: number[]): number {
  const all = [...a.map((v) => ({ v, a: true })), ...b.map((v) => ({ v, a: false }))].sort((x, y) => x.v - y.v);
  const n = all.length;
  let rankA = 0;
  let ties = 0;
  for (let k = 0; k < n; ) {
    let e = k;
    while (e < n && all[e].v === all[k].v) e++;
    const size = e - k;
    ties += size ** 3 - size;
    for (let j = k; j < e; j++) if (all[j].a) rankA += (k + 1 + e) / 2;
    k = e;
  }
  const mean = (a.length * b.length) / 2;
  const sd = Math.sqrt(((a.length * b.length) / 12) * (n + 1 - ties / (n * (n - 1))));
  if (!sd) return 1;
  const z = Math.max(0, Math.abs(rankA - (a.length * (a.length + 1)) / 2 - mean) - 0.5) / sd;
  // tail of the normal curve (Abramowitz and Stegun 7.1.26)
  const x = z / Math.SQRT2;
  const k = 1 / (1 + 0.3275911 * x);
  return Math.min(1, k * (0.254829592 + k * (-0.284496736 + k * (1.421413741 + k * (-1.453152027 + k * 1.061405429)))) * Math.exp(-x * x));
}

/** What good posts share. When you ask 15 questions, 1 looks true by luck, so the bar goes up (Benjamini-Hochberg, 10%). */
export function traits(scored: Scored[]): Trait[] {
  const use = scored.filter((s) => !s.fresh);
  const out: Trait[] = [];
  for (const q of questions(use.map((s) => s.post))) {
    const groups = [new Map<number, number[]>(), new Map<number, number[]>()];
    for (const s of use) {
      const a = q.ask(s.post);
      if (a === null) continue;
      const key = q.byDay ? Math.floor(s.post.date! / DAY) : s.post.id;
      const g = groups[a ? 0 : 1];
      g.set(key, [...(g.get(key) ?? []), s.times]);
    }
    const [yes, no] = groups.map((g) => [...g.values()].map(median));
    if (yes.length < MIN || no.length < MIN) continue;
    out.push({ name: q.name, yes: median(yes), no: median(no), nYes: yes.length, nNo: no.length, unit: q.byDay ? 'days' : 'posts', p: chance(yes, no), real: false });
  }
  const byP = [...out].sort((a, b) => a.p - b.p);
  let last = -1;
  byP.forEach((t, k) => { if (t.p <= ((k + 1) / byP.length) * 0.1) last = k; });
  byP.forEach((t, k) => { t.real = k <= last; });
  const gap = (t: Trait) => Math.abs(Math.log((t.yes || 0.01) / (t.no || 0.01)));
  return out.sort((a, b) => Number(b.real) - Number(a.real) || (a.real ? gap(b) - gap(a) : a.p - b.p));
}

export const times = (n: number) => `${n >= 10 ? Math.round(n) : n >= 0.095 ? n.toFixed(1) : n.toFixed(2)}×`;
export const count = (n: number) => (Number.isInteger(n) || n >= 100 ? Math.round(n) : +n.toFixed(1)).toLocaleString('en-US');
export const day = (ms: number | null, withTime = false) => ms === null ? 'No date' : new Date(ms).toLocaleString('en-US', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', weekday: 'short', ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}) });

/** A request for any AI chat: your best and your quietest posts, with the numbers already counted. */
export function prompt(scored: Scored[], metric: string, real: Trait[]): string {
  const old = scored.filter((s) => !s.fresh && s.post.text).sort((a, b) => b.times - a.times);
  const n = Math.min(5, Math.floor(old.length / 2));
  const show = (s: Scored) => `--- ${times(s.times)} my usual, ${count(s.value)} ${metric.toLowerCase()}, ${day(s.post.date)}${s.post.format ? `, ${s.post.format}` : ''}\n${s.post.text.trim().slice(0, 1500)}`;
  return [
    `Below are my ${n} best posts and my ${n} quietest ones. "3.0× my usual" means the post got 3 times my own median, so big and small months are already evened out.`,
    `BEST\n\n${old.slice(0, n).map(show).join('\n\n')}`,
    `QUIET\n\n${old.slice(-n).reverse().map(show).join('\n\n')}`,
    real.length ? `The numbers already say this, so do not repeat it: ${real.map((t) => `${t.name.toLowerCase()} (${times(t.yes)} against ${times(t.no)})`).join('; ')}.` : 'Weekday, length, questions and links do not explain the difference, I checked.',
    'Read them as a stranger who scrolls on a phone. Then answer:\n1. What do the best ones do that the quiet ones do not? Quote the exact words that show it.\n2. Which of your reasons could be plain luck? Say it.\n3. Give me 3 ideas for the next post that repeat what works, on topics I already write about. No ready text, I write myself.',
  ].join('\n\n');
}

export function toCsv(scored: Scored[], metric: string): string {
  const q = (s: string | number) => { const t = String(s); return `"${(/^[=+\-@]/.test(t) && typeof s === 'string' ? `'${t}` : t).replace(/"/g, '""')}"`; };
  return ['date,times_your_usual,' + q(metric) + ',your_usual,format,url,text', ...scored.map((s) => [q(s.post.date === null ? '' : new Date(s.post.date).toISOString().slice(0, 10)), s.times.toFixed(2), s.value, s.usual, q(s.post.format), q(s.post.url), q(s.post.text)].join(','))].join('\n');
}
