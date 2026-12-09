// The card's system files (step T1, docs/STEP_T_PLAN.md) read as text and syntax-checked, with no root and no image:
// the launcher, the helper's unit, the polkit rule, the Chromium policy, the kiosk's keys and autostart, the setup script's
// partition line, groups and Bluetooth. The built image is checked by tests/pi-image.mjs; neither runs on a Pi 400.
//                                                                                          node tests/pi-system.mjs
"use strict";
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checker } from './lib.mjs';

const { check, done } = checker();
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const text = (path) => readFileSync(`${ROOT}${path}`, 'utf8');
const ok = (program, args) => spawnSync(program, args, { cwd: ROOT, encoding: 'utf8' }).status === 0;

check('start and the kiosk\'s autostart are valid shell, ask and the helper valid Python',
  ok('sh', ['-n', 'pi/system/start']) && ok('dash', ['-n', 'pi/labwc/autostart']) && ok('python3', ['-I', '-c', 'import ast, sys\nfor f in sys.argv[1:]: ast.parse(open(f).read())', 'pi/system/ask', 'pi/system/helper']));
check('the launcher starts labwc with the system\'s own settings, whatever the lab\'s folder', /exec \/usr\/bin\/labwc -C \/usr\/lib\/ts2068\/labwc\n/.test(text('pi/system/start')) && /FACTORY=\/boot\/firmware\/2068-Hardware-IDE/.test(text('pi/system/start')));

// The launcher run for real, with its fixed paths pointed into a temporary folder and a pretend labwc that says which lab it got.
{
  const temp = mkdtempSync(join(tmpdir(), 'hwlab-start-'));
  const dataApp = join(temp, 'ts2068-data', 'app'), choice = join(temp, 'choice'), labwc = join(temp, 'labwc');
  mkdirSync(dataApp, { recursive: true }); mkdirSync(join(temp, 'boot'));
  writeFileSync(labwc, '#!/bin/sh\necho "APP=$TS2068_APP"\n'); chmodSync(labwc, 0o755);
  const script = join(temp, 'start');
  writeFileSync(script, text('pi/system/start').replaceAll('/mnt/ts2068-data/app', dataApp).replaceAll('/run/ts2068-app', choice).replaceAll('/usr/bin/labwc', labwc).replaceAll('/boot/firmware/2068-Hardware-IDE', join(temp, 'boot')));
  const started = (chosen) => { if (chosen === null) rmSync(choice, { force: true }); else writeFileSync(choice, `${chosen}\n`); return spawnSync('sh', [script], { encoding: 'utf8' }).stdout.trim(); };
  mkdirSync(join(dataApp, 'lab-3')); writeFileSync(join(dataApp, 'lab-3', 'index.html'), 'x');
  mkdirSync(join(dataApp, 'lab-4'));                                  // no lab in it
  mkdirSync(join(temp, 'elsewhere')); writeFileSync(join(temp, 'elsewhere', 'index.html'), 'x'); symlinkSync(join(temp, 'elsewhere'), join(dataApp, 'lab-5'));
  const factory = `APP=${join(temp, 'boot')}`;
  check('launcher: no choice file, the factory copy', started(null) === factory);
  check('launcher: lab-3 of the data partition is run', started(join(dataApp, 'lab-3')) === `APP=${join(dataApp, 'lab-3')}`);
  check('launcher: an empty folder, a link, a path with .., another folder, a word that is not a number, a bare path: the factory copy',
    [join(dataApp, 'lab-4'), join(dataApp, 'lab-5'), `${dataApp}/lab-3/../lab-3`, `${dataApp}/../elsewhere`, `${dataApp}/lab-x`, `${dataApp}/lab-03`, `${dataApp}/lab-3/x`, temp, '/etc', ''].every((c) => started(c) === factory));
  rmSync(temp, { recursive: true, force: true });
}
const kiosk = text('pi/ts2068-kiosk.service');
check('the kiosk service runs the launcher in the system, as the kiosk user, after the helper', /\nExecStart=\/usr\/lib\/ts2068\/start\n/.test(kiosk) && /\nUser=ts2068\n/.test(kiosk) && /ts2068-helper\.service/.test(kiosk));
const unit = text('pi/system/ts2068-helper.service');
check('the helper service is root\'s (no User=), from the system, with its runtime folder, restarted always, no start limit', /\nExecStart=\/usr\/bin\/python3 -I \/usr\/lib\/ts2068\/helper\n/.test(unit) && !/^User=/m.test(unit) && /\nRuntimeDirectory=ts2068\n/.test(unit) && /\nRestart=always\n/.test(unit) && /\nStartLimitIntervalSec=0\n/.test(unit));
check('the helper service is sandboxed: strict system, closed devices but rfkill, no kernel modules, a system-call filter, umask 077, few capabilities',
  ['ProtectSystem=strict', 'DevicePolicy=closed', 'DeviceAllow=/dev/rfkill rw', 'ProtectKernelModules=true', 'SystemCallFilter=@system-service', 'UMask=0077', 'NoNewPrivileges=true', 'ProtectHome=true', 'PrivateTmp=true'].every((l) => unit.includes(`\n${l}\n`))
  && /\nReadWritePaths=\/mnt \/run\n/.test(unit) && /\nCapabilityBoundingSet=CAP_CHOWN CAP_FOWNER CAP_NET_ADMIN\n/.test(unit));
