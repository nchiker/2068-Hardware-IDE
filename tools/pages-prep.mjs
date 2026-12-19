#!/usr/bin/env node
"use strict";
// Assembles the GitHub Pages site into _site/ (or the directory given as argv[2]): the front page (site/index.html and its
// pictures in site/img/) at the top, and the lab itself, exactly as it is in the repository, in lab/.
//   node tools/pages-prep.mjs [dir]
// Plain Node, no packages. The lab is only copied: index.html, app/, core/, roms/, demos/ and manual/ are what it loads.
// site/fpga/ (the developer-preview page and bitstream) goes to fpga/.
// The front page's pictures are made by tools/site-capture.mjs from the real lab.
import { cpSync, mkdirSync, rmSync, existsSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(process.argv[2] ?? `${ROOT}/_site`);
const LAB_DIRS = ['app', 'core', 'roms', 'demos', 'manual'];
const LAB_FILES = ['index.html', 'LICENSE', 'CREDITS.md'];

for (const need of ['site/index.html', 'site/img', 'site/fpga/index.html', ...LAB_DIRS, ...LAB_FILES]) {
  if (!existsSync(`${ROOT}/${need}`)) { console.error(`missing ${need}`); process.exit(1); }
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/lab`, { recursive: true });
copyFileSync(`${ROOT}/site/index.html`, `${OUT}/index.html`);
cpSync(`${ROOT}/site/img`, `${OUT}/img`, { recursive: true });
cpSync(`${ROOT}/site/fpga`, `${OUT}/fpga`, { recursive: true });      // the FPGA developer-preview page, its bitstream and notices
for (const dir of LAB_DIRS) cpSync(`${ROOT}/${dir}`, `${OUT}/lab/${dir}`, { recursive: true });
for (const file of LAB_FILES) copyFileSync(`${ROOT}/${file}`, `${OUT}/lab/${file}`);
console.log(`site assembled in ${OUT}`);
