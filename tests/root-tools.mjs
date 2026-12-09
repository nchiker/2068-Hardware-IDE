// The root scripts that build the developer image and write the spare card (tools/root/), run without root against a pretend
// /sys/block, pretend disks (plain files), a pretend blkid and a pretend mount table. The sudoers rule is parsed by visudo.
//                                                                                          node tests/root-tools.mjs
"use strict";
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, utimesSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checker } from './lib.mjs';

const { check, done } = checker();
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'hwlab-root-'));
const sys = join(temp, 'sys'), dev = join(temp, 'dev'), images = join(temp, 'images'), allow = join(temp, 'allow'), bin = join(temp, 'bin'), mounts = join(temp, 'mounts');
for (const d of [sys, dev, images, bin]) mkdirSync(d);
// blkid: the disk id is the first 8 characters of the file (a pretend image or disk).
writeFileSync(join(bin, 'blkid'), '#!/bin/sh\nfor last; do :; done\nhead -c 8 -- "$last"\n'); chmodSync(join(bin, 'blkid'), 0o755);
const script = join(temp, 'write-card');
writeFileSync(script, readFileSync(`${ROOT}tools/root/ts2068-write-card`, 'utf8').replace('@REPO@', temp));
const disk = (name, { removable = 1, gb = 31, id = '11223344' } = {}) => {
  mkdirSync(join(sys, name), { recursive: true });
  writeFileSync(join(sys, name, 'removable'), `${removable}\n`);
  writeFileSync(join(sys, name, 'size'), `${Math.round(gb * 1e9 / 512)}\n`);
  writeFileSync(join(dev, name), id + 'old card contents '.repeat(50));
};
const image = (name, id, age = 0) => { const p = join(images, name); writeFileSync(p, id + 'new image bytes '.repeat(100)); const t = new Date(Date.now() - age * 1000); utimesSync(p, t, t); return p; };
const run = (...args) => spawnSync('bash', [script, ...args], { encoding: 'utf8', env: { ...process.env, TS2068_TEST: '1', TS2068_SYS: sys, TS2068_DEVDIR: dev, TS2068_IMAGES: images, TS2068_ALLOW: allow, TS2068_BLKID: join(bin, 'blkid'), TS2068_MOUNTS: mounts } });
const reset = () => { rmSync(sys, { recursive: true, force: true }); mkdirSync(sys); for (const f of ['dev', 'images']) { rmSync(join(temp, f), { recursive: true, force: true }); mkdirSync(join(temp, f)); } writeFileSync(allow, '11223344\n'); writeFileSync(mounts, 'tmpfs /run tmpfs rw 0 0\n'); };

reset();
check('the scripts and the installer are valid shell', ['ts2068-write-card', 'ts2068-build-image', 'install.sh'].every((f) => spawnSync('bash', ['-n', `${ROOT}tools/root/${f}`]).status === 0));

reset(); disk('sdb'); image('ts2068-dev-PRIVATE-aaaaaaaaaaaa.img', 'aabbccdd');
let r = run('--check');
check('--check names the card and the image and writes nothing', r.status === 0 && /card: sdb/.test(r.stdout) && /disk id aabbccdd/.test(r.stdout) && /nothing written/.test(r.stdout) && readFileSync(join(dev, 'sdb'), 'utf8').startsWith('11223344'), r.stdout + r.stderr);
r = run();
check('a registered spare card gets the newest image, and it reads back', r.status === 0 && /written and checked/.test(r.stdout) && readFileSync(join(dev, 'sdb'), 'utf8').startsWith('aabbccdd'), r.stdout + r.stderr);
check('the new image\'s disk id is registered, so the card can be written again', readFileSync(allow, 'utf8').includes('aabbccdd'));

