// Verilator bench for tp_core (F1b, ours, MIT). Reads only the TMDS words, like a monitor would: decodes them, rebuilds
// the raster and the picture, and checks both. Usage: tp_bench HA HF HS HB VA VF VS VB HNEG VNEG TX0 PPMPREFIX
#include "Vtp_core.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <string>
#include <vector>

static int errors = 0;
#define CHECK(cond, ...) do { if (!(cond)) { errors++; if (errors < 40) { printf("ERROR: "); printf(__VA_ARGS__); printf("\n"); } } } while (0)

static bool control(uint32_t q, int &c) {          // c = {c1,c0}
  switch (q) { case 0x354: c = 0; return true; case 0x0AB: c = 1; return true; case 0x154: c = 2; return true; case 0x2AB: c = 3; return true; }
  return false;
}
static uint8_t decode(uint32_t q) {
  uint32_t x = (q & 0x200) ? (~q & 0xFF) : (q & 0xFF);
  bool m8 = q & 0x100; uint8_t d = x & 1;
  for (int i = 1; i < 8; i++) { int b = ((x >> i) ^ (x >> (i - 1))) & 1; if (!m8) b ^= 1; d |= b << i; }
  return d;
}
static int ones(uint32_t q) { int n = 0; for (int i = 0; i < 10; i++) n += (q >> i) & 1; return n; }

struct Seg { bool de; bool vslow; int len, sync, bp, ha, hf; };
struct Img { std::vector<uint32_t> px; };

