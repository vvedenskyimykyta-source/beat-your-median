/**
 * Turns a file or pasted text into posts. No libraries, everything happens in the browser.
 * Knows the LinkedIn analytics export (xlsx) and any table with a header row.
 */
export type Rows = string[][];
export interface Table { name: string; rows: Rows }
export interface Post { id: number; date: number | null; hasTime: boolean; text: string; url: string; format: string; values: Record<string, number> }
export interface Data { name: string; metrics: string[]; posts: Post[]; /** only the best posts are in the file */ topOnly: boolean; dayFirst: boolean | null }

// ---------- csv

export function parseCsv(input: string): Rows {
  const s = input.replace(/^\uFEFF/, '');
  const head = s.slice(0, s.search(/\r?\n|$/));
  const sep = ['\t', ';', ','].map((c) => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: Rows = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[k + 1] === '"') { cell += '"'; k++; } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell.replace(/\r$/, ''));
  rows.push(row);
  return rows.filter((r) => r.some((x) => x.trim()));
}

// ---------- xlsx, which is a zip with xml inside

async function unzip(buf: ArrayBuffer): Promise<Map<string, () => Promise<string>>> {
  const v = new DataView(buf);
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This is not an Excel file.');
  const files = new Map<string, () => Promise<string>>();
  let p = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const at = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nameLen));
    files.set(name, async () => {
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
      const bytes = new Uint8Array(buf, start, size);
      if (method === 0) return new TextDecoder().decode(bytes);
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    });
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}

