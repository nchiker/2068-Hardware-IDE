// Ours (F5 part 3), MIT. The video part of the machine bench (F5_BRIEF.md part 3, fpga/sim/board/machine_build.mjs 'video'): included into the generated copy of F4's machine_bench.cpp.
// ts_machine with F4's memory model's role played by block RAM (RAM_BRAM) and the picture through ts_doubler. Three clocks: clk (the machine), clk_sd (4 x clk, edges together with clk's), clk_pix (the same frequency
// as clk, its rising edge at PIX_PHASE / 32 of the machine period after clk's; --pix-phase N, N = 0..31: 12 is 3/8, 28 is 7/8). The bench reads only the TMDS words, as a monitor would (as tp_bench):
// control tokens give the syncs (blue: c0 = hsync level, c1 = vsync level), data tokens give the colours. A DVI frame starts at the first data clock after a vsync pulse.
// --drop F,N: from 200000 clk_pix clocks after the vsync fall that precedes picture F (picture F's lines come 34 lines after it), N rising edges of clk_pix are left out (the planted fault: the raster counters fall N clocks behind).
// --reset F: as --drop, but the machine's reset (rst, which the doubler gets as mrst) is held for 300 machine clocks (the machine restarts; a dev reset frame).
// Output: a .dvi file next to the other outputs (640 x 480 x 3 bytes a complete DVI frame, RGB) and lines "VIDEO key value" on stdout.
#include <vector>
#include <algorithm>
#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <string>

static int machEdge = 0, pixPhase = 0, dropFrame = -1, dropLen = 0, resetFrame = -1, resetLeft = 0; static bool resetDone = false;
static long gt = 0;                         // time of the last machine rising edge, in 1/32 of a machine period
static int prevclk = 0; static bool pixLevel = false, wantPrev = false;
static std::vector<uint8_t> ctlv;           // one byte per sampled clk_pix clock: bit 0 data (de), bit 1 hsync level, bit 2 vsync level
static std::vector<long> vsFalls;           // the clock index of each vsync fall (the start of the vsync pulse, line 490 of the raster)
static std::vector<std::vector<uint8_t>> pics;   // the pictures, 640 x 480 x 3 each: picture k is what the monitor shows between its vsync falls k-1 and k, positioned by the syncs
static int prevVs = 1, prevHs = 1, hsCount = 33; static long hsFallAt = -100000;   // 33: as if a vsync fall had come before picture 0
static long badTok = 0, droppedEdges = 0; static int dropLeft = 0;
static std::vector<std::vector<long>> wtimes(2048);
struct Rd { long t; int a; };
static std::vector<Rd> rds;
static std::vector<uint32_t> crcs; static int lastFd = 0;
static FILE *hdDump = nullptr; static int hdLate = 0;      // F6 part 2: --hdmi-dump FILE (every clk_pix clock's three words, uint16 each), --late N (the planted late sample)
static long mkN = 0; static int mkMin = 99999, mkMax = -1; static bool mkFirst = true;

static bool vcontrol(uint32_t q, int &c) {
  switch (q) { case 0x354: c = 0; return true; case 0x0AB: c = 1; return true; case 0x154: c = 2; return true; case 0x2AB: c = 3; return true; }
  return false;
}
static uint8_t vdecode(uint32_t q) {
  uint32_t x = (q & 0x200) ? (~q & 0xFF) : (q & 0xFF);
  bool m8 = q & 0x100; uint8_t d = x & 1;
  for (int i = 1; i < 8; i++) { int b = ((x >> i) ^ (x >> (i - 1))) & 1; if (!m8) b ^= 1; d |= b << i; }
  return d;
}

