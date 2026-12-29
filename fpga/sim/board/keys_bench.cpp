// Ours (F5 part 4), MIT. Bench of the keys (tests/fpga-board.mjs keys): ts_keys (two serial pins, frame parsers, the key table, the membrane scanner) with a model of the 40-key matrix on the membrane pins.
// usage: keys_bench SCRIPT [--swap-cols] [--tape-ready N]
// The script is a text file, one command a line; the bench prints one line for every Q.
//   B PIN PERIOD HEX...        send the bytes on pin 0 (70) or 1 (71) as 8N1 at PERIOD clocks a bit (245 is 115,200 baud), back to back, then 2 bit times of idle
//   BB PERIOD HEX... / HEX...  the same on both pins at once (the bytes before the slash on pin 0, after it on pin 1)
//   E PIN PERIOD HEX           one byte with its stop bit low (a framing error), then 2 bit times idle
//   I N                        N idle clocks
//   M HEX10                    the pressed keys of the membrane: bit 5 x row + column of a 40-bit mask
//   Q                          print: keys=HEX10 (keys_n inverted: 1 = down) hid= err= terr= rst= (the longest dev_rst high run since the last Q, in clocks) clr= play= stop= dump= (pulses since the last Q) tape=HEX (the bytes taken
//                              at the tape port since the last Q, in order); then the pulse counts and the tape bytes are cleared
// The membrane model: each key is 500 ohms between its row and column, each line 100 pF to ground, each column 50 kOhm to 3.3 V, a row driven low (row_oe) is 0 V, other rows float (no pull); a column reads low below 1.65 V.
// The nodes are integrated by implicit Euler with 4 sub-steps a machine clock (35.4 ns). --swap-cols: the model's columns 1 and 2 are wired the other way round (the planted fault).
// --tape-ready N: the tape port is ready one clock in N (default always).
#include "Vts_keys.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
#include <sstream>
#include <fstream>

static Vts_keys* m; static long tape_every = 1; static long nclk = 0;
static uint64_t pressed = 0; static bool swapCols = false;
static double Vr[8], Vc[5];
static long rst_run = 0, rst_max = 0; static long n_clr = 0, n_play = 0, n_stop = 0, n_dump = 0; static std::string tape, img, sels; static long n_menu = 0, n_bad = 0; static int img_every = 1;

static void membrane_step() {
  const double C = 100e-12, dt = 35.43e-9 / 4, gk = 1.0 / 500, gp = 1.0 / 50000, cd = C / dt;
  for (int sub = 0; sub < 4; sub++) {
    for (int r = 0; r < 8; r++) if (m->kb_row_oe & (1 << r)) Vr[r] = 0;
    double r0[8], c0[5]; memcpy(r0, Vr, sizeof r0); memcpy(c0, Vc, sizeof c0);
    for (int it = 0; it < 3; it++) {
      for (int r = 0; r < 8; r++) {
        if (m->kb_row_oe & (1 << r)) continue;
        double num = cd * r0[r], den = cd;
        for (int c = 0; c < 5; c++) if (pressed >> (5 * r + c) & 1) { num += gk * Vc[c]; den += gk; }
        Vr[r] = num / den;
      }
      for (int c = 0; c < 5; c++) {
        double num = cd * c0[c] + gp * 3.3, den = cd + gp;
        for (int r = 0; r < 8; r++) if (pressed >> (5 * r + c) & 1) { num += gk * Vr[r]; den += gk; }
        Vc[c] = num / den;
      }
    }
  }
}
static int colbits() { int b = 0; for (int c = 0; c < 5; c++) if (Vc[c] > 1.65) b |= 1 << c; if (swapCols) { int b1 = (b >> 1) & 1, b2 = (b >> 2) & 1; b = (b & ~6) | (b2 << 1) | (b1 << 2); } return b; }

static int pin0 = 1, pin1 = 1; static long quiet = 0;
static void clock_once() {
  m->rx_dev = pin0; m->rx_pico = pin1; m->kb_col = colbits(); m->tape_ready = (nclk % tape_every) == 0; m->img_ready = (nclk % img_every) == 0; m->clk = 0; m->eval();
  if (m->tape_valid && m->tape_ready) { char b[4]; snprintf(b, sizeof b, "%02x", m->tape_byte); tape += b; }      // taken at the coming edge: valid and ready as they are before it
  if (m->img_valid && m->img_ready) { char b[8]; snprintf(b, sizeof b, "%d:%02x%s,", (int)m->img_dst, m->img_byte, m->img_first ? "f" : ""); img += b; }
  m->clk = 1; m->eval(); nclk++;
  if (pressed) quiet = 0; else if (quiet < 4000) quiet++;
  if (quiet < 3000) membrane_step();      // with no key down the lines sit at 3.3 V and nothing moves (the columns recover in about 140 clocks after a release)
  if (m->dev_rst) { rst_run++; if (rst_run > rst_max) rst_max = rst_run; } else rst_run = 0;
  n_clr += m->dev_clr; n_play += m->dev_play; n_stop += m->dev_stop; n_dump += m->dev_dump; n_menu += m->dev_menu; n_bad += m->img_bad; if (m->dev_sel) sels += char('0' + m->sel_t);
}
static void idle(long n) { for (long i = 0; i < n; i++) clock_once(); }

