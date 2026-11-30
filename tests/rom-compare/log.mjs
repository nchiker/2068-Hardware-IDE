// The log: the only thing anyone needs to read. Bounded, and it says so when it leaves something out.
"use strict";

import { TOKENS } from './api.mjs';

export const MOST_LINES = 400, MOST_BYTES = 40 * 1024;
const LINE = 180, GROUPS = 25, GROUP_LINES = 12, REPORT_CODES = '0123456789ABCDEFGHIJKLMNOPQR';

const clip = (s) => { const t = String(s).replace(/[\r\n]+/g, ' '); return t.length > LINE ? t.slice(0, LINE - 3) + '...' : t; };

// Words joined into at most `most` lines; what does not fit is counted.
function packed(label, words, most = 3) {
  if (!words.length) return [`${label}: none`];
  const lines = [`${label} (${words.length}):`];
  let current = ' ', used = 0;
  for (const [i, w] of words.entries()) {
    if (current.length + w.length + 2 > 118) {
      lines.push(current);
      current = ' ';
      if (++used === most) { lines.push(`  ... ${words.length - i} more not listed`); return lines; }
    }
    current += ` ${w},`;
  }
  lines.push(current.replace(/,$/, ''));
  return lines;
}

export function coverage(cases) {
  const kinds = new Map(Object.keys(TOKENS).map((w) => [w, new Set()]));
  const reports = new Set();
  for (const r of cases) {
    if (r.status === 'invalid' || r.id === 'boot') continue;
    for (const w of r.covers) {
      if (!r.typed.includes(TOKENS[w])) continue;
      for (const k of r.kinds) if (k !== 'K' || r.usedKeys) kinds.get(w).add(k);
    }
    for (const text of r.refReports ?? []) {
      const code = /^([0-9A-R]) \S.*, \d+:\d+$/.exec(text)?.[1];
      if (code) reports.add(code);
    }
  }
  const words = [...kinds.keys()], without = (k) => words.filter((w) => !kinds.get(w).has(k));
  return {
    total: words.length, withCase: words.filter((w) => kinds.get(w).size), none: words.filter((w) => !kinds.get(w).size),
    noN: without('N'), noS: without('S'), noK: without('K'), noReport: [...REPORT_CODES].filter((c) => !reports.has(c)),
  };
}

const signature = (r) => `${r.diffs.map((d) => d.field).sort().join(',')} | "${r.refReport ?? ''}" -> "${r.candReport ?? ''}"`;

function groupLines(group, repro) {
  const r = group[0], d = r.diffs[0];
  const head = [
    `* ${r.id}${group.length > 1 ? ` and ${group.length - 1} like it` : ''}: ${r.diffs.map((x) => x.field).join(', ')} (step ${d.step})`,
    `  steps: ${r.steps.join(' | ')}`,
    `  report: ref "${r.refReport}"  cand "${r.candReport}"`,
  ];
  const body = [];
  for (const [row, ref, cand] of r.rows.slice(0, 3)) body.push(`  row ${row}: ref "${ref}" cand "${cand}"`);
  for (const x of r.diffs) {
    if (x.field === 'report') continue;
    if (x.field === 'screen') body.push(`  screen: ${x.detail.split('\n')[0]}`);
    else body.push(`  ${x.field}: ref ${x.ref} / cand ${x.cand}${x.detail ? ` (${x.detail})` : ''}`);
  }
  const tail = `  repro: ${repro(r.id)}`;
  const room = GROUP_LINES - head.length - 1;
  if (body.length > room) body.splice(room - 1, body.length, `  ... ${body.length - room + 1} more lines`);
  return [...head, ...body, tail];
}