static void sample(long tfall) {
  uint32_t b = top->tmds_b, g = top->tmds_g, r = top->tmds_r; int cb = 0, cg = 0, cr = 0;
  if (hdDump) { uint16_t w[3] = {(uint16_t)b, (uint16_t)g, (uint16_t)r}; fwrite(w, 2, 3, hdDump); }
  bool ctlb = vcontrol(b, cb), ctlg = vcontrol(g, cg), ctlr = vcontrol(r, cr);
  if (ctlb != ctlg || ctlb != ctlr || (ctlb && (cg != 0 || cr != 0))) badTok++;
  bool de = !ctlb; int hs = prevHs, vs = prevVs;
  if (pics.empty()) pics.emplace_back(640 * 480 * 3, 0);
  if (ctlb) {
    hs = cb & 1; vs = (cb >> 1) & 1;
    bool vsfall = prevVs == 1 && vs == 0, hsfall = prevHs == 1 && hs == 0;
    if (vsfall) { vsFalls.push_back((long)ctlv.size()); hsCount = 0; pics.emplace_back(640 * 480 * 3, 0); }
    else if (hsfall) hsCount++;
    if (hsfall) hsFallAt = (long)ctlv.size();
    prevVs = vs; prevHs = hs;
  }
  if (de) {   // a monitor's place for this clock: 200 clocks after the last hsync fall (96 sync + 104 back porch), the line after the vsync fall by 33 hsync falls
    int x = (int)((long)ctlv.size() - hsFallAt - 200), y = hsCount - 33;
    if (x >= 0 && x < 640 && y >= 0 && y < 480) { uint8_t *p = &pics.back()[(y * 640 + x) * 3]; p[0] = vdecode(r); p[1] = vdecode(g); p[2] = vdecode(b); }
  }
  ctlv.push_back((de ? 1 : 0) | (hs << 1) | (vs << 2));
  if (top->lb_re) rds.push_back({tfall + 16, (int)top->lb_ra});
  if (top->mk_pulse) {
    if (mkFirst) mkFirst = false;
    else { mkN++; int h = top->pos_hc; if (getenv("VIDEO_DEBUG")) fprintf(stderr, "mark pulse at clock %zu hc %d machine clock %ld\n", ctlv.size(), h, gt / 32); if (h < mkMin) mkMin = h; if (h > mkMax) mkMax = h; }
  }
}

static void ev() {
  bool rising = top->clk && !prevclk; prevclk = top->clk;
  if (!rising) { top->eval(); return; }
  gt += 32;
  if (resetFrame >= 0 && !resetDone && !vsFalls.empty() && (long)vsFalls.size() == resetFrame && (long)ctlv.size() - vsFalls.back() >= 200000) { resetDone = true; resetLeft = 300; top->rst = 1; if (getenv("VIDEO_DEBUG")) fprintf(stderr, "reset at machine clock %ld\n", gt / 32); }
  else if (resetLeft > 0 && --resetLeft == 0) top->rst = 0;
  std::vector<int> ts; for (int t = 0; t < 32; t += 4) ts.push_back(t);
  ts.push_back(pixPhase); ts.push_back((pixPhase + 16) % 32);
  std::sort(ts.begin(), ts.end()); ts.erase(std::unique(ts.begin(), ts.end()), ts.end());
  for (int t : ts) {
    top->clk_sd = (t % 8) < 4;
    bool want = ((t - pixPhase + 32) % 32) < 16, fell = false;
    bool rise = want && !wantPrev; wantPrev = want;
    if (rise) {
      bool skip = dropLeft > 0 && !vsFalls.empty() && (long)vsFalls.size() == dropFrame && (long)ctlv.size() - vsFalls.back() >= 200000;
      if (skip) { dropLeft--; droppedEdges++; if (getenv("VIDEO_DEBUG")) fprintf(stderr, "drop at machine clock %ld, sample %zu\n", gt / 32, ctlv.size()); } else pixLevel = true;
    } else if (!want && pixLevel) { pixLevel = false; fell = true; }
    top->clk_pix = pixLevel; top->eval();
    if (t == 0 && top->lb_we) wtimes[top->lb_wa].push_back(gt + 32);
    if (fell) sample(gt + t);
  }
  if ((int)top->fdone != lastFd) { lastFd = top->fdone; crcs.push_back(top->fcrc); }       // ts_framecrc: one value a whole window frame
}

