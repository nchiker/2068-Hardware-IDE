#!/usr/bin/env node
// Download the program set from archive.org into out/programs/ and check every fingerprint.
//   node tests/programs/fetch.mjs            download what is missing or wrong, then check all
//   node tests/programs/fetch.mjs --check    check only, no network
// Exit: 0 every file is there and right; 2 not.
// A download that does not match is not saved. The request carries a generic client name and nothing else of ours.
"use strict";

import { writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { PROGRAMS, fileUrl } from './manifest.mjs';
import { pathOf, sha256, loadProgram } from './files.mjs';

const CLIENT = 'generic-fetch/1.0', PAUSE_MS = 1000, TIME_LIMIT_MS = 60000, MOST_BYTES = 4 * 1024 * 1024;
const checkOnly = process.argv.includes('--check');
const pause = () => new Promise((done) => setTimeout(done, PAUSE_MS));

function problemWith(entry) {
  try { loadProgram(entry); return null; } catch (error) { return error.message; }
}

async function download(entry) {
  const reply = await fetch(fileUrl(entry), { headers: { 'User-Agent': CLIENT }, signal: AbortSignal.timeout(TIME_LIMIT_MS) });
  if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
  const bytes = new Uint8Array(await reply.arrayBuffer());
  if (bytes.length > MOST_BYTES) throw new Error(`${bytes.length} bytes, more than expected`);
  if (sha256(bytes) !== entry.sha256) throw new Error(`the download has SHA-256 ${sha256(bytes)}, not the recorded one (not saved)`);
  const path = pathOf(entry);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.part`, bytes);
  renameSync(`${path}.part`, path);
}

let bad = 0, fetched = 0;
for (const entry of PROGRAMS) {
  let problem = problemWith(entry);
  if (problem && !checkOnly) {
    if (fetched++) await pause();
    try { await download(entry); problem = problemWith(entry); } catch (error) { problem = `${fileUrl(entry)}: ${error.message}`; }
  }
  if (problem) { bad++; console.log(`BAD  ${entry.id}: ${problem}`); }
}
console.log(`${PROGRAMS.length - bad} of ${PROGRAMS.length} program files present and matching; ${fetched} downloads tried`);
process.exitCode = bad ? 2 : 0;