check('the settings partition is mounted before the helper and the kiosk (ordering only: a card without it still starts)', /\nAfter=[^\n]*mnt-ts2068\\x2ddata\.mount/.test(unit) && /\nAfter=[^\n]*mnt-ts2068\\x2ddata\.mount/.test(kiosk) && !/Requires[^\n]*mnt-ts2068/.test(unit + kiosk));
check('the kiosk service ends its login session when it stops (a root step), so a restart leaves no old loops', /\nExecStopPost=\+\/usr\/lib\/ts2068\/end-session\n/.test(kiosk) && /end-session" .*"\$SYSTEM\/"/.test(text('tools/pi-kiosk-setup.sh')) && ok('sh', ['-n', 'pi/system/end-session']));
check('the kiosk service always restarts, and a root step first picks the lab copy', /\nRestart=always\n/.test(kiosk) && /\nExecStartPre=\+\/usr\/bin\/python3 -I \/usr\/lib\/ts2068\/helper --pick\n/.test(kiosk));
check('no unit names a test-only option of the helper, and the helper reads no environment variable', !/--(update-base|die-after|allow-unmounted|keys|owner-uid|trial-seconds|boot-lab|data|app-choice)\b/.test(unit + kiosk) && !/os\.environ|getenv/.test(text('pi/system/helper')));
const rc = text('pi/system/rc.xml');
const keybinds = [...rc.matchAll(/<keybind [^>]*>/g)].map((m) => m[0]);
const actions = [...rc.matchAll(/<action name="([^"]*)"([^>]*)>/g)].map((m) => [m[1], m[2]]);
check('rc.xml: exactly one key, Ctrl+Alt+Shift+F12, and it asks for the factory copy', keybinds.length === 1 && keybinds[0] === '<keybind key="C-A-S-F12">' && /<keybind key="C-A-S-F12"><action name="Execute" command="\/usr\/lib\/ts2068\/ask factory" \/><\/keybind>/.test(rc));
check('rc.xml: no <default /> (labwc\'s own keys, among them a terminal and Exit, are not loaded)', !/<default/i.test(rc.replace(/<!--[^]*?-->/g, '')));
check('rc.xml: no terminal, no Exit, no menu, no run command, no window switching: the only actions are the one Execute and a click that focuses',
  actions.every(([name, rest]) => (name === 'Execute' && /command="\/usr\/lib\/ts2068\/ask factory"/.test(rest)) || name === 'Focus') && !/foot|xterm|terminal|W-t|W-Return|Exit|ShowMenu|Reconfigure|A-Tab|A-F4|Close/i.test(rc.replace(/<!--[^]*?-->/g, '')));
const menu = text('pi/system/menu.xml').replace(/<!--[^]*?-->/g, '');
check('menu.xml: an empty root menu is defined (labwc builds its own, with Exit, when none is)', !/<item/.test(menu) && (menu.match(/<menu /g) ?? []).length === 1 && /<menu id="root-menu" label=""\/>/.test(menu) && /<openbox_menu>/.test(menu));
check('the working card\'s rc.xml (pi/labwc) is unchanged by the card\'s: Super+T there only', /W-t/.test(text('pi/labwc/rc.xml')));
const rule = text('pi/system/00-ts2068.rules');
check('the polkit rule refuses the kiosk user all of NetworkManager', /subject\.user == "ts2068"/.test(rule) && /org\.freedesktop\.NetworkManager\./.test(rule) && /polkit\.Result\.NO/.test(rule));
const policy = JSON.parse(text('pi/system/chromium-policy.json'));
check('the Chromium policy opens only 127.0.0.1:8068, no popups, no developer tools', policy.URLBlocklist.join() === '*' && policy.URLAllowlist.join() === 'http://127.0.0.1:8068' && policy.DefaultPopupsSetting === 2 && policy.DeveloperToolsAvailability === 2 && policy.DevToolsAvailability === undefined && policy.PrintingEnabled === false);
// A URL pattern "http://127.0.0.1:8068" (scheme, host, port, no path) matches every path on that server: the lab, the manual, the demos.
check('the allowed address has no path, so every page of the lab, manual and demos opens, and nothing else', /^http:\/\/127\.0\.0\.1:8068$/.test(policy.URLAllowlist[0]) && policy.URLAllowlist.length === 1 && /127\.0\.0\.1:8068\/\?appliance/.test(text('pi/labwc/autostart')));
const auto = text('pi/labwc/autostart');
check('autostart: the bridge starts again two seconds after it ends; Chromium too, but only when no kiosk browser is running (a second start opened a window every two seconds)', /\nkeep\(\) \{ delay=2; while :; do began=.*"\$@"; ran=.*sleep "\$delay"; backoff "\$ran"/.test(auto) && /\nkeep python3 .*pi-bridge\.py/.test(auto) && /\nkeep_browser chromium /.test(auto) && /browser_up\(\) \{ ps -u .*grep -q -- '--kiosk'; \}/.test(auto));
check('autostart: Chromium gets MediaRouter off; labwc has a real pointer theme (the page hides it outside the lab)', /--disable-features=MediaRouter/.test(auto) && /^XCURSOR_THEME=Adwaita$/m.test(text('pi/labwc/environment')) && !/blank/.test(text('pi/labwc/environment')));
check('autostart: no ts2068-net file and no --net (the network is the helper\'s)', !/ts2068-net|--net/.test(auto));
check('autostart: the settings partition makes the bridge check the mount and keep the programs switch there', /--setup-mount "?\$DATA/.test(auto) && /--programs \$DATA\/user\/programs/.test(auto) && /--helper/.test(auto));
// The loops of autostart run for real (dash), with a pretend date and sleep: back-off, and the lock.
{
  const loops = auto.slice(auto.indexOf('# --- the loops'), auto.indexOf('# --- end of the loops ---'));
  check('autostart: the loops part is marked (the test runs it)', loops.includes('keep()') && loops.includes('backoff()') && loops.includes('flock'));
  const temp = mkdtempSync(join(tmpdir(), 'hwlab-loops-'));
  // A pretend clock that moves only when sleep is asked: each command run takes `took` seconds. The shell ends after `stop` sleeps.
  const run = (body, { took, stop, env = {} }) => spawnSync('dash', ['-c', `
    XDG_RUNTIME_DIR=${temp}; HOME=${temp}; now=1000; slept=0; waits=''
    date() { echo $now; }
    sleep() { slept=$((slept + 1)); waits="$waits $1"; now=$((now + $1)); [ $slept -ge ${stop} ] && { echo "waits:$waits"; exit 0; }; }
    work() { now=$((now + ${took})); }
    ${loops}
    ${body}`], { encoding: 'utf8', env: { ...process.env, ...env } }).stdout.trim();
  check('autostart: a command that ends at once is started again after 2, 4, 8, 16, 30, 30 seconds (not every 2)',
    run('keep work', { took: 0, stop: 6 }) === 'waits: 2 4 8 16 30 30', run('keep work', { took: 0, stop: 6 }));
  check('autostart: a command that ran 20 seconds or more starts again after 2 seconds, and so ends the wait it had grown',
    run('keep work', { took: 25, stop: 4 }) === 'waits: 2 2 2 2');
  check('autostart: the browser loop, with no browser running, backs off the same way',
    run('browser_up() { return 1; }; keep_browser work', { took: 0, stop: 4 }) === 'waits: 2 4 8 16');
  check('autostart: the browser loop starts nothing while a kiosk browser runs',
    run('browser_up() { return 0; }; keep_browser work', { took: 0, stop: 3 }) === 'waits: 2 2 2');
  // The lock: a second copy waits, then starts nothing.
  const holder = spawnSync('dash', ['-c', `exec 8> ${temp}/ts2068-autostart.lock; flock -n 8 || exit 3; ${loops.replace('flock -w 15 9', 'flock -w 1 9')}\necho started`], { encoding: 'utf8', env: { ...process.env, XDG_RUNTIME_DIR: temp, HOME: temp } });
  check('autostart: while another copy holds the lock, this one starts nothing and says so in a log', holder.stdout.trim() === '' && /an earlier one is still running/.test(readFileSync(join(temp, 'autostart.log'), 'utf8')), holder.stdout + holder.stderr);
  rmSync(join(temp, 'autostart.log'), { force: true });
  check('autostart: with the lock free it goes on', spawnSync('dash', ['-c', `${loops.replace('flock -w 15 9', 'flock -w 1 9')}\necho started`], { encoding: 'utf8', env: { ...process.env, XDG_RUNTIME_DIR: temp, HOME: temp } }).stdout.trim() === 'started');
  rmSync(temp, { recursive: true, force: true });
}

// Memory (step V, item 3). The watchdog runs for real with a pretend meminfo, sleep, ps and kill.
{
  const loops = auto.slice(auto.indexOf('# --- the loops'), auto.indexOf('# --- end of the loops ---'));
  const temp = mkdtempSync(join(tmpdir(), 'hwlab-mem-'));
  const watch = (available, { stop = 12 } = {}) => {
    writeFileSync(join(temp, 'meminfo'), `MemTotal:        3800000 kB\nMemFree:          100000 kB\nMemAvailable:    ${available} kB\n`);
    return spawnSync('dash', ['-c', `
      XDG_RUNTIME_DIR=${temp}; HOME=${temp}; TS2068_MEMINFO=${temp}/meminfo; slept=0; waits=''
      sleep() { slept=$((slept + 1)); waits="$waits $1"; [ $slept -ge ${stop} ] && { echo "waits:$waits"; exit 0; }; }
      ${loops}
      kill() { echo "kill $*"; }
      browser_pids() { echo 4242; echo 4243; }
      memwatch`], { encoding: 'utf8' }).stdout.trim().split('\n');
  };
  const healthy = watch(1500000);
  check('memwatch: with plenty free it only looks, every 5 seconds, and ends nothing', healthy.length === 1 && healthy[0].startsWith('waits: 5 5 5') && !healthy.join().includes('kill'), healthy.join(' | '));
  const low = watch(300000);   // 7.9%
  check('memwatch: under 12% free for 3 looks ends the browser (its main process), then waits 30 seconds', low.some((l) => /^memwatch: 300000 of 3800000 kB free/.test(l)) && low.includes('kill 4242') && low.includes('kill 4243') && /waits: 5 5 5 30/.test(low.at(-1)), low.join(' | '));
  const borderline = watch(456000, { stop: 6 });  // exactly 12%
  check('memwatch: 12% free is not low', !borderline.join().includes('kill'), borderline.join(' | '));
  // One low look among good ones does not count: the three must follow each other.
  const dip = spawnSync('dash', ['-c', `
    XDG_RUNTIME_DIR=${temp}; HOME=${temp}; TS2068_MEMINFO=${temp}/meminfo; n=0
    sleep() { n=$((n + 1)); if [ $((n % 3)) -eq 0 ]; then printf 'MemTotal: 3800000 kB\\nMemAvailable: 2000000 kB\\n' > ${temp}/meminfo; else printf 'MemTotal: 3800000 kB\\nMemAvailable: 200000 kB\\n' > ${temp}/meminfo; fi; [ $n -ge 12 ] && exit 0; }
    ${loops}
    kill() { echo "kill $*"; }; browser_pids() { echo 1; }
    memwatch`], { encoding: 'utf8' }).stdout;
  check('memwatch: two low looks and then a good one end nothing', !dip.includes('kill'), dip);
  // browser_pids picks the kiosk browser's main process only (not a renderer, not grep, not the bridge).
  const ps = join(temp, 'bin'); mkdirSync(ps);
  writeFileSync(join(ps, 'ps'), '#!/bin/sh\nprintf "  100 chromium --kiosk --ozone-platform=wayland http://127.0.0.1:8068/?appliance\\n  101 /usr/lib/chromium/chromium --type=renderer --kiosk\\n  102 python3 tools/pi-bridge.py\\n  103 grep --kiosk\\n"\n'); chmodSync(join(ps, 'ps'), 0o755);
  const pids = spawnSync('dash', ['-c', `${loops}\nbrowser_pids`], { encoding: 'utf8', env: { ...process.env, XDG_RUNTIME_DIR: temp, HOME: temp, PATH: `${ps}:${process.env.PATH}` } }).stdout.trim();
  check('memwatch: only the kiosk browser\'s main process is picked', pids === '100', pids);
  rmSync(temp, { recursive: true, force: true });
}
check('autostart: the browser asks for a 512-frame sound buffer (device buffer 85 -> 40 ms, tried on a Pi 400 with no sound gaps at 1x, 2x, 4x)', /--audio-buffer-size=512/.test(auto));
check('autostart: the browser keeps a 1 MB disk cache (the profile is in RAM) and the watchdog starts after it', /--disk-cache-size=1048576/.test(auto) && /\nmemwatch > \$HOME\/memwatch\.log 2>&1 &\n$/.test(auto));
{
  // limit-tmpfs with a pretend findmnt and mount: it caps the writable layer and /tmp, and leaves what is not a tmpfs.
  const temp = mkdtempSync(join(tmpdir(), 'hwlab-limit-')), bin = join(temp, 'bin'); mkdirSync(bin);
  writeFileSync(join(bin, 'findmnt'), `#!/bin/sh
case "$*" in
  *"-t tmpfs"*) echo /media/root-rw; echo /tmp ;;
  *FSTYPE*) case "$4" in /media/root-rw|/tmp) echo tmpfs ;; *) echo ext4 ;; esac ;;
esac
`);
  writeFileSync(join(bin, 'mount'), `#!/bin/sh\necho "mount $*" >> ${temp}/calls\n`);
  for (const f of ['findmnt', 'mount']) chmodSync(join(bin, f), 0o755);
  const out = spawnSync('sh', [`${ROOT}pi/system/limit-tmpfs`], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  const calls = readFileSync(join(temp, 'calls'), 'utf8').trim().split('\n');
  check('limit-tmpfs: the writable layer is capped at 768M and /tmp at 256M, and it exits 0', out.status === 0 && calls.join('|') === 'mount -o remount,size=768M /media/root-rw|mount -o remount,size=256M /tmp', calls.join('|') + out.stderr);
  writeFileSync(join(bin, 'findmnt'), '#!/bin/sh\ncase "$*" in *FSTYPE*) echo ext4 ;; esac\n');
  rmSync(join(temp, 'calls'));
  const none = spawnSync('sh', [`${ROOT}pi/system/limit-tmpfs`], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  let ran = true; try { readFileSync(join(temp, 'calls')); } catch { ran = false; }
  check('limit-tmpfs: where a folder is not a tmpfs it is said and left alone, and it still exits 0', none.status === 0 && !ran && /not a tmpfs here/.test(none.stdout), none.stdout);
  rmSync(temp, { recursive: true, force: true });
}
const limits = text('pi/system/ts2068-limits.service'), setupText = text('tools/pi-kiosk-setup.sh');
check('the limits service runs the cap once, before the kiosk; setup installs it with zram swap (half the memory, zstd) and enables it',
  /Type=oneshot/.test(limits) && /Before=ts2068-kiosk\.service/.test(limits) && /ExecStart=\/usr\/lib\/ts2068\/limit-tmpfs/.test(limits)
  && /systemd-zram-generator/.test(setupText.match(/^PACKAGES="(.*)"$/m)[1]) && /zram-size = ram \/ 2/.test(text('pi/system/zram-generator.conf')) && /compression-algorithm = zstd/.test(text('pi/system/zram-generator.conf'))
  && /enable [^\n]*ts2068-limits\.service/.test(setupText) && /limit-tmpfs" "\$SYSTEM\/"/.test(setupText) && /zram-generator\.conf" \/etc\/systemd\/zram-generator\.conf\.d\/30-ts2068\.conf/.test(setupText)
  && /host-memory-limit = none/.test(text('pi/system/zram-generator.conf')) && /fs-type = swap/.test(text('pi/system/zram-generator.conf'))
  && /rpi-swap\.conf" \/etc\/rpi\/swap\.conf\.d\/50-ts2068\.conf/.test(setupText) && /Mechanism=zram/.test(text('pi/system/rpi-swap.conf')));

check('setup lets the developer card (only) be inspected: DevTools policy 1 for `dev`, the committed policy keeps 2', /\[ "\$MODE" = dev \] && sed -i 's\/"DeveloperToolsAvailability": 2\/"DeveloperToolsAvailability": 1\/' \/etc\/chromium\/policies\/managed\/ts2068\.json/.test(setupText) && /"DeveloperToolsAvailability": 2/.test(text('pi/system/chromium-policy.json')));

// end-session run for real with a pretend loginctl and sleep: it ends the kiosk's own session and no other, and waits until it is gone.
{
  const temp = mkdtempSync(join(tmpdir(), 'hwlab-end-'));
  const fake = join(temp, 'loginctl'), bin = join(temp, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'sleep'), '#!/bin/sh\nexit 0\n'); chmodSync(join(bin, 'sleep'), 0o755);
  // sessions: id uid user seat tty service. terminate-session drops one at once, unless STUCK names it (a scope that will not end).
  writeFileSync(fake, `#!/bin/sh
D=${temp}
case "$1" in
  list-sessions) awk '{ print $1, $2, $3, $4, $5 }' $D/sessions ;;
  show-session) awk -v id="$2" -v want="$4" '$1 == id { print (want == "Service" ? $6 : $5) }' $D/sessions ;;
  terminate-session) echo "terminate $2" >> $D/calls; [ "$2" = "$STUCK" ] || sed -i "/^$2 /d" $D/sessions ;;
  kill-session) echo "kill $2 $3" >> $D/calls ;;
esac
`);
  chmodSync(fake, 0o755);
  const sessions = '1 1000 ts2068 seat0 pts/0 sshd\n2 1000 ts2068 seat0 tty1 login\n3 1001 other seat0 pts/1 sshd\n4 1000 ts2068 seat0 pts/2 sshd\n';
  const go = (stuck = '') => {
    writeFileSync(join(temp, 'sessions'), sessions); rmSync(join(temp, 'calls'), { force: true });
    const result = spawnSync('sh', [`${ROOT}pi/system/end-session`], { encoding: 'utf8', env: { ...process.env, LOGINCTL: fake, STUCK: stuck, PATH: `${bin}:${process.env.PATH}` } });
    let calls = []; try { calls = readFileSync(join(temp, 'calls'), 'utf8').trim().split('\n'); } catch { /* none */ }
    return { status: result.status, calls, left: readFileSync(join(temp, 'sessions'), 'utf8') };
  };
  check('end-session is valid shell', ok('sh', ['-n', 'pi/system/end-session']));
  const one = go();
  check('end-session: it ends the kiosk\'s own session (service login on tty1) and no ssh session of the same user or another user',
    one.calls.join() === 'terminate 2' && one.left.split('\n').filter(Boolean).length === 3 && /^1 /m.test(one.left) && /^4 /m.test(one.left), one.calls.join(' | '));
  check('end-session: it exits 0 (a stop step must not fail the service)', one.status === 0);
  const stuck = go('2');
  check('end-session: a session that will not end is killed after the wait, and still only that one', stuck.calls.includes('terminate 2') && stuck.calls.some((c) => /^kill --signal=SIGKILL 2$/.test(c)) && !stuck.calls.some((c) => /^(terminate|kill --signal=SIGKILL) [134]$/.test(c)), stuck.calls.join(' | '));
  rmSync(temp, { recursive: true, force: true });
}

const setup = text('tools/pi-kiosk-setup.sh');
check('setup: the settings partition line has nofail, nodev, nosuid, noexec', /LABEL=\$DATA_LABEL \$DATA_AT ext4 defaults,nofail,nodev,nosuid,noexec 0 2/.test(setup) && /DATA_LABEL=TS2068DATA/.test(setup));
const groups = setup.match(/^GROUPS_WANTED="(.*)"$/m)?.[1].split(' ') ?? [];
check('setup: the kiosk user is not in netdev, adm, lpadmin, cdrom, games', groups.length > 5 && ['netdev', 'adm', 'lpadmin', 'cdrom', 'games'].every((g) => !groups.includes(g)), groups.join(' '));
check('setup: no terminal program (foot) is installed, ssh-keygen is, and the update keys are in the system', !/\bfoot\b/.test(setup.match(/^PACKAGES="(.*)"$/m)?.[1] ?? 'foot') && /openssh-client/.test(setup) && /install -m 644 "\$LAB\/pi\/system\/update-keys"/.test(setup));
check('setup: system files, helper unit, polkit rule and Chromium policy are installed; Bluetooth is off', /install -m 755 "\$LAB\/pi\/system\/start" "\$LAB\/pi\/system\/helper" "\$LAB\/pi\/system\/ask"/.test(setup)
  && /ts2068-helper\.service/.test(setup) && /00-ts2068\.rules/.test(setup) && /policies\/managed\/ts2068\.json/.test(setup) && /mask bluetooth\.service/.test(setup) && /dtoverlay=disable-bt/.test(setup));
const helper = text('pi/system/helper');
check('the helper: no shell, no eval, no os.system, no path or address in any verb\'s fields', !/shell=True|os\.system|eval\(|exec\(|pickle|yaml\.load/.test(helper) && !/'(path|file|address|command|url)'/.test(helper.slice(helper.indexOf('FIELDS'), helper.indexOf('options = None'))));
check('the helper: the Wi-Fi password is only ever put in the key file (no print, log or argument carries it)', !/log\([^)]*password|print\([^)]*password|nmcli\([^)]*password/.test(helper));
const build = text('tools/pi-image-build.sh');
check('the build makes a 256 MB ext4 TS2068DATA as the fourth partition with net/ 700, app/ and user/', /DATA_SECTORS=524288/.test(build) && /mke2fs -q -t ext4 -L "\$DATA_LABEL"/.test(build) && /chmod 700 "\$DATA_TREE\/net"/.test(build) && /chown 1000:1000 "\$DATA_TREE\/user"/.test(build)
  && /type=83\\nstart=%s, size=%s, type=c\\nstart=%s, size=%s, type=83/.test(build));
check('the build script still passes its own --check syntax test', ok('bash', ['-n', 'tools/pi-image-build.sh']) && ok('bash', ['-n', 'tools/pi-kiosk-setup.sh']));
done();
