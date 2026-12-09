"""The network behind tools/pi-bridge.py, used only when it is started with --net (docs/NETWORK.md).

Web: one https file, from a public address only. Link: the machines' blocks (app/link-host.js) over UDP on the home
network; the page holds the mailbox and the protocol, this only passes blocks on, and only to and from the home network.
Python 3 alone. NOT tried on a Pi 400.

What reaches outside (names resolved, connections made, the UDP port and who is listened to) is given to Web and Link, so
a test can give pretend ones; there is no setting that weakens them.
"""
import collections
import http.client
import ipaddress
import re
import socket
import ssl
import struct
import threading
import time
from urllib.parse import urljoin, urlsplit

MOST_WEB_BYTES = 1 << 20
SILENCE_SECONDS, TOTAL_SECONDS = 15, 60
MOST_REDIRECTS = 5
HOME_NAME = re.compile(r'(^|\.)(localhost|local|lan|home\.arpa|localdomain|internal|home|intranet|corp|private|fritz\.box)$')
NOT_PUBLIC_4 = [ipaddress.ip_network(n) for n in (
    '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24',
    '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3')]
GLOBAL_6 = ipaddress.ip_network('2000::/3')
# Inside the global range but carrying an IPv4 address of their own, or not for use: refused.
NOT_PUBLIC_6 = [ipaddress.ip_network(n) for n in ('2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20')]

LINK_PORT = 20680
LINK_HEADER, LINK_BLOCK = 22, 1024
LINK_TYPES = range(1, 10)
HOME_NETS = [ipaddress.ip_network(n) for n in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16')]
PACKETS_A_SECOND = 500                  # from one address
PACKETS_A_SECOND_ALL = 2000             # from all of them together
NOT_HOME_INTERFACES = ('tun', 'wg', 'docker', 'br-', 'veth', 'virbr')    # tunnels and virtual networks, by name
MOST_SOURCES, MOST_LEARNED, MOST_QUEUED, MOST_CLIENTS = 64, 256, 128, 8
CLIENT_SECONDS = 20                     # a page that has not asked for this long is gone
POLL_SECONDS = 5
LISTEN_SECONDS = 0.25                 # how often the listening thread looks whether it was closed


class WebError(Exception):
    """.why: 'refused', 'notFound', 'tooBig' or 'failed'."""

    def __init__(self, why):
        super().__init__(why)
        self.why = why


def is_public(text):
    try:
        address = ipaddress.ip_address(text)
    except ValueError:
        return False
    if address.version == 4:
        return not any(address in net for net in NOT_PUBLIC_4)
    return address in GLOBAL_6 and not any(address in net for net in NOT_PUBLIC_6)


def checked_url(url):
    """(host, what to ask for) of an https address a program may reach; WebError('refused') for any other."""
    if not re.fullmatch(r'[!-~]{1,2000}', url) or '\\' in url:
        raise WebError('refused')
    try:
        parts = urlsplit(url)
    except ValueError:
        raise WebError('refused') from None
    if parts.scheme != 'https' or any(c in parts.netloc for c in '@%[]:'):      # no port written, not even 443
        raise WebError('refused')
    host = parts.hostname or ''
    if '.' not in host or host.endswith('.') or HOME_NAME.search(host):
        raise WebError('refused')
    if re.fullmatch(r'[0-9.]+', host) and not is_public(host):      # a number written as the address (also checked when resolved)
        raise WebError('refused')
    return host, (parts.path or '/') + (f'?{parts.query}' if parts.query else '')


def resolve_all(host):
    return [info[4][0] for info in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)]