reset(); disk('sdb', { id: '99999999' }); image('ts2068-dev-PRIVATE-aaaaaaaaaaaa.img', 'aabbccdd');
r = run();
check('a card whose disk id is not registered (the original card) is refused and left alone', r.status !== 0 && /not a registered spare card/.test(r.stderr) && readFileSync(join(dev, 'sdb'), 'utf8').startsWith('99999999'), r.stderr);
reset(); disk('sdb', { removable: 0 }); image('ts2068-dev-PRIVATE-a.img', 'aabbccdd');
r = run(); check('a disk that is not removable is never a candidate', r.status !== 0 && /no removable card/.test(r.stderr) && readFileSync(join(dev, 'sdb'), 'utf8').startsWith('11223344'), r.stderr);
reset(); disk('sdb', { gb: 500 }); image('ts2068-dev-PRIVATE-a.img', 'aabbccdd');
r = run(); check('a removable disk of the wrong size (a 500 GB drive) is not a candidate', r.status !== 0 && /no removable card/.test(r.stderr));
reset(); disk('sdb'); disk('sdc'); image('ts2068-dev-PRIVATE-a.img', 'aabbccdd');
r = run(); check('two candidate cards: refused, nothing written', r.status !== 0 && /more than one candidate/.test(r.stderr) && readFileSync(join(dev, 'sdb'), 'utf8').startsWith('11223344') && readFileSync(join(dev, 'sdc'), 'utf8').startsWith('11223344'));
reset(); disk('sdb');
r = run(); check('no image: refused', r.status !== 0 && /no developer image/.test(r.stderr));
reset(); disk('sdb'); image('ts2068-dev-PRIVATE-old.img', 'aaaaaaaa', 500); image('ts2068-dev-PRIVATE-new.img', 'bbbbbbbb', 10); image('ts2068-PUBLIC.img', 'cccccccc', 0);
r = run(); check('the newest developer image is used, never a public one', r.status === 0 && readFileSync(join(dev, 'sdb'), 'utf8').startsWith('bbbbbbbb'), r.stderr);
reset(); disk('sdb'); image('ts2068-dev-PRIVATE-a.img', 'aabbccdd');
r = run('/dev/sda'); check('an argument (a device named by hand) is refused', r.status !== 0 && /no arguments/.test(r.stderr));
reset(); disk('sdb'); image('ts2068-dev-PRIVATE-a.img', 'aabbccdd'); writeFileSync(mounts, `${join(dev, 'sdb')}1 ${join(temp, 'nowhere')} vfat rw 0 0\n`);
r = run(); check('a partition of the card that cannot be unmounted stops the write', r.status !== 0 && /could not unmount/.test(r.stderr) && readFileSync(join(dev, 'sdb'), 'utf8').startsWith('11223344'), r.stderr);

// The sudoers rule the installer makes parses, and lets in only the two commands with the arguments they check.
const install = readFileSync(`${ROOT}tools/root/install.sh`, 'utf8');
const rule = install.match(/<<RULE\n([\s\S]*?)\nRULE/)[1].replace(/\$OWNER/g, 'tester').replace(/\\\\\n/g, '\\\n');
const rulePath = join(temp, 'rule');
writeFileSync(rulePath, rule + '\n');
const visudo = spawnSync('visudo', ['-cf', rulePath], { encoding: 'utf8' });
check('the sudoers rule parses (visudo -c)', visudo.status === 0 || visudo.error?.code === 'ENOENT', visudo.stdout + visudo.stderr);
check('the rule allows only the two commands, the writer with no argument or --check, the build with none or --release N', /write-card ""/.test(rule) && /write-card --check/.test(rule) && /build-image ""/.test(rule) && /build-image --release \[0-9\]\*/.test(rule) && !/ALL=\(root\) NOPASSWD: ALL/.test(rule));
const build = readFileSync(`${ROOT}tools/root/ts2068-build-image`, 'utf8');
check('the build script takes only --release N (1 to 9999) and runs the repo\'s own build with --dev', /\^\[1-9\]\[0-9\]\{0,3\}\$/.test(build) && /args=\(--dev\)/.test(build) && /exec bash tools\/pi-image-build\.sh/.test(build));
rmSync(temp, { recursive: true, force: true });
done();
