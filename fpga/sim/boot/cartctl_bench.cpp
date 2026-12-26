// Ours (cartridges, F-223), MIT. The bench of the unit fpga-rom-cartctl: ts_romctl alone, its boot ports, the menu event and frame 87 driven by hand; the cartridge's two flag words as the machine sees them.
#include "Vcartctl.h"
#include <cstdio>
#include <string>
static Vcartctl* m; static int failed = 0;
static void tick() { m->clk = 0; m->eval(); m->clk = 1; m->eval(); }
static void out(int port, int v) { m->io_addr = port; m->io_wdata = v; m->io_wr = 1; tick(); m->io_wr = 0; tick(); }
static int c7() { m->io_addr = 0xC7; m->eval(); return m->xio_sel ? m->xio_q : -1; }
static void menu() { m->menu_ev = 1; tick(); m->menu_ev = 0; tick(); }
static void frame87() { m->sel_ev = 1; m->sel_t = 1; tick(); m->sel_ev = 0; tick(); }
static void want(const char* what, int on, int wr, int bit2) {       // bit2: $C7 read bit 2 in boot mode, -1: the port does not answer (a program runs)
  m->eval(); int q = c7(), got = q < 0 ? -1 : (q >> 2) & 1;
  if (m->cart_on != on || m->cart_wr != wr || got != bit2) { failed++; printf("FAIL: %s: on %04x writable %04x C7 bit 2 %d, wanted %04x %04x %d\n", what, m->cart_on, m->cart_wr, got, on, wr, bit2); }
  else printf("%s: on %04x writable %04x\n", what, on, wr);
}
static void load() { out(0xC5, 0x44); out(0xC5, 0x55); out(0xC5, 0x4E); }      // pages 4, 5 (writable) and 14
int main() {
  m = new Vcartctl; m->spi_miso = 1; tick(); tick();
  load(); want("the boot program sets three pages: not shown while it runs", 0, 0, 1);
  out(0xC5, 0xA5); want("after the hand-over", 0x4030, 0x0020, -1);
  out(0xC5, 0x46); out(0xC5, 0x56); out(0xC5, 0x60); want("$C5 while a program runs does nothing", 0x4030, 0x0020, -1);
  menu(); want("a visit to the menu: hidden, still in", 0, 0, 1);
  out(0xC5, 0xA5); want("and back after its hand-over", 0x4030, 0x0020, -1);
  frame87(); want("frame 87 takes it out", 0, 0, -1);
  menu(); want("and the menu finds none", 0, 0, 0);
  load(); out(0xC5, 0x60); want("$60 takes it out", 0, 0, 0);
  out(0xC5, 0xA5); want("and after the hand-over there is none", 0, 0, -1);
  { // the name of the loaded tape or cartridge: $C5 $61 takes the name register, $CB reads it, $C5 $62 turns it; kept through a visit to the menu
    menu(); const char* nm = "TEST    "; for (int i = 0; i < 8; i++) out(0xCB, nm[i]); out(0xC5, 0x61); for (int i = 0; i < 8; i++) out(0xCB, 'X'); out(0xC5, 0xA5); menu();
    char got[17] = {0}; for (int i = 0; i < 16; i++) { m->io_addr = 0xCB; m->eval(); got[i] = m->xio_sel ? (char)m->xio_q : '?'; out(0xC5, 0x62); }
    bool ok = std::string(got) == "TEST    TEST    "; printf("%s the name is kept through a hand-over and a menu visit: \"%s\"\n", ok ? "PASS" : "FAIL", got); if (!ok) failed++; }
  delete m; return failed ? 1 : 0;
}
