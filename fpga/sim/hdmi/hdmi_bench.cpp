// Verilator bench for ts_hdmi (F6 part 1, ours, MIT). The machine raster (or a mode's) with its own counters as ts_doubler's, wire-level negative syncs, a colour pattern, a strobe every
// 640 clocks (the first at clock 639) with samples left = n, right = 0x8000 ^ n for sample n, whole frames. Writes every 10-bit word of the three channels (and the plain ts_tmds words) to
// <prefix>.bin (six uint16 a clock: ts_hdmi blue, green, red, plain blue, green, red; the words at index t are those of the inputs of clock t), every strobe to <prefix>.strobes ("frame line column l r"),
// and the totals to <prefix>.totals. Arguments: HA HF HS HB VA VF VS VB frames prefix [drop [period [mono]]]: drop = the number of a strobe that is not presented (the sample still counts), -1 for none;
// period = the clocks from one strobe to the next (640); mono 1 = right is the same as left.
#include "Vhdmi_top.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <string>
int main(int argc, char **argv) {
  if (argc < 11) { fprintf(stderr, "usage: HA HF HS HB VA VF VS VB frames prefix [drop]\n"); return 2; }
  int HA = atoi(argv[1]), HF = atoi(argv[2]), HS = atoi(argv[3]), HB = atoi(argv[4]), VA = atoi(argv[5]), VF = atoi(argv[6]), VS = atoi(argv[7]), VB = atoi(argv[8]);
  int frames = atoi(argv[9]); std::string pre = argv[10]; long drop = argc > 11 ? atol(argv[11]) : -1, period = argc > 12 ? atol(argv[12]) : 640; bool mono = argc > 13 && atoi(argv[13]);
  int HT = HA + HF + HS + HB, VT = VA + VF + VS + VB;
  Vhdmi_top *t = new Vhdmi_top;
  FILE *fb = fopen((pre + ".bin").c_str(), "wb"), *fs = fopen((pre + ".strobes").c_str(), "w");
  auto tick = [&]() { t->clk = 0; t->eval(); t->clk = 1; t->eval(); };
  t->rst = 1; t->hc = 0; t->vc = 0; t->de = 0; t->hs = 1; t->vs = 1; t->rgb = 0; t->smp_stb = 0; t->smp_l = 0; t->smp_r = 0;
  for (int i = 0; i < 4; i++) tick();
  t->rst = 0;
  long total = (long)frames * HT * VT, next = 639, n = 0;
  auto vsin = [&](int v) { return v >= VA + VF && v < VA + VF + VS; };
  for (long idx = 0; idx < total; idx++) {
    int hc = idx % HT; long line = idx / HT; int vc = line % VT; long f = line / VT;
    t->hc = hc; t->vc = vc; t->de = (vc < VA && hc < HA);
    t->hs = !(hc >= HA + HF && hc < HA + HF + HS);
    bool on = (hc >= HA + HF) ? vsin(vc) : vsin((vc + VT - 1) % VT); t->vs = !on;
    t->rgb = ((((hc * 7 + vc) & 255) << 16) | (((hc + vc * 5) & 255) << 8) | ((hc ^ vc) & 255));
    t->smp_stb = 0;
    if (idx == next) {
      if (n != drop) { t->smp_stb = 1; t->smp_l = n & 0xFFFF; t->smp_r = (mono ? n : 0x8000 ^ n) & 0xFFFF; fprintf(fs, "%ld %d %d %ld %ld\n", f, vc, hc, (long)t->smp_l, (long)t->smp_r); }
      n++; next += period;
    }
    tick();
    uint16_t w[6] = {(uint16_t)t->tmds_b, (uint16_t)t->tmds_g, (uint16_t)t->tmds_r, (uint16_t)t->p_b, (uint16_t)t->p_g, (uint16_t)t->p_r};
    fwrite(w, 2, 6, fb);
  }
  FILE *ft = fopen((pre + ".totals").c_str(), "w");
  fprintf(ft, "%u %u %u %u\n", (unsigned)t->n_smp, (unsigned)t->n_acr, (unsigned)t->n_ur, (unsigned)t->n_ov);
  fclose(ft); fclose(fb); fclose(fs); delete t; return 0;
}
