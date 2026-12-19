// Ours (F5 part 5), MIT. Bench of ts_audio (tests/fpga-board.mjs audio): the I2S pins are decoded as the MAX98357A would (Philips format: the MSB is on the second rising BCLK after the LRCLK edge), the edge
// spacing is measured, and the inputs are driven by a script. usage: audio_bench SCRIPT
//   RUN v                      the run input
//   SET spk mic tape ay        the static inputs (ay: the 10-bit mix)
//   SQ which half amp n [d]    (d: print the samples of the last d frames) toggle one source between 0 and amp every half clocks for n clocks (which: spk, mic, tape or ay; amp is 1 for the bits); the others keep their SET values
//   W n                        n clocks with the current inputs
//   DUMP n                     run n frames (n x 640 clocks) and print the decoded samples, "S left right" in hex, one line a frame
//   PCLR                       pulse peak_clr
//   Q                          print: lr min max (clocks between LRCLK edges), bh min max (BCLK high run), bl min max (BCLK low run), frames, lr_diff (frames whose two samples differ), pad (non-zero padding bits),
//                              pa, peak, ticks (frame_tick pulses)
#include "Vts_audio.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
#include <sstream>
#include <fstream>
#include <algorithm>

static Vts_audio* m; static long nclk = 0;
static int s_spk = 0, s_mic = 0, s_tape = 0, s_ay = 0;
static long lastLr = -1, lrMin = 1 << 30, lrMax = 0, bhMin = 1 << 30, bhMax = 0, blMin = 1 << 30, blMax = 0; static int prevLr = -1, prevB = -1;
static int nrise = 0, slot = 0; static uint32_t shreg = 0; static int bitsGot = 0; static long frames = 0, lrDiff = 0, padBad = 0, ticks = 0; static int leftS = 0; static bool haveLeft = false;
static long lastRise = -1, lastFall = -1;
static std::vector<std::string> dumpLines; static bool dumping = false;

static void monitor() {
  int lr = m->lrck, b = m->bclk;
  if (prevB >= 0) {
    if (b && !prevB) { if (lastFall >= 0) { long d = nclk - lastFall; blMin = std::min(blMin, d); blMax = std::max(blMax, d); } lastRise = nclk; }
    else if (!b && prevB) { if (lastRise >= 0) { long d = nclk - lastRise; bhMin = std::min(bhMin, d); bhMax = std::max(bhMax, d); } lastFall = nclk; }
  }
  if (prevLr >= 0 && lr != prevLr) {
    if (lastLr >= 0) { long d = nclk - lastLr; lrMin = std::min(lrMin, d); lrMax = std::max(lrMax, d); }
    lastLr = nclk; nrise = 0; bitsGot = 0; shreg = 0; slot = lr;      // slot 0 = left (LRCLK low)
  }
  if (prevB == 0 && b == 1 && lastLr >= 0) {                        // a rising BCLK edge: sample the data
    nrise++;
    if (nrise >= 2 && nrise <= 17) { shreg = (shreg << 1) | m->din; bitsGot++; }
    else if (nrise > 17 && m->din) padBad++;
    if (nrise == 17) {
      int s = (int16_t)(uint16_t)shreg;
      if (slot == 0) { leftS = s; haveLeft = true; }
      else if (haveLeft) { frames++; if (s != leftS) lrDiff++; if (dumping) { char buf[40]; snprintf(buf, sizeof buf, "S %04x %04x", (uint16_t)leftS, (uint16_t)s); dumpLines.push_back(buf); } haveLeft = false; }
    }
  }
  prevLr = lr; prevB = b;
}
static void clock_once() {
  m->spk = s_spk; m->mic = s_mic; m->tape_on = s_tape; m->ay_mix = s_ay; m->clk = 0; m->eval(); m->clk = 1; m->eval(); nclk++;
  if (m->frame_tick) ticks++;
  monitor();
}
static void run(long n) { for (long i = 0; i < n; i++) clock_once(); }

int main(int argc, char** argv) {
  if (argc < 2) { printf("usage: audio_bench SCRIPT\n"); return 2; }
  m = new Vts_audio; m->run = 0; m->peak_clr = 0; m->spk = m->mic = m->tape_on = 0; m->ay_mix = 0; m->clk = 0; m->eval();
  std::ifstream f(argv[1]); std::string line;
  while (std::getline(f, line)) {
    std::istringstream is(line); std::string cmd; if (!(is >> cmd)) continue;
    if (cmd == "RUN") { int v; is >> v; m->run = v; }
    else if (cmd == "SET") is >> s_spk >> s_mic >> s_tape >> s_ay;
    else if (cmd == "W") { long n; is >> n; run(n); }
    else if (cmd == "SQ") {
      std::string w; long half, n, df = 0; int amp; is >> w >> half >> amp >> n; is >> df; if (df) { dumpLines.clear(); } int o_spk = s_spk, o_mic = s_mic, o_tape = s_tape, o_ay = s_ay; bool hi = false;
      for (long i = 0; i < n; i++) {
        if (i % half == 0) hi = !hi;
        if (w == "spk") s_spk = hi ? 1 : o_spk; else if (w == "mic") s_mic = hi ? 1 : o_mic; else if (w == "tape") s_tape = hi ? 1 : o_tape; else s_ay = hi ? amp : o_ay;
        dumping = df && i >= n - df * 640; clock_once();
      }
      dumping = false; for (auto& l : dumpLines) puts(l.c_str());
      s_spk = o_spk; s_mic = o_mic; s_tape = o_tape; s_ay = o_ay;
    }
    else if (cmd == "DUMP") { long n; is >> n; dumpLines.clear(); dumping = true; run(n * 640); dumping = false; for (auto& l : dumpLines) puts(l.c_str()); }
    else if (cmd == "PCLR") { m->peak_clr = 1; clock_once(); m->peak_clr = 0; }
    else if (cmd == "Q") printf("Q lr %ld %ld bh %ld %ld bl %ld %ld frames %ld lr_diff %ld pad %ld pa %d peak %u ticks %ld\n", lrMin, lrMax, bhMin, bhMax, blMin, blMax, frames, lrDiff, padBad, (int)m->pa_en, (unsigned)m->peak, ticks);
  }
  delete m; return 0;
}