const unescape = (s: string) => s.replace(/&(#x?[\da-f]+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()]);
const texts = (xml: string) => [...xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => unescape(m[1])).join('');
const attr = (tag: string, name: string) => unescape(tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] ?? '');

export async function parseXlsx(buf: ArrayBuffer): Promise<Table[]> {
  const files = await unzip(buf);
  const read = (name: string) => files.get(name)?.() ?? Promise.resolve('');
  const shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => texts(m[1]));
  const links = new Map([...(await read('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\s[^>]*>/g)].map(([t]) => [attr(t, 'Id'), attr(t, 'Target')]));
  const out: Table[] = [];
  for (const [tag] of (await read('xl/workbook.xml')).matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)) {
    const target = links.get(attr(tag, 'r:id')) ?? '';
    const xml = await read(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const rows: Rows = [];
    for (const [, body] of xml.matchAll(/<(?:\w+:)?row(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
      const row: string[] = [];
      for (const [, a, inner = ''] of body.matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const letters = attr(a ?? '', 'r').replace(/\d+/g, '');
        const col = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : row.length;
        while (row.length < col) row.push('');
        const type = attr(a ?? '', 't');
        const value = inner.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1] ?? '';
        row[col] = type === 's' ? shared[+value] ?? '' : type === 'inlineStr' ? texts(inner) : unescape(value);
      }
      if (row.some((x) => x.trim())) rows.push(row);
    }
    out.push({ name: attr(tag, 'name'), rows });
  }
  return out;
}

// ---------- cells

/** "1,234" "1.2K" "45%" to a number. Anything else is null. */
export function toNumber(raw: string): number | null {
  const s = raw.trim().replace(/[\s\u00A0]/g, '');
  const m = s.match(/^([\d.,]+)([kKmM])?%?$/);
  if (!m) return null;
  let d = m[1];
  if (/^\d{1,3}([.,]\d{3})+$/.test(d) && !m[2]) d = d.replace(/[.,]/g, ''); // thousands
  else if (/,\d+$/.test(d) && !/\.\d/.test(d)) d = d.replace(',', '.'); // 3,5
  else d = d.replace(/,/g, '');
  const n = Number(d);
  return Number.isFinite(n) ? n * (m[2] ? (m[2].toLowerCase() === 'k' ? 1e3 : 1e6) : 1) : null;
}

const SLASH = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})\b/;
/** Dates are kept as the clock on the wall (UTC inside), so nobody's time zone moves a post to another day. */
export function toDate(raw: string, dayFirst: boolean): { ms: number; hasTime: boolean } | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s) && +s > 25569 && +s < 80000) return { ms: Math.round((+s - 25569) * 1440) * 60000, hasTime: +s % 1 !== 0 }; // Excel day number
  const t = s.match(/(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*([ap]\.?m)?/i);
  let mins = t ? (+t[1] % (t[3] ? 12 : 24)) * 60 + +t[2] : 0;
  if (t?.[3]?.toLowerCase().startsWith('p')) mins += 720;
  let y = 0, mo = 0, d = 0;
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const sl = s.match(SLASH);
  if (iso) [y, mo, d] = [+iso[1], +iso[2], +iso[3]];
  else if (sl) [y, mo, d] = [+sl[3] < 100 ? 2000 + +sl[3] : +sl[3], +sl[dayFirst ? 2 : 1], +sl[dayFirst ? 1 : 2]];
  else {
    if (!/[a-z]{3}/i.test(s) || !/\d{4}/.test(s)) return null; // "Dec 5, 2026"
    const p = new Date(s.replace(/\s(at|·)\s/, ' '));
    if (Number.isNaN(+p)) return null;
    [y, mo, d] = [p.getFullYear(), p.getMonth() + 1, p.getDate()];
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { ms: Date.UTC(y, mo - 1, d) + mins * 60000, hasTime: !!t };
}

// ---------- which column is what

const IS = {
  url: /^(post |tweet )?(url|link|permalink|post link)$|permalink|\burl\b/i,
  date: /date|publish(ed)? ?(time|at)?$|^time$|created|posted|sent at|^day$|fecha|дата/i,
  text: /^(post )?(text|content|caption|description|title|copy|message|post|tweet|body|hook)( text)?$|caption|post text|^texto|^текст/i,
  format: /post type|media type|content type|^type$|format|^tipo$/i,
  skip: /\bid\b|duration|account|username|profile|follower|network|percent|rate|ctr|comment$|^data comment|%/i,
};
const BEST = [/^impressions/i, /^((video|post|reel|total) )?(views|plays)/i, /^reach/i, /impression|view|reach|просмотр|impresi/i, /^engagements?/i, /likes|reactions/i];

/** The header is the first row where 2 or more cells look like names of columns we know. */
function findHeader(rows: Rows): number {
  return rows.slice(0, 25).findIndex((r) => {
    const cells = r.map((c) => c.trim()).filter(Boolean);
    const known = cells.filter((c) => c.length < 60 && (IS.url.test(c) || IS.date.test(c) || IS.text.test(c) || BEST.some((b) => b.test(c)))).length;
    return known >= 2 && cells.every((c) => toNumber(c) === null);
  });
}

/** 1 table to posts. LinkedIn puts 2 tables next to each other, so posts with the same link are glued together. */
export function toData(table: Table, forceDayFirst?: boolean): Data | null {
  const h = findHeader(table.rows);
  if (h < 0) return null;
  const head = table.rows[h].map((c) => c.trim());
  const body = table.rows.slice(h + 1);
  const blocks: number[][] = [[]];
  head.forEach((name, c) => {
    const here = blocks[blocks.length - 1];
    if (name && IS.url.test(name) && here.some((k) => IS.url.test(head[k]))) blocks.push([c]);
    else if (name) here.push(c);
  });

  let first = 0, second = 0, slash = 0;
  for (const cols of blocks) {
    const c = cols.find((k) => IS.date.test(head[k]));
    if (c !== undefined) for (const r of body) { const m = (r[c] ?? '').trim().match(SLASH); if (m) { slash++; if (+m[1] > 12) first++; if (+m[2] > 12) second++; } }
  }
  const sure = first && !second ? true : second && !first ? false : null;
  const dayFirst = forceDayFirst ?? sure ?? false;

  const posts = new Map<string, Post>();
  const count = new Map<string, number>();
  blocks.forEach((cols, b) => {
    const pick = (re: RegExp, not?: number[]) => cols.find((c) => re.test(head[c]) && !not?.includes(c));
    const url = pick(IS.url);
    const date = cols.find((c) => IS.date.test(head[c]) && body.some((r) => toDate(r[c] ?? '', dayFirst)));
    const format = pick(IS.format);
    const used = [url, date, format].filter((c) => c !== undefined) as number[];
    // several columns can be called "title" or "description", the one with the longest texts wins
    const text = cols.filter((c) => IS.text.test(head[c]) && !used.includes(c) && !IS.skip.test(head[c]))
      .map((c) => [c, body.reduce((n, r) => n + (toNumber(r[c] ?? '') === null ? (r[c] ?? '').length : 0), 0)]).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1])[0]?.[0];
    const metrics = cols.filter((c) => c !== text && !used.includes(c) && !IS.skip.test(head[c]) && body.filter((r) => toNumber(r[c] ?? '') !== null).length >= Math.max(1, body.filter((r) => (r[c] ?? '').trim()).length * 0.8));
    body.forEach((r, n) => {
      const cell = (c?: number) => (c === undefined ? '' : (r[c] ?? '').trim());
      const values: Record<string, number> = {};
      for (const c of metrics) { const v = toNumber(cell(c)); if (v !== null) values[head[c]] = v; }
      if (!Object.keys(values).length) return;
      const when = toDate(cell(date), dayFirst);
      const link = /^https?:\/\//i.test(cell(url)) ? cell(url) : '';
      const key = link || `${b}-${n}`;
      const old = posts.get(key);
      for (const k of Object.keys(values)) if (!old || !(k in old.values)) count.set(k, (count.get(k) ?? 0) + 1);
      if (old) Object.assign(old.values, values);
      else posts.set(key, { id: 0, date: when?.ms ?? null, hasTime: when?.hasTime ?? false, text: cell(text), url: link, format: cell(format), values });
    });
  });
  const rank = (m: string) => { const n = BEST.findIndex((b) => b.test(m)); return n < 0 ? 99 : n; };
  const metrics = [...count.keys()].filter((m) => count.get(m)! >= 3).sort((a, b) => rank(a) - rank(b));
  if (!metrics.length) return null;
  const list = [...posts.values()].sort((a, b) => (a.date ?? 0) - (b.date ?? 0));
  list.forEach((p, n) => { p.id = n; });
  return { name: table.name, metrics, posts: list, topOnly: /top posts/i.test(table.name), dayFirst: slash && sure === null ? dayFirst : null };
}

/** All tables in a file that look like a list of posts, the most useful first. */
export async function readFile(file: File): Promise<Table[]> {
  const buf = await file.arrayBuffer();
  const zip = new Uint8Array(buf.slice(0, 2));
  const tables = zip[0] === 0x50 && zip[1] === 0x4b ? await parseXlsx(buf) : [{ name: file.name, rows: parseCsv(decode(buf)) }];
  return usable(tables);
}
export function usable(tables: Table[]): Table[] {
  const score = (t: Table) => {
    const d = toData(t);
    if (!d) return -1;
    const isPosts = d.posts.some((p) => p.url || p.text);
    return (isPosts ? 1e6 : 0) - (d.topOnly ? 1e5 : 0) + d.posts.length;
  };
  return tables.map((t) => [t, score(t)] as const).filter(([, s]) => s >= 3).sort((a, b) => b[1] - a[1]).map(([t]) => t)
    .filter((t, _, all) => toData(t)!.posts.some((p) => p.url || p.text) || !toData(all[0])!.posts.some((p) => p.url || p.text));
}
function decode(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf.slice(0, 2));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error('This is an old .xls file. Open it and save as .xlsx or .csv.');
  return new TextDecoder().decode(buf);
}
