// Ours (send from the PC), MIT. The unit fpga-send-machine: the board's machine (T80, the real boot ROM, the SDRAM) with ts_send, a serial line at 115,200 on its pins. A card with a CARTS folder; S1's long press brings the menu.
// The upload frame of the send program goes in on rx as tools/fpga-send.mjs makes it; wanted back on tx: the program's hello, and the answer to each request. usage: bench UPLOAD CARD REQUEST... (a card image; fpga/sim/spi/sd_card_model.h)
#include "Vsendm.h"
#include "verilated.h"
#include "../spi/sd_card_model.h"
#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <string>
#include <vector>
typedef uint8_t u8;
static Vsendm* top; static int prevclk = 0; static long now = 0;
static void ev() {
  if (top->clk && !prevclk) { top->clk_sd = 1; top->eval(); for (int i = 0; i < 3; i++) { top->clk_sd = 0; top->eval(); top->clk_sd = 1; top->eval(); } top->clk_sd = 0; top->eval(); }
  else top->eval();
  prevclk = top->clk;
}
static const int DIV = 245;
static SdCard sdc;
static std::vector<int> line; static size_t lp = 0; static std::vector<u8> got;
static int rxn = 0, rxc = 0, rxv = 0, called = 0;
static void cycle() {
  top->send_rx = lp < line.size() ? line[lp++] : 1;
  top->clk = 1; ev(); top->clk = 0; ev(); now++;
  top->sd_miso = sdc.step(now, top->sd_sck, top->sd_mosi, top->sd_cs_n);
  int t = top->send_tx;                                  // an 8N1 receiver, sampling in the middle of a bit
  if (rxn == 0) { if (!t) { rxn = 1; rxc = DIV / 2; } }
  else if (--rxc <= 0) { rxc = DIV; if (rxn == 1) rxn = t ? 0 : 2; else if (rxn <= 9) { rxv = (rxv >> 1) | (t << 7); rxn++; } else { if (t) got.push_back((u8)rxv); rxn = 0; } }
  if (!called && top->dbg_a == 0x8000 && (top->dbg_pins & 0x10) && (top->dbg_pins & 1) && top->rc_st == 0) { called = 1; printf("loader: called $8000 at clock %ld\n", now); }
}
static std::vector<u8> load(const char* p) { FILE* f = fopen(p, "rb"); if (!f) { printf("cannot read %s\n", p); exit(2); } std::vector<u8> v; int c; while ((c = fgetc(f)) != EOF) v.push_back((u8)c); fclose(f); return v; }
static void queue(const std::vector<u8>& b) { line.clear(); lp = 0; for (u8 c : b) { for (int i = 0; i < DIV; i++) line.push_back(0); for (int k = 0; k < 8; k++) for (int i = 0; i < DIV; i++) line.push_back((c >> k) & 1); for (int i = 0; i < DIV; i++) line.push_back(1); } }
static void dump(const char* what) { printf("%s: %zu bytes back:", what, got.size()); for (size_t i = 0; i < got.size(); i++) printf(" %02x", got[i]); printf("\n"); fflush(stdout); }
// a whole reply frame in what has come back: 't' 'x' status seq len(2) data crc(4)
static bool whole(u8 seq) { for (size_t s = 0; s + 10 <= got.size(); s++) if (got[s] == 't' && got[s + 1] == 'x' && got[s + 3] == seq && got.size() >= s + 10 + got[s + 4] + 256 * got[s + 5]) return true; return false; }
static bool waitFor(u8 seq, long clocks) { for (long i = 0; i < clocks; i++) { cycle(); if ((i & 1023) == 0 && whole(seq)) return true; } return false; }
int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv); if (argc < 4) return 2;
  std::vector<u8> up = load(argv[1]); sdc.image = load(argv[2]);
  top = new Vsendm;
  top->clk = 0; top->clk_sd = 0; top->tick = 1; top->rst = 1; top->keys_n = 0xFFFFFFFFFFULL; top->ear = 1; top->joy0_n = 0xFF; top->joy1_n = 0xFF; top->dbg_wait_n = 1; top->ov_di = 0xFF;
  top->sd_miso = 1; top->menu_ev = 0; top->send_rx = 1; top->eval();
  for (int i = 0; i < 8; i++) cycle();
  top->rst = 0;
  const long FRAME = 470400;
  for (long i = 0; i < 40 * FRAME; i++) cycle();           // the card has no ROMS: the built-in BASIC runs now
  top->menu_ev = 1; for (int i = 0; i < 4; i++) cycle(); top->menu_ev = 0;   // S1's long press
  for (long i = 0; i < 40 * FRAME; i++) cycle();           // the menu is up
  bool ok = false;
  for (int t = 0; t < 2 && !ok; t++) { queue(up); ok = waitFor(0xFF, (long)up.size() * 10 * DIV + 40 * FRAME); dump("upload"); }
  for (int i = 3; ok && i < argc; i++) {                   // each request, and its reply
    for (long k = 0; k < 4 * FRAME; k++) cycle();
    std::vector<u8> rq = load(argv[i]); got.clear(); queue(rq); ok = waitFor(rq[3], (long)rq.size() * 10 * DIV + 120 * FRAME); dump("reply"); }
  printf("RESULT %s\n", ok ? "ok" : "no"); delete top; return ok ? 0 : 1;
}
