#!/usr/bin/env python3
"""Serve the app on this computer only, and let it reach the Raspberry Pi's pins (docs/PI_HARDWARE.md).

    python3 tools/pi-bridge.py                  pretend pins: safe anywhere
    python3 tools/pi-bridge.py --gpio           REAL pins, through gpiozero (NOT yet tried on a Pi)
    ... --port 8068   --machine FILE.ts2068.json   --open
    ... --files DIR                             the folder the 2068's c: files live in (docs/STORAGE.md)
    ... --net                                   the 2068 may use the network: the web, and other machines (docs/NETWORK.md)
    ... --setup FILE                            the Pi: the lab's starting setup, and where a setup chosen in the lab is kept
    ... --helper SOCKET [--programs FILE]       the Pi card: the root helper (the lab's System tab, the network) and the 2068-programs switch

Needs only Python 3 (and gpiozero for --gpio). The app is the only thing meant to use it: requests must name
this computer, and pin requests must come from the app's own page, so another web site cannot reach the pins.
Any program already running on this computer can; it could reach them without us too.
"""
import argparse
import errno
import json
import os
import posixpath
import re
import socket
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

sys.dont_write_bytecode = True          # nothing is to be written beside the program (on the Pi: the card)

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ('/index.html', '/app/', '/core/', '/roms/', '/demos/', '/manual/')
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
         '.css': 'text/css; charset=utf-8', '.rom': 'application/octet-stream', '.png': 'image/png'}
PINS = range(2, 28)                     # GPIO 2-27
SILENCE_SECONDS = 2.0                   # hear nothing for this long: let every pin go
MOST_BYTES = 100_000
RELEASED = {'out': 0, 'level': 0, 'up': 0, 'down': 0}
FILE_NAME = re.compile(r'[A-Z0-9_-]{1,8}(\.[A-Z0-9_-]{1,3})?')    # FAT 8.3 as the machine's storage part has it (core/storage-part.js)
MOST_FILE_BYTES = 16 * 1024 * 1024                                   # one file; a bigger one is not listed and not taken
MOST_HELPER_ANSWER = 65536
WATCH_SECONDS = 5
MOST_ADMIN_BYTES = 1024
ADMIN_FIELDS = {'hello': {}, 'status': {}, 'scan': {}, 'forget': {}, 'check': {}, 'factory': {}, 'healthy': {}, 'install': {'number': int}, 'join': {'ssid': str, 'password': (str, type(None))}, 'net': {'state': str, 'country': str}}
MOST_SETUP_BYTES = 4096                                              # the saved setup (a machine file is about 400 bytes)
FULL_MACHINE = ROOT / 'pi' / 'full.ts2068.json'                      # what the Pi starts as when nothing has been chosen


class PretendPins:
    real = False

    def __init__(self):
        self.state = dict(RELEASED)

    def apply(self, state):
        self.state = dict(state)

    def levels(self):
        s = self.state
        return (s['level'] & s['out']) | (s['up'] & ~s['out'])


class GpioPins:
    """Only pins that are outputs or have a pull are taken; every other pin is left alone and reads 0."""
    real = True

    def __init__(self, output, input_):
        self.output, self.input = output, input_
        self.taken = {}                 # pin -> (kind, device)

    def apply(self, state):
        for pin in PINS:
            bit = 1 << pin
            kind = ('out' if state['out'] & bit else 'up' if state['up'] & bit
                    else 'down' if state['down'] & bit else None)
            have = self.taken.get(pin)
            if have and have[0] != kind:
                have[1].close()
                del self.taken[pin]
                have = None
            if kind is None:
                continue
            high = bool(state['level'] & bit)
            if have is None:
                device = (self.output(pin, initial_value=high) if kind == 'out'
                          else self.input(pin, pull_up=kind == 'up'))
                self.taken[pin] = (kind, device)
            elif kind == 'out':
                have[1].value = high

    def levels(self):
        mask = 0
        for pin, (kind, device) in self.taken.items():
            # gpiozero's value is "active": with a pull-up, active means the pin is low.
            high = not device.value if kind == 'up' else bool(device.value)
            mask |= int(high) << pin
        return mask


