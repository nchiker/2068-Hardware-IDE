// The downloaded program files: where they are, their fingerprints, and reading one file out of a .zip in memory.
// The files are untrusted data: nothing here unpacks them to disk or runs them. Only the simulator runs them.
"use strict";

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const PROGRAM_DIR = fileURLToPath(new URL('../../out/programs/', import.meta.url));
const MOST_UNPACKED = 4 * 1024 * 1024;
const END_RECORD = 0x06054B50, CENTRAL = 0x02014B50, LOCAL = 0x04034B50, STORED = 0, DEFLATED = 8;

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
// Each program has its own directory. The file keeps only the last part of its archive name.
export const pathOf = (entry) => `${PROGRAM_DIR}${entry.id}/${entry.file.split('/').at(-1)}`;

export function zipMember(zip, name) {
  const buffer = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== END_RECORD) end--;
  if (end < 0) throw new Error('not a zip file');
  let at = buffer.readUInt32LE(end + 16);
  for (let i = 0, n = buffer.readUInt16LE(end + 10); i < n; i++) {
    if (buffer.readUInt32LE(at) !== CENTRAL) throw new Error('damaged zip directory');
    const method = buffer.readUInt16LE(at + 10), packed = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28), local = buffer.readUInt32LE(at + 42);
    if (buffer.toString('utf8', at + 46, at + 46 + nameLength) === name) {
      if (buffer.readUInt32LE(local) !== LOCAL) throw new Error('damaged zip entry');
      const from = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(from, from + packed);
      if (method === STORED) return Uint8Array.from(data);
      if (method === DEFLATED) return Uint8Array.from(inflateRawSync(data, { maxOutputLength: MOST_UNPACKED }));
      throw new Error(`zip method ${method} is not supported`);
    }
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  throw new Error(`the zip has no "${name}"`);
}

// The bytes to give the simulator. Throws, saying why, if the file is missing or is not the recorded one.
export function loadProgram(entry) {
  let bytes;
  try { bytes = new Uint8Array(readFileSync(pathOf(entry))); } catch (error) {
    throw new Error(error.code === 'ENOENT' ? `file missing: ${pathOf(entry)} (run node tests/programs/fetch.mjs)` : error.message);
  }
  if (sha256(bytes) !== entry.sha256) throw new Error(`wrong file: ${pathOf(entry)} does not have the recorded SHA-256`);
  if (!entry.member) return bytes;
  const inner = zipMember(bytes, entry.member);
  if (sha256(inner) !== entry.memberSha256) throw new Error(`wrong file: "${entry.member}" does not have the recorded SHA-256`);
  return inner;
}
