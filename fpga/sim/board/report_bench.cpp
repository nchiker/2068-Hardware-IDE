// Ours (F5 part 6), MIT. Bench of the report chain (top report_top; tests/fpga-board.mjs report): the crystal and the three machine clocks run as independent clocks (any frequency, a double-valued time),
// the report's serial line is decoded as a UART would (8N1, DIV crystal clocks a bit), the other inputs are set by a script.
// usage: report_bench SCRIPT [--div N] [--out FILE]      --out: every received byte, raw (for the test to cut into blocks); --div: the UART's DIV (234 unless the report was built with a shorter one)
// script, one command a line:
//   HZ mach|ms|pix HZ          the frequency of a clock (default 28224000 each; the crystal is 27 MHz)
//   LOCK a b                   the PLL lock inputs (default 1 1)
//   S1 v                       the button level;  MRST v: the machine's reset level (default 0; it also holds ph at 7)
//   SET name value             a machine-side input by name (decimal, or 0x for hex): slip hd_ur hd_ov m1_addr late_cnt gap_max hid_cnt err_cnt peak tape_len tape_sum tape_err tape_play ff border keys_n (40 bits)
//   RATE name n                a counter that goes up by n every machine clock: cnt_rd cnt_wr cnt_ref; hd_smp hd_acr (F6 part 4: the HDMI totals) by n every 640 machine clocks;  FT n: a frame_tick every n machine clocks (0: none);  FS n: a frame_start every n machine clocks (0: none)
//   EVDUMP                     one machine clock of ev_dump
//   BD addr value              a display RAM backdoor write;  BDFILL seed: all 16,384 bytes from a xorshift32 sequence (x ^= x << 13; x ^= x >> 17; x ^= x << 5; the byte is x & 255, seed first)
//   W n                        n crystal clocks
//   Q                          print the state: run chk_valid chk_ok led_bad hz_m hz_i hz_p lost_a lost_b resets secs idle, the count of S1-reset pulses and their longest length, the crystal clock of the first run
#include "Vreport_top.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
#include <sstream>
#include <fstream>
#include <cmath>

static Vreport_top* m;
struct Clk { double hz, next; int v; };
static Clk c27 = {27e6, 0, 0}, cm = {28224000, 0, 0}, cs = {28224000, 0, 0}, cp = {28224000, 0, 0};
static long n27 = 0, nm = 0; static double now = 0;
static uint32_t rate_rd = 0, rate_wr = 0, rate_ref = 0, rate_hs = 0, rate_ha = 0, ft = 0, fs = 0; static uint32_t cnt_rd = 0, cnt_wr = 0, cnt_ref = 0, cnt_hs = 0, cnt_ha = 0; static long ftc = 0, fsc = 0;
static int evd = 0; static std::vector<uint8_t> rxall; static FILE* outf = nullptr;
static int div_ = 234;
// uart decoder
static int rx_state = 0, rx_cnt = 0, rx_bit = 0, rx_prev = 1; static uint8_t rx_sh = 0;
static long menupulses = 0; static int menuprev = 0; static long s1pulses = 0, s1len = 0, s1max = 0, first_run = -1; static int s1prev = 0;
static int bd_pending = 0; static std::vector<std::pair<int,int>> bdq; static size_t bdi = 0;