class Web:
    def __init__(self, resolve=resolve_all, connect=socket.create_connection, context=None,
                 silence=SILENCE_SECONDS, total=TOTAL_SECONDS):
        self.resolve, self.connect = resolve, connect
        self.context = context or ssl.create_default_context()      # checks the certificate and the name
        self.silence, self.total = silence, total

    def get(self, url):
        end = time.monotonic() + self.total
        for _ in range(MOST_REDIRECTS + 1):
            answer = self.ask(url, end)
            if isinstance(answer, bytes):
                return answer
            url = urljoin(url, answer)                              # checked again, like the first
        raise WebError('failed')

    def open(self, host, end):
        """A checked TLS connection: every address of the name must be public, and the one connected to is one of
        those, not looked up again."""
        try:
            addresses = self.resolve(host)
        except (OSError, UnicodeError):
            raise WebError('failed') from None
        if not addresses:
            raise WebError('failed')
        if not all(is_public(a) for a in addresses):
            raise WebError('refused')
        for address in addresses[:4]:
            left = end - time.monotonic()
            if left <= 0:
                break
            try:
                raw = self.connect((address, 443), min(left, self.silence))
            except OSError:
                continue
            try:
                return self.context.wrap_socket(raw, server_hostname=host)
            except (OSError, ValueError):
                raw.close()
                break
        raise WebError('failed')

    def ask(self, url, end):
        """The file (bytes), or where it has moved to (str)."""
        host, target = checked_url(url)
        link = self.open(host, end)

        def cut():
            try:
                link.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

        watch = threading.Timer(max(end - time.monotonic(), 0.01), cut)     # the limit in all, however slowly it comes
        watch.daemon = True
        watch.start()
        connection = http.client.HTTPSConnection(host, 443, context=self.context)
        connection.sock, connection.auto_open = link, 0
        try:
            link.settimeout(self.silence)
            connection.request('GET', target, headers={'User-Agent': 'ts2068-lab', 'Accept': '*/*', 'Accept-Encoding': 'identity'})
            response = connection.getresponse()
            if response.status in (301, 302, 303, 307, 308):
                where = response.getheader('Location')
                if not where:
                    raise WebError('failed')
                return where
            if response.status in (404, 410):
                raise WebError('notFound')
            if response.status != 200 or (response.getheader('Content-Encoding') or 'identity').lower() != 'identity':
                raise WebError('failed')
            data = bytearray()
            while True:
                piece = response.read1(65536)
                if not piece:
                    break
                data += piece
                if len(data) > MOST_WEB_BYTES:
                    raise WebError('tooBig')
            if time.monotonic() >= end or response.length:      # cut off, or shorter than it said
                raise WebError('failed')
            return bytes(data)
        except (OSError, http.client.HTTPException, ValueError):
            raise WebError('failed') from None
        finally:
            watch.cancel()
            connection.close()
            link.close()


def home_subnets(table='/proc/net/route'):
    """The private and link-local networks this computer is directly on (Linux), tunnels and virtual ones left out."""
    found = []
    try:
        with open(table) as lines:
            for line in list(lines)[1:]:
                fields = line.split()
                if fields[0].startswith(NOT_HOME_INTERFACES):
                    continue
                destination, gateway, mask = (socket.inet_ntoa(struct.pack('<I', int(fields[i], 16))) for i in (1, 2, 7))
                if gateway != '0.0.0.0' or mask == '0.0.0.0':
                    continue
                net = ipaddress.ip_network(f'{destination}/{mask}', strict=False)
                if any(net.subnet_of(home) for home in HOME_NETS):
                    found.append(net)
    except (OSError, ValueError, IndexError):
        pass
    return found


class Home:
    """Who is listened to and where a block for everyone goes: this computer's own subnets, and its own port."""

    def __init__(self, subnets=home_subnets, port=LINK_PORT):
        self.subnets, self.port = subnets, port
        self.known, self.looked = [], 0.0

    def nets(self):
        if time.monotonic() - self.looked > 5:                  # Wi-Fi may come up after the bridge
            self.known, self.looked = self.subnets(), time.monotonic()
        return self.known

    def accepts(self, address):
        return address[1] == self.port and any(ipaddress.ip_address(address[0]) in net for net in self.nets())

    def everyone(self):
        return [(str(net.broadcast_address), self.port) for net in self.nets()]


def read_block(data):
    """(type, to, from, sender id, target id) of a well formed link block, or None."""
    if len(data) < LINK_HEADER or len(data) > LINK_HEADER + LINK_BLOCK or data[:3] != b'TN\x01':
        return None
    kind, to, sender_number = data[3], data[5], data[6]
    sender, target = struct.unpack_from('<II', data, 8)
    length = struct.unpack_from('<H', data, 20)[0]
    if kind not in LINK_TYPES or length != len(data) - LINK_HEADER or to > 64 or sender_number > 64 or sender == 0:
        return None
    return kind, to, sender_number, sender, target


class Page:
    def __init__(self):
        self.number, self.id, self.heard = 0, None, time.monotonic()
        self.waiting = collections.deque()