def own_address():
    # The address this computer would use to reach the home network, for the screen at power-on and the person at a keyboard.
    # A UDP "connect" sends nothing: it only asks which address the route would use. '' when there is no network.
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(('192.0.2.1', 9))
            address = probe.getsockname()[0]
        return '' if address.startswith('127.') else address
    except OSError:
        return ''


def temperature():
    try:
        return round(int(Path('/sys/class/thermal/thermal_zone0/temp').read_text()) / 1000)
    except (OSError, ValueError):
        return 0


def checked_state(data):
    if not isinstance(data, dict):
        raise ValueError('a pin state must be an object')
    state = {}
    for key in RELEASED:
        value = data.get(key)
        if type(value) is not int or not 0 <= value <= 0x0FFFFFFC or value & 3:
            raise ValueError(f'bad pin mask: {key}')
        state[key] = value
    return state


class Bridge:
    """One page at a time owns the pins."""

    def __init__(self, pins):
        self.pins = pins
        self.lock = threading.Lock()
        self.owner, self.heard = None, 0.0

    def sync(self, client, changes, state):
        states = [checked_state(s) for s in changes] + [checked_state(state)]     # all checked before any is used
        with self.lock:
            if self.owner not in (None, client):
                return None
            self.owner, self.heard = client, time.monotonic()
            for s in states:
                self.pins.apply(s)
            levels = self.pins.levels()
            if states[-1] == RELEASED:
                self.owner = None       # holding nothing: another page may take over
        return {'levels': levels, 'temperature': temperature()}

    def release_if_silent(self):
        with self.lock:
            if self.owner is not None and time.monotonic() - self.heard > SILENCE_SECONDS:
                self.pins.apply(RELEASED)
                self.owner = None

    def release(self):
        with self.lock:
            self.pins.apply(RELEASED)
            self.owner = None

    def watch(self):
        while True:
            time.sleep(0.25)
            self.release_if_silent()


class Files:
    """The folder the 2068's c: files live in (decision 8: a separate small FAT partition on the Pi). Names are 8.3 capitals
    only; the folder is never left (a name with a slash or a dot-dot cannot match, and a symlink that leads out is refused);
    a file is written under a temporary name, synced, and renamed over the old one, so a half-sent PUT leaves the old file
    (tested on the build computer's file system). A power cut is meant to leave the old file too; a rename on FAT is not
    known to be crash-safe, so that is not claimed: not tried on FAT or a Pi 400."""

    def __init__(self, folder):
        self.folder = Path(folder).resolve()
        self.lock = threading.Lock()

    def real(self, name):
        """The path of the file called `name` (found whatever its case on disk), or None if there is none. A name that
        is a symlink out of the folder, or a folder, raises PermissionError: it is never read, written or deleted."""
        wanted = name.upper()
        with os.scandir(self.folder) as entries:
            for entry in entries:
                if entry.name.isascii() and entry.name.upper() == wanted:
                    path = Path(entry.path)
                    here = path.resolve()
                    if here.parent != self.folder or not here.is_file():
                        raise PermissionError('not a file in the folder')
                    return path
        return None

    def listing(self):
        files, seen = [], set()
        with os.scandir(self.folder) as entries:
            for entry in entries:
                if not entry.name.isascii():
                    continue                            # upper() would turn some look-alike letters into 8.3 ones
                name = entry.name.upper()
                if name in seen or not FILE_NAME.fullmatch(name):
                    continue                            # DIR skips what does not fit (decision 10)
                try:
                    path = self.real(name)
                except PermissionError:
                    continue
                if path is None:
                    continue
                size = path.stat().st_size
                if size <= MOST_FILE_BYTES:
                    seen.add(name)
                    files.append({'name': name, 'size': size})
        files.sort(key=lambda f: f['name'])
        usage = os.statvfs(self.folder)
        return {'files': files, 'free': usage.f_bavail * usage.f_frsize, 'limit': MOST_FILE_BYTES}

    def read(self, name):
        with self.lock:
            path = self.real(name)
            if path is None or path.stat().st_size > MOST_FILE_BYTES:
                return None
            return path.read_bytes()

    def write(self, name, data):
        with self.lock:
            path = self.real(name) or (self.folder / name)
            temporary = self.folder / f'.{name}.tmp'    # a leading dot: never listed
            try:
                with open(temporary, 'wb') as out:
                    out.write(data)
                    out.flush()
                    os.fsync(out.fileno())
                os.replace(temporary, path)
            finally:
                if temporary.exists():
                    temporary.unlink()
            fd = os.open(self.folder, os.O_RDONLY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)

    def delete(self, name):
        with self.lock:
            path = self.real(name)
            if path is None:
                return False
            path.unlink()
            return True


