// Verilator bench for ts_tmds alone (F1b, ours, MIT): random data and control, decode, compare, running disparity.
#include "Vts_tmds.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
static int ones(uint32_t q) { int n = 0; for (int i = 0; i < 10; i++) n += (q >> i) & 1; return n; }
int main() {
  Vts_tmds *t = new Vts_tmds; srand(12345);
  int errors = 0, maxdis = 0, dis = 0; long data = 0, ctl = 0; bool seen[256] = {};
  uint32_t last_d = 0, last_c = 0; bool last_de = false;
  for (long n = 0; n < 400000; n++) {
    // inputs for this clock; the answer appears after the next edge
    uint32_t d = rand() & 255; int c = rand() & 3; bool de = (rand() % 8) != 0;
    if (n < 256) { d = n; de = true; }
    t->d = d; t->c0 = c & 1; t->c1 = c >> 1; t->de = de; t->clk = 0; t->eval(); t->clk = 1; t->eval();
    uint32_t q = t->q; int o = ones(q); dis += o - (10 - o); if (abs(dis) > maxdis) maxdis = abs(dis);
    if (de) {
      uint32_t x = (q & 0x200) ? (~q & 0xFF) : (q & 0xFF); bool m8 = q & 0x100; uint8_t r = x & 1;
      for (int i = 1; i < 8; i++) { int b = ((x >> i) ^ (x >> (i - 1))) & 1; if (!m8) b ^= 1; r |= b << i; }
      if (r != d) { if (errors++ < 10) printf("ERROR: %02X encoded as %03X decodes to %02X\n", d, q, r); }
      data++; if (n < 256) seen[d] = true;
    } else {
      uint32_t want = c == 0 ? 0x354 : c == 1 ? 0x0AB : c == 2 ? 0x154 : 0x2AB;
      if (q != want) { if (errors++ < 10) printf("ERROR: control %d sent as %03X\n", c, q); }
      ctl++; dis = 0;                                   // control tokens reset the encoder's count; the running sum is read from here
    }
  }
  int all = 0; for (int i = 0; i < 256; i++) all += seen[i];
  printf("data tokens %ld, control tokens %ld, all 256 values seen %d, max running disparity %d\n", data, ctl, all, maxdis);
  if (maxdis > 12) { printf("ERROR: disparity %d\n", maxdis); errors++; }
  printf("%s: %d errors\n", errors ? "FAIL" : "PASS", errors);
  delete t; return errors ? 1 : 0;
}
