"""The bridge's own rules (tools/pi_net.py), one at a time: which addresses are public, which links are followed, who
the UDP side listens to. Opens no connection: the one socket is bound to this computer. Used by tests/bridge-net.mjs."""
import ipaddress
import os
import struct
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'tools'))
import pi_net  # noqa: E402

checks = failed = 0


def check(what, ok, detail=''):
    global checks, failed
    checks += 1
    failed += 0 if ok else 1
    print(f'{"PASS" if ok else "FAIL"}  {what}  {detail}'.rstrip())


for address in ('1.1.1.1', '93.184.215.14', '8.8.8.8', '2606:4700::1111'):
    check(f'{address} is public', pi_net.is_public(address))
for address in ('127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.1.1', '100.64.0.1', '0.0.0.0',
                '224.0.0.251', '255.255.255.255', '192.0.2.1', '198.18.0.1', '::1', '::', 'fe80::1', 'fc00::1', 'fd12::1', 'ff02::1',
                '::ffff:192.168.0.1', '::ffff:8.8.8.8', '64:ff9b::c0a8:1', '2002:c0a8:1::1', '2001::1', '2001:db8::1', 'fe80::1%eth0', 'x'):
    check(f'{address} is not', not pi_net.is_public(address))

for url in ('https://a.example/x?y=1', 'https://A.Example/'):
    check(f'{url} may be asked for', pi_net.checked_url(url)[0] == 'a.example')
for url in ('http://a.example/', 'ftp://a.example/', 'https://a.example:8443/', 'https://a.example:443/', 'https://a.example:/', 'https://u@a.example/', 'https://a.example./',
            'https://[::1]/', 'https://localhost/', 'https://x.localhost/', 'https://printer.local/', 'https://nas.lan/',
            'https://router.fritz.box/', 'https://fritz.box/', 'https://a.home.arpa/', 'https://nodot/', 'https:///x', 'https://a%2eb.example/',
            'https://a.example/\\x', 'https://a.example/a b', 'https://a.example/\n', 'https://a.example:x/'):
    try:
        pi_net.checked_url(url)
        check(f'{url!r} is refused', False)
    except pi_net.WebError as error:
        check(f'{url!r} is refused', error.why == 'refused')

# The routing table: only directly connected private and link-local networks count.
with tempfile.NamedTemporaryFile('w', delete=False) as table:
    def row(destination, gateway, mask, name='wlan0'):
        words = [f'{struct.unpack("<I", ipaddress.ip_address(a).packed)[0]:08X}' for a in (destination, gateway, mask)]
        table.write(f'{name}\t{words[0]}\t{words[1]}\t0001\t0\t0\t0\t{words[2]}\t0\t0\t0\n')
    table.write('Iface Destination Gateway Flags RefCnt Use Metric Mask MTU Window IRTT\n')
    row('0.0.0.0', '192.168.1.1', '0.0.0.0')
    row('192.168.1.0', '0.0.0.0', '255.255.255.0')
    row('169.254.0.0', '0.0.0.0', '255.255.0.0')
    row('203.0.112.0', '0.0.0.0', '255.255.255.0')
    row('10.8.0.0', '10.0.0.1', '255.255.255.0')
    for name in ('tun0', 'wg0', 'docker0', 'br-1a2b', 'veth9', 'virbr0'):
        row('10.9.0.0', '0.0.0.0', '255.255.255.0', name)
nets = pi_net.home_subnets(table.name)
os.unlink(table.name)
check('home networks from the routing table', [str(n) for n in nets] == ['192.168.1.0/24', '169.254.0.0/16'], str(nets))
home = pi_net.Home(subnets=lambda: nets)
check('a machine on the same network and port is listened to', home.accepts(('192.168.1.7', 20680)))
check('... not from another port', not home.accepts(('192.168.1.7', 1234)))
check('... not from another network, private or public', not home.accepts(('192.168.2.7', 20680)) and not home.accepts(('8.8.8.8', 20680)))
check('a block for everyone goes to each network\'s broadcast address', home.everyone() == [('192.168.1.255', 20680), ('169.254.255.255', 20680)], str(home.everyone()))


def block(kind=1, to=0, sender_number=1, sender=7, target=0, data=b'x', mark=b'TN\x01', length=None):
    return mark + bytes((kind, 1, to, sender_number, 0)) + struct.pack('<IIHHH', sender, target, 1, 0, len(data) if length is None else length) + data


check('a well formed block is read', pi_net.read_block(block()) == (1, 0, 1, 7, 0))
for what, bad in (('mark', block(mark=b'XX\x01')), ('version', block(mark=b'TN\x02')), ('type', block(kind=10)), ('length', block(length=2)),
                  ('too long', block(data=bytes(1025))), ('short', b'TN\x01'), ('number', block(to=65)), ('no id', block(sender=0))):
    check(f'a block with a bad {what} is not', pi_net.read_block(bad) is None)


class Anyone:
    def accepts(self, address):
        return address[0] == '10.0.0.2'

    def everyone(self):
        return []


now = [0.0]
link = pi_net.Link(bind=('127.0.0.1', 0), home=Anyone(), clock=lambda: now[0])
link.post('p', 2, block(sender=100, kind=5))
other = ('10.0.0.2', 20680)
link.heard(block(to=2), other)
link.heard(block(to=3), other)
link.heard(block(to=0, sender=8), other)
link.heard(block(to=2, target=999), other)
link.heard(block(to=2), ('10.9.9.9', 20680))
link.heard(block(sender=100), other)
got = link.poll('p', 2, 0)
check('a page gets blocks for its number and for all, and no others', len(got) == 2, str(len(got)))
check('... and the senders are learned', set(link.learned) == {7, 8}, str(link.learned))
for _ in range(2000):
    link.heard(block(to=2), other)
check('one address may not send faster than the limit', len(link.poll('p', 2, 0)) <= pi_net.MOST_QUEUED and link.dropped > 1000, str(link.dropped))
before = link.dropped
now[0] += 1
link.heard(block(to=2), other)
check('... and may again a second later', link.dropped == before and len(link.poll('p', 2, 0)) == 1)
now[0] += 10
heard = sum(not link.too_fast(f'10.1.0.{i}') for i in range(pi_net.MOST_SOURCES) for _ in range(pi_net.PACKETS_A_SECOND))
check('all addresses together have a limit too', heard == pi_net.PACKETS_A_SECOND_ALL, str(heard))
link.rates = {f'10.2.0.{i}': (0.0, now[0]) for i in range(pi_net.MOST_SOURCES)}
link.rate = (pi_net.PACKETS_A_SECOND_ALL, now[0])
check('with every count in use a new address is refused, and none is forgotten', link.too_fast('10.3.0.1') and len(link.rates) == pi_net.MOST_SOURCES
      and link.too_fast('10.2.0.5'))
now[0] += 2
check('... until some have been quiet for a while', not link.too_fast('10.3.0.1') and len(link.rates) == 1, str(len(link.rates)))
for i in range(20):
    link.post(f'more{i}', 0, b'')
check('only so many pages', len(link.pages) == pi_net.MOST_CLIENTS)
now[0] += 100
link.post('fresh', 0, b'')
check('... and a page that stops asking is forgotten', list(link.pages) == ['fresh'])

print(f'\n{checks} checks, {failed} failed')
sys.exit(1 if failed else 0)
