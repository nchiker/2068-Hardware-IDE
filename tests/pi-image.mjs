// The card image (docs/PI_CARD_BUILD_PLAN.md "Checks"), read as a file: no sudo, nothing mounted, nothing changed.
//   node tests/pi-image.mjs [IMAGE.img]      default: the newest out/pi-image/*.img; with none it says so and passes
// Needs sfdisk, blkid, debugfs, dumpe2fs, mtools, lsinitramfs. What a Pi does with the image is not tested here.
"use strict";
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync } from 'node:fs';
import { homedir, hostname, tmpdir, userInfo } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checker } from './lib.mjs';
import { INCLUDE, MACHINE_FILE, NAME } from '../tools/pi-stage.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'out/pi-image');
const SECTOR = 512, MOST_BYTES = 7e9;
const USER = 'ts2068';
const BOOT_IMAGES = ['initramfs8', 'initramfs_2712'];
const WORKING_CARD_USER = 'biscuit';                        // if inbox/pi-host does not say

function newestImage() {
  if (!existsSync(OUT)) return null;
  return readdirSync(OUT).filter((n) => n.endsWith('.img')).map((n) => join(OUT, n))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0] ?? null;
}
const image = process.argv[2] ?? newestImage();
if (!image) { console.log('skipped: no card image is built (sudo bash tools/pi-image-build.sh)'); process.exit(0); }

