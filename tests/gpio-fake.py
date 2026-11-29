"""The real-pins code of tools/pi-bridge.py against stand-in pin objects (no GPIO). Run by tests/pi.mjs."""
import importlib.util
import sys
from pathlib import Path

spec = importlib.util.spec_from_file_location('bridge', Path(__file__).resolve().parent.parent / 'tools' / 'pi-bridge.py')
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)

open_pins, log = {}, []


class Output:
    def __init__(self, pin, initial_value):
        assert pin not in open_pins, 'pin opened twice'
        open_pins[pin] = self
        self.pin, self.value = pin, initial_value
        log.append(('out', pin))

    def close(self):
        del open_pins[self.pin]
        log.append(('close', self.pin))


class Input(Output):
    def __init__(self, pin, pull_up):
        assert pin not in open_pins, 'pin opened twice'
        open_pins[pin] = self
        self.pin, self.pull_up, self.wire = pin, pull_up, pull_up
        log.append(('in', pin))

    @property
    def value(self):                    # like gpiozero: "active", which with a pull-up means low
        return int(not self.wire) if self.pull_up else int(self.wire)


def check(name, ok):
    print(('PASS ' if ok else 'FAIL ') + name)


pins = bridge.GpioPins(Output, Input)
state = dict(bridge.RELEASED, out=1 << 16, level=1 << 16, up=1 << 24, down=1 << 25)
pins.apply(state)
check('only the pins asked for are taken', sorted(open_pins) == [16, 24, 25])
check('levels: output high, pull-up high, pull-down low', pins.levels() == (1 << 16) | (1 << 24))
open_pins[24].wire, open_pins[25].wire = False, True
check('levels follow the wires', pins.levels() == (1 << 16) | (1 << 25))
count = len(log)
pins.apply(dict(state, level=0))
check('a level change does not reopen the pin', len(log) == count and open_pins[16].value is False)
pins.apply(dict(bridge.RELEASED, up=1 << 16))
check('changing direction closes the pin first', sorted(open_pins) == [16] and open_pins[16].pull_up is True)
pins.apply(bridge.RELEASED)
check('release closes everything', not open_pins)

owner = bridge.Bridge(pins)
owner.sync('a', [], state)
check('a second window is refused while the first holds pins', owner.sync('b', [], state) is None)
owner.release_if_silent()
check('pins stay held while the page is heard', len(open_pins) == 3)
owner.heard -= bridge.SILENCE_SECONDS + 1
owner.release_if_silent()
check('silence releases every pin', not open_pins and owner.sync('b', [], bridge.RELEASED) is not None)
sys.exit(0)
