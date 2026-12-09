"""tools/pi-bridge.py with the outside world made pretend, for tests: names and connections all lead to a test web site
on this computer, and the link's "home network" is one other bridge on this computer. Nothing leaves it.

    python3 tests/pretend-bridge.py '{"site": 4443, "ca": "cert.pem", "names": {"a.example": ["1.2.3.4"]},
                                      "udp": 20001, "peer": 20002, "silence": 2, "total": 5}'
Prints the page's address, then one line "CONNECT address" for each connection the web side makes.
"""
import importlib.util
import json
import socket
import types
import ssl
import sys
from http.server import ThreadingHTTPServer
from pathlib import Path

TOOLS = Path(__file__).resolve().parent.parent / 'tools'
sys.path.insert(0, str(TOOLS))
import pi_net  # noqa: E402

spec = importlib.util.spec_from_file_location('pi_bridge', TOOLS / 'pi-bridge.py')
pi_bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pi_bridge)


def main():
    wanted = json.loads(sys.argv[1])

    def resolve(host):
        if host not in wanted['names']:
            raise OSError('no such name')
        return wanted['names'][host]

    def connect(address, timeout):
        print(f'CONNECT {address[0]}', flush=True)
        return socket.create_connection(('127.0.0.1', wanted['site']), timeout)

    class OnePeer:
        def accepts(self, address):
            return address == ('127.0.0.1', wanted['peer'])

        def everyone(self):
            return [('127.0.0.1', wanted['peer'])]

    web = link = None
    if 'site' in wanted:
        web = pi_net.Web(resolve=resolve, connect=connect, context=ssl.create_default_context(cafile=wanted['ca']),
                         silence=wanted.get('silence', 15), total=wanted.get('total', 60))
    if 'udp' in wanted:
        link = pi_net.Link(bind=('127.0.0.1', wanted['udp']), home=OnePeer())
    programs = types.SimpleNamespace(web=web, link=link, on=web is not None)        # what pi_bridge.Programs holds
    handler = pi_bridge.handler_for(pi_bridge.Bridge(pi_bridge.PretendPins()), None, None, programs)
    server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    print(f'http://127.0.0.1:{server.server_address[1]}/', flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