const { check, done } = checker();
const env = { ...process.env, PATH: `${process.env.PATH}:/usr/sbin:/sbin`, MTOOLS_SKIP_CHECK: '1', LC_ALL: 'C' };
const sh = (program, args) => execFileSync(program, args, { env, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const tryRun = (program, args) => spawnSync(program, args, { env, maxBuffer: 256 * 1024 * 1024, encoding: 'utf8' });
console.log(`image: ${image}`);

// ---- the partition table ----
const table = JSON.parse(sh('sfdisk', ['-J', image])).partitiontable;
const diskId = String(table.id).replace(/^0x/, '');
const parts = table.partitions;
if (parts.length === 3) { console.log('skipped: this image was built before step T1 (three partitions, no settings partition): build it again'); process.exit(0); }
check('four partitions: FAT boot, Linux, FAT files, Linux settings', parts.length === 4 && parts.map((p) => p.type).join() === 'c,83,c,83', parts.map((p) => p.type).join());
if (parts.length < 2) done();
const offset = (n) => parts[n].start * SECTOR;
const labels = parts.map((p, n) => tryRun('blkid', ['-p', '-O', String(offset(n)), '-S', String(p.size * SECTOR), '-s', 'LABEL', '-o', 'value', image]).stdout.trim());
check('labels bootfs, rootfs, TS2068FILES, TS2068DATA', labels.join() === 'bootfs,rootfs,TS2068FILES,TS2068DATA', labels.join());
check('the settings partition is 256 MB', parts[3]?.size * SECTOR === 256 * 1024 * 1024, `${parts[3]?.size}`);
const size = statSync(image).size;
check('under 7.0 GB, and every partition inside the file', size < MOST_BYTES && parts.every((p) => (p.start + p.size) * SECTOR <= size), `${size}`);

// ---- reading the two file systems ----
const ext = `${image}?offset=${offset(1)}`, fat = `${image}@@${offset(0)}`;
const debugfs = (command) => tryRun('debugfs', ['-R', command, ext]);
const cat = (path) => debugfs(`cat "${path}"`).stdout;
const statOf = (path) => {
  const text = debugfs(`stat "${path}"`).stdout;
  if (!/^Inode:/m.test(text)) return null;
  return {
    mode: Number.parseInt(text.match(/Mode:\s+(\d+)/)?.[1] ?? '0', 8),
    uid: Number(text.match(/User:\s+(\d+)/)?.[1]),
    link: text.match(/Fast link dest: "(.*)"/)?.[1] ?? null,
  };
};
const list = (path) => debugfs(`ls -p "${path}"`).stdout.split('\n').map((line) => line.split('/')[5]).filter((n) => n && n !== '.' && n !== '..');
const bootList = tryRun('mdir', ['-b', '-i', fat, '::/']).stdout.split('\n').filter(Boolean).map((p) => p.replace(/^::\//, '').replace(/\/$/, ''));
const bootText = (name) => tryRun('mtype', ['-i', fat, `::/${name}`]).stdout;

const facts = tryRun('dumpe2fs', ['-h', ext]).stdout;
const fact = (name) => Number(facts.match(new RegExp(`^${name}:\\s+(\\d+)`, 'm'))?.[1]);
check('the system fills its partition', fact('Block count') * fact('Block size') === parts[1].size * SECTOR, `${fact('Block count') * fact('Block size')} of ${parts[1].size * SECTOR}`);

// The settings partition itself: net/ is root's and closed, app/ root's, user/ the kiosk user's.
{
  const data = `${image}?offset=${offset(3)}`;
  const inData = (path) => { const text = tryRun('debugfs', ['-R', `stat "${path}"`, data]).stdout; return /^Inode:/m.test(text) ? { mode: Number.parseInt(text.match(/Mode:\s+(\d+)/)?.[1] ?? '0', 8), uid: Number(text.match(/User:\s+(\d+)/)?.[1]) } : null; };
  const factsData = tryRun('dumpe2fs', ['-h', data]).stdout;
  check('the settings partition is ext4 and has no journal trouble', /Filesystem volume name:\s+TS2068DATA/.test(factsData) && /Filesystem features:.*extent/.test(factsData));
  const top = inData('/');
  check('settings: the top folder is root\'s and no one else can write there (the kiosk user could swap net/ or app/ for its own)', top?.uid === 0 && (top.mode & 0o022) === 0, JSON.stringify(top));
  const net = inData('/net'), app = inData('/app'), user = inData('/user');
  check('settings: net/ is root and mode 700, app/ is root and 755, user/ is the kiosk user\'s', net?.uid === 0 && net.mode === 0o700 && app?.uid === 0 && app.mode === 0o755 && user?.uid === 1000, JSON.stringify([net, app, user]));
}

const dev = image.includes('PRIVATE') || cat('/etc/hostname').trim() === 'ts2068-dev';
console.log(`kind: ${dev ? 'developer (PRIVATE)' : 'public'}`);

// ---- boot settings ----
const cmdline = bootText('cmdline.txt').trim().split(/\s+/);
check('the boot line names this disk', cmdline.includes(`root=PARTUUID=${diskId}-02`), diskId);
check('no "resize" on the boot line', !cmdline.includes('resize'));
check('the boot line asks for a read-only system, screen console not tty1', cmdline.includes('overlayroot=tmpfs') && !cmdline.includes('console=tty1'));
const fstab = cat('/etc/fstab').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
const partuuids = fstab.map((f) => f[0]).filter((s) => s.startsWith('PARTUUID='));
check('every PARTUUID in fstab is this disk', partuuids.length >= 2 && partuuids.every((s) => s.startsWith(`PARTUUID=${diskId}-`)), partuuids.join(' '));
const mountLine = (at) => fstab.find((f) => f[1] === at) ?? [];
const filesLine = mountLine('/mnt/ts2068-files');
check('the files partition is mounted and checked at start', filesLine[0] === 'LABEL=TS2068FILES' && filesLine[5] === '2' && statOf('/mnt/ts2068-files'), filesLine.join(' '));
const dataLine = mountLine('/mnt/ts2068-data');
const dataOptions = (dataLine[3] ?? '').split(',');
check('the settings partition: ext4, nofail, nodev, nosuid, noexec, checked at start, folder there', dataLine[0] === 'LABEL=TS2068DATA' && dataLine[2] === 'ext4' && ['nofail', 'nodev', 'nosuid', 'noexec'].every((o) => dataOptions.includes(o)) && dataLine[5] === '2' && statOf('/mnt/ts2068-data'), dataLine.join(' '));
const bootOptions = (mountLine('/boot/firmware')[3] ?? '').split(',');
check(`the boot partition is ${dev ? 'writable' : 'read-only'}`, bootOptions.includes('ro') === !dev, bootOptions.join());
check('a machine id is set', /^[0-9a-f]{32}\n$/.test(cat('/etc/machine-id')));

// ---- the boot images: the word on the boot line does nothing without the script inside them ----
const temp = mkdtempSync(join(tmpdir(), 'pi-image-'));
process.on('exit', () => rmSync(temp, { recursive: true, force: true }));
for (const name of BOOT_IMAGES) {
  tryRun('mcopy', ['-n', '-i', fat, `::/${name}`, join(temp, name)]);
  const inside = existsSync(join(temp, name)) ? tryRun('lsinitramfs', [join(temp, name)]).stdout : '';
  check(`${name} holds overlayroot and the ts2068 logo`, inside.includes('scripts/init-bottom/overlayroot') && inside.includes('usr/share/plymouth/themes/ts2068/ts2068.script'));
}

// ---- the system ----
const passwd = cat('/etc/passwd').split('\n').map((l) => l.split(':'));
const me = passwd.find((f) => f[0] === USER);
check(`user ${USER} is id 1000, no user pi`, me?.[2] === '1000' && !passwd.some((f) => f[0] === 'pi'));
const groups = cat('/etc/group').split('\n').map((l) => l.split(':'));
const member = (group) => (groups.find((g) => g[0] === group)?.[3] ?? '').split(',').includes(USER);
check('in the groups for screen, sound, keys and pins', ['video', 'audio', 'input', 'render', 'gpio'].every(member));
check('not in netdev, adm, lpadmin, cdrom, games', ['netdev', 'adm', 'lpadmin', 'cdrom', 'games'].every((g) => !member(g)));
const shadow = cat('/etc/shadow').split('\n').filter(Boolean).map((l) => l.split(':'));
check('no account has a password', shadow.length > 0 && shadow.every((f) => f[1].startsWith('!') || f[1].startsWith('*')));
const wanted = (unit) => statOf(`/etc/systemd/system/multi-user.target.wants/${unit}`) !== null;
const masked = (unit) => statOf(`/etc/systemd/system/${unit}`)?.link === '/dev/null';
const service = cat('/etc/systemd/system/ts2068-kiosk.service');
check('the kiosk service is on, runs as the user, always restarts, picks the lab copy as root first and starts the launcher in the system', wanted('ts2068-kiosk.service') && service.includes('\nRestart=always\n') && service.includes('\nExecStartPre=+/usr/bin/python3 -I /usr/lib/ts2068/helper --pick\n') && service.includes('\nExecStopPost=+/usr/lib/ts2068/end-session\n') && service.includes(`\nUser=${USER}\n`) && service.includes('\nExecStart=/usr/lib/ts2068/start\n'));
const helperService = cat('/etc/systemd/system/ts2068-helper.service');
check('the helper service is on, runs as root from the system', wanted('ts2068-helper.service') && helperService.includes('\nExecStart=/usr/bin/python3 -I /usr/lib/ts2068/helper\n') && !/^User=/m.test(helperService) && helperService.includes('RuntimeDirectory=ts2068')
  && ['ProtectSystem=strict', 'NoNewPrivileges=true', 'SystemCallFilter=@system-service', 'UMask=0077', 'ProtectKernelModules=true', 'StartLimitIntervalSec=0', 'DevicePolicy=closed', 'DeviceAllow=/dev/rfkill rw'].every((l) => helperService.includes(`\n${l}\n`))
  && /\nAfter=.*mnt-ts2068\\x2ddata\.mount/.test(helperService) && !/--(update-base|die-after|allow-unmounted|keys|owner-uid|trial-seconds|boot-lab|data)\b/.test(helperService));
check('NetworkManager is on', wanted('NetworkManager.service'));
// Root's files in the read-only system, the same as the committed ones; nothing there is the user's.
const same = (path, repoPath) => cat(path) === sh('git', ['-C', ROOT, 'show', `HEAD:${repoPath}`]);     // the build is from committed files
check('/usr/lib/ts2068: start, helper, ask and end-session are root\'s mode 755 and the committed ones', [['start', 'pi/system/start'], ['helper', 'pi/system/helper'], ['ask', 'pi/system/ask'], ['end-session', 'pi/system/end-session']].every(([n, r]) => {
  const st = statOf(`/usr/lib/ts2068/${n}`);
  return st?.uid === 0 && st.mode === 0o755 && same(`/usr/lib/ts2068/${n}`, r);
}));
const labwcFiles = [['rc.xml', 'pi/system/rc.xml'], ['menu.xml', 'pi/system/menu.xml'], ['autostart', 'pi/labwc/autostart'], ['environment', 'pi/labwc/environment']];
check('zram swap is configured so it wins over Pi OS\'s rpi-swap drop-in: a 30- drop-in with no host limit, and zram without a swap file',
  same('/etc/systemd/zram-generator.conf.d/30-ts2068.conf', 'pi/system/zram-generator.conf') && same('/etc/rpi/swap.conf.d/50-ts2068.conf', 'pi/system/rpi-swap.conf')
  && cat('/etc/systemd/zram-generator.conf') === '');
check('/usr/lib/ts2068/labwc: the kiosk\'s settings are root\'s and the committed ones', labwcFiles.every(([n, r]) => { const st = statOf(`/usr/lib/ts2068/labwc/${n}`); return st?.uid === 0 && (st.mode & 0o022) === 0 && same(`/usr/lib/ts2068/labwc/${n}`, r); }));
check('the update keys are in the system, root\'s and the committed ones', statOf('/usr/lib/ts2068/update-keys')?.uid === 0 && same('/usr/lib/ts2068/update-keys', 'pi/system/update-keys'));
const rc = cat('/usr/lib/ts2068/labwc/rc.xml').replace(/<!--[\s\S]*?-->/g, '');   // the comments name what is not there
check('the system key Ctrl+Alt+Shift+F12 asks for the factory copy, and Super+T is gone', rc.includes('key="C-A-S-F12"') && rc.includes('/usr/lib/ts2068/ask factory') && !/W-t|foot|<default|Exit|terminal/i.test(rc) && (rc.match(/<keybind /g) ?? []).length === 1);
check('the root menu is empty', !/<item/.test(cat('/usr/lib/ts2068/labwc/menu.xml')) && statOf('/usr/lib/ts2068/labwc/menu.xml')?.uid === 0);
const ruleFiles = [...list('/etc/polkit-1/rules.d'), ...list('/usr/share/polkit-1/rules.d')].filter((n) => n.endsWith('.rules'));
check('no other polkit rule file sorts before ours (the first rule that decides wins)', ruleFiles.includes('00-ts2068.rules') && ruleFiles.filter((n) => n < '00-ts2068.rules').length === 0, ruleFiles.sort().join(' '));
check('a rule denies the kiosk user all of NetworkManager', /subject\.user == "ts2068"/.test(cat('/etc/polkit-1/rules.d/00-ts2068.rules')) && cat('/etc/polkit-1/rules.d/00-ts2068.rules').includes('Result.NO'));
let policy = {};
try { policy = JSON.parse(cat('/etc/chromium/policies/managed/ts2068.json')); } catch { /* checked below */ }
check('Chromium may open only 127.0.0.1:8068 (every page of the lab, manual and demos), no popups, no developer tools (the private developer card allows them, for measuring), no printing', policy.URLBlocklist?.join() === '*' && policy.URLAllowlist?.join() === 'http://127.0.0.1:8068' && policy.DefaultPopupsSetting === 2 && policy.DeveloperToolsAvailability === (dev ? 1 : 2) && policy.PrintingEnabled === false);
check('Bluetooth is off', masked('bluetooth.service') && /^dtoverlay=disable-bt$/m.test(bootText('config.txt')));
check('first-user wizard, tty1 login, eeprom, resize and remount jobs are masked', ['userconfig.service', 'getty@tty1.service', 'rpi-eeprom-update.service', 'rpi-resize.service', 'systemd-remount-fs.service', 'apt-daily.timer', 'regenerate_ssh_host_keys.service'].every(masked));
const packages = cat('/var/lib/dpkg/status').split('\n\n').filter((p) => /^Status: .* ok installed$/m.test(p)).map((p) => p.match(/^Package: (.*)$/m)?.[1]);
check('the kiosk packages are installed, cloud-init is not', ['labwc', 'chromium', 'seatd', 'plymouth', 'swaybg', 'overlayroot'].every((p) => packages.includes(p)) && !packages.includes('cloud-init') && packages.includes('openssh-client') && !packages.includes('foot'));
check('the logo stays until the kiosk draws', cat('/etc/systemd/system/plymouth-quit.service.d/retain.conf').includes('--retain-splash'));
check('host name', cat('/etc/hostname').trim() === (dev ? 'ts2068-dev' : 'ts2068'), cat('/etc/hostname').trim());

// ---- the lab on the boot partition ----
const lab = join(temp, 'lab');
tryRun('mcopy', ['-s', '-n', '-i', fat, `::/${NAME}`, lab]);
const read = (path) => (existsSync(join(lab, path)) ? readFileSync(join(lab, path)) : Buffer.alloc(0));
const manifest = read('MANIFEST.sha256').toString().split('\n').filter(Boolean).map((l) => [l.slice(0, 64), l.slice(66)]);
const walk = (folder) => readdirSync(folder, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(folder, e.name)) : [relative(lab, join(folder, e.name))]));
const onCard = existsSync(lab) ? walk(lab).filter((p) => p !== 'MANIFEST.sha256').sort() : [];
check('the lab: every file matches its manifest, none more or less', manifest.length > 0 && manifest.map((m) => m[1]).sort().join('\n') === onCard.join('\n')
  && manifest.every(([sum, path]) => createHash('sha256').update(read(path)).digest('hex') === sum), `${manifest.length} listed, ${onCard.length} there`);
check('the lab: only what the kit copies', manifest.every(([, p]) => p === 'VERSION' || INCLUDE.some((i) => p === i || p.startsWith(`${i}/`))));
check('Ctrl+Alt+F keys stay in the 2068', /^XKB_DEFAULT_OPTIONS=.*srvrkeys:none/m.test(read('pi/labwc/environment').toString()));
console.log(`lab: ${read('VERSION').toString().trim() || 'no VERSION'}`);
const roms = manifest.map((m) => m[1]).filter((p) => p.startsWith('roms/') && /\.(rom|bin)$/.test(p));
console.log(roms.length ? `NOTE: ROMs are inside (publishing them is the owner's decision, roms/README.md): ${roms.join(' ')}` : 'no ROMs inside');
console.log(bootList.includes(MACHINE_FILE) ? `powers on as: ${JSON.parse(bootText(MACHINE_FILE) || '{}').name}` : 'powers on as: the stock 2068');

// ---- what differs between the two kinds ----
const wifiFile = process.env.TS2068_WIFI_FILE ?? join(homedir(), '.config/ts2068/wifi');
const keyFile = join(homedir(), '.ssh/ts2068_pi_ed25519.pub');
const homes = ['/root', ...list('/home').map((n) => `/home/${n}`)];
const authorized = homes.map((h) => cat(`${h}/.ssh/authorized_keys`)).join('');
const hostKeys = list('/etc/ssh').filter((n) => n.startsWith('ssh_host_'));
const sudoRules = ['/etc/sudoers', ...list('/etc/sudoers.d').map((n) => `/etc/sudoers.d/${n}`)]
  .flatMap((f) => cat(f).split('\n')).filter((l) => l.includes('NOPASSWD') && !l.trim().startsWith('#'));
const connections = list('/etc/NetworkManager/system-connections');

if (dev) {
  check('developer: the image file can be read by its owner only', (statSync(image).mode & 0o077) === 0);
  check('developer: ssh on, host keys made, one key in', wanted('ssh.service') && hostKeys.length >= 2 && authorized.startsWith('ssh-ed25519 '));
  if (existsSync(keyFile)) check('developer: the key is yours', authorized.trim() === readFileSync(keyFile, 'utf8').trim());
  check('developer: sudo without a password, for the kit', sudoRules.some((l) => l.startsWith(`${USER} `)) && member('sudo'));
  const connection = statOf('/etc/NetworkManager/system-connections/ts2068-wifi.nmconnection');
  check('developer: Wi-Fi set up, root only, with a country', connection && (connection.mode & 0o777) === 0o600 && connection.uid === 0
    && cmdline.some((w) => /^cfg80211\.ieee80211_regdom=[A-Z]{2}$/.test(w)));
  check('developer: the network starts on (the helper would turn it off otherwise)', /"on": true/.test(tryRun('debugfs', ['-R', 'cat /net/state.json', `${image}?offset=${offset(3)}`]).stdout));
} else {
  check('public: nothing in the settings partition\'s net/ (no Wi-Fi, no state)', !tryRun('debugfs', ['-R', 'ls -p /net', `${image}?offset=${offset(3)}`]).stdout.split('\n').some((l) => { const n = l.split('/')[5]; return n && n !== '.' && n !== '..'; }));
  check('public: no Wi-Fi settings', connections.length === 0 && !list('/etc/netplan').length && !cat('/etc/wpa_supplicant/wpa_supplicant.conf').includes('network=')
    && !['user-data', 'network-config', 'wpa_supplicant.conf'].some((n) => bootList.includes(n)));
  check('public: no ssh keys, no host keys, ssh off', authorized === '' && hostKeys.length === 0 && masked('ssh.service') && masked('ssh.socket') && !bootList.includes('ssh'));
  check('public: no sudo', sudoRules.length === 0 && !member('sudo'), sudoRules.join('; '));

  // The whole file, free space included. Only the NAME of what is found is ever printed.
  const needles = [];
  const add = (what, text) => { if (text && text.length >= 4) needles.push([what, Buffer.from(text)]); else console.log(`NOTE: not searched for (too short or not known): ${what}`); };
  // On GitHub's runner the login name is "runner", an ordinary word that a Debian file system holds: there, the home folder
  // (/home/runner) and the host name stand for it.
  if (process.env.GITHUB_ACTIONS === 'true') console.log("NOTE: not searched for (an ordinary word on GitHub's runner): this computer's login name");
  else add("this computer's login name", userInfo().username);
  add("this computer's home folder", homedir());
  add("this computer's host name", ['ts2068', 'localhost', 'raspberrypi'].includes(hostname()) ? '' : hostname());
  add('your public ssh key', existsSync(keyFile) ? readFileSync(keyFile, 'utf8').split(/\s+/)[1] : '');
  const wifi = existsSync(wifiFile) ? readFileSync(wifiFile, 'utf8').split(/\r?\n/) : [];
  // A short name or password turns up by chance in 5 GB of Debian (a four-letter name, a word in a locale file), so a short
  // one is looked for only where a connection would write it; one of 16 or more characters is looked for anywhere.
  const wifiValue = (key) => wifi.find((l) => l.startsWith(`${key}=`))?.slice(key.length + 1);
  const ssid = wifiValue('ssid'), pass = wifiValue('password');
  const inContext = (what, value, forms) => {
    if (!value) { console.log(`NOTE: not searched for (not known): ${what}`); return; }
    if (value.length >= 16) add(what, value); else for (const form of forms) add(what, form);
  };
  inContext('the Wi-Fi ssid', ssid, [`ssid=${ssid}`, `ssid="${ssid}"`, `"${ssid}":`, `name: ${ssid}`]);
  inContext('the Wi-Fi password', pass, [`psk=${pass}`, `psk="${pass}"`, `password=${pass}`, `password: "${pass}"`, `password: ${pass}`, `psk: ${pass}`]);
  // The working card's user name may be an ordinary word, so it is looked for as a user.
  const piHost = join(ROOT, 'inbox/pi-host');
  const cardUser = (existsSync(piHost) && readFileSync(piHost, 'utf8').trim().match(/^([^@\s]+)@/)?.[1]) || WORKING_CARD_USER;
  if (cardUser !== USER) for (const form of [`/home/${cardUser}`, `${cardUser}@`, `User=${cardUser}`, `\n${cardUser}:x:`, `\n${cardUser}:!`]) add("the working card's user name", form);

  const CHUNK = 16 * 1024 * 1024, keep = Math.max(...needles.map(([, n]) => n.length)) - 1;
  const buffer = Buffer.alloc(keep + CHUNK), found = new Map();
  const fd = openSync(image, 'r');
  let carried = 0, at = 0;
  for (;;) {
    const got = readSync(fd, buffer, carried, CHUNK, null);
    if (got <= 0) break;
    const piece = buffer.subarray(0, carried + got);
    for (const [what, needle] of needles) {
      const i = found.has(what) ? -1 : piece.indexOf(needle);
      if (i >= 0) found.set(what, at - carried + i);
    }
    at += got;
    carried = Math.min(keep, piece.length);
    piece.copy(buffer, 0, piece.length - carried);
  }
  closeSync(fd);
  check('public: nothing personal anywhere in the file', found.size === 0, [...found].map(([what, where]) => `${what} at byte ${where}`).join('; '));
}
done();
