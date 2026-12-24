#!/usr/bin/env node
"use strict";
// Makes the lab's LeapNext and Leap V2 manual pages from their Markdown sources, in the style of manual/index.html.
//   node tools/manual-build.mjs [LeapNext folder] [2068-Leap folder]
// The sources are other projects and are only read. Notes meant for their developers are taken out by the lists below;
// the build stops if a text on a FORBIDDEN list is still there. Plain Node, no packages.
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { homedir } from 'node:os';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const FORBIDDEN = {
  leapnext: /\/home\/|~\/|\bP\d\b|\bOD\d|\bRev1-|\btests\/|\.mjs\b|\bdocs\/|\bowner\b|Charlie|nchiker|Hardware-IDE|STATUS\.md/i,
  'leap-v2': /\/home\/|~\/|\bdocs\/|\btools\/|\broms\/|\bbuild\/|\.py\b|\bmake (doc|v2|test|qual)|\bQ-\d|\bRC-\d|defect|Charlie|nchiker|\bowner\b/i,
};

// [what, with]: a text or a regular expression of the source, and what stands there instead. One that no longer
// matches is reported: the source has changed, and the list should be looked at.
const EDITS = {
  leapnext: [
    [/^# (LeapNext(?: [\d.]+)? user manual) \(full draft, build (`\w+`), ([\d-]+)\)/, '# $1\n\nA draft for build $2 ($3).'],
    [/This draft covers everything up to and including user windows\.[\s\S]*?against a screen\./, 'It describes the simulator. Nobody has read the whole draft against a screen.'],
    ['for the Hardware-IDE "full machine"', 'for the lab\'s "full machine"'],
    ['Nothing built after stage P5 (arrays, strings, numbers) has been tried on a Pi 400:', 'Most newer features have not been tried on a Pi 400:'],
    [' The owner typed on a P5 build (2026-12-15).', ''],
    ['Reported by the Hardware-IDE project (its notes of 2026-12-23 and 24), not checked by us:', 'As reported on 2026-12-24, and not checked for this manual:'],
    ['They do not work with the stock ROM of Hardware-IDE.', 'They do not work with the lab\'s * commands ROM.'],
  ],
  'leap-v2': [
    [/\*Edition for release v2\.1\.1-emu\.1\*.*\n/, '*The lab runs release v2.1.2-emu.1, a storage maintenance release.* This edition is for v2.1.1-emu.1, with tape storage notes from the later release. What it marks "Changed in the maintenance release (v2.1.1)" is in the lab\'s ROM.\n'],
    [/## Starting it[\s\S]*?(?=## How to read this manual)/, '## Starting it\n\nIn the lab, choose **Leap V2** in the ROM menu: the editor appears. A package is loaded by typing `LOAD "NAME" EXT` (for example `LOAD "SHAPES" EXT`) with its tape in. The package tapes are not part of the lab; they come with the 2068-Leap V2 release.\n\n'],
    [/, by an automated test, and produced exactly the output shown \(see \[Appendix I\]\([^)]*\)\)\./, ', and produced exactly the output shown.'],
    [' and `docs/V2_FEATURE_MATRIX.md`', ''],
    [/ V1's manual \(`docs\/v1\/user_manual\.md`\)[^\n]*?do not use it to learn V2\*\*\./, ''],
    [/; every one of them is run on the emulator-qualified release by `make doc-examples`\. Screen pictures are produced the same way\./, '.'],
    [/ \(accepted defect Q-24\)/g, ''],
    [/ \(issue nchiker\/2068-Leap#\d\)/g, ''],
    [/, measured in the emulator by `tools\/qual\/manual_measure\.py`/, ', measured in an emulator'],
    [/The tape for the package is built with the others by[^\n]*\n/, ''],
    [/The `PROGRAM FULL` message is covered by[^\n]*\n/, ''],
    [/Inside the system every error has a number, which appears in [^.]*\. They are listed here, with a program that causes each;[^\n]*/, 'Inside the system every error has a number. They are listed here, with a program that causes each.'],
    [/\n\* the hardware checklist for the release is[^\n]*/, ''],
    [/\n## Appendix I: How this manual was checked[\s\S]*$/, '\n'],
  ],
};

export function edit(kind, text, missed = []) {
  for (const [from, to] of EDITS[kind]) {
    if (typeof from === 'string' ? !text.includes(from) : text.search(from) < 0) missed.push(String(from).slice(0, 70));
    text = text.replace(from, to);
  }
  return text;
}

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (s) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '');
const slug = (s) => plain(s).toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');

function inline(text, link) {
  const kept = [], keep = (html) => '\x01' + (kept.push(html) - 1) + '\x01';
  text = text.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, ticks, code) => keep('<code>' + escapeHtml(code.replace(/\\\|/g, '|').replace(/^ (.*) $/, '$1')) + '</code>'));
  text = text.replace(/\\([\\`*_|\[\]<>#])/g, (_, c) => keep(escapeHtml(c)));
  text = escapeHtml(text);
  text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, to) => keep('<img src="' + link(to) + '" alt="' + alt + '">'));
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, to) => { const href = link(to); return href === null ? label : keep('<a href="' + href + '">') + label + keep('</a>'); });
  text = text.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w])\*(?=[^\s*])([^*]*[^\s*])\*(?![*\w])/g, '$1<i>$2</i>');
  while (/\x01\d+\x01/.test(text)) text = text.replace(/\x01(\d+)\x01/g, (_, i) => kept[i]);
  return text;
}

const cells = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
const ITEM = /^(\s*)([*-]|\d+\.)\s+(.*)$/;

// The part of Markdown these manuals use. headings receives { level, id, text }.
export function markdown(source, { link = (to) => to, prefix = '', headings = [] } = {}) {
  const lines = source.split('\n'), out = [], used = new Map();
  let i = 0;
  const starts = (line) => /^(```|#{1,6} |\||>|---\s*$)/.test(line) || ITEM.test(line);
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (!line.trim()) { i++; continue; }
    if (/^\s*```/.test(line)) {
      const indent = line.indexOf('`'), code = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) code.push(lines[i].slice(indent));
      i++;
      out.push('<pre>' + escapeHtml(code.join('\n')) + '</pre>');
    } else if ((m = line.match(/^(#{1,6}) (.*)$/))) {
      const level = m[1].length, base = slug(m[2]), n = used.get(base) ?? 0;
      used.set(base, n + 1);
      const id = prefix + base + (n ? '-' + n : '');
      headings.push({ level, id, text: plain(m[2]) });
      out.push('<h' + level + ' id="' + id + '">' + inline(m[2], link) + '</h' + level + '>');
      i++;
    } else if (/^---\s*$/.test(line)) { out.push('<hr>'); i++; }
    else if (line.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(cells(lines[i++]));
      const head = rows.length > 1 && rows[1].every((c) => /^:?-+:?$/.test(c));
      const row = (r, tag) => '<tr>' + r.map((c) => '<' + tag + '>' + inline(c, link) + '</' + tag + '>').join('') + '</tr>';
      const body = head ? rows.slice(2) : rows, top = head && rows[0].some(Boolean) ? row(rows[0], 'th') : '';
      out.push('<div class="wide"><table>' + top + body.map((r) => row(r, 'td')).join('') + '</table></div>');
    } else if (line.startsWith('>')) {
      const quote = [];
      while (i < lines.length && lines[i].startsWith('>')) quote.push(lines[i++].replace(/^> ?/, ''));
      out.push('<div class="note">' + markdown(quote.join('\n'), { link, prefix: prefix + 'q-' }) + '</div>');
    } else if ((m = line.match(ITEM))) {
      const indent = m[1].length, ordered = /\d/.test(m[2]), items = [];
      while (i < lines.length) {
        const item = lines[i].match(ITEM);
        if (!item || item[1].length !== indent || /\d/.test(item[2]) !== ordered) break;
        const inner = [item[3]], width = lines[i].length - item[3].length;
        for (i++; i < lines.length; i++) {
          const next = lines[i];
          if (!next.trim()) { if (/^\s/.test(lines[i + 1] ?? '') && lines[i + 1].search(/\S/) > indent) { inner.push(''); continue; } break; }
          if (next.search(/\S/) > indent) inner.push(next.slice(Math.min(width, next.search(/\S/))));
          else if (!starts(next)) inner.push(next);
          else break;
        }
        while (i < lines.length && !lines[i].trim() && ITEM.test(lines[i + 1] ?? '')) i++;
        items.push('<li>' + markdown(inner.join('\n'), { link, prefix }).replace(/^<p>([\s\S]*?)<\/p>/, '$1') + '</li>');
      }
      out.push((ordered ? '<ol>' : '<ul>') + items.join('\n') + (ordered ? '</ol>' : '</ul>'));
    } else {
      const text = [line];
      for (i++; i < lines.length && lines[i].trim() && !starts(lines[i]); i++) text.push(lines[i]);
      out.push('<p>' + inline(text.join('\n'), link) + '</p>');
    }
  }
  return out.join('\n');
}

const BACK = '<a class="back" href="../index.html" onclick="if (history.length === 1) { window.close(); return false; }">&larr; Back to the lab</a>';

function page(title, contents, body) {
  const style = readFileSync(join(ROOT, 'manual/index.html'), 'utf8').match(/<style>[\s\S]*?<\/style>/)[0]
    .replace('</style>', 'img{max-width:100%;border:1px solid #999}\n.wide{overflow-x:auto}\ncode{overflow-wrap:anywhere}\n</style>');
  return '<!DOCTYPE html>\n<!-- Generated by the manual build tool: do not edit by hand. -->\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>TS2068 Hardware Lab - ' + title + '</title>\n'
    + style + '\n</head>\n<body>\n' + BACK + '\n<nav class="toc" id="top">\n<b>Contents</b><br>\n' + contents + '\n</nav>\n' + body
    + '\n<p><a class="back" href="#top">&uarr; Contents</a> &nbsp; ' + BACK + '</p>\n</body>\n</html>\n';
}

function finish(kind, file, html) {
  const bad = html.match(new RegExp(FORBIDDEN[kind].source, 'gi'));
  if (bad) throw new Error(file + ': text that must not be published is still there: ' + [...new Set(bad)].join(', '));
  writeFileSync(join(ROOT, 'manual', file), html);
  console.log('wrote manual/' + file);
}

const toc = (headings, level) => headings.filter((h) => h.level === level).map((h) => '<a href="#' + h.id + '">' + escapeHtml(h.text) + '</a>').join('\n');

function leapNext(from, missed) {
  const headings = [];
  const body = markdown(edit('leapnext', readFileSync(join(from, 'docs/MANUAL.md'), 'utf8'), missed), { headings, link: (to) => (to.startsWith('#') || /^https?:/.test(to) ? to : null) });
  finish('leapnext', 'leapnext.html', page('LeapNext manual', toc(headings, 2), body));
}

const PARTS = ['01_introduction', '02_beginners_guide', '03_keywords', '04_concepts', '05_packages', '06_examples', '07_appendices'];

function leapV2(from, missed) {
  const source = PARTS.map((part) => readFileSync(join(from, 'docs/manual', part + '.md'), 'utf8'));
  const joined = edit('leap-v2', source.join('\n\x02\n'), missed).split('\n\x02\n');
  if (joined.length !== PARTS.length) joined.push(...source.slice(joined.length));   // the appendix edit ends the last part only
  const images = new Set(), found = [], bodies = [];
  joined.forEach((text, n) => {
    const link = (to) => {
      if (/^https?:/.test(to)) return to;
      if (to.startsWith('images/')) { images.add(to.slice(7)); return 'leap-v2/' + to.slice(7); }
      const [file, anchor] = to.split('#'), at = file ? PARTS.indexOf(file.replace(/\.md$/, '')) : n;
      return at < 0 ? null : '#part' + (at + 1) + (anchor ? '-' + anchor : '');
    };
    const headings = [];
    bodies.push('<div id="part' + (n + 1) + '">\n' + markdown(text, { link, prefix: 'part' + (n + 1) + '-', headings }) + '\n</div>');
    found.push(headings);
  });
  const contents = found.map((h, n) => '<a href="#part' + (n + 1) + '">' + escapeHtml(n ? h[0].text : 'Part 1 -- Introduction') + '</a>').join('<br>\n');
  const note = '<p class="note">The manual of <b>2068-Leap V2</b>, from the 2068-Leap project (MIT licence, the same terms as the lab\'s LICENSE file).</p>\n';
  rmSync(join(ROOT, 'manual/leap-v2'), { recursive: true, force: true });
  mkdirSync(join(ROOT, 'manual/leap-v2'), { recursive: true });
  for (const image of images) copyFileSync(join(from, 'docs/manual/images', image), join(ROOT, 'manual/leap-v2', image));
  // A link to a heading that was taken out keeps its words only.
  let body = note + bodies.join('\n');
  const ids = new Set([...body.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]));
  body = body.replace(/<a href="#([^"]*)">([\s\S]*?)<\/a>/g, (all, id, label) => (ids.has(id) ? all : (console.log('no such heading: #' + id), label)));
  finish('leap-v2', 'leap-v2.html', page('Leap V2 manual', contents, body));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const missed = [];
  leapNext(resolve(process.argv[2] ?? join(homedir(), 'Projects/LeapNext')), missed);
  leapV2(resolve(process.argv[3] ?? join(homedir(), '2068-Leap')), missed);
  if (missed.length) console.log('NOTE: these edits matched nothing (has the source changed?):\n  ' + missed.join('\n  '));
}
