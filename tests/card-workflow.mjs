// The GitHub workflow that builds the card (step T3a, docs/STEP_T_PLAN.md) is read as text, not run: started by hand only,
// a draft release only, no workflow artifacts or cache, every action pinned by commit, rights as small as can be, the tag
// kept out of the script text; and the build script's options, checked without sudo. Nothing here has run on GitHub.
//                                                                                          node tests/card-workflow.mjs
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checker } from './lib.mjs';

const { check, done } = checker();
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const text = readFileSync(new URL('../.github/workflows/card.yml', import.meta.url), 'utf8');
const code = text.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');

const triggers = code.match(/^on:\n((?:  .*\n)+)/m)?.[1] ?? '';
check('started by hand only: workflow_dispatch, nothing else', /^  workflow_dispatch:/m.test(triggers) && !/^  (push|pull_request|pull_request_target|schedule|workflow_run|release):/m.test(triggers), triggers);
check('runs on the ARM64 runner', /runs-on: ubuntu-24\.04-arm\b/.test(code));
check('no rights by default, and contents: write only in the one job', /^permissions: \{\}$/m.test(code) && (code.match(/contents: write/g) ?? []).length === 1 && (code.match(/^  [a-z-]+:\n    runs-on/gm) ?? []).length === 1);
const uses = [...code.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
check('every action is pinned by a full commit', uses.length > 0 && uses.every((u) => /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/.test(u)), uses.join(' '));
check('the checkout does not keep the token', /persist-credentials: false/.test(code));
check('no workflow artifacts and no cache', !/upload-artifact|download-artifact|actions\/cache|cache:/.test(code));
check('a DRAFT release, from this commit', /gh release create .*--draft/.test(code) && /--target "\$GITHUB_SHA"/.test(code) && !/--prerelease|--latest|gh release edit|--draft=false/.test(code));
check('the release name is passed as an environment value, never put in the script text', !/\$\{\{ *inputs\./.test(code.replace(/^ +(TAG|RELEASE|NOTES): \$\{\{ inputs\.(tag|release|notes) \}\}$/gm, '')) && /\[\[ \$TAG =~ /.test(code));
check('the name must start with card-, an existing tag is refused, and the name is a plain argument (it starts with card-, so it cannot be a flag)', /\^card-\[0-9A-Za-z\._-\]\{1,50\}\$/.test(code) && /git\/ref\/tags\/\$TAG/.test(code) && /gh release create --repo "\$GITHUB_REPOSITORY" "\$TAG"/.test(code));
check('the image is checked by tests/pi-image.mjs', /node tests\/pi-image\.mjs/.test(code));
check('every release file is checked to be under 2 GiB', /2 \* 1024 \* 1024 \* 1024/.test(code));
check('the work folder is outside /home, and the options are the script\'s own', /tools\/pi-image-build\.sh --work \/(mnt|var\/tmp)\/[\w.-]+ --work-free-gb \d+ --out-free-gb \d+/.test(code));

// T3b: the release number and the update files; the workflow has no key and never signs.
check('a release number is an input, checked as a whole number, kept out of the script text, and given to the build', /^      release:$/m.test(code) && /RELEASE: \$\{\{ inputs\.release \}\}/.test(code) && /\[\[ \$RELEASE =~ \^\[1-9\]\[0-9\]\{0,5\}\$ \]\]/.test(code) && /pi-image-build\.sh .* --release "\$RELEASE"/.test(code));
check('the notes are an environment value too (never put in the script text)', /NOTES: \$\{\{ inputs\.notes \}\}/.test(code) && /--notes "\$NOTES"/.test(code));
check('the update files (tarball and update.json) are made by tools/release-assets.mjs and go into the draft', /node tools\/release-assets\.mjs --release "\$RELEASE" --out release-update/.test(code) && /cp -- release-update\/\* release\//.test(code));
check('no key, no signing in the workflow: no ssh-keygen -Y sign, no release-sign, no secrets, no update.json.sig', !/ssh-keygen|release-sign|secrets\.|update\.json\.sig|signing|PRIVATE KEY/.test(code.replace(/^\s*echo .*$/gm, '')));
check('the release text says update.json is not signed yet', /update\.json is NOT signed yet/.test(text));

// The script, without sudo: its options are taken, its limits can be lowered, a bad one stops it, and the default is as before.
const script = (...args) => { try { return { code: 0, out: execFileSync('bash', ['tools/pi-image-build.sh', '--check', ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }).toString() }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
const plain = script();
check('--check with no option: as before', /ready/.test(plain.out) || /STOP: (not enough free disk|node is not|[a-z0-9.]+ is not installed|this computer cannot run)/.test(plain.out), plain.out.slice(-200));
const lowered = script('--work', '/tmp', '--work-free-gb', '1', '--out-free-gb', '1');
check('--work and lower limits are taken', /ready/.test(lowered.out) || /STOP: ([a-z0-9.]+ is not installed|node is not)/.test(lowered.out), lowered.out.slice(-200));
check('--work refuses a folder that is not there', script('--work', '/no/such/folder').out.includes('is not an existing folder'));
check('--work refuses a relative path', script('--work', 'out').out.includes('is not an existing folder'));
check('--work-free-gb refuses a word', script('--work-free-gb', 'lots').out.includes('whole number'));
const huge = script('--work', '/tmp', '--work-free-gb', '999').out;
check('a limit nobody has is refused as too little room', /not enough free disk space/.test(huge) || /STOP: ([a-z0-9.]+ is not installed|node is not)/.test(huge), huge.slice(-200));
done();
