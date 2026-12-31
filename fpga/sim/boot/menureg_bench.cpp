// Ours, MIT. The bench of the unit fpga-rom-menureg: register $0A of the pair ($42 then $BD) opens the boot menu, as S1 held does; nothing else does.
#include "Vmenureg.h"
#include <cstdio>
static Vmenureg* m; static int failed = 0;
static void tick() { m->clk = 0; m->eval(); m->clk = 1; m->eval(); }
static void out(int port, int v) { m->io_addr = port; m->io_wdata = v; m->io_wr = 1; tick(); m->io_wr = 0; tick(); }
static void sel(int r) { out(0x27, r); }
static void data(int v) { out(0x2F, v); }
static void reset() { m->rst = 1; tick(); m->rst = 0; tick(); }
static void want(const char* what, int open) {
  bool ok = m->boot_open == open && m->menu_asked == open;
  if (!ok) failed++;
  printf("%s %s: menu %s\n", ok ? "PASS" : "FAIL", what, m->boot_open ? "open" : "shut");
}
int main() {
  m = new Vmenureg; m->gw_on = 1; reset();
  sel(0x0A); m->io_addr = 0x2F; m->eval(); if (m->gw_q != 1) { failed++; printf("FAIL: $0A reads %02x\n", m->gw_q); } else printf("PASS $0A reads 01\n");
  data(0xBD); want("the second value alone", 0);
  data(0xBD); data(0x42); want("wrong order", 0);
  data(0x42); sel(0x0A); data(0xBD); want("a select between", 0);
  data(0x42); data(0x00); data(0xBD); want("another value between", 0);
  data(0x42); reset(); sel(0x0A); data(0xBD); want("a reset between", 0);
  sel(0x02); data(0x42); data(0xBD); want("the values in another register", 0);
  sel(0x0A); data(0x42); out(0xFE, 0); data(0xBD); want("the two values, a port outside the pair between", 1);
  delete m;
  m = new Vmenureg; m->gw_on = 0; reset(); sel(0x0A); data(0x42); data(0xBD); want("no pair (no command banks)", 0);
  delete m; return failed ? 1 : 0;
}