int main(int argc, char **argv) {
  if (argc < 13) { printf("usage\n"); return 2; }
  int HA = atoi(argv[1]), HF = atoi(argv[2]), HS = atoi(argv[3]), HB = atoi(argv[4]);
  int VA = atoi(argv[5]), VF = atoi(argv[6]), VS = atoi(argv[7]), VB = atoi(argv[8]);
  int HNEG = atoi(argv[9]), VNEG = atoi(argv[10]), TX0 = atoi(argv[11]); std::string prefix = argv[12];
  int HT = HA + HF + HS + HB, VT = VA + VF + VS + VB;
  Verilated::commandArgs(0, (const char **)nullptr);
  Vtp_core *t = new Vtp_core;
  t->clk = 0; t->rst = 1; for (int i = 0; i < 8; i++) { t->clk = 0; t->eval(); t->clk = 1; t->eval(); }
  t->rst = 0;

  // run: collect segments (hs-fall to hs-fall) and, for active lines, pixels
  const int FRAMES = 4;
  long maxclk = (long)HT * VT * (FRAMES + 3);
  std::vector<Seg> segs; std::vector<std::vector<uint32_t>> lines;     // pixels of the active run of each segment
  bool hs_prev = true, have_ctl = false; bool hs_lvl = true, vs_lvl = true;
  Seg cur{false, false, 0, 0, 0, 0, 0}; std::vector<uint32_t> curpx; int state = 0;   // state: 0 sync low, 1 after sync before de, 2 in de, 3 after de
  int dis[3] = {0, 0, 0}, maxdis[3] = {0, 0, 0}; long badtok = 0;
  for (long n = 0; n < maxclk; n++) {
    t->clk = 0; t->eval(); t->clk = 1; t->eval();
    uint32_t w[3] = {t->tmds_b, t->tmds_g, t->tmds_r};
    int cb, cg, cr; bool ctlb = control(w[0], cb), ctlg = control(w[1], cg), ctlr = control(w[2], cr);
    bool isctl[3] = {ctlb, ctlg, ctlr};
    for (int c = 0; c < 3; c++) { int o = ones(w[c]); if (isctl[c]) dis[c] = 0; else dis[c] += o - (10 - o); if (abs(dis[c]) > maxdis[c]) maxdis[c] = abs(dis[c]); }
    bool de = !ctlb;
    if (ctlb != ctlg || ctlb != ctlr) badtok++;
    if (ctlb) { if (cg != 0 || cr != 0) badtok++; hs_lvl = cb & 1; vs_lvl = (cb >> 1) & 1; have_ctl = true; }
    if (!have_ctl) continue;
    bool hs_act = HNEG ? !hs_lvl : hs_lvl, vs_act = VNEG ? !vs_lvl : vs_lvl;
    bool hs_prev_act = HNEG ? !hs_prev : hs_prev;
    if (hs_act && !hs_prev_act) {                              // sync pulse starts: close the segment
      cur.vslow = vs_act; segs.push_back(cur); lines.push_back(curpx);
      cur = Seg{false, false, 0, 0, 0, 0, 0}; curpx.clear(); state = 0;
    }
    hs_prev = hs_lvl;
    cur.len++;
    if (de) {
      cur.de = true; state = 2; cur.ha++;
      curpx.push_back((decode(w[2]) << 16) | (decode(w[1]) << 8) | decode(w[0]));
    } else if (hs_act && state == 0) cur.sync++;
    else if (state == 0 || state == 1) { state = 1; cur.bp++; }
    else { state = 3; cur.hf++; }
  }
  CHECK(badtok == 0, "%ld clocks where the three channels did not agree on data/control or green/red control was not 0", badtok);
  for (int c = 0; c < 3; c++) CHECK(maxdis[c] <= 12, "channel %d running disparity reached %d", c, maxdis[c]);
  printf("disparity max %d %d %d\n", maxdis[0], maxdis[1], maxdis[2]);

  // find the first segment that starts a frame: first active after a non-active
  size_t s0 = 0; int starts = 0;       // the first start is the partial frame after reset: take the second
  for (size_t i = 1; i < segs.size(); i++) if (segs[i].de && !segs[i - 1].de && ++starts == 2) { s0 = i; break; }
  CHECK(s0 > 0, "no frame start found");
  if (getenv("TP_DEBUG")) for (size_t i = 0; i < segs.size() && i < (size_t)VT * 3; i++) printf("seg %zu de %d vs %d len %d sync %d bp %d ha %d hf %d\n", i, segs[i].de, segs[i].vslow, segs[i].len, segs[i].sync, segs[i].bp, segs[i].ha, segs[i].hf);
  int frames_ok = 0;
  std::vector<Img> imgs;
  for (size_t f = 0; s0 + (f + 1) * VT <= segs.size() && (int)f < FRAMES; f++) {
    Img im; im.px.assign((size_t)HA * VA, 0);
    for (int v = 0; v < VT; v++) {
      const Seg &sg = segs[s0 + f * VT + v];
      bool want_de = v < VA, want_vs = v >= VA + VF && v < VA + VF + VS;
      CHECK(sg.de == want_de, "frame %zu line %d: active %d, expected %d", f, v, sg.de, want_de);
      CHECK(sg.vslow == want_vs, "frame %zu line %d: vsync %d, expected %d", f, v, sg.vslow, want_vs);
      CHECK(sg.len == HT, "frame %zu line %d: %d clocks, expected %d", f, v, sg.len, HT);
      CHECK(sg.sync == HS, "frame %zu line %d: hsync %d, expected %d", f, v, sg.sync, HS);
      if (want_de) {
        CHECK(sg.ha == HA, "frame %zu line %d: %d active, expected %d", f, v, sg.ha, HA);
        CHECK(sg.bp == HB, "frame %zu line %d: back porch %d, expected %d", f, v, sg.bp, HB);
        CHECK(sg.hf == HF, "frame %zu line %d: front porch %d, expected %d", f, v, sg.hf, HF);
        const auto &L = lines[s0 + f * VT + v];
        for (int x = 0; x < HA && x < (int)L.size(); x++) im.px[(size_t)v * HA + x] = L[x];
      }
      if (errors > 20) break;
    }
    imgs.push_back(im); frames_ok++;
  }
  CHECK(frames_ok >= 3, "only %d whole frames seen", frames_ok);
  printf("frames checked %d, lines per frame %d, clocks per line %d, clocks per frame %d\n", frames_ok, VT, HT, HT * VT);

  if (frames_ok >= 3) {
    auto P = [&](int f, int x, int y) { return imgs[f].px[(size_t)y * HA + x]; };
    // edges
    for (int f = 0; f < 3; f++) CHECK(P(f, 0, 100) == 0xFFFFFF && P(f, HA - 1, 100) == 0xFFFFFF && P(f, 300, 0) == 0xFFFFFF && P(f, 300, VA - 1) == 0xFFFFFF,
                                      "frame %d: the one-pixel white frame is not at the edges", f);
    // bars at y = 230 (below the text box, above the grey ramp): x = bar*HA/8 + 5
    const uint32_t bars[8] = {0xFFFFFF, 0xFFFF00, 0x00FFFF, 0x00FF00, 0xFF00FF, 0xFF0000, 0x0000FF, 0x000000};
    for (int b = 0; b < 8; b++) CHECK(P(1, b * (HA / 8) + 5, 230) == bars[b], "bar %d colour %06X", b, P(1, b * (HA / 8) + 5, 230));
    // grey ramp rises left to right
    int last = -1; bool mono = true; for (int x = 1; x < HA - 1; x++) { int g = P(1, x, 290) & 0xFF; if (g < last) mono = false; last = g; }
    CHECK(mono && last == 0xFF && (P(1, 3, 290) & 0xFF) == 0, "grey ramp is not 0..255 rising");
    // one-pixel lines alternate, checker
    CHECK(P(1, 100, 350) != P(1, 101, 350) && P(1, 100, 350) == P(1, 102, 350), "one-pixel lines");
    CHECK(P(1, 100, 390) != P(1, 108, 390) && P(1, 100, 390) == P(1, 100, 391) && P(1, 100, 390) != P(1, 100, 398), "checker");
    // text box: black background with white ink, only inside the box; the frame counter differs frame to frame
    int bx0 = TX0, by0 = 40, bx1 = TX0 + 512, by1 = 40 + 160, white = 0;
    for (int y = by0; y < by1; y++) for (int x = bx0; x < bx1; x++) { uint32_t p = P(1, x, y); CHECK(p == 0 || p == 0xFFFFFF, "box pixel %06X at %d,%d", p, x, y); white += p == 0xFFFFFF; }
    CHECK(white > 800, "text box has only %d white pixels", white);
    int outside_diff = 0, inside_diff = 0;
    for (int y = 0; y < VA; y++) for (int x = 0; x < HA; x++) {
      bool in = x >= bx0 && x < bx1 && y >= by0 && y < by1;
      if (P(1, x, y) != P(2, x, y)) { if (in) inside_diff++; else outside_diff++; }
    }
    CHECK(outside_diff == 0, "%d pixels differ between frames outside the text box", outside_diff);
    CHECK(inside_diff > 0, "the frame counter did not change the picture");
    printf("white ink pixels %d, pixels that change from frame to frame %d (all inside the text box)\n", white, inside_diff);
    for (int f = 0; f < 3; f++) {
      std::string name = prefix + "-f" + std::to_string(f) + ".ppm"; FILE *fp = fopen(name.c_str(), "wb");
      if (fp) { fprintf(fp, "P6\n%d %d\n255\n", HA, VA); for (auto p : imgs[f].px) { fputc(p >> 16, fp); fputc((p >> 8) & 255, fp); fputc(p & 255, fp); } fclose(fp); }
    }
    // picture checksum of frame 1 (a regression check: the images were looked at once)
    uint64_t h = 1469598103934665603ULL; for (auto p : imgs[1].px) { h ^= p; h *= 1099511628211ULL; }
    printf("frame1 hash %016llx\n", (unsigned long long)h);
  }
  printf("%s: %d errors\n", errors ? "FAIL" : "PASS", errors);
  delete t;
  return errors ? 1 : 0;
}