class Setup:
    """The setup a person chose in the lab (a machine file as text, at most 4 KB), kept in one file so that it is still there
    after a power cut. The bridge only keeps it: the page checks what it reads (configFromText), and a setup that does not
    pass is ignored there, so a bad file cannot lock anyone out. It is written under a temporary name, synced and renamed,
    so a pulled plug leaves the old file or the new one. Nothing here has run on a Pi 400."""

    def __init__(self, path, mount=None):
        self.path = Path(path)
        self.mount = Path(mount) if mount else None      # the data partition: its folder must be a mount point (STEP_T_PLAN.md)
        self.lock = threading.Lock()

    def kept(self):
        # Under the read-only system an unmounted data folder is only memory: writing there would look kept and be gone at power-off.
        if self.mount is not None and not os.path.ismount(self.mount):
            return False
        return self.path.parent.is_dir() and os.access(self.path.parent, os.W_OK | os.X_OK)

    def read(self):
        with self.lock:
            try:
                if self.path.is_symlink() or not self.path.is_file() or self.path.stat().st_size > MOST_SETUP_BYTES:
                    return None
                return self.path.read_bytes().decode('utf-8')
            except (OSError, UnicodeDecodeError):
                return None

    def write(self, data):
        with self.lock:
            if not self.kept():
                raise OSError(errno.EROFS, 'the settings partition is not there')
            temporary = self.path.with_name(self.path.name + '.tmp')
            try:
                with open(temporary, 'wb') as out:
                    out.write(data)
                    out.flush()
                    os.fsync(out.fileno())
                os.replace(temporary, self.path)
            finally:
                if temporary.exists():
                    temporary.unlink()
            fd = os.open(self.path.parent, os.O_RDONLY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)

    def delete(self):
        with self.lock:
            try:
                self.path.unlink()
            except FileNotFoundError:
                pass


class Helper:
    """The card's root helper (pi/system/helper), through its socket: one line of JSON each way. The bridge forwards fixed
    verbs with checked fields and never keeps or logs what a request holds (a Wi-Fi password goes by here once).
    Nothing here has run on a Pi 400."""

    def __init__(self, path):
        self.path = str(path)

    def ask(self, verb, fields=None, timeout=70):
        """The helper's answer (a dict), or None when it does not answer."""
        message = json.dumps({'verb': verb, **(fields or {})}).encode() + b'\n'
        try:
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as connection:
                connection.settimeout(timeout)
                connection.connect(self.path)
                connection.sendall(message)
                data = b''
                while b'\n' not in data and len(data) < MOST_HELPER_ANSWER:
                    piece = connection.recv(65536)
                    if not piece:
                        break
                    data += piece
            answer = json.loads(data)
        except (OSError, ValueError, RecursionError):
            return None
        return answer if isinstance(answer, dict) else None


class Programs:
    """The network for the 2068's own programs (w: and n:). On only while the machine's network is on (the helper says) and
    the person's tick "2068 programs may use it" is on (kept in a small file, on by default). --net makes it always on. When
    off, the web part is gone and the port of the other machines (UDP 20680) is closed. Nothing here has run on a Pi 400."""

    def __init__(self, pi_net, always=False, store=None):
        self.pi_net, self.always, self.store = pi_net, always, store
        self.network = always
        self.lock = threading.Lock()
        self.web = self.link = None
        # The tick is kept on the data partition. When that is not mounted yet (a late mount) the choice is read as soon as it is.
        self.loaded = store is None or store.kept()
        self.dirty = False
        text = store.read() if store is not None and self.loaded else None
        self.tick = text != 'off'
        self.apply()

    def load_late(self):
        """The partition came after the bridge started: read the kept choice, or keep one made meanwhile (written now)."""
        if self.loaded or self.store is None or not self.store.kept():
            return
        self.loaded = True
        if self.dirty:
            self.set_tick(self.tick)
        else:
            self.tick = self.store.read() != 'off'
            self.apply()

    @property
    def on(self):
        return self.web is not None

    def set_tick(self, on):
        self.tick = on
        if self.store:
            try:
                self.store.write(b'on' if on else b'off')
                self.loaded, self.dirty = True, False
            except OSError:
                self.dirty = True            # not kept (no data partition yet): it holds until the next start, or until it appears
        self.apply()

    def set_network(self, on):
        self.network = on
        self.apply()

    def apply(self):
        with self.lock:
            want = self.always or (self.network and self.tick)
            if want and self.web is None:
                self.web = self.pi_net.Web()
                try:
                    self.link = self.pi_net.Link()
                except OSError as error:
                    print(f'network: port {self.pi_net.LINK_PORT} cannot be used ({error.strerror}); other machines are not reached', flush=True)
            elif not want and self.web is not None:
                if self.link is not None:
                    self.link.close()
                self.web = self.link = None

    def watch(self, helper):
        """Follows the helper's network switch. An answer that does not come changes nothing."""
        while True:
            self.load_late()
            answer = helper.ask('status', timeout=10)
            if answer is not None and answer.get('ok') is True:
                self.set_network(answer.get('on') is True)
            time.sleep(WATCH_SECONDS)


