// The shipped roms/commands.bin is what the sources build (several tests load the shipped file; a stale one must not pass them).
//                                                                                          node tests/commands-bin.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { homeRom, checker } from './lib.mjs';

const { check, done } = checker();
const shipped = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const built = buildCommands(homeRom).rom;
const same = shipped.length === built.length && shipped.every((v, i) => v === built[i]);
check('roms/commands.bin equals the build of rom-ext/commands (run node rom-ext/commands-build.mjs if not)', same, `${shipped.length} bytes shipped, ${built.length} built`);
done();
