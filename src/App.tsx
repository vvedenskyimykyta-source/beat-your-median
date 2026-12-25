import { useEffect, useMemo, useRef, useState } from 'react';
import { BUBBLE, Footer, Logo } from './brand/Brand';
import { DEMO, DEMO_NOW } from './demo';
import { parseCsv, readFile, toData, usable, type Table } from './read';
import { MIN, WINDOW, count, day, prompt, score, shift, times, toCsv, traits, type Base, type Scored } from './stats';

const REPO = 'beat-your-median';
/** The private preview can not save files, so it hides that button. */
const PREVIEW = import.meta.env.MODE === 'preview';

interface Source { tables: Table[]; at: number; now: number; demo: boolean }
const BAKERY: Source = { tables: [{ name: 'Bakery', rows: DEMO }], at: 0, now: DEMO_NOW, demo: true };

export function App() {
  const [src, setSrc] = useState<Source>(BAKERY);
  const [dayFirst, setDayFirst] = useState<boolean | undefined>();
  const [want, setWant] = useState('');
  const [base, setBase] = useState<Base>('all');
  const [last, setLast] = useState(0); // days, 0 is all time
  const [pick, setPick] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const [said, setSaid] = useState('');
  const chart = useRef<HTMLElement>(null);

  useEffect(() => { if (said) { const t = setTimeout(() => setSaid(''), 2500); return () => clearTimeout(t); } }, [said]);

  const all = useMemo(() => toData(src.tables[src.at], dayFirst)!, [src, dayFirst]);
  // "last 90 days" makes sense only when it leaves enough posts, and not all of them
  const since = (d: number) => all.posts.filter((p) => p.date !== null && src.now - p.date <= d * 864e5);
  const spans = [90, 30].filter((d) => { const n = since(d).length; return n >= 10 && n < all.posts.length; });
  const span = spans.includes(last) ? last : 0;
  const data = useMemo(() => (span ? { ...all, posts: since(span) } : all), [all, span]);
  const metric = data.metrics.includes(want) ? want : data.metrics[0];
  const r = useMemo(() => {
    if (base === 'all' || !span) return score(data.posts, metric, base, src.now);
    // "the 20 posts before it" may be older than the chosen period, so they are taken from the whole file
    const whole = score(all.posts, metric, base, src.now);
    const inside = new Set(data.posts.map((p) => p.id));
    const scored = whole.scored.filter((s) => inside.has(s.post.id));
    const has = data.posts.filter((p) => metric in p.values);
    return { ...whole, scored, fresh: scored.filter((s) => s.fresh).length, noHistory: has.length - scored.length };
  }, [all, data, span, metric, base, src]);
  const moved = useMemo(() => shift(r.scored), [r]);
  const found = useMemo(() => traits(r.scored), [r]);
  const best = useMemo(() => [...r.scored].sort((a, b) => b.times - a.times), [r]);
  const chosen = r.scored.find((s) => s.post.id === pick) ?? best[0];
  const settled = r.scored.filter((s) => !s.fresh);
  const beat = settled.filter((s) => s.times >= 2).length;
  const unit = metric.toLowerCase();

  const open = (tables: Table[], now: number) => {
    if (!tables.length) { setError('I do not see a list of posts here. I need a row with names of columns, and at least 3 posts with a number such as views, impressions or likes.'); return; }
    setError(''); setPick(null); setWant(''); setDayFirst(undefined); setBase('all'); setLast(0);
    setSrc({ tables, at: 0, now, demo: false });
    requestAnimationFrame(() => chart.current?.scrollIntoView());
  };
  const take = async (file?: File | null) => {
    if (!file) return;
    if (file.size > 30e6) { setError('This file is over 30 MB. It is probably not a list of posts.'); return; }
    try { open(await readFile(file), Math.min(Date.now(), file.lastModified || Date.now())); } catch (e) { setError(e instanceof Error && e.message.endsWith('.') ? e.message : 'I could not open this file. Save it as .csv or .xlsx and try again.'); }
  };
  const copy = async (text: string, ok: string) => { try { await navigator.clipboard.writeText(text); setSaid(ok); } catch { setSaid('The browser did not let me copy.'); } };
  const save = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF' + toCsv(r.scored, metric)], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: 'my-posts-against-my-median.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const withText = r.scored.filter((s) => s.post.text && !s.fresh).length;

  return (
    <>
      <header className="hero" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}>
        <div className="wrap">
          <nav className="nav"><Logo /><div><a href="#file">Where to get the file</a><a className="hide-s" href={`https://github.com/vvedenskyimykyta-source/${REPO}`}>GitHub</a></div></nav>
          <div className="top">
            <div>
              <h1>Was it a good post, or just a normal one for you?</h1>
              <p className="lead">Other people's averages do not help. This compares every post with your own usual result, the median.</p>
            </div>
            <div className={`card drop${over ? ' over' : ''}`}>
              <label className="btn" htmlFor="up">Choose a file</label>
              <input id="up" className="sr" type="file" accept=".csv,.tsv,.txt,.xlsx" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ''; }} />
              <p>Or drop it here. LinkedIn, Instagram or your own table, .xlsx or .csv.</p>
              <details>
                <summary>Paste rows from a spreadsheet</summary>
                <Paste onRows={(t) => open(usable([{ name: 'Pasted rows', rows: parseCsv(t) }]), Date.now())} />
              </details>
              {error && <p className="err" role="alert">{error}</p>}
              <p className="note">The file stays in your browser. There is no server.</p>
            </div>
          </div>
        </div>
      </header>

      <main>
        <section className="field" ref={chart}>
          <div className="wrap">
            <div className="set">
              {src.tables.length > 1 && <Choice label="Sheet" value={src.at} options={src.tables.map((t, n) => [n, t.name])} onPick={(v) => { setSrc({ ...src, at: Number(v) }); setPick(null); }} />}
              <Choice label="Count by" value={metric} options={data.metrics.map((m) => [m, m])} onPick={(v) => setWant(String(v))} />
              {spans.length > 0 && <Choice label="Posts" value={span} options={[[0, 'All time'], ...spans.map((d): [number, string] => [d, `Last ${d} days`])]} onPick={(v) => { setLast(Number(v)); setPick(null); }} />}
              <Choice label="Compare with" value={base} options={[['all', 'All my posts'], ['before', `The ${WINDOW} posts before it`]]} onPick={(v) => setBase(v as Base)} />
              {data.dayFirst !== null && !src.demo && <Choice label="Dates" value={data.dayFirst ? 'd' : 'm'} options={[['m', 'Month first'], ['d', 'Day first']]} onPick={(v) => setDayFirst(v === 'd')} />}
              {!src.demo && <button type="button" className="btn sm ghost" onClick={() => { setSrc(BAKERY); setPick(null); }}>Back to the example</button>}
            </div>
            {src.demo && <p className="tip">This is a bakery that does not exist, I made up its {r.scored.length} posts. Put your file in to see yours.</p>}
            {data.topOnly && <p className="tip warn">LinkedIn puts only your best 50 posts in this sheet, so your real usual result is lower. If your file has the sheet "MOST RECENT POSTS", choose it.</p>}
            {base === 'all' && moved && <p className="tip warn">Your usual changed inside this period, from {count(moved.from)} {unit} in the older half to {count(moved.to)} in the newer one. So old and new posts are not equal here. <button type="button" className="btn sm" onClick={() => setBase('before')}>Compare with the {WINDOW} posts before each</button></p>}
            {r.scored.length >= 3 && chosen ? (
              <>
                <h2>{beat === 0 ? 'No post did 2 times better than usual yet' : `${beat} of ${settled.length} posts did 2 times better than usual`}</h2>
                <p className="tip">{base === 'all' ? `1× is your usual, ${count(r.usual)} ${unit}.` : `1× is the median of the ${WINDOW} posts before each one.`} Every line up is 2 times more. Press a post to read it.</p>
                <Bubbles scored={r.scored} chosen={chosen} onPick={setPick} />
                <Detail s={chosen} metric={unit} base={base} onStep={(d) => { const k = best.indexOf(chosen) + d; setPick(best[k].post.id); }} place={best.indexOf(chosen) + 1} of={best.length} />
                {(r.fresh > 0 || r.noHistory > 0) && <p className="tip">{r.fresh > 0 && `${r.fresh} ${r.fresh === 1 ? 'post is' : 'posts are'} younger than 3 days and still growing. The chart shows them pale and does not count them in your usual. `}{r.noHistory > 0 && `The first ${r.noHistory} posts are not here, they have fewer than ${MIN} posts before them.`}</p>}
              </>
            ) : <h2>There is not enough to compare. {r.fresh > 0 && r.fresh >= data.posts.length - 2 ? 'Your posts are younger than 3 days, come back when they are older.' : r.usual === 0 ? `Half of your posts have 0 ${unit}, choose another number.` : `I need at least ${base === 'before' ? MIN + 3 : 3} posts.`}</h2>}
          </div>
        </section>

        {best.length >= 6 && (
          <section>
            <div className="wrap lists">
              <List title="Your best" items={best.slice(0, 5)} onPick={(id) => { setPick(id); chart.current?.scrollIntoView(); }} />
              <List title="Your quiet ones" items={best.filter((s) => !s.fresh).slice(-5).reverse()} onPick={(id) => { setPick(id); chart.current?.scrollIntoView(); }} />
            </div>
          </section>
        )}

        <section className="share">
          <div className="wrap">
            <h2>What the good ones share</h2>
            {found.length === 0 ? <p className="lead">I can not tell yet. Every sign needs at least {MIN} posts with it and {MIN} without.</p> : (
              <>
                <p className="lead">{found.some((t) => t.real) ? `I asked ${found.length} simple questions about your posts. ${found.filter((t) => t.real).length === 1 ? 'This answer is' : 'These answers are'} probably not luck.` : `I asked ${found.length} simple questions about your posts. No answer is strong enough, so do not change anything because of the weekday.`}</p>
                {base === 'all' && moved && found.some((t) => t.real) && <p className="tip warn">Careful, your usual changed inside this period. If you also started to write differently at that time, the new habit gets the credit for the growth. <button type="button" className="btn sm" onClick={() => setBase('before')}>Compare with the {WINDOW} posts before each</button></p>}
                <Traits list={found.filter((t) => t.real)} />
                {found.filter((t) => t.real).length > 1 && <p className="tip">Several signs can be 1 habit. {src.demo ? 'In this bakery the stories that start with "I" are also longer and full of numbers, so it is 1 finding and not 3.' : 'If your stories are long, "longer" and "story" win together. Look at the posts before you make a rule.'}</p>}
                {found.some((t) => !t.real) && (
                  <details open={!found.some((t) => t.real)}>
                    <summary>{found.filter((t) => !t.real).length} more that could be luck</summary>
                    <Traits list={found.filter((t) => !t.real)} />
                  </details>
                )}
              </>
            )}
          </div>
        </section>

        <section className="take">
          <div className="wrap">
            <h2>Take it with you</h2>
            <p className="lead">{withText >= 6 ? 'The numbers know which post worked, not why. Copy your best and quiet posts with a ready request, and paste it in Claude or any other AI chat.' : 'Your file has no texts of posts, so there is nothing to send to an AI chat. You can still take the table and add the texts yourself.'}</p>
            <div className="row">
              {withText >= 6 && <button type="button" className="btn" onClick={() => copy(prompt(r.scored, metric, found.filter((t) => t.real)), 'Copied. Paste it in the chat.')}>Copy the request</button>}
              {PREVIEW ? <button type="button" className="btn w" onClick={() => copy(toCsv(r.scored, metric), 'Copied as a table.')}>Copy the table</button> : <button type="button" className="btn w" onClick={save}>Download the table</button>}
              <span role="status" className="said">{said}</span>
            </div>
          </div>
        </section>

        <section className="how" id="file">
          <div className="wrap">
            <h2>Where to get the file</h2>
            <dl>
              <dt>LinkedIn</dt><dd>On a computer open your profile, then Analytics, then Post impressions. Choose the longest period and press Export. The file has no texts, LinkedIn does not put them there.</dd>
              <dt>Instagram and Facebook</dt><dd>Open Meta Business Suite, then Insights, then Content, and press Export data. This one has your captions.</dd>
              <dt>Threads, TikTok, X</dt><dd>They do not give you a good file. If you publish through Buffer, connect Buffer to Claude and ask for a table, then paste it here.
                <div className="row ask"><button type="button" className="btn sm" onClick={() => copy(BUFFER, 'Copied. Paste it in Claude.')}>Copy the request for Claude</button><span role="status" className="said">{said === 'Copied. Paste it in Claude.' ? said : ''}</span></div></dd>
              <dt>Your own table</dt><dd>1 row is 1 post. The first row has names, for example Date, Text, Format, Views. The order does not matter.</dd>
            </dl>
            <h2>How it counts</h2>
            <dl>
              <dt>Your usual</dt><dd>Put all posts in a line from the smallest to the biggest and take the one in the middle. 1 viral post moves an average a lot and does not move the median at all.</dd>
              <dt>2.0×</dt><dd>This post got 2 times your usual. If your account grows fast, compare with the {WINDOW} posts before it, or the old posts will look worse than they were.</dd>
              <dt>Probably not luck</dt><dd>When you ask 15 questions about 40 posts, 1 of them looks true by accident. So the bar goes up with every question. It is still a sign and not a proof, try it in the next 10 posts.</dd>
              <dt>What it can not see</dt><dd>The picture, the topic, the news of that day and who shared it. That is your part.</dd>
            </dl>
          </div>
        </section>
      </main>
      <Footer repo={REPO}>I made it for my own posts, because "it did well" is not a number. Your file stays in your browser.</Footer>
    </>
  );
}