def load_net():
    """tools/pi_net.py, loaded only when the network is on: without --net none of it is run."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))    # also when a test loads this file by its path
    import pi_net
    return pi_net


def handler_for(bridge, machine, files=None, programs=None, setup=None, helper=None):
    pi_net = load_net() if programs is not None else None

    class Handler(BaseHTTPRequestHandler):
        timeout = 30                    # a sender that stops half way does not hold a thread for ever

        def log_message(self, *args):
            pass

        def reply(self, code, body, kind='application/json'):
            if not isinstance(body, bytes):
                body = json.dumps(body).encode()
            try:
                self.send_response(code)
                self.send_header('Content-Type', kind)
                self.send_header('Content-Length', str(len(body)))
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                self.wfile.write(body)
            except ConnectionError:         # the page went away (closed, restarted or gave up): nothing to tell it
                self.close_connection = True

        def local_name(self):
            # A web site that points its own name at 127.0.0.1 still sends that name here.
            port = self.server.server_address[1]
            return self.headers.get('Host') in (f'127.0.0.1:{port}', f'localhost:{port}')

        def do_GET(self):
            if not self.local_name():
                return self.reply(403, {'error': 'not this computer'})
            path = posixpath.normpath(unquote(urlsplit(self.path).path))
            if path == '/pi/info':
                return self.reply(200, {'bridge': True, 'real': bridge.pins.real, 'machine': machine is not None,
                                        'files': files is not None, 'net': programs is not None and programs.on, 'admin': helper is not None,
                                        'setup': setup is not None, 'setupKept': setup is not None and setup.kept(),
                                        'address': own_address(), 'hostname': socket.gethostname()})
            if path == '/pi/setup':
                return self.setup_request('GET')
            if path == '/pi/full':
                return self.setup_request('FULL')
            if path == '/pi/machine' and machine is not None:
                try:
                    return self.reply(200, machine.read_bytes())
                except OSError as error:
                    return self.reply(404, {'error': str(error)})
            if path == '/pi/files' or path.startswith('/pi/file/'):
                return self.files_request('GET')
            if path == '/pi/web':
                return self.web_request()
            if path == '/pi/link':
                return self.link_request('GET')
            if path == '/':
                path = '/index.html'
            if any(path.startswith(p) if p.endswith('/') else path == p for p in PUBLIC):
                file = (ROOT / path.lstrip('/')).resolve()
                if file.is_relative_to(ROOT) and file.is_file():
                    return self.reply(200, file.read_bytes(), TYPES.get(file.suffix, 'application/octet-stream'))
            self.reply(404, {'error': 'not found'})

        def app_only(self, method):
            """The same rule as the pins: this computer's own name, and a header another site's page cannot send without
            asking first. Anything but reading also needs the page's own origin."""
            if not self.local_name() or self.headers.get('X-TS2068') != '1':
                return False
            return method == 'GET' or self.headers.get('Origin') == f'http://{self.headers.get("Host")}'

        def query(self):
            return {name: values[0] for name, values in parse_qs(urlsplit(self.path).query).items()}

        def setup_request(self, method):
            # The same rule as the files: this computer's own name and the app's header; changing it also needs the page's origin.
            if not self.app_only('GET' if method in ('GET', 'FULL') else method):
                return self.reply(403, {'error': 'only the app may use the setup'})
            if setup is None:
                return self.reply(404, {'error': 'no setup here'})
            try:
                if method == 'FULL':
                    return self.reply(200, FULL_MACHINE.read_bytes())
                if method == 'GET':
                    return self.reply(200, {'text': setup.read(), 'kept': setup.kept()})
                if method == 'DELETE':
                    setup.delete()
                    return self.reply(200, {})
                length = int(self.headers.get('Content-Length', ''))
                if not 0 < length <= MOST_SETUP_BYTES:
                    return self.reply(413, {'error': 'a setup may be at most 4 KB'})
                data = self.rfile.read(length)
                if len(data) != length or self.headers.get('Content-Type') != 'application/json':
                    return self.reply(400, {'error': 'bad request'})
                if not isinstance(json.loads(data), dict):
                    return self.reply(400, {'error': 'a setup is an object'})
                setup.write(data)
                return self.reply(200, {})
            except (ValueError, UnicodeDecodeError, RecursionError):     # RecursionError: JSON nested too deep
                return self.reply(400, {'error': 'bad request'})
            except OSError as error:
                return self.reply(507 if error.errno in (errno.ENOSPC, errno.EDQUOT) else 500, {'error': f'{errno.errorcode.get(error.errno, "error")}'})

        def admin_request(self):
            # The card's system settings (the network), for the lab's System tab. POST only, with the app's header, the page's own
            # origin and this computer's name; the verbs and their fields are fixed and checked here and again by the helper.
            # A password passes through once: it is not kept or written anywhere here.
            if not self.app_only('POST') or self.headers.get('Content-Type') != 'application/json':
                return self.reply(403, {'error': 'only the app may use the system settings'})
            verb = posixpath.normpath(unquote(urlsplit(self.path).path))[len('/pi/admin/'):]
            if helper is None:
                return self.reply(404, {'error': 'no helper here'})
            if verb != 'programs' and verb not in ADMIN_FIELDS:
                return self.reply(404, {'error': 'not found'})
            try:
                length = int(self.headers.get('Content-Length', ''))
                if not 0 <= length <= MOST_ADMIN_BYTES:
                    return self.reply(413, {'error': 'too long'})
                data = json.loads(self.rfile.read(length) or b'{}')
            except (ValueError, RecursionError):
                return self.reply(400, {'error': 'bad request'})
            if not isinstance(data, dict):
                return self.reply(400, {'error': 'bad request'})
            if verb == 'programs':
                if set(data) != {'on'} or not isinstance(data['on'], bool) or programs is None:
                    return self.reply(400, {'error': 'bad request'})
                programs.set_tick(data['on'])
                return self.reply(200, {'ok': True, 'programs': programs.tick, 'programs_on': programs.on})
            kinds = ADMIN_FIELDS[verb]
            if not set(data) <= set(kinds) or not all(isinstance(v, kinds[k]) and (not isinstance(v, str) or len(v) <= 64) for k, v in data.items()):
                return self.reply(400, {'error': 'bad request'})
            if verb == 'healthy' and os.environ.get('TS2068_APP'):
                # The page cannot name the folder: this process says which one it really runs from (the launcher's choice, or the
                # factory copy when it could not use the choice). The helper counts a report only from the copy on trial.
                data = {'app': os.environ['TS2068_APP']}
            answer = helper.ask(verb, data)
            if answer is None:
                return self.reply(503, {'error': 'no-helper'})
            if answer.get('ok') is True and isinstance(answer.get('on'), bool) and programs is not None:
                programs.set_network(answer['on'])
            if answer.get('ok') is True and verb in ('status', 'net', 'join', 'forget') and programs is not None:
                answer['programs'], answer['programs_on'] = programs.tick, programs.on
            return self.reply(200, answer)

        def web_request(self):
            # A file is answered as bytes; everything else as 200 with why, so the browser logs no error.
            if not self.app_only('GET'):
                return self.reply(403, {'error': 'only the app may use the network'})
            web = programs.web if programs is not None else None
            if web is None:
                return self.reply(200, {'error': 'off'})
            try:
                return self.reply(200, web.get(self.query().get('url', '')), 'application/octet-stream')
            except pi_net.WebError as error:
                return self.reply(200, {'error': error.why})

        def link_request(self, method):
            if not self.app_only(method):
                return self.reply(403, {'error': 'only the app may use the network'})
            link = programs.link if programs is not None else None
            if link is None:
                # Switched off a moment ago (the tick): a page that has not heard yet gets nothing, not an error the browser logs.
                if programs is not None:
                    if method == 'POST':
                        try:
                            self.rfile.read(min(int(self.headers.get('Content-Length', '0')), pi_net.LINK_HEADER + pi_net.LINK_BLOCK))
                        except ValueError:
                            pass
                    return self.reply(200, b'' if method == 'GET' else {}, 'application/octet-stream' if method == 'GET' else 'application/json')
                return self.reply(404, {'error': 'the network is off'})
            wanted = self.query()
            name, number = wanted.get('page', ''), wanted.get('number', '')
            if not re.fullmatch(r'[0-9]{1,10}', name) or not re.fullmatch(r'[0-9]{1,2}', number):
                return self.reply(400, {'error': 'bad request'})
            if method == 'GET':
                blocks = link.poll(name, int(number))
                return self.reply(200, b''.join(len(b).to_bytes(2, 'little') + b for b in blocks), 'application/octet-stream')
            try:
                length = int(self.headers.get('Content-Length', ''))
            except ValueError:
                return self.reply(400, {'error': 'bad length'})
            if not 0 <= length <= pi_net.LINK_HEADER + pi_net.LINK_BLOCK:
                return self.reply(413, {'error': 'too long'})
            data = self.rfile.read(length)
            if wanted.get('leave'):
                link.leave(name)
                return self.reply(200, {})
            if not link.post(name, int(number), data):
                return self.reply(400, {'error': 'not a block'})
            return self.reply(200, {})

        def files_request(self, method):
            host = self.headers.get('Host')
            # The same rule as the pins: this computer's own name, and a header another site's page cannot send without
            # asking first. Changing a file also needs the page's own origin.
            if not self.local_name() or self.headers.get('X-TS2068') != '1':
                return self.reply(403, {'error': 'only the app may use the files'})
            if method != 'GET' and self.headers.get('Origin') != f'http://{host}':
                return self.reply(403, {'error': 'only the app may use the files'})
            if files is None:
                return self.reply(404, {'error': 'no files folder'})
            raw = urlsplit(self.path).path
            if raw != '/pi/files' and not raw.startswith('/pi/file/'):
                return self.reply(404, {'error': 'not found'})
            try:
                if raw == '/pi/files':
                    if method != 'GET':
                        return self.reply(405, {'error': 'not allowed'})
                    return self.reply(200, files.listing())
                name = unquote(raw[len('/pi/file/'):])
                if not FILE_NAME.fullmatch(name):           # no slash, no dot-dot, no %2e, no newline: nothing but 8.3 capitals gets past this
                    return self.reply(400, {'error': 'not an 8.3 name in capitals'})
                if method == 'GET':
                    data = files.read(name)
                    return self.reply(404, {'error': 'not found'}) if data is None else self.reply(200, data, 'application/octet-stream')
                if method == 'DELETE':
                    return self.reply(200, {'deleted': True}) if files.delete(name) else self.reply(404, {'error': 'not found'})
                if self.headers.get('Content-Type') != 'application/octet-stream':
                    return self.reply(400, {'error': 'send the bytes as application/octet-stream'})
                length = int(self.headers.get('Content-Length', ''))
                if not 0 <= length <= MOST_FILE_BYTES:
                    return self.reply(413, {'error': 'a file may be at most 16 MB'})
                data = self.rfile.read(length)
                if len(data) != length:                 # the connection broke: the old file stays
                    return self.reply(400, {'error': 'the file was not all sent'})
                files.write(name, data)
                return self.reply(200, {'size': length})
            except ValueError:
                return self.reply(400, {'error': 'bad request'})
            except PermissionError as error:
                return self.reply(403, {'error': str(error)})
            except OSError as error:
                return self.reply(507 if error.errno in (errno.ENOSPC, errno.EDQUOT) else 500, {'error': f'{errno.errorcode.get(error.errno, "error")}'})

        def do_PUT(self):
            self.files_request('PUT')

        def do_DELETE(self):
            if urlsplit(self.path).path == '/pi/setup':
                return self.setup_request('DELETE')
            self.files_request('DELETE')

        def do_POST(self):
            if urlsplit(self.path).path.startswith('/pi/admin/'):
                return self.admin_request()
            if urlsplit(self.path).path == '/pi/link':
                return self.link_request('POST')
            if urlsplit(self.path).path == '/pi/setup':
                return self.setup_request('POST')
            host = self.headers.get('Host')
            # Another site's page cannot send these without asking first, and it gets no permission.
            if (not self.local_name() or self.headers.get('Origin') != f'http://{host}'
                    or self.headers.get('X-TS2068') != '1' or self.headers.get('Content-Type') != 'application/json'):
                return self.reply(403, {'error': 'only the app may use the pins'})
            if urlsplit(self.path).path != '/pi/sync':
                return self.reply(404, {'error': 'not found'})
            try:
                length = int(self.headers.get('Content-Length', ''))
                if not 0 < length <= MOST_BYTES:
                    raise ValueError('bad length')
                data = json.loads(self.rfile.read(length))
                client, changes, state = data['client'], data['changes'], data['state']
                if not isinstance(client, str) or not isinstance(changes, list):
                    raise ValueError('bad request')
                answer = bridge.sync(client, changes, state)
            except (ValueError, KeyError, TypeError, RecursionError) as error:
                return self.reply(400, {'error': str(error)[:100]})
            except Exception as error:          # the pin library refused, e.g. a pin another program holds
                bridge.release()
                return self.reply(500, {'error': f'pins: {error}'})
            if answer is None:
                return self.reply(409, {'error': 'another window is using the pins'})
            self.reply(200, answer)

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--gpio', action='store_true', help='drive real pins')
    parser.add_argument('--port', type=int, default=8068)
    parser.add_argument('--machine', type=Path, help='a machine file the app opens when it starts')
    parser.add_argument('--open', action='store_true', help='open the app in the browser')
    parser.add_argument('--net', action='store_true', help="let the 2068 use the network (UDP port 20680 for other machines)")
    parser.add_argument('--files', type=Path, help="the folder for the 2068's c: files (on the Pi: the small FAT partition)")
    parser.add_argument('--helper', type=Path, help="the Pi: the root helper's socket; the lab's System tab (the network) works through it")
    parser.add_argument('--programs', type=Path, help="with --helper: the small file that keeps whether 2068 programs may use the network (on by default)")
    parser.add_argument('--setup-mount', type=Path, help="with --setup: the folder that must be a mount point (the data partition) for the setup to count as kept")
    parser.add_argument('--setup', type=Path, help="the Pi: the file the setup chosen in the lab is kept in (the starting setup is pi/full.ts2068.json until one is chosen)")
    args = parser.parse_args()
    if args.gpio:
        try:
            from gpiozero import DigitalOutputDevice, InputDevice
        except ImportError:
            parser.error('--gpio needs the gpiozero package, which this computer does not have')
        pins = GpioPins(DigitalOutputDevice, InputDevice)
    else:
        pins = PretendPins()
    bridge = Bridge(pins)
    files = None
    if args.files is not None:
        if args.files.is_dir() and os.access(args.files, os.R_OK | os.W_OK | os.X_OK):
            files = Files(args.files)
        else:
            print(f'files: {args.files} is not a folder this program can write to; the 2068 has no c: card (the page keeps files itself)', flush=True)
    helper = Helper(args.helper) if args.helper else None
    programs = None
    if args.net or helper is not None:
        store = Setup(args.programs, args.setup_mount) if args.programs else None
        programs = Programs(load_net(), always=args.net, store=store)
    server = ThreadingHTTPServer(('127.0.0.1', args.port), handler_for(bridge, args.machine, files, programs, Setup(args.setup, args.setup_mount) if args.setup else None, helper))
    threading.Thread(target=bridge.watch, daemon=True).start()
    if helper is not None and not args.net:
        threading.Thread(target=programs.watch, args=(helper,), daemon=True).start()
    url = f'http://127.0.0.1:{server.server_address[1]}/'
    print(f'TS2068 Hardware Lab: {url}   pins: {"REAL" if pins.real else "pretend"}   files: {files.folder if files else "kept by the page"}   network: {"ON" if programs is not None and programs.on else "off"}   (Ctrl+C stops it)', flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        bridge.release()


if __name__ == '__main__':
    main()
