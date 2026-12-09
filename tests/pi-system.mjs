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
check('autostart: the bridge starts again two seconds after it ends; Chromium too, but only when no kiosk browser is running (a second start opened a window every two seconds)', /keep\(\) \{ while :; do "\$@"; sleep 2; done; \}/.test(auto) && /\nkeep python3 .*pi-bridge\.py/.test(auto) && /\nkeep_browser chromium /.test(auto) && /browser_up\(\) \{ ps -u .*grep -q -- '--kiosk'; \}/.test(auto));
check('autostart: Chromium gets MediaRouter off; labwc has a real pointer theme (the page hides it outside the lab)', /--disable-features=MediaRouter/.test(auto) && /^XCURSOR_THEME=Adwaita$/m.test(text('pi/labwc/environment')) && !/blank/.test(text('pi/labwc/environment')));
check('autostart: no ts2068-net file and no --net (the network is the helper\'s)', !/ts2068-net|--net/.test(auto));
check('autostart: the settings partition makes the bridge check the mount and keep the programs switch there', /--setup-mount "?\$DATA/.test(auto) && /--programs \$DATA\/user\/programs/.test(auto) && /--helper/.test(auto));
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