const BUFFER = `Use Buffer. Take all my sent posts from the last 90 days with their metrics, only 1 network, ask me which one.
Give me a CSV file, 1 row is 1 post, with these columns: Date, Text, Format, Views, Likes, Comments, Shares, Link.
Keep the date with the time and the full text. If a number is missing, leave the cell empty, do not guess.`;

function Paste({ onRows }: { onRows: (t: string) => void }) {
  const [t, setT] = useState('');
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (t.trim()) onRows(t); }}>
      <label className="sr" htmlFor="paste">Rows with names of columns</label>
      <textarea id="paste" rows={5} value={t} onChange={(e) => setT(e.target.value)} placeholder={'Date\tText\tViews\n2026-12-01\tMy first post\t1200'} />
      <button className="btn sm" disabled={!t.trim()}>Show my posts</button>
    </form>
  );
}

function Choice({ label, value, options, onPick }: { label: string; value: string | number; options: [string | number, string][]; onPick: (v: string) => void }) {
  return (
    <label className="choice"><span>{label}</span>
      <select value={value} onChange={(e) => onPick(e.target.value)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>
    </label>
  );
}

/** Every post is a speech bubble. Up means better than usual, each line is 2 times more. */
function Bubbles({ scored, chosen, onPick }: { scored: Scored[]; chosen: Scored; onPick: (id: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(1100);
  useEffect(() => {
    const eye = new ResizeObserver(([e]) => setW(e.contentRect.width));
    eye.observe(box.current!);
    return () => eye.disconnect();
  }, []);
  const small = w < 640;
  const h = small ? 380 : 480;
  const size = Math.max(small ? 16 : 20, Math.min(small ? 26 : 38, (w / scored.length) * 1.5));
  const log = scored.map((s) => Math.log2(Math.max(s.times, 1 / 16)));
  const top = Math.max(2, Math.ceil(Math.max(...log) + 0.25));
  const low = Math.min(-1, Math.floor(Math.min(...log) - 0.1));
  const y = (v: number) => size / 2 + ((top - v) / (top - low)) * (h - size);
  const dated = scored.every((s) => s.post.date !== null);
  const [t0, t1] = [scored[0].post.date ?? 0, scored[scored.length - 1].post.date ?? 0];
  const left = small ? 40 : 60;
  // by order and not by date: 10 posts in 1 week and a silent summer would make 1 pile and a desert
  const x = (n: number) => left + size / 2 + (n / Math.max(1, scored.length - 1)) * (w - left - size);
  const lines = Array.from({ length: top - low + 1 }, (_, n) => low + n);
  const order = scored.map((s, n) => ({ s, n })).sort((a, b) => Number(a.s === chosen) - Number(b.s === chosen));
  return (
    <div className="chart" ref={box}>
      <svg width={w} height={h + 34} role="group" aria-label="Your posts, higher is better than usual">
        {lines.map((v) => (
          <g key={v} className={v === 0 ? 'one' : ''}>
            <line x1={left} x2={w} y1={y(v)} y2={y(v)} />
            <text x={0} y={y(v) + 5}>{v >= 0 ? `${2 ** v}×` : v === -1 ? '½×' : v === -2 ? '¼×' : `1/${2 ** -v}`}</text>
          </g>
        ))}
        {order.map(({ s, n }) => {
          const cx = x(n) - size / 2;
          const cy = y(log[n]) - size / 2;
          return (
            <g key={s.post.id} transform={`translate(${cx} ${cy})`} className={`b ${s.times >= 2 ? 'win' : s.times >= 1 ? 'up' : 'down'}${s === chosen ? ' on' : ''}${s.fresh ? ' fresh' : ''}`}
              role="button" tabIndex={0} aria-label={`${times(s.times)} your usual, ${day(s.post.date)}`} aria-pressed={s === chosen}
              onClick={() => onPick(s.post.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(s.post.id); } }}>
              <rect x={-4} y={-4} width={size + 8} height={size + 8} fill="transparent" />
              <svg width={size} height={size} viewBox="0 0 150 150" overflow="visible"><path d={BUBBLE} /></svg>
            </g>
          );
        })}
        {dated && <text className="end" x={left} y={h + 28}>{day(t0)}</text>}
        {dated && <text className="end" x={w} y={h + 28} textAnchor="end">{day(t1)}</text>}
      </svg>
    </div>
  );
}

function Detail({ s, metric, base, place, of, onStep }: { s: Scored; metric: string; base: Base; place: number; of: number; onStep: (d: number) => void }) {
  const p = s.post;
  return (
    <article className="card detail" aria-live="polite">
      <div>
        <strong className="big">{times(s.times)}</strong>
        <p>{count(s.value)} {metric}. {base === 'all' ? 'Your usual is' : 'Usual at that moment was'} {count(s.usual)}.{s.fresh ? ' It is younger than 3 days, so wait.' : ''}</p>
      </div>
      <div>
        <p className="note">{day(p.date, p.hasTime)}{p.format && `, ${p.format}`}</p>
        <blockquote>{p.text ? (p.text.length > 420 ? `${p.text.slice(0, 420)}…` : p.text) : 'The file does not have the text of this post.'}</blockquote>
        <div className="row">
          <button type="button" className="btn sm w" disabled={place === 1} onClick={() => onStep(-1)}>Better one</button>
          <button type="button" className="btn sm w" disabled={place === of} onClick={() => onStep(1)}>Next one</button>
          {p.url && <a className="btn sm" href={p.url} target="_blank" rel="noreferrer">Open the post</a>}
          <span className="note">Place {place} of {of}</span>
        </div>
      </div>
    </article>
  );
}

function List({ title, items, onPick }: { title: string; items: Scored[]; onPick: (id: number) => void }) {
  return (
    <div>
      <h2>{title}</h2>
      <ol>
        {items.map((s) => (
          <li key={s.post.id}><button type="button" onClick={() => onPick(s.post.id)}><b className="big">{times(s.times)}</b><span>{s.post.text ? s.post.text.split('\n')[0].slice(0, 130) : `Post from ${day(s.post.date)}`}</span></button></li>
        ))}
      </ol>
    </div>
  );
}

function Traits({ list }: { list: ReturnType<typeof traits> }) {
  const top = Math.max(1, ...list.flatMap((t) => [t.yes, t.no]));
  return (
    <ul className="traits">
      {list.map((t) => (
        <li key={t.name}>
          <h3>{t.name}</h3>
          <p className="barrow"><span style={{ width: `calc((100% - 9.5rem) * ${t.yes / top})` }} className={t.yes >= t.no ? 'good' : 'bad'} /><b>{times(t.yes)}</b><small>{t.nYes} {t.unit}</small></p>
          <p className="barrow"><span style={{ width: `calc((100% - 9.5rem) * ${t.no / top})` }} /><b>{times(t.no)}</b><small>the other {t.nNo}</small></p>
        </li>
      ))}
    </ul>
  );
}
