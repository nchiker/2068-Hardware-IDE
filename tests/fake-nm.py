#!/usr/bin/python3 -I
"""A pretend nmcli, iw, rfkill and systemctl for tests/pi-helper.mjs (the file is linked under each name). It keeps what it was
told in state.json beside itself, writes every call (the arguments only) to calls.log, reads its world from world.json, and
reads the helper's key file from the folder world.json names. It stands in for NetworkManager; nothing of the real one is tested."""
import json
import os
import re
import sys

here = os.path.dirname(os.path.abspath(__file__))
name = os.path.basename(sys.argv[0])
args = sys.argv[1:]
with open(os.path.join(here, 'calls.log'), 'a') as log:
    log.write(' '.join([name] + args) + '\n')
world = json.load(open(os.path.join(here, 'world.json')))
state_path = os.path.join(here, 'state.json')
state = json.load(open(state_path)) if os.path.exists(state_path) else {'networking': True, 'wifi': True, 'connection': None, 'loaded': False}


def save():
    json.dump(state, open(state_path, 'w'))


def terse(text):
    return text.replace('\\', '\\\\').replace(':', '\\:')


def key_file():
    path = os.path.join(world['nmrun'], 'ts2068-wifi.nmconnection')
    if not os.path.exists(path):
        return None
    values = {}
    for line in open(path, encoding='ascii').read().split('\n'):
        if '=' in line:
            k, v = line.split('=', 1)
            values[k] = v
    ssid = bytes(int(n) for n in values['ssid'].split(';') if n)
    psk = values.get('psk')
    if psk is not None:
        out, i = '', 0
        while i < len(psk):
            if psk[i] == '\\':
                out += {'s': ' ', '\\': '\\'}[psk[i + 1]]
                i += 2
            else:
                out += psk[i]
                i += 1
        psk = out
    return ssid, psk, values.get('key-mgmt')


if name in ('iw', 'rfkill'):
    sys.exit(0)
if name == 'systemctl':
    sys.exit(0)

if args[:1] == ['networking']:
    state['networking'] = args[1] == 'on'
    save()
elif args[:2] == ['radio', 'wifi']:
    state['wifi'] = args[2] == 'on'
    save()
elif args[:2] == ['connection', 'reload']:
    state['loaded'] = True
    save()
elif args[:2] == ['connection', 'delete']:
    state['connection'] = None
    save()
elif args[:3] == ['connection', 'up', 'ts2068-wifi']:
    state['connection'] = None                 # a try that fails leaves nothing connected
    save()
    found = key_file()
    if found is None or not state['networking'] or not state['wifi']:
        print('Error: unknown connection', file=sys.stderr)
        sys.exit(10)
    ssid, psk, mode = found
    network = next((n for n in world['networks'] if bytes.fromhex(n['ssid']) == ssid), None)
    if network is None:
        print('Error: Connection activation failed: No network with SSID found', file=sys.stderr)
        sys.exit(4)
    if network.get('psk') is not None and psk != network['psk']:
        print('Error: Connection activation failed: Secrets were required, but not provided.', file=sys.stderr)
        sys.exit(4)
    state['connection'] = {'ssid': ssid.hex(), 'kind': 'wifi'}
    save()
elif 'wifi' in args and 'list' in args:
    if not state['networking'] or not state['wifi']:
        sys.exit(1)
    for n in world['networks']:
        print(':'.join([terse(n['ssid']), str(n['signal']), terse(n['security'])]))
elif 'show' in args and args[-1] == 'wlan0':
    print('IP4.ADDRESS[1]:192.168.7.23/24')
elif args[-1:] == ['device'] and 'DEVICE,TYPE,STATE,CONNECTION' in args:
    if state['networking'] and state['connection']:
        print('wlan0:wifi:connected:ts2068-wifi')
    print('lo:loopback:unmanaged:')
elif 'CONNECTIVITY' in args and args[-1] == 'general':
    print(world.get('connectivity', 'full'))
else:
    print('Error: pretend nmcli does not know: ' + ' '.join(args), file=sys.stderr)
    sys.exit(2)
