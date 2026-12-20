// Ours (F7 part 4), MIT. The bench of the unit fpga-board-load (load_top.v: ts_keys + ts_romctl, bank 2 as an array here). Script lines:
//   B PIN PERIOD HEX...   the bytes on pin 0 (70) or 1 (71), 8N1 at PERIOD clocks a bit, back to back, then 2 bit times idle
//   E PIN PERIOD HEX...   the same with a framing error at the last byte (stop bit low)
//   I N                   N idle clocks            MENU: one clock of the S1 menu event
//   Q                     one line: st, banks, name (hex), src, menu_asked, img_t, img_len, img_sum, img_err, hid, err, terr, hid1, err1, writes, bank2 sum of writes, reset pulses and the longest, w2 gap minimum
//   R ADDR LEN            LEN bytes of bank 2 from ADDR, as hex on one line
#include "Vload_top.h"
#include <cstdio>
#include <cstring>
#include <cstdlib>
#include <string>
#include <vector>
#include <sstream>
#include <fstream>
#include <algorithm>
static Vload_top* m; static long nclk = 0; static std::vector<unsigned char> b2(1 << 21, 0xEE);
static long nwr = 0, pulses = 0, pmax = 0, prun = 0, gapmin = 1000000, lastwr = -1000; static int pin0 = 1, pin1 = 1, menu = 0, pprev = 0;
static void tick() {
  m->clk = 0; m->rx_dev = pin0; m->rx_pico = pin1; m->menu_ev_in = menu; m->eval();
  m->clk = 1; m->eval(); nclk++;
  if (m->w2_wr) { b2[m->w2_addr & 0x1FFFFF] = m->w2_data; nwr++; if (nclk - lastwr < gapmin) gapmin = nclk - lastwr; lastwr = nclk; }
  int p = m->rst_pulse; if (p) { prun++; if (prun > pmax) pmax = prun; if (!pprev) pulses++; } else prun = 0; pprev = p;
}
static void idle(long n) { for (long i = 0; i < n; i++) tick(); }
static void sendbytes(int pin, double per, const std::vector<int>& v, bool ferr) {
  long P = (long)(per + 0.5);
  for (size_t k = 0; k < v.size(); k++) {
    int bits[10]; bits[0] = 0; for (int i = 0; i < 8; i++) bits[1 + i] = (v[k] >> i) & 1; bits[9] = (ferr && k + 1 == v.size()) ? 0 : 1;
    for (int i = 0; i < 10; i++) { if (pin == 0) pin0 = bits[i]; else pin1 = bits[i]; idle(P); }
  }
  pin0 = 1; pin1 = 1; idle(2 * P);
}
int main(int argc, char** argv) {
  if (argc < 2) { printf("usage: load_bench SCRIPT\n"); return 2; }
  m = new Vload_top; m->clk = 0; m->rx_dev = 1; m->rx_pico = 1; m->menu_ev_in = 0; m->eval(); idle(10);
  std::ifstream f(argv[1]); std::string line;
  while (std::getline(f, line)) {
    std::istringstream is(line); std::string cmd; if (!(is >> cmd)) continue;
    if (cmd == "B" || cmd == "E") { int pin; double per; is >> pin >> per; std::vector<int> v; std::string h; while (is >> h) v.push_back(strtol(h.c_str(), 0, 16)); sendbytes(pin, per, v, cmd == "E"); }
    else if (cmd == "I") { long n; is >> n; idle(n); }
    else if (cmd == "MENU") { menu = 1; tick(); menu = 0; }
    else if (cmd == "Q") {
      char nm[17]; for (int i = 0; i < 8; i++) { unsigned char c = (m->nm_o >> (8 * (7 - i))) & 255; nm[i] = (c >= 32 && c < 127) ? c : '?'; } nm[8] = 0;
      for (int i = 0; i < 8; i++) if (nm[i] == ' ') nm[i] = '_';
      printf("st=%d banks=%d name=%s src=%d menu=%d imgt=%d len=%u sum=%u ierr=%d hid=%u err=%d terr=%d p71=%u e71=%d writes=%ld pulses=%ld pmax=%ld wgap=%ld hs=%d es=%d open=%d\n", (int)m->st, (int)m->banks, nm, (int)m->src, (int)m->menu_asked, (int)m->img_t, (unsigned)m->img_len, (unsigned)m->img_sum,
        (int)m->img_err, (unsigned)m->hid_cnt, (int)m->err_cnt, (int)m->tape_err_cnt, (unsigned)m->hid1_cnt, (int)m->err1_cnt, nwr, pulses, pmax, gapmin, (int)m->home_sd, (int)m->ex_sd, (int)m->boot_open);
      pulses = 0; pmax = 0;
    }
    else if (cmd == "R") { long a, n; is >> a >> n; printf("R "); for (long i = 0; i < n; i++) printf("%02x", b2[(a + i) & 0x1FFFFF]); printf("\n"); }
  }
  printf("clocks=%ld\n", nclk); delete m; return 0;
}
