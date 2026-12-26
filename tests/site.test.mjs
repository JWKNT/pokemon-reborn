import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { buildSite, loadNote, loadScript } from '../lib/pages.mjs';
import { jsonText, linkPolicy, markdown, plainText, scriptSummary } from '../lib/render.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const selection = JSON.parse(read('data/selection.json'));
const reasoning = JSON.parse(read('data/reasoning.json'));
const provenance = JSON.parse(read('data/provenance.json'));
const video = JSON.parse(read('data/video.json'));
const notes = selection.notes.map(name => loadNote(name, read(`data/notes/${name}`)));
const scripts = selection.scripts.map(name => loadScript(name, read(`data/scripts/${name}`)));
const files = buildSite({ reasoning, provenance, notes, scripts, video });
const pages = [...files].filter(([path]) => path.endsWith('.html') && !path.startsWith('scripts/code/'));
const decode = html => html.replace(/<[^>]+>/g, '').replace(/&(lt|gt|quot|#x27|#39|amp);/g, (_, e) => ({ lt: '<', gt: '>', quot: '"', '#x27': "'", '#39': "'", amp: '&' })[e]);

test('committed pages are the deterministic build of the committed data', () => {
  for (const [path, content] of files) assert.equal(read(path), content, `${path}: run npm run build`);
  for (const dir of ['video', 'reasoning', 'notes', 'scripts/code', 'scripts/source']) {
    const count = readdirSync(new URL(`${dir}/`, root), { recursive: true }).filter(name => /\.(html|txt)$/.test(name)).length;
    assert.equal(count, [...files.keys()].filter(path => path.startsWith(`${dir}/`)).length, `${dir} has no stale files`);
  }
});

test('the overview links only to populated file groups and shows each group size', () => {
  const index = files.get('index.html');
  const counts = [...index.matchAll(/class="message-count">([\d,]+)<\/span>/g)].map(m => Number(m[1].replaceAll(',', '')));
  assert.deepEqual(counts, reasoning.tasks.map(t => t.messages.length));
  for (const dir of ['notes', 'scripts']) {
    const page = files.get(`${dir}/index.html`);
    for (const task of reasoning.tasks) {
      const count = Object.values(provenance.placements[dir]).filter(p => p.task === task.n).length;
      const href = `href="/pokemon-reborn/${dir}/#g-${task.n}"`;
      assert.equal(index.includes(href), count > 0);
      assert.equal(page.includes(`href="#g-${task.n}"`), count > 0);
      if (!count) continue;
      assert.ok(page.includes(`id="g-${task.n}"`));
      assert.ok(index.split(href)[1].split('</a>')[0].endsWith(`>${count}`));
    }
  }
});

test('reasoning keeps every timestamped message and nothing but the messages', () => {
  assert.equal(reasoning.tasks.length, 31);
  assert.equal(reasoning.tasks.reduce((n, t) => n + t.messages.length, 0), provenance.counts.messages);
  for (const task of reasoning.tasks) {
    assert.ok(task.messages.length > 0, `task ${task.n}`);
    for (const [i, m] of task.messages.entries()) {
      assert.match(m.time, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-04:00$/);
      if (i) assert.ok(m.time >= task.messages[i - 1].time, `task ${task.n} message ${i + 1} is in order`);
    }
  }
  // Prompts, steers and tool lines stay private.
  const published = read('data/reasoning.json') + pages.filter(([p]) => p.startsWith('reasoning/')).map(([, html]) => html).join('');
  for (const leak of ['] PROMPT:', '] STEER:', '] TOOLS:', 'You are going to be playing Pokemon Reborn', 'Searched files:', 'Read files/logs:']) assert.ok(!published.includes(leak), leak);
  const page = files.get('reasoning/01/index.html');
  assert.match(page, /<li class="message" id="m1"><a class="message-time" href="#m1"><time datetime="2026-09-19T13:45:53-04:00">13:45:53<\/time><\/a>/);
});

test('multi-day transcripts link the exact message counts to their dates', () => {
  for (const task of reasoning.tasks) {
    const page = files.get(`reasoning/${String(task.n).padStart(2, '0')}/index.html`);
    const dates = task.messages.map(m => m.time.slice(0, 10));
    const days = [...new Set(dates)];
    const links = [...page.matchAll(/href="#d-([\d-]+)"><span>[^<]+<\/span><span>([\d,]+) messages?</g)];
    assert.deepEqual(links.map(m => m[1]), days.length > 1 ? days : []);
    for (const [, date, total] of links) {
      assert.equal(Number(total.replaceAll(',', '')), dates.filter(d => d === date).length);
      assert.ok(page.includes(`id="d-${date}"`));
    }
  }
});

test('the reasoning index counts each EDT timestamp once and uses a common scale', () => {
  const rows = [...files.get('reasoning/index.html').matchAll(/<div class="hourly"[^>]*>(.*?)<\/div>/g)];
  assert.equal(rows.length, reasoning.tasks.length);
  const expected = reasoning.tasks.map(t => Array.from({ length: 24 }, (_, h) =>
    t.messages.filter(m => Number(m.time.slice(11, 13)) === h).length));
  const maximum = Math.max(...expected.flat());
  rows.forEach(([, row], index) => {
    const bars = [...row.matchAll(/title="(\d+):00 EDT · ([\d,]+) messages?" style="--amount:([\d.]+)%"/g)];
    assert.equal(bars.length, 24);
    bars.forEach(([, label, count, height], hour) => {
      assert.equal(Number(label), hour);
      assert.equal(Number(count.replaceAll(',', '')), expected[index][hour]);
      assert.equal(height, (expected[index][hour] * 100 / maximum).toFixed(2));
    });
  });
});

test('the selection holds planning notes and gameplay scripts, not media work or copied guides', () => {
  assert.equal(notes.length, 195);
  assert.equal(scripts.length, 1197);
  for (const name of selection.notes) assert.doesNotMatch(name, /walkthrough|-status\.json$|-navigation\.json$|battle-log|media|render|idle|framing|timestamps|capture-log|archive|publish|music|bgm|video/i, name);
  for (const name of selection.scripts) assert.doesNotMatch(name, /^(render|revise\d+_media|rotate\d|audit_|clean_video|bgm|video_|window_record|record_session|qa_|publish|export|trim_|scan_idle|refine_idle|review_idle)/i, name);
  for (const kind of ['notes', 'scripts']) for (const name of selection[kind]) assert.ok(provenance.placements[kind][name], `${kind}/${name} has a task`);
  const text = [...notes.map(n => n.source), ...scripts.map(s => s.source)].join('\n');
  assert.doesNotMatch(text, /sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|drive\.google\.com/);
});

test('every highlighted script keeps its exact source text', () => {
  for (const script of scripts) {
    const html = files.get(`scripts/code/${script.name}.html`);
    const code = /<code class="hljs[^"]*">([\s\S]*)<\/code><\/pre>/.exec(html)?.[1];
    assert.ok(code !== undefined, script.name);
    assert.equal(decode(code), script.source, script.name);
    assert.equal(files.get(`scripts/source/${script.name}.txt`), script.source);
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.match(html, new RegExp(`<pre class="ui-code" data-fragment tabindex="0" aria-label="Source of ${script.name.replace(/[.]/g, '\\.')}">`));
  }
});

test('notes keep their content: JSON data is unchanged and text keeps its words', () => {
  for (const note of notes.filter(n => n.kind === 'json')) assert.deepEqual(JSON.parse(jsonText(note.source)), JSON.parse(note.source), note.name);
  for (const note of notes) assert.match(files.get(`notes/${note.name}.html`), /<article class="note-body" data-fragment>/, note.name);
  const sample = notes.find(n => n.kind === 'text');
  const words = sample.source.match(/[A-Za-z]{6,}/g).slice(0, 20);
  for (const word of words) assert.ok(files.get(`notes/${sample.name}.html`).includes(word), word);
});

test('Markdown is escaped and only web links or published files become links', () => {
  const resolve = linkPolicy({ notes: new Map([['gym-03-plan.md', '/pokemon-reborn/notes/gym-03-plan.md.html']]), scripts: new Set(['nav.py']), scriptHref: n => `/pokemon-reborn/scripts/#${n}` });
  const render = markdown({ headingOffset: 1, resolve });
  const html = render('# Plan\n\nSee <script>alert(1)</script> [guide](https://bigjra.github.io/reborn/) [video](</Users/jw/Desktop/bin/reborn/gym-10-game-4x-bgm.mp4>) [note](notes/gym-03-plan.md) [code](scripts/nav.py) ![x](a.png)');
  assert.match(html, /<h2>Plan<\/h2>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<a href="https:\/\/bigjra\.github\.io\/reborn\/">guide<\/a>/);
  assert.doesNotMatch(html, /href="[^"]*(?:Users|\.mp4)/);
  assert.match(html, /<a href="\/pokemon-reborn\/notes\/gym-03-plan\.md\.html">note<\/a>/);
  assert.match(html, /<a href="\/pokemon-reborn\/scripts\/#nav\.py">code<\/a>/);
  assert.doesNotMatch(html, /<img|<script/);
  // Inline tags stay visible as escaped text around the rendered Markdown.
  assert.equal(render('<b>[x](https://a.example/)</b>').trim(), '<p>&lt;b&gt;<a href="https://a.example/">x</a>&lt;/b&gt;</p>');
  assert.equal(plainText('one <b>\ntwo\n\nhttps://x.example/a'), '<p>one &lt;b&gt;\ntwo</p>\n<p><a href="https://x.example/a">https://x.example/a</a></p>');
  assert.equal(scriptSummary('a.py', '#!/usr/bin/env python3\n"""Enter a fight.\n\nMore."""\nimport os\n'), 'Enter a fight.');
});