// results: { fatal?, reference:{names, sha}, candidate:{names, sha}, controls:[{name,ok,detail}], cases:[runPair],
//   bootStopped?, allowProblems:[], staleAllow:[], channels:[], selected, wallSeconds, repro(id) }
// -> { text, exitCode }: 0 same; 1 differences; 2 the run proves nothing.
export function writeLog(results) {
  const cases = results.cases ?? [], controls = results.controls ?? [];
  const different = cases.filter((r) => r.status === 'different'), invalid = cases.filter((r) => r.status === 'invalid');
  const same = cases.filter((r) => r.status === 'same');
  const failed = controls.filter((c) => !c.ok);
  const problems = [...(results.allowProblems ?? [])];
  if (results.fatal) problems.push(results.fatal);
  if (!results.fatal && !controls.length) problems.push('no controls ran');
  if (!results.fatal && !results.bootStopped && !cases.some((r) => r.id !== 'boot')) problems.push('no cases ran');
  const exitCode = problems.length || failed.length || invalid.length ? 2 : different.length ? 1 : 0;
  const verdict = ['SAME: no differences in what was compared', 'DIFFERENT', 'RUN NOT VALID: it proves nothing about "same"'][exitCode];

  const allowed = cases.flatMap((r) => r.allowed ?? []);
  const refFrames = cases.reduce((n, r) => n + (r.candFrames ? r.refFrames : 0), 0);
  const candFrames = cases.reduce((n, r) => n + r.candFrames, 0);
  const out = [`ROM comparison: ${verdict} (exit ${exitCode})`];
  for (const side of ['reference', 'candidate']) {
    const s = results[side];
    if (s) s.names.forEach((name, i) => out.push(`${i ? '          ' : side.padEnd(10)} ${name}  sha256 ${s.sha[i]}`));
  }
  for (const p of problems.slice(0, 8)) out.push(...String(p).split('\n').slice(0, 6).map((l) => `PROBLEM: ${l}`));
  out.push(`controls: ${controls.length - failed.length} of ${controls.length} passed`);
  for (const c of failed.slice(0, 10)) out.push(`  CONTROL FAILED: ${c.name}: ${c.detail}`);
  out.push(`cases: ${cases.filter((r) => r.id !== 'boot').length} run${results.selected !== undefined ? ` of ${results.selected} selected` : ''}; with the boot screen: ${same.length} same, ${different.length} different, ${invalid.length} invalid`);
  out.push(`allowed differences (allow.mjs): ${allowed.length}`);
  for (const a of allowed.slice(0, 8)) out.push(`  allowed: ${a.case} ${a.field}: ${a.reason}`);
  if (allowed.length > 8) out.push(`  ... ${allowed.length - 8} more allowed`);
  for (const a of (results.staleAllow ?? []).slice(0, 5)) out.push(`  note: allow entry not used in this run: ${a.case} ${a.field}`);
  out.push(`extra channels: ${results.channels?.length ? results.channels.join(', ') : 'none (tape output and printer cases cannot be proven)'}`);
  out.push(`speed: ${refFrames ? `candidate used ${(candFrames / refFrames).toFixed(3)} x the reference's frames` : 'not measured'}; wall time ${results.wallSeconds?.toFixed(1) ?? '?'} s`);
  if (results.bootStopped) out.push('THE CANDIDATE DOES NOT REACH READY AT POWER ON. No case was run.');

  if (invalid.length) {
    out.push('', 'INVALID CASES');
    for (const r of invalid.slice(0, 15)) out.push(`  ${r.id}: ${r.why}`);
    if (invalid.length > 15) out.push(...packed('  also invalid', invalid.slice(15).map((r) => r.id), 4));
  }
  if (different.length) {
    const words = new Map();
    for (const r of different) for (const w of r.covers.length ? r.covers : ['(no word)']) words.set(w, (words.get(w) ?? 0) + 1);
    out.push('', ...packed('DIFFERENCES BY KEYWORD', [...words].sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w} ${n}`), 4));
    const groups = new Map();
    for (const r of different) { const k = signature(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    // The boot screen first, then the biggest groups.
    const sorted = [...groups.values()].sort((a, b) => (b[0].id === 'boot') - (a[0].id === 'boot') || b.length - a.length);
    out.push('', `GROUPS BY SIGNATURE (${sorted.length}): count, fields, report pair`);
    for (const g of sorted.slice(0, 15)) out.push(`  ${g.length} x ${signature(g[0])}`);
    if (sorted.length > 15) out.push(`  ... ${sorted.length - 15} more groups not listed here`);
    out.push('', `DETAILS: first ${Math.min(GROUPS, sorted.length)} of ${sorted.length} groups`);
    for (const g of sorted.slice(0, GROUPS)) out.push(...groupLines(g, results.repro));
    const shown = new Set(sorted.slice(0, GROUPS).map((g) => g[0].id));
    out.push('', ...packed('OTHER DIFFERING CASES', different.filter((r) => !shown.has(r.id)).map((r) => r.id), 8));
  }

  const tail = [];
  if (!results.fatal && !results.bootStopped) {
    const c = coverage(cases);
    tail.push('', `COVERAGE: ${c.withCase.length} of ${c.total} words have a valid case in this run ("has a case", not "fully tested")`,
      ...packed('  no case', c.none, 7), `  no N case: ${c.noN.length} words; no S case: ${c.noS.length}; no real-keys case: ${c.noK.length}`,
      ...packed('  report codes never seen from the reference', c.noReport, 1));
  }

  // Enforce the limits: the end (coverage) is kept, the middle is cut, and the cut is stated.
  const head = out.map(clip), end = tail.map(clip);
  const size = (lines) => lines.reduce((n, l) => n + Buffer.byteLength(l) + 1, 0);
  const NOTE = (n) => `[TRUNCATED: ${n} lines left out to stay within ${MOST_LINES} lines / ${MOST_BYTES / 1024} KB]`;
  let cut = 0;
  while (head.length && (head.length + end.length + (cut ? 1 : 0) > MOST_LINES || size(head) + size(end) + (cut ? 100 : 0) > MOST_BYTES)) {
    head.pop(); cut++;
  }
  const lines = cut ? [...head, NOTE(cut), ...end] : [...head, ...end];
  return { text: lines.join('\n') + '\n', exitCode };
}
