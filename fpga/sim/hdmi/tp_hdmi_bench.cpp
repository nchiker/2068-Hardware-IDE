// Verilator bench for tp_core with HDMI = 1 (F6 part 3, ours, MIT): the test pattern's three TMDS words every clock after the reset is released (the decode and the checks are fpga/hdmi-ref.mjs's, in Node).
// Usage: tp_hdmi_bench FRAMES HT VT DEN prefix. Writes <prefix>.bin (three uint16 a clock: blue, green, red), <prefix>.totals ("clocks tone_n n_smp n_acr n_ur n_ov") and <prefix>.den ("c n": the tone's
// strobe count read at the last clock that is a whole number of DEN periods, and that clock's number, counted from the release).
#include "Vtp_core.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <string>
int main(int argc, char **argv) {
  if (argc < 6) { fprintf(stderr, "usage: FRAMES HT VT DEN prefix\n"); return 2; }
  int frames = atoi(argv[1]), HT = atoi(argv[2]), VT = atoi(argv[3]); long DEN = atol(argv[4]); std::string pre = argv[5];
  Vtp_core *t = new Vtp_core; t->cvals[0] = 0;
  FILE *fb = fopen((pre + ".bin").c_str(), "wb");
  auto tick = [&]() { t->clk = 0; t->eval(); t->clk = 1; t->eval(); };
  t->rst = 1; for (int i = 0; i < 8; i++) tick();
  t->rst = 0;
  long total = (long)frames * HT * VT, cden = 0; uint32_t nden = 0;
  for (long c = 1; c <= total; c++) {
    tick();
    uint16_t w[3] = {(uint16_t)t->tmds_b, (uint16_t)t->tmds_g, (uint16_t)t->tmds_r};
    fwrite(w, 2, 3, fb);
    if (c % DEN == 0) { cden = c; nden = t->tone_n; }
  }
  FILE *ft = fopen((pre + ".totals").c_str(), "w"); fprintf(ft, "%ld %u %u %u %u %u\n", total, (unsigned)t->tone_n, (unsigned)t->n_smp, (unsigned)t->n_acr, (unsigned)t->n_ur, (unsigned)t->n_ov); fclose(ft);
  FILE *fd = fopen((pre + ".den").c_str(), "w"); fprintf(fd, "%ld %u\n", cden, nden); fclose(fd);
  fclose(fb); delete t; return 0;
}