test('the video page embeds one privacy-enhanced player beside the YouTube chapters', () => {
  const html = files.get('video/index.html');
  assert.equal((html.match(/<iframe\b/g) || []).length, 1);
  assert.match(html, /<iframe id="video-player" src="https:\/\/www\.youtube-nocookie\.com\/embed\/EYW0uMI1gCc\?rel=0&amp;enablejsapi=1" title="I made GPT-6 play Pokémon Reborn for an entire month \(YouTube video player\)"/);
  assert.doesNotMatch(html, /autoplay=1/);
  assert.match(html, /<script src="\/pokemon-reborn\/assets\/video\.js\?v=[^"]+" defer><\/script>/);
  const links = [...html.matchAll(/<a class="chapter-link" href="https:\/\/www\.youtube\.com\/watch\?v=EYW0uMI1gCc(?:&amp;t=(\d+)s)?" data-chapter-start="(\d+)"/g)];
  assert.equal(links.length, 32);
  const widths = Array.from(html.matchAll(/--seconds:(\d+)/g), m => Number(m[1]));
  assert.deepEqual(widths, video.chapters.map((chapter, i) =>
    (video.chapters[i + 1]?.start ?? video.seconds) - chapter.start));
  assert.equal(widths.reduce((a, b) => a + b, 0), video.seconds);
  assert.deepEqual(links.map(m => Number(m[2])), video.chapters.map(c => c.start));
  for (const [, t, start] of links) assert.equal(Number(t || 0), Number(start));
  assert.match(html, /data-chapter-start="0" aria-current="true"><span class="chapter-time">0:00<\/span><span class="chapter-name">Intro<\/span><span class="chapter-length">3:51<\/span>/);
  assert.match(html, /<span class="chapter-time">3:02:21<\/span><span class="chapter-name">Epilogue<\/span><span class="chapter-length">4:39<\/span>/);
  assert.equal((html.match(/aria-current="true"/g) || []).length, 1);
  assert.throws(() => buildSite({ reasoning, provenance, notes, scripts, video: { ...video, chapters: [{ start: 5, title: 'Late' }, ...video.chapters.slice(1)] } }), /0:00/);
  for (const [path, page] of pages) if (path !== 'video/index.html') assert.match(page, /<a href="\/pokemon-reborn\/video\/">Video<\/a>/, path);
});