static int video_option(const std::string &a, int &i, int argc, char **argv) {     // 1 if the option was taken
  if (a == "--mach-edge" && i + 1 < argc) { machEdge = atoi(argv[++i]); return 1; }
  if (a == "--pix-phase" && i + 1 < argc) { pixPhase = atoi(argv[++i]) & 31; return 1; }
  if (a == "--hdmi-dump" && i + 1 < argc) { hdDump = fopen(argv[++i], "wb"); return hdDump ? 1 : 0; }
  if (a == "--late" && i + 1 < argc) { hdLate = atoi(argv[++i]); return 1; }
  if (a == "--reset" && i + 1 < argc) { resetFrame = atoi(argv[++i]); return 1; }
  if (a == "--drop" && i + 1 < argc) { if (sscanf(argv[++i], "%d,%d", &dropFrame, &dropLen) != 2) return 0; dropLeft = dropLen; return 1; }
  return 0;
}

static void video_start() {
  top->clk_sd = 0; top->clk = 0; top->clk_pix = 0; top->run_pix = 1; top->hd_late = hdLate;
  for (int i = 0; i < machEdge; i++) { top->clk_sd = 1; top->eval(); top->clk_sd = 0; top->eval(); }
}

static int video_finish(const std::string &outP) {
  const long FT = 896L * 524, VS0 = 490L * 896 + 696;     // a frame's clocks; the raster position of a vsync fall
  size_t nvs = vsFalls.size();
  for (size_t k = 0; k < nvs; k++) {
    long origin = vsFalls[k] - VS0, errs = 0, firstBad = -1; bool whole = origin >= 0 && origin + FT <= (long)ctlv.size();
    if (whole) {
      for (long n = 0; n < FT; n++) {
        int hc = (int)(n % 896), vc = (int)(n / 896);
        bool de = hc < 640 && vc < 480; uint8_t c = ctlv[origin + n];
        bool ok = (c & 1) == (de ? 1 : 0);
        if (ok && !de) {
          bool hsl = !(hc >= 696 && hc < 792);
          bool vsn = vc >= 490 && vc < 492, vsp = (vc == 0 ? 523 : vc - 1) >= 490 && (vc == 0 ? 523 : vc - 1) < 492;
          bool vsl = !(hc >= 696 ? vsn : vsp);
          ok = (((c >> 1) & 1) == (hsl ? 1 : 0)) && (((c >> 2) & 1) == (vsl ? 1 : 0));
        }
        if (!ok) { errs++; if (firstBad < 0) firstBad = n; }
      }
    }
    long len = (k + 1 < nvs) ? vsFalls[k + 1] - vsFalls[k] : -1;
    printf("VIDEO frame %zu origin %ld whole %d length %ld syncerrors %ld first %ld\n", k, origin, whole ? 1 : 0, len, whole ? errs : -1L, firstBad);
  }
  printf("VIDEO frames %zu\n", nvs);
  printf("VIDEO slip %d\n", (int)top->slip);
  printf("VIDEO hdmi smp %u acr %u ur %u ov %u made %u\n", (unsigned)top->hd_smp, (unsigned)top->hd_acr, (unsigned)top->hd_ur, (unsigned)top->hd_ov, (unsigned)top->hd_n);
  if (hdDump) fclose(hdDump);
  for (size_t i = 0; i < crcs.size(); i++) printf("VIDEO crc %zu %08x\n", i, crcs[i]);
  printf("VIDEO badtokens %ld dropped %ld clocks %zu\n", badTok, droppedEdges, ctlv.size());
  printf("VIDEO mark_hc %d %d pulses %ld\n", mkMin, mkMax, mkN);
  // the margin: for every read, the clocks until the next write of the same address and since the previous one
  long minNext = 1L << 40, minPrev = 1L << 40, noPrev = 0; 
  for (const Rd &r : rds) {
    const std::vector<long> &w = wtimes[r.a];
    auto it = std::upper_bound(w.begin(), w.end(), r.t);
    if (it != w.end()) minNext = std::min(minNext, (*it - r.t) / 32);
    if (it != w.begin()) minPrev = std::min(minPrev, (r.t - *(it - 1)) / 32); else noPrev++;
  }
  printf("VIDEO margin_next %ld margin_prev %ld reads %zu without_previous_write %ld\n", minNext, minPrev, rds.size(), noPrev);
  FILE *f = fopen((outP + ".dvi").c_str(), "wb"); if (!f) return 2;
  for (size_t k = 0; k < nvs && k < pics.size(); k++) fwrite(pics[k].data(), 1, pics[k].size(), f);
  fclose(f);
  return 0;
}
