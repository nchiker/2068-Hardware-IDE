// The card's system files (step T1, docs/STEP_T_PLAN.md) read as text and syntax-checked, with no root and no image:
// the launcher, the helper's unit, the polkit rule, the Chromium policy, the kiosk's keys and autostart, the setup script's
// partition line, groups and Bluetooth. The built image is checked by tests/pi-image.mjs; neither runs on a Pi 400.
//                                                                                          node tests/pi-system.mjs
"use strict";
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checker } from './lib.mjs';

const { check, done } = checker();
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const text = (path) => readFileSync(`${ROOT}${path}`, 'utf8');
const ok = (program, args) => spawnSync(program, args, { cwd: ROOT, encoding: 'utf8' }).status === 0;

check('start and the kiosk\'s autostart are valid shell, ask and the helper valid Python',
  ok('sh', ['-n', 'pi/system/start']) && ok('dash', ['-n', 'pi/labwc/autostart']) && ok('python3', ['-I', '-c', 'import ast, sys\nfor f in sys.argv[1:]: ast.parse(open(f).read())', 'pi/system/ask', 'pi/system/helper']));
check('the launcher starts labwc with the system\'s own settings, whatever the lab\'s folder', /exec \/usr\/bin\/labwc -C \/usr\/lib\/ts2068\/labwc\n/.test(text('pi/system/start')) && /TS2068_APP=\/boot\/firmware\/2068-Hardware-IDE/.test(text('pi/system/start')));
const kiosk = text('pi/ts2068-kiosk.service');
check('the kiosk service runs the launcher in the system, as the kiosk user, after the helper', /\nExecStart=\/usr\/lib\/ts2068\/start\n/.test(kiosk) && /\nUser=ts2068\n/.test(kiosk) && /ts2068-helper\.service/.test(kiosk));
const unit = text('pi/system/ts2068-helper.service');
check('the helper service is root\'s (no User=), from the system, with its runtime folder, restarted', /\nExecStart=\/usr\/bin\/python3 -I \/usr\/lib\/ts2068\/helper\n/.test(unit) && !/^User=/m.test(unit) && /\nRuntimeDirectory=ts2068\n/.test(unit) && /\nRestart=always\n/.test(unit));
const rc = text('pi/system/rc.xml');
check('rc.xml: Ctrl+Alt+Shift+F12 asks for the factory copy; no terminal key', /<keybind key="C-A-S-F12">[^]*\/usr\/lib\/ts2068\/ask factory/.test(rc) && !/W-t|foot/.test(rc));
check('the working card\'s rc.xml (pi/labwc) is unchanged by the card\'s: Super+T there only', /W-t/.test(text('pi/labwc/rc.xml')));
const rule = text('pi/system/50-ts2068.rules');
check('the polkit rule refuses the kiosk user all of NetworkManager', /subject\.user == "ts2068"/.test(rule) && /org\.freedesktop\.NetworkManager\./.test(rule) && /polkit\.Result\.NO/.test(rule));
const policy = JSON.parse(text('pi/system/chromium-policy.json'));
check('the Chromium policy opens only 127.0.0.1:8068, no popups, no developer tools', policy.URLBlocklist.join() === '*' && policy.URLAllowlist.join() === 'http://127.0.0.1:8068' && policy.DefaultPopupsSetting === 2 && policy.DevToolsAvailability === 2);
const auto = text('pi/labwc/autostart');
check('autostart: the bridge and Chromium each start again two seconds after they end', /keep\(\) \{ while :; do "\$@"; sleep 2; done; \}/.test(auto) && /\nkeep python3 .*pi-bridge\.py/.test(auto) && /\nkeep chromium /.test(auto));
check('autostart: Chromium gets MediaRouter off and a visible pointer theme; labwc keeps the blank one', /--disable-features=MediaRouter/.test(auto) && /XCURSOR_THEME=\$CURSOR_THEME/.test(auto) && /^XCURSOR_THEME=blank$/m.test(text('pi/labwc/environment')));
check('autostart: no ts2068-net file and no --net (the network is the helper\'s)', !/ts2068-net|--net/.test(auto));
check('autostart: the settings partition makes the bridge check the mount and keep the programs switch there', /--setup-mount "?\$DATA/.test(auto) && /--programs \$DATA\/user\/programs/.test(auto) && /--helper/.test(auto));
const setup = text('tools/pi-kiosk-setup.sh');
check('setup: the settings partition line has nofail, nodev, nosuid, noexec', /LABEL=\$DATA_LABEL \$DATA_AT ext4 defaults,nofail,nodev,nosuid,noexec 0 2/.test(setup) && /DATA_LABEL=TS2068DATA/.test(setup));
const groups = setup.match(/^GROUPS_WANTED="(.*)"$/m)?.[1].split(' ') ?? [];
check('setup: the kiosk user is not in netdev, adm, lpadmin, cdrom, games', groups.length > 5 && ['netdev', 'adm', 'lpadmin', 'cdrom', 'games'].every((g) => !groups.includes(g)), groups.join(' '));
check('setup: system files, helper unit, polkit rule and Chromium policy are installed; Bluetooth is off', /install -m 755 "\$LAB\/pi\/system\/start" "\$LAB\/pi\/system\/helper" "\$LAB\/pi\/system\/ask"/.test(setup)
  && /ts2068-helper\.service/.test(setup) && /50-ts2068\.rules/.test(setup) && /policies\/managed\/ts2068\.json/.test(setup) && /mask bluetooth\.service/.test(setup) && /dtoverlay=disable-bt/.test(setup));
const helper = text('pi/system/helper');
check('the helper: no shell, no eval, no os.system, no path or address in any verb\'s fields', !/shell=True|os\.system|eval\(|exec\(/.test(helper) && !/'(path|file|address|command|url)'/.test(helper.slice(helper.indexOf('FIELDS'), helper.indexOf('options = None'))));
check('the helper: the Wi-Fi password is only ever put in the key file (no print, log or argument carries it)', !/log\([^)]*password|print\([^)]*password|nmcli\([^)]*password/.test(helper));
const build = text('tools/pi-image-build.sh');
check('the build makes a 256 MB ext4 TS2068DATA as the fourth partition with net/ 700, app/ and user/', /DATA_SECTORS=524288/.test(build) && /mke2fs -q -t ext4 -L "\$DATA_LABEL"/.test(build) && /chmod 700 "\$DATA_TREE\/net"/.test(build) && /chown 1000:1000 "\$DATA_TREE\/user"/.test(build)
  && /type=83\\nstart=%s, size=%s, type=c\\nstart=%s, size=%s, type=83/.test(build));
check('the build script still passes its own --check syntax test', ok('bash', ['-n', 'tools/pi-image-build.sh']) && ok('bash', ['-n', 'tools/pi-kiosk-setup.sh']));
done();