test('pages share the site frame, identity and canonical routes', () => {
  for (const [path, html] of pages) {
    assert.match(html, /<link rel="canonical" href="https:\/\/jehlp\.net\/pokemon-reborn\/[^"]*">/, path);
    assert.match(html, /<a class="skip-link" href="#main">/, path);
    assert.match(html, /<img class="site-mark" src="https:\/\/jehlp\.net\/site-theme\/v2\/marks\/pokemon-reborn\.png" width="32" height="32" alt=""><span class="site-title">Pokémon Reborn<\/span>/, path);
    assert.match(html, /<span class="site-utility-pair"><a class="site-home" href="https:\/\/jehlp\.net\/"/, path);
    assert.match(html, /site-theme\/v2\/components\.css\?v=20261102-code/, path);
    assert.equal((html.match(/<h1\b/g) || []).length, 1, path);
  }
});

test('every internal link and listing source resolves, and fragments stay unlinked', () => {
  const exists = path => existsSync(new URL(path.replace(/^\/pokemon-reborn\//, '').replace(/\/$/, '/index.html').replace(/^$/, 'index.html'), root)) || files.has(path.replace(/^\/pokemon-reborn\//, '').replace(/\/$/, '/index.html'));
  for (const [path, html] of pages) {
    const base = new URL(path, 'https://jehlp.net/pokemon-reborn/');
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
    for (const [, attr, href] of html.matchAll(/ (href|data-src)="([^"]+)"/g)) {
      const url = new URL(href.replaceAll('&amp;', '&'), base);
      if (url.origin !== 'https://jehlp.net' || !url.pathname.startsWith('/pokemon-reborn/')) continue;
      const target = decodeURIComponent(url.pathname);
      assert.ok(exists(target === '/pokemon-reborn/' ? '' : target), `${path}: ${href}`);
      if (url.hash && url.pathname === base.pathname) assert.ok(ids.has(decodeURIComponent(url.hash.slice(1))), `${path}: ${href}`);
      if (attr === 'href') assert.doesNotMatch(target, /\/scripts\/code\//, `${path} links a fragment`);
    }
  }
});