class Link:
    def __init__(self, bind=('0.0.0.0', LINK_PORT), home=None, clock=time.monotonic):
        self.home = home or Home()
        self.clock = clock
        self.socket = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.socket.bind(bind)
        self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        self.lock = threading.Condition()
        self.pages = {}                     # name the page chose -> Page
        self.learned = {}                   # a machine's id -> the address it was heard from
        self.rates = {}                     # address -> (blocks it may still send, when counted)
        self.rate = (PACKETS_A_SECOND_ALL, clock())     # the same for all addresses together
        self.dropped = 0
        self.socket.settimeout(LISTEN_SECONDS)
        self.closed = False
        self.thread = threading.Thread(target=self.listen, daemon=True)
        self.thread.start()

    def close(self):
        """Stop listening and free the port (the network switched off): the thread ends within LISTEN_SECONDS."""
        self.closed = True
        self.thread.join(LISTEN_SECONDS * 4)
        self.socket.close()

    def page(self, name, number):
        """The page called `name` (made if new), or None when there are too many. Call with the lock held."""
        now = self.clock()
        for old in [n for n, p in self.pages.items() if now - p.heard > CLIENT_SECONDS]:
            del self.pages[old]
        if name not in self.pages and len(self.pages) >= MOST_CLIENTS:
            return None
        page = self.pages.setdefault(name, Page())
        page.number, page.heard = number, now
        return page

    def leave(self, name):
        with self.lock:
            self.pages.pop(name, None)

    def deliver(self, block, data, skip=None):
        """To the pages it is for. Call with the lock held."""
        _, to, _, _, target = block
        for page in self.pages.values():
            if page is skip:
                continue
            for_it = page.id == target if target else (to == 0 or page.number == to)
            if for_it and len(page.waiting) < MOST_QUEUED:
                page.waiting.append(data)
        self.lock.notify_all()

    def post(self, name, number, data):
        """A block from a page: to the other pages here, and out. False: not a block, or too many pages."""
        block = read_block(data) if data else None
        if data and block is None:
            return False
        with self.lock:
            page = self.page(name, number)
            if page is None:
                return False
            if not data:
                return True
            page.id = block[3]
            target = block[4]
            self.deliver(block, data, skip=page)
            if target and any(p.id == target for p in self.pages.values()):
                return True
            to = [self.learned[target]] if target in self.learned else self.home.everyone()
        for address in to:
            try:
                self.socket.sendto(data, address)
            except OSError:
                pass                        # no network just now: the sender tries again
        return True

    def poll(self, name, number, wait=POLL_SECONDS):
        """The blocks waiting for a page, held up to `wait` seconds for the first."""
        with self.lock:
            page = self.page(name, number)
            if page is None:
                return []
            self.lock.wait_for(lambda: page.waiting, wait)
            page.heard = self.clock()
            blocks = list(page.waiting)
            page.waiting.clear()
            return blocks

    def too_fast(self, address):
        """Whether a block from this address is one too many. A count that has filled up again may be forgotten to
        make room; while there is none, a new address is not listened to."""
        now = self.clock()

        def filled(count, most):
            return min(most, count[0] + (now - count[1]) * most)

        if address not in self.rates and len(self.rates) >= MOST_SOURCES:
            for idle in [a for a, c in self.rates.items() if filled(c, PACKETS_A_SECOND) >= PACKETS_A_SECOND]:
                del self.rates[idle]
            if len(self.rates) >= MOST_SOURCES:
                return True
        left = filled(self.rates.get(address, (PACKETS_A_SECOND, now)), PACKETS_A_SECOND)
        all_left = filled(self.rate, PACKETS_A_SECOND_ALL)
        ok = left >= 1 and all_left >= 1
        self.rates[address] = (left - 1 if ok else left, now)
        self.rate = (all_left - 1 if ok else all_left, now)
        return not ok

    def heard(self, data, address):
        """A block off the network."""
        block = read_block(data)
        if not self.home.accepts(address) or self.too_fast(address[0]) or block is None:
            self.dropped += 1
            return
        _, to, _, sender, target = block
        with self.lock:
            if any(p.id == sender for p in self.pages.values()):
                return                      # our own, come back from the broadcast
            ours = (any(p.id == target for p in self.pages.values()) if target
                    else to == 0 or any(p.number == to for p in self.pages.values()))
            if not ours:
                return
            if sender not in self.learned and len(self.learned) >= MOST_LEARNED:
                self.learned.clear()
            self.learned[sender] = address
            self.deliver(block, data)

    def listen(self):
        while not self.closed:
            try:
                data, address = self.socket.recvfrom(2048)
            except socket.timeout:
                continue
            except OSError:
                if self.socket.fileno() < 0:
                    return
                continue
            self.heard(data, address)
