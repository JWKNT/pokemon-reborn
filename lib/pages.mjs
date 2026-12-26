import { BASE, page, escapeHtml, number, dayOf, clock, shortClock, longDate, shortDate, weekdayDate, taskLabel, taskHref } from './site.mjs';
import { LANGUAGE_LABELS, extension, languageOf, codeBlock, markdown, linkPolicy, plainText, jsonText, noteSummary, scriptSummary } from './render.mjs';

const pad = n => String(n).padStart(2, '0');
const kib = bytes => bytes < 1024 ? `${bytes} B` : `${number(Math.round(bytes / 102.4) / 10)} KB`;
export const noteHref = name => `${BASE}notes/${encodeURIComponent(name)}.html`;
export const scriptHref = name => `${BASE}scripts/#${encodeURIComponent(name)}`;
const kindOf = name => ({ md: 'markdown', txt: 'text' })[extension(name)] || languageOf(name) || 'text';

export function buildSite({ reasoning, provenance, notes, scripts, video }) {
  checkVideo(video);
  const tasks = reasoning.tasks;
  const messages = tasks.reduce((n, t) => n + t.messages.length, 0);
  const noteLinks = new Map(notes.map(n => [n.name, noteHref(n.name)]));
  const resolve = linkPolicy({ notes: noteLinks, scripts: new Set(scripts.map(s => s.name)), scriptHref });
  const messageText = markdown({ headingOffset: 2, resolve });
  const noteMarkdown = markdown({ headingOffset: 1, resolve });
  const files = new Map();
  const first = tasks[0], last = tasks.at(-1);
  const span = `${longDate(first.start)} to ${longDate(last.end)}`;
  const languages = Object.entries(scripts.reduce((acc, s) => ({ ...acc, [languageOf(s.name)]: (acc[languageOf(s.name)] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).map(([l]) => LANGUAGE_LABELS[l]);

  // Use the same group memberships for the overview and both file indexes.
  const grouped = (items, placements) => tasks.map(t => ({ task: t, items: items.filter(item => placements[item.name].task === t.n).sort((a, b) => placements[a.name].time.localeCompare(placements[b.name].time) || a.name.localeCompare(b.name)) })).filter(group => group.items.length);
  const noteGroups = grouped(notes, provenance.placements.notes);
  const scriptGroups = grouped(scripts, provenance.placements.scripts);
  const fileCell = (task, dir, groups) => {
    const group = groups.find(g => g.task.n === task.n);
    if (!group) return '<td class="num no-files">—</td>';
    return `<td class="num"><a href="${BASE}${dir}/#g-${task.n}" aria-label="${taskLabel(task.n)} ${dir}, ${group.items.length}">${number(group.items.length)}</a></td>`;
  };
  const mostMessages = Math.max(...tasks.map(t => t.messages.length));
  const taskRows = tasks.map(t => `<tr><th scope="row"><a href="${taskHref(t.n)}">${taskLabel(t.n)}</a></th><td>${shortDate(t.start)}</td><td class="num"><span class="message-volume" style="--share:${(100 * t.messages.length / mostMessages).toFixed(2)}%" aria-hidden="true"></span><span class="message-count">${number(t.messages.length)}</span></td>${fileCell(t, 'notes', noteGroups)}${fileCell(t, 'scripts', scriptGroups)}</tr>`);

  const half = Math.ceil(taskRows.length / 2);
  const taskTable = (rows, firstTask, lastTask) => `        <table class="ui-table task-table" aria-label="Tasks ${firstTask} to ${lastTask}">
          <thead><tr><th scope="col">Reasoning</th><th scope="col">Start</th><th scope="col" class="num">Messages</th><th scope="col" class="num">Notes</th><th scope="col" class="num">Scripts</th></tr></thead>
          <tbody>
${rows.join('\n')}
          </tbody>
        </table>`;

  const icon = path => `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  files.set('index.html', page({ path: '', title: 'Pokémon Reborn', mainClass: 'overview', description: `Astra's Pokémon Reborn playthrough: ${number(messages)} reasoning messages, ${notes.length} planning notes and ${number(scripts.length)} scripts.`, main: `      <section class="record">
        <div>
          <h1>Astra’s playthrough</h1>
          <p class="lede">Astra played Pokémon Reborn 19.5.43 with the HARDCAP password from ${span}. It earned all 18 badges and finished the main story and the Anna-route postgame.</p>
        </div>
        <ul class="sections ui-directory">
          <li><a href="${BASE}video/">${icon('M2 5h20v14H2zM10 9l5 3-5 3z')}Video</a><p>A narrated ${Math.floor(video.seconds / 3600)}-hour video in ${video.chapters.length} chapters.</p></li>
          <li><a href="${BASE}reasoning/">${icon('M3 4h18v13H10l-5 4v-4H3zM7 9h10M7 13h6')}Reasoning</a><p>${number(messages)} timestamped messages from Astra.</p></li>
          <li><a href="${BASE}notes/">${icon('M5 2h10l4 4v16H5zM14 2v5h5M8 11h8M8 15h8M8 19h5')}Notes</a><p>${notes.length} notes on battles, routes and strategy.</p></li>
          <li><a href="${BASE}scripts/">${icon('M7 6 2 12l5 6m10-12 5 6-5 6M14 3l-4 18')}Scripts</a><p>${number(scripts.length)} scripts in ${languages.join(', ').replace(/, ([^,]*)$/, ' and $1')}.</p></li>
        </ul>
      </section>
      <section class="task-index" aria-labelledby="by-task">
        <h2 id="by-task">By task</h2>
${taskTable(taskRows.slice(0, half), first.n, tasks[half - 1].n)}
${taskRows.length > half ? taskTable(taskRows.slice(half), tasks[half].n, last.n) : ''}
      </section>` }));

  // One embedded YouTube player beside its chapter list, as in the Baba Is You
  // catalogue. Without JavaScript, each chapter opens the video on YouTube.
  const chapterEnd = i => video.chapters[i + 1]?.start ?? video.seconds;
  const chapterStrip = video.chapters.map((c, i) =>
    `<span style="--seconds:${chapterEnd(i) - c.start}"${i ? '' : ' data-current'}></span>`).join('');
  const chapterRows = video.chapters.map((c, i) => {
    const end = chapterEnd(i);
    return `            <li><a class="chapter-link" href="${escapeHtml(watchUrl(video.id, c.start))}" data-chapter-start="${c.start}"${i ? '' : ' aria-current="true"'}><span class="chapter-time">${hms(c.start)}</span><span class="chapter-name">${escapeHtml(c.title)}</span><span class="chapter-length">${hms(end - c.start)}</span></a></li>`;
  }).join('\n');
  files.set('video/index.html', page({ path: 'video/', title: 'Video · Pokémon Reborn', heading: 'Video', description: `A narrated video of Astra's Pokémon Reborn playthrough, ${hms(video.seconds)} long, with ${video.chapters.length} chapters.`, mainClass: 'video-page', script: 'video.js', main: `      <header class="page-head">
        <h1>Video</h1>
      </header>
      <div class="video-layout">
        <section class="player-section" aria-labelledby="video-title">
          <h2 id="video-title" class="player-title">${escapeHtml(video.title)}</h2>
          <div class="player-frame"><iframe id="video-player" src="${escapeHtml(embedUrl(video.id))}" title="${escapeHtml(video.title)} (YouTube video player)" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
          <div class="chapter-position">
            <strong id="current-chapter">${escapeHtml(video.chapters[0].title)}</strong>
            <span id="chapter-range">${hms(0)} – ${hms(chapterEnd(0))}</span>
            <div class="chapter-strip" aria-hidden="true">${chapterStrip}</div>
          </div>
          <p class="player-meta"><span class="player-length">${hms(video.seconds)}</span><span>Published ${longDate(`${video.published}T00:00:00`)}</span><a href="${escapeHtml(watchUrl(video.id, 0))}">Open on YouTube</a></p>
        </section>
        <nav class="chapters" aria-labelledby="chapters-title">
          <h2 id="chapters-title">Chapters</h2>
          <ol class="chapter-list">
${chapterRows}
          </ol>
        </nav>
      </div>` }));

  // All message timestamps carry EDT. Count each hour across every day of a task.
  const hourly = tasks.map(t => {
    const counts = Array(24).fill(0);
    for (const message of t.messages) counts[Number(clock(message.time).slice(0, 2))]++;
    return counts;
  });
  const peak = Math.max(...hourly.flat());
  const byHour = counts => {
    const bars = counts.map((count, hour) => {
      const label = `${pad(hour)}:00 EDT · ${number(count)} ${count === 1 ? 'message' : 'messages'}`;
      return `<span title="${label}" style="--amount:${(100 * count / peak).toFixed(2)}%"></span>`;
    });
    const description = counts.map((count, hour) => count ? `${pad(hour)}:00, ${number(count)}` : '').filter(Boolean).join('. ');
    return `<div class="hourly" role="img" aria-label="Message counts by hour, EDT. ${description}">${bars.join('')}</div>`;
  };
  const rows = tasks.map((t, index) => `<tr><th scope="row"><a href="${taskHref(t.n)}">${taskLabel(t.n)}</a></th><td>${shortDate(t.start)}</td><td class="num">${shortClock(t.start)}</td><td class="num">${escapeHtml(t.elapsed)}</td><td class="num">${escapeHtml(t.sessions)}</td><td class="num">${number(t.messages.length)}</td><td class="activity">${byHour(hourly[index])}</td></tr>`).join('\n');
  files.set('reasoning/index.html', page({ path: 'reasoning/', mainClass: 'reasoning-index', title: 'Reasoning · Pokémon Reborn', heading: 'Reasoning', description: `${number(messages)} timestamped messages from Astra during ${tasks.length} Pokémon Reborn gameplay tasks.`, main: `      <header class="page-head">
        <h1>Reasoning</h1>
      </header>
      <div class="table-scroll" tabindex="0" role="region" aria-label="Gameplay tasks">
        <table class="ui-table task-table">
          <thead><tr><th scope="col">Task</th><th scope="col">Date</th><th scope="col" class="num">Start</th><th scope="col" class="num">Duration</th><th scope="col" class="num">Sessions</th><th scope="col" class="num">Messages</th><th scope="col" class="activity">Messages by hour (EDT)<span class="hour-labels" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span></span></th></tr></thead>
          <tbody>
${rows}
          </tbody>
        </table>
      </div>` }));

  for (const [i, t] of tasks.entries()) {
    const days = [...new Set(t.messages.map(m => dayOf(m.time)))];
    const sections = days.map(day => {
      const list = t.messages.map((m, index) => ({ ...m, index })).filter(m => dayOf(m.time) === day).map(m => `          <li class="message" id="m${m.index + 1}"><a class="message-time" href="#m${m.index + 1}"><time datetime="${m.time}">${clock(m.time)}</time></a><div class="message-text">${messageText(m.text)}</div></li>`).join('\n');
      return `      <section class="day" id="d-${day}" aria-labelledby="h-${day}">
        <h2 id="h-${day}">${weekdayDate(`${day}T00:00:00`)}</h2>
        <ol class="messages">
${list}
        </ol>
      </section>`;
    }).join('\n');
    const prev = tasks[i - 1], next = tasks[i + 1];
    files.set(`reasoning/${pad(t.n)}/index.html`, page({ path: `reasoning/${pad(t.n)}/`, title: `${taskLabel(t.n)} · Reasoning · Pokémon Reborn`, heading: `${taskLabel(t.n)} reasoning`, description: `Astra's ${number(t.messages.length)} messages during Pokémon Reborn gameplay task ${t.n}, ${longDate(t.start)}.`, mainClass: 'task-page', main: `      <header class="page-head task-head">
        <h1>${taskLabel(t.n)}</h1>
        <p class="task-meta">${longDate(t.start)}</p>
        <dl class="task-facts">
          <div><dt>Start (EDT)</dt><dd>${shortDate(t.start)} · ${shortClock(t.start)}</dd></div>
          <div><dt>End (EDT)</dt><dd>${shortDate(t.end)} · ${shortClock(t.end)}</dd></div>
          <div><dt>Elapsed</dt><dd>${escapeHtml(t.elapsed)}</dd></div>
          <div><dt>Sessions</dt><dd>${escapeHtml(t.sessions)}</dd></div>
          <div><dt>Messages</dt><dd>${number(t.messages.length)}</dd></div>
        </dl>${days.length > 1 ? `
        <nav class="day-index" aria-label="Messages by day">${days.map(day => {
          const count = t.messages.filter(m => dayOf(m.time) === day).length;
          return `<a href="#d-${day}"><span>${shortDate(`${day}T00:00:00`)}</span><span>${number(count)} ${count === 1 ? 'message' : 'messages'}</span></a>`;
        }).join('')}</nav>` : ''}
        <nav class="task-pager" aria-label="Tasks">${prev ? `<a rel="prev" href="${taskHref(prev.n)}">${taskLabel(prev.n)}</a>` : '<span></span>'}<a href="${BASE}reasoning/">All tasks</a>${next ? `<a rel="next" href="${taskHref(next.n)}">${taskLabel(next.n)}</a>` : '<span></span>'}</nav>
      </header>
      <div class="transcript">
${sections}
      </div>` }));
  }

  // One listing per file, grouped under the task that first wrote or used it.
  const placedAt = (placement, verb) => `${placement.source === 'written' ? 'written' : placement.source === 'committed' ? 'committed' : verb} ${shortDate(placement.time)} ${shortClock(placement.time)}`;
  const toolbar = (id, label) => `      <div class="ui-toolbar listing-tools" data-filter-tools hidden>
        <label class="ui-field ui-field--search" for="${id}"><span class="sr-only">${label}</span><input id="${id}" type="search" autocomplete="off" spellcheck="false" placeholder="${label}" data-filter-input></label>
        <p class="listing-count" role="status" aria-live="polite" data-filter-count></p>
      </div>`;
  const directory = (groups, row) => `      <div class="file-directory">
        <nav class="task-jumps" aria-label="Jump to task">
          <span>Jump to task</span>
          <div>${groups.map(({ task }) => `<a href="#g-${task.n}" aria-label="${taskLabel(task.n)}">${pad(task.n)}</a>`).join('')}</div>
          <a class="back-to-files" href="#main">Back to top</a>
        </nav>
        <div class="file-groups">
${groups.map(g => groupHtml(g, row)).join('\n')}
        </div>
      </div>`;
  const groupHtml = (group, row) => `      <section class="listing-group" data-filter-group aria-labelledby="g-${group.task.n}">
        <h2 id="g-${group.task.n}"><a href="${taskHref(group.task.n)}">${taskLabel(group.task.n)}</a><span class="group-date">${shortDate(group.task.start)} · ${group.items.length}</span></h2>
        <ul class="listings">
${group.items.map(row).join('\n')}
        </ul>
      </section>`;

  const fileMeta = (language, size, date) => `<span class="listing-meta"><span>${language}</span> <span aria-hidden="true">·</span> <span class="listing-size">${size}</span> <span aria-hidden="true">·</span> <span>${date}</span></span>`;
  const noteRow = n => {
    const p = provenance.placements.notes[n.name];
    return `<li data-filter-item><details class="listing" id="${escapeHtml(n.name)}" data-src="${encodeURIComponent(n.name)}.html"><summary><span class="listing-name">${escapeHtml(n.name)}</span>${fileMeta(LANGUAGE_LABELS[n.kind], kib(n.bytes), placedAt(p, 'first used'))}${n.summary ? `<span class="listing-summary">${escapeHtml(n.summary)}</span>` : ''}</summary><div class="listing-body"><p class="listing-fallback"><a href="${encodeURIComponent(n.name)}.html">Open ${escapeHtml(n.name)}</a></p></div></details></li>`;
  };
  files.set('notes/index.html', page({ path: 'notes/', title: 'Notes · Pokémon Reborn', heading: 'Notes', description: `${notes.length} planning notes from Astra's Pokémon Reborn playthrough.`, scripts: true, mainClass: 'file-page', main: `      <header class="page-head">
        <h1>Notes</h1>
      </header>
${toolbar('note-filter', 'Find a note')}
${directory(noteGroups, noteRow)}` }));

  for (const n of notes) {
    const p = provenance.placements.notes[n.name];
    const body = n.kind === 'markdown' ? `<div class="note-prose prose">${noteMarkdown(n.source)}</div>`
      : n.kind === 'json' ? codeBlock(jsonText(n.source), { language: 'json', label: `Contents of ${n.name}`, wrap: true })
      : `<div class="note-prose note-text">${plainText(n.source)}</div>`;
    files.set(`notes/${n.name}.html`, page({ path: `notes/${encodeURIComponent(n.name)}.html`, title: `${n.name} · Notes · Pokémon Reborn`, heading: n.name, description: n.summary && n.summary.length >= 40 ? n.summary : `${n.summary ? n.summary.replace(/[.\s]+$/, '') + '. ' : ''}A planning note from Astra's Pokémon Reborn playthrough.`, mainClass: 'note-page', main: `      <header class="page-head">
        <h1 class="note-name">${escapeHtml(n.name)}</h1>
        <p class="task-meta">${LANGUAGE_LABELS[n.kind]} · ${kib(n.bytes)} · <a href="${taskHref(p.task)}">${taskLabel(p.task)}</a> · ${placedAt(p, 'first used')}</p>
      </header>
      <article class="note-body" data-fragment>
${body}
      </article>` }));
  }

  const scriptRow = s => {
    const p = provenance.placements.scripts[s.name];
    return `<li data-filter-item><details class="listing" id="${escapeHtml(s.name)}" data-src="code/${encodeURIComponent(s.name)}.html"><summary><span class="listing-name">${escapeHtml(s.name)}</span>${fileMeta(LANGUAGE_LABELS[languageOf(s.name)], `${number(s.lines)} lines`, placedAt(p, 'first run'))}${s.summary ? `<span class="listing-summary">${escapeHtml(s.summary)}</span>` : ''}</summary><div class="listing-body"><p class="listing-fallback"><a href="source/${encodeURIComponent(s.name)}.txt">Plain text of ${escapeHtml(s.name)}</a></p></div></details></li>`;
  };
  files.set('scripts/index.html', page({ path: 'scripts/', title: 'Scripts · Pokémon Reborn', heading: 'Scripts', description: `${number(scripts.length)} gameplay automation scripts from Astra's Pokémon Reborn playthrough, with syntax highlighting.`, scripts: true, mainClass: 'file-page', main: `      <header class="page-head">
        <h1>Scripts</h1>
      </header>
${toolbar('script-filter', 'Find a script')}
${directory(scriptGroups, scriptRow)}` }));

  // Fragments load into the index on first open. They are not linked pages,
  // so they stay out of site search; the plain-text copy is the no-script path.
  for (const s of scripts) {
    files.set(`scripts/code/${s.name}.html`, `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${escapeHtml(s.name)}</title></head>
  <body>
${codeBlock(s.source, { language: languageOf(s.name), label: `Source of ${s.name}`, fragment: true })}
  </body>
</html>
`);
    files.set(`scripts/source/${s.name}.txt`, s.source);
  }
  return files;
}

// The video's chapters follow YouTube's rules: the first starts at 0:00, and
// each lasts at least 10 seconds.
const hms = s => s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
const watchUrl = (id, start) => `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ''}`;
const embedUrl = id => `https://www.youtube-nocookie.com/embed/${id}?rel=0&enablejsapi=1`;
export function checkVideo(video) {
  if (!/^[\w-]{11}$/.test(video.id)) throw new Error(`Invalid YouTube ID: ${video.id}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(video.published)) throw new Error(`Invalid publication date: ${video.published}`);
  const starts = [...video.chapters.map(c => c.start), video.seconds];
  if (video.chapters.length < 3 || starts[0] !== 0) throw new Error('The video needs at least three chapters, and the first starts at 0:00');
  for (let i = 1; i < starts.length; i++) if (!Number.isInteger(starts[i]) || starts[i] - starts[i - 1] < 10) throw new Error(`Chapter ${i} is shorter than 10 seconds`);
}

export const loadNote = (name, source) => ({ name, source, bytes: Buffer.byteLength(source), kind: kindOf(name), summary: noteSummary(name, source) });
export const loadScript = (name, source) => ({ name, source, lines: source.split('\n').length - (source.endsWith('\n') ? 1 : 0), summary: scriptSummary(name, source) });
