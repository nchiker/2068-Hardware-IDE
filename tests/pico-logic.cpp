// Ours, MIT. The bridge's own logic (fpga/pico/pico_bridge/bridge_logic.h) on the PC; built and run by tests/pico-bridge.mjs.
// Prints "PASS name" or "FAIL name" a check, and "BYTES hex..." for frames the node side gives to the frame checker.
#include <cstdio>
#include <cstdlib>
#include "bridge_logic.h"
using namespace bridge;

static void check(const char *name, bool ok) { printf("%s %s\n", ok ? "PASS" : "FAIL", name); }
static uint8_t f[MOUSE_FRAME_LEN];
static void out(const uint8_t *p, int n) { printf("BYTES"); for (int i = 0; i < n; i++) printf(" %02x", p[i]); printf("\n"); }
static bool is(uint8_t b, uint8_t x, uint8_t y) { return f[0] == 0x57 && f[1] == 0xAB && f[2] == 0x03 && f[3] == b && f[4] == x && f[5] == y; }
static void move(Mouse &m, int n, int buttons, int dx, int dy) { const uint8_t r[4] = {(uint8_t)buttons, (uint8_t)(int8_t)dx, (uint8_t)(int8_t)dy, 1}; m.report(n, r, 4); }

int main() {
  {  // keyboards
    Keyboards k;
    uint8_t mod, keys[KEYS];
    const uint8_t a[8] = {0x02, 0, 4, 5, 0, 0, 0, 0}, b[8] = {0x01, 0, 5, 6, 0, 0, 0, 0}, roll[8] = {0, 0, 1, 1, 1, 1, 1, 1};
    const uint8_t many[8] = {0, 0, 10, 11, 12, 13, 14, 15};
    k.plug(0); k.report(0, a, 8);
    k.merged(mod, keys);
    check("one keyboard: its own report", mod == 2 && keys[0] == 4 && keys[1] == 5 && keys[2] == 0);
    k.plug(3); k.merged(mod, keys);
    check("a second, silent keyboard interface takes nothing away", mod == 2 && keys[0] == 4 && keys[1] == 5);
    k.report(3, b, 8); k.merged(mod, keys);
    check("two keyboards: modifiers together, each usage once", mod == 3 && keys[0] == 4 && keys[1] == 5 && keys[2] == 6 && keys[3] == 0);
    k.report(3, roll, 8); k.merged(mod, keys);
    check("a rollover error keeps that keyboard's state", mod == 3 && keys[2] == 6);
    k.report(3, b, 7); k.merged(mod, keys);
    check("a short report is not taken", keys[2] == 6);
    k.report(3, many, 8); k.merged(mod, keys);
    check("more than six keys: the first six", keys[0] == 4 && keys[1] == 5 && keys[2] == 10 && keys[5] == 13);
    k.unplug(0); k.merged(mod, keys);
    check("an unplugged keyboard's keys go", mod == 0 && keys[0] == 10 && k.any());
    k.unplug(3); k.merged(mod, keys);
    check("the last one: nothing down", keys[0] == 0 && !k.any());
    k.report(0, a, 8); k.merged(mod, keys);
    check("a report for a free place is not taken", keys[0] == 0);
  }
  {  // mouse
    Mouse m;
    m.encode(f, 1000);
    check("at start: FF FF FF", is(0xFF, 0xFF, 0xFF)); out(f, 6);
    check("nothing new: nothing sent", !m.due(f, 1001) && !m.due(f, 1199));
    check("the repeat after 200 ms", m.due(f, 1200) && is(0xFF, 0xFF, 0xFF));
    move(m, 1, 1, 100, 100);
    check("a report with no mouse plugged is not taken", !m.due(f, 1201));
    m.plug(1);
    check("plugged in: FF FE FE at once", m.due(f, 1202) && is(0xFF, 0xFE, 0xFE)); out(f, 6);
    move(m, 1, 0, 2 * MOUSE_DIVISOR, 0);
    check("x grows to the right and wraps", m.due(f, 1300) && is(0xFF, 0x00, 0xFE));
    move(m, 1, 0, 0, -3 * MOUSE_DIVISOR);
    check("the mouse up: y grows", m.due(f, 1310) && is(0xFF, 0x00, 0x01)); out(f, 6);
    move(m, 1, 0, 0, 2 * MOUSE_DIVISOR);
    check("movement waits 8 ms; y = FF is given as FE", !m.due(f, 1317) && m.due(f, 1318) && is(0xFF, 0x00, 0xFE) && m.y == 0xFF);
    for (int i = 0; i < MOUSE_DIVISOR - 1; i++) move(m, 1, 0, 1, 0);
    check("less than a whole count: nothing yet", !m.due(f, 1330));
    move(m, 1, 0, 1, 0);
    check("the remainder is carried", m.due(f, 1340) && is(0xFF, 0x01, 0xFE));
    for (int i = 0; i < MOUSE_DIVISOR; i++) move(m, 1, 0, -1, 0);
    check("and to the left the same", m.due(f, 1350) && is(0xFF, 0x00, 0xFE));
    move(m, 1, 1, 0, 0);
    check("the left button is bit 1, sent at once", m.due(f, 1351) && is(0xFD, 0x00, 0xFE)); out(f, 6);
    move(m, 1, 3, 40, 0);
    check("a button goes at once, movement waits its 8 ms", m.due(f, 1352) && is(0xFC, 0x00, 0xFE));
    check("then the movement", m.due(f, 1360) && is(0xFC, 10, 0xFE));
    move(m, 1, 0, 0, 0);
    check("released", m.due(f, 1361) && is(0xFF, 10, 0xFE));
    check("the repeat carries the last bytes", !m.due(f, 1560) && m.due(f, 1561) && is(0xFF, 10, 0xFE));
    // FF FF FF is never given with a mouse there: y is never FF.
    move(m, 1, 0, -11 * MOUSE_DIVISOR, 0);
    check("x = FF is given as it is, y = FF as FE", m.due(f, 1600) && is(0xFF, 0xFF, 0xFE)); out(f, 6);
    move(m, 1, 0, 0, -MOUSE_DIVISOR);
    check("the true position is kept: one more count up wraps to 0", m.due(f, 1610) && is(0xFF, 0xFF, 0x00));
    // The cap, and the bound a program relies on: in any 2068 frame's time the change is under 128.
    uint32_t now = 2000; int worst = 0, sent = 0; uint8_t xs[400];
    for (int ms = 0; ms < 400; ms++) {
      move(m, 1, 0, 127, 0);
      if (m.due(f, now + ms)) sent++;
      xs[ms] = m.x;
    }
    for (int ms = 17; ms < 400; ms++) { int d = (uint8_t)(xs[ms] - xs[ms - 17]); if (d > worst) worst = d; }
    printf("     most in 17 ms: %d, frames in 400 ms: %d\n", worst, sent);
    check("flat out: a step is 33 at most and no 17 ms sees more than 99", MOUSE_STEP == 33 && worst == 99 && sent == 50);
    // Two mice: one position, the buttons together; "no mouse" only when the last goes.
    Mouse two;
    two.plug(2); two.due(f, 5000);
    move(two, 2, 1, 0, 0); two.plug(5);
    move(two, 5, 2, 4 * MOUSE_DIVISOR, 0);
    check("two mice: both buttons, one position", two.due(f, 5100) && is(0xFC, 0x02, 0xFE));
    two.unplug(2);
    check("one gone: still a mouse, its button let go", two.due(f, 5101) && is(0xFE, 0x02, 0xFE));
    two.unplug(5);
    check("the last gone: FF FF FF", two.due(f, 5102) && is(0xFF, 0xFF, 0xFF)); out(f, 6);
    two.plug(0);
    check("back again: from FE FE", two.due(f, 5103) && is(0xFF, 0xFE, 0xFE));
    move(two, 0, 0, 4, 0); move(two, 0, 0, 4, 0);
    const uint8_t shortReport[2] = {1, 1}; two.report(0, shortReport, 2);
    check("a short report is not taken", two.due(f, 5200) && is(0xFF, 0x00, 0xFE));
  }
  return 0;
}
