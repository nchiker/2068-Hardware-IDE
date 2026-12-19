// Verilator bench for tp_meas (F-37 clock tests, ours, MIT): four model clocks (the crystal and three under test) in picoseconds, the serial line decoded as a UART would be,
// and every report written to stdout as text. Usage: clk_bench PS27 PS_IN PS_MACH PS_PIX CYCLES LOCK_DIP_AT DIV   (periods in ps; CYCLES crystal clocks to run; the crystal-clock count
// at which lock A is dropped for 20 clocks, 0 for never; DIV = crystal clocks a bit).
#include "Vtp_meas.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <string>
#include <vector>

int main(int argc, char **argv) {
  if (argc < 8) { printf("usage\n"); return 2; }
  long p27 = atol(argv[1]), pin = atol(argv[2]), pmach = atol(argv[3]), ppix = atol(argv[4]), cycles = atol(argv[5]), dip = atol(argv[6]); int DIV = atoi(argv[7]);
  Verilated::commandArgs(0, (const char **)nullptr);
  Vtp_meas *t = new Vtp_meas;
  t->clk27 = 0; t->clk_in = 0; t->clk_mach = 0; t->clk_pix = 0; t->lock_a = 1; t->lock_b = 1; t->frames = 0x0001A2; t->eval();
  long next[4] = {p27 / 2, pin / 2, pmach / 2, ppix / 2}, per[4] = {p27, pin, pmach, ppix}; int lvl[4] = {0, 0, 0, 0};
  long n27 = 0;                                   // rising edges of the crystal clock so far
  // UART decoder, sampled at the crystal's rising edges
  int state = 0; long since = 0; int bit = 0; int byte = 0; std::string text; int prev_tx = 1; long first = -1; std::vector<long> ends;
  while (n27 < cycles) {
    long tm = next[0]; for (int i = 1; i < 4; i++) if (next[i] < tm) tm = next[i];
    bool rise27 = false;
    for (int i = 0; i < 4; i++) if (next[i] == tm) { lvl[i] ^= 1; next[i] += per[i] / 2 + ((lvl[i] == 0) ? per[i] % 2 : 0); if (i == 0 && lvl[0]) rise27 = true; }
    t->clk27 = lvl[0]; t->clk_in = lvl[1]; t->clk_mach = lvl[2]; t->clk_pix = lvl[3];
    t->eval();
    if (rise27) {
      n27++;
      if (dip && n27 == dip) t->lock_a = 0;
      if (dip && n27 == dip + 20) t->lock_a = 1;
      int tx = t->tx;
      if (state == 0) { if (prev_tx == 1 && tx == 0) { state = 1; since = 0; bit = 0; byte = 0; } }
      else since++;
      prev_tx = tx;
      if (state == 1) {
        // the start bit began at since = 0; bit k (0..7) is sampled at DIV * (k + 1) + DIV / 2, the stop bit at DIV * 9 + DIV / 2
        long when = (long)DIV * (bit + 1) + DIV / 2;
        if (since == when) {
          if (bit < 8) { byte |= (tx & 1) << bit; bit++; }
          else { if (text.empty()) first = n27; text += (char)byte; if (!tx) text += '?'; state = 0; prev_tx = 1; if (byte == 10 && text.size() > 1 && text[text.size() - 2] == '\n') ends.push_back(n27); }
        }
      }
    }
  }
  printf("%s", text.c_str());
  printf("@@END %ld first byte at %ld, reports end at", n27, first); for (long e : ends) printf(" %ld", e); printf("\n");
  delete t;
  return 0;
}
