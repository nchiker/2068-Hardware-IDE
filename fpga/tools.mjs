// Finds the FPGA tools (F1b). FPGA_TOOLS overrides the folder; default is the OSS CAD Suite in the home folder.
// Tests that need a tool and do not find it exit 77 (tests/run.mjs reports NOT RUN, records nothing).
"use strict";
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const BIN = process.env.FPGA_TOOLS || join(homedir(), 'Applications/oss-cad-suite/bin');
export const have = (name) => existsSync(join(BIN, name));
export const tool = (name) => join(BIN, name);
// The environment for a tool of the suite: its bin first on PATH (its own environment file is not sourced).
export const env = () => ({ ...process.env, PATH: BIN + ':' + process.env.PATH });
export const GOWIN = join(homedir(), '.local/bin/gw_sh');