// a byte as 10 bit times: start, 8 data bits LSB first, stop (high, or low for a framing error)
static std::vector<int> bits_of(uint8_t b, bool badStop) { std::vector<int> v; v.push_back(0); for (int i = 0; i < 8; i++) v.push_back((b >> i) & 1); v.push_back(badStop ? 0 : 1); return v; }
static void send(std::vector<uint8_t> a, std::vector<uint8_t> b, double period, bool bad = false) {
  std::vector<int> sa, sb; for (uint8_t x : a) for (int v : bits_of(x, bad)) sa.push_back(v); for (uint8_t x : b) for (int v : bits_of(x, false)) sb.push_back(v);
  size_t nb = std::max(sa.size(), sb.size());
  for (size_t k = 0; k < nb; k++) {
    long t0 = (long)(k * period + 0.5), t1 = (long)((k + 1) * period + 0.5);
    pin0 = k < sa.size() ? sa[k] : 1; pin1 = k < sb.size() ? sb[k] : 1; idle(t1 - t0);
  }
  pin0 = 1; pin1 = 1; idle((long)(2 * period));
}
static std::vector<uint8_t> hexes(std::istringstream& is) { std::vector<uint8_t> v; std::string w; while (is >> w) { if (w == "/") break; v.push_back((uint8_t)strtol(w.c_str(), 0, 16)); } return v; }

int main(int argc, char** argv) {
  if (argc < 2) { printf("usage: keys_bench SCRIPT [--swap-cols] [--tape-ready N]\n"); return 2; }
  for (int i = 2; i < argc; i++) { if (!strcmp(argv[i], "--swap-cols")) swapCols = true; else if (!strcmp(argv[i], "--tape-ready") && i + 1 < argc) tape_every = atol(argv[++i]); }
  m = new Vts_keys; for (int r = 0; r < 8; r++) Vr[r] = 3.3; for (int c = 0; c < 5; c++) Vc[c] = 3.3;
  std::ifstream f(argv[1]); std::string line;
  while (std::getline(f, line)) {
    std::istringstream is(line); std::string cmd; if (!(is >> cmd)) continue;
    if (cmd == "B") { int pin; double per; is >> pin >> per; auto v = hexes(is); if (pin == 0) send(v, {}, per); else send({}, v, per); }
    else if (cmd == "BB") { double per; is >> per; auto a = hexes(is); auto b = hexes(is); send(a, b, per); }
    else if (cmd == "E") { int pin; double per; is >> pin >> per; auto v = hexes(is); if (pin == 0) send(v, {}, per, true); else { pin1 = 1; /* only pin 0 is used for framing errors */ } }
    else if (cmd == "I") { long n; is >> n; idle(n); }
    else if (cmd == "Z") { int v; is >> v; m->quiet = v; }
    else if (cmd == "M") { std::string h; is >> h; pressed = strtoull(h.c_str(), 0, 16); }
    else if (cmd == "Q") {
      uint64_t k = 0; for (int i = 0; i < 40; i++) if (!((m->keys_n >> i) & 1)) k |= 1ull << i;
      printf("keys=%010llx hid=%u err=%u terr=%u rst=%ld clr=%ld play=%ld stop=%ld dump=%ld tape=%s menu=%ld bad=%ld sel=%s img=%s p71=%u e71=%u nk=%07x ms=%02x%02x%02x\n", (unsigned long long)k, (unsigned)m->hid_cnt, (unsigned)m->err_cnt, (unsigned)m->tape_err_cnt, rst_max, n_clr, n_play, n_stop, n_dump, tape.c_str(), n_menu, n_bad, sels.c_str(), img.c_str(), (unsigned)m->hid1_cnt, (unsigned)m->err1_cnt, (unsigned)m->newkeys, (unsigned)(0xFC | m->ms_btn), (unsigned)m->ms_x, (unsigned)m->ms_y);
      rst_max = 0; n_clr = n_play = n_stop = n_dump = 0; n_menu = n_bad = 0; tape.clear(); img.clear(); sels.clear();
    }
  }
  printf("clocks=%ld\n", nclk);
  delete m; return 0;
}