static void setclk(Clk& c) { c.next = now + 0.5e9 / c.hz; }
static void rise27() {
  n27++;
  int tx = m->tx;
  if (rx_state == 0) { if (rx_prev == 1 && tx == 0) { rx_state = 1; rx_cnt = div_ + div_ / 2 - 1; rx_bit = 0; rx_sh = 0; } }
  else {
    if (rx_cnt-- == 0) {
      rx_cnt = div_ - 1;
      if (rx_bit < 8) { rx_sh = (rx_sh >> 1) | (tx ? 0x80 : 0); rx_bit++; }
      else { if (tx) { rxall.push_back(rx_sh); if (outf) fputc(rx_sh, outf); } rx_state = 0; rx_prev = 1; return; }
    }
  }
  rx_prev = tx;
  { int mm = m->s1_menu; if (mm && !menuprev) menupulses++; menuprev = mm; }
  int s = m->s1_rst; if (s && !s1prev) { s1pulses++; s1len = 0; } if (s) { s1len++; if (s1len > s1max) s1max = s1len; } s1prev = s;
  if (first_run < 0 && m->run) first_run = n27;
}
static void step() {
  Clk* c = &c27; if (cm.next < c->next) c = &cm; if (cs.next < c->next) c = &cs; if (cp.next < c->next) c = &cp;
  now = c->next; c->v ^= 1;
  if (c == &cm && c->v) {                       // before the machine edge: the inputs it will see
    cnt_rd += rate_rd; cnt_wr += rate_wr; cnt_ref += rate_ref; m->cnt_rd = cnt_rd; m->cnt_wr = cnt_wr; m->cnt_ref = cnt_ref;
    // the HDMI totals change once in 640 clocks, as ts_hdmi's do (a value that changes at every clock is never taken by ts_xsamp)
    if (nm % 640 == 0) { cnt_hs += rate_hs; cnt_ha += rate_ha; } m->hd_smp = cnt_hs; m->hd_acr = cnt_ha;
    m->frame_tick = ft && (++ftc % ft == 0); m->frame_start = fs && (++fsc % fs == 0);
    m->ev_dump = evd; evd = 0;
    if (bdi < bdq.size()) { m->bd_we = 1; m->bd_addr = bdq[bdi].first; m->bd_din = bdq[bdi].second; bdi++; } else m->bd_we = 0;
    nm++;
  }
  m->clk27 = c27.v; m->clk_mach = cm.v; m->clk_ms = cs.v; m->clk_pix = cp.v; m->eval();
  if (c == &c27 && c->v) rise27();
  setclk(*c);
}
static void runclk(long n) { long t = n27 + n; while (n27 < t) step(); }
static Clk* byname(const std::string& s) { return s == "mach" ? &cm : s == "ms" ? &cs : &cp; }
int main(int argc, char** argv) {
  if (argc < 2) { printf("usage: report_bench SCRIPT [--div N] [--out FILE]\n"); return 2; }
  for (int i = 2; i < argc; i++) { if (!strcmp(argv[i], "--div")) div_ = atoi(argv[++i]); else if (!strcmp(argv[i], "--out")) outf = fopen(argv[++i], "wb"); }
  m = new Vreport_top; m->lock_a = 1; m->lock_b = 1; m->s1 = 0; m->mrst_in = 0; m->slip = 0; m->pix_valid = 0; m->pix_line = 0; m->pix_col = 0; m->pix_c = 0; m->frame_start = 0; m->m1_addr = 0;
  m->cnt_rd = m->cnt_wr = m->cnt_ref = 0; m->hd_smp = m->hd_acr = 0; m->hd_ur = m->hd_ov = 0; m->gap_max = 0; m->late_cnt = 0; m->keys_n = 0xFFFFFFFFFFULL; m->hid_cnt = 0; m->err_cnt = 0; m->frame_tick = 0; m->peak = 0;
  m->tape_len = 0; m->tape_sum = 0; m->tape_err = 0; m->tape_play = 0; m->ff = 0; m->border = 0; m->ev_dump = 0; m->rc_name = 0x2020202020202020ULL; m->rc_src = 0; m->gw_on = 0; m->gw_bank = 0xFF; m->gw_door = 0; m->gw_ent = 0; m->dma_n = 0; m->dma_left = 0; m->dma_err = 0; m->rc_banks = 0; m->rc_st = 0; m->img_t = 0; m->img_len = 0; m->img_sum = 0; m->img_err = 0; m->p71_cnt = 0; m->e71_cnt = 0; m->bd_we = 0; m->bd_addr = 0; m->bd_din = 0;
  m->clk27 = m->clk_mach = m->clk_ms = m->clk_pix = 0; m->eval();
  setclk(c27); setclk(cm); setclk(cs); setclk(cp);
  std::ifstream f(argv[1]); std::string line;
  while (std::getline(f, line)) {
    std::istringstream is(line); std::string cmd; if (!(is >> cmd)) continue;
    if (cmd == "HZ") { std::string w; double hz; is >> w >> hz; Clk* c = byname(w); c->hz = hz; c->next = now + 0.5e9 / hz; }
    else if (cmd == "LOCK") { int a, b; is >> a >> b; m->lock_a = a; m->lock_b = b; }
    else if (cmd == "S1") { int v; is >> v; m->s1 = v; }
    else if (cmd == "MRST") { int v; is >> v; m->mrst_in = v; }
    else if (cmd == "SET") {
      std::string n, v; is >> n >> v; uint64_t x = strtoull(v.c_str(), nullptr, 0);
      if (n == "slip") m->slip = x; else if (n == "hd_ur") m->hd_ur = x; else if (n == "hd_ov") m->hd_ov = x; else if (n == "m1_addr") m->m1_addr = x; else if (n == "late_cnt") m->late_cnt = x; else if (n == "gap_max") m->gap_max = x; else if (n == "hid_cnt") m->hid_cnt = x;
      else if (n == "err_cnt") m->err_cnt = x; else if (n == "peak") m->peak = x; else if (n == "tape_len") m->tape_len = x; else if (n == "tape_sum") m->tape_sum = x; else if (n == "tape_err") m->tape_err = x;
      else if (n == "tape_play") m->tape_play = x; else if (n == "ff") m->ff = x; else if (n == "border") m->border = x; else if (n == "keys_n") m->keys_n = x; else if (n == "rc_name") m->rc_name = x; else if (n == "rc_src") m->rc_src = x; else if (n == "rc_banks") m->rc_banks = x; else if (n == "rc_st") m->rc_st = x; else if (n == "img_t") m->img_t = x; else if (n == "img_len") m->img_len = x; else if (n == "img_sum") m->img_sum = x; else if (n == "img_err") m->img_err = x; else if (n == "p71_cnt") m->p71_cnt = x; else if (n == "e71_cnt") m->e71_cnt = x; else if (n == "gw_on") m->gw_on = x; else if (n == "gw_bank") m->gw_bank = x; else if (n == "gw_door") m->gw_door = x; else if (n == "gw_ent") m->gw_ent = x; else if (n == "dma_n") m->dma_n = x; else if (n == "dma_left") m->dma_left = x; else if (n == "spd_c") m->spd_c = x; else if (n == "spd_s") m->spd_s = x; else if (n == "spd_e") m->spd_e = x; else if (n == "spd_t") m->spd_t = x; else if (n == "spd_n") m->spd_n = x; else if (n == "dma_err") m->dma_err = x; else { printf("unknown SET %s\n", n.c_str()); return 2; }
    }
    else if (cmd == "RATE") { std::string n; uint32_t v; is >> n >> v; if (n == "cnt_rd") rate_rd = v; else if (n == "cnt_wr") rate_wr = v; else if (n == "hd_smp") rate_hs = v; else if (n == "hd_acr") rate_ha = v; else rate_ref = v; }
    else if (cmd == "FT") { is >> ft; } else if (cmd == "FS") { is >> fs; }
    else if (cmd == "EVDUMP") evd = 1;
    else if (cmd == "BD") { int a, v; is >> a >> v; bdq.push_back({a, v}); }
    else if (cmd == "BDFILL") { uint32_t x; is >> x; for (int a = 0; a < 16384; a++) { bdq.push_back({a, (int)(x & 255)}); x ^= x << 13; x ^= x >> 17; x ^= x << 5; } }
    else if (cmd == "W") { long n; is >> n; runclk(n); }
    else if (cmd == "Q") printf("Q run=%d chk_valid=%d chk_ok=%d led_bad=%d hz_m=%u hz_i=%u hz_p=%u lost_a=%u lost_b=%u resets=%u secs=%u idle=%d s1pulses=%ld s1max=%ld menu=%ld first_run=%ld bytes=%zu\n",
      (int)m->run, (int)m->chk_valid, (int)m->chk_ok, (int)m->led_bad, (unsigned)m->hz_m, (unsigned)m->hz_i, (unsigned)m->hz_p, (unsigned)m->lost_a, (unsigned)m->lost_b, (unsigned)m->resets, (unsigned)m->secs, (int)m->idle, s1pulses, s1max, menupulses, first_run, rxall.size());
  }
  if (outf) fclose(outf);
  delete m; return 0;
}
