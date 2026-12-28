// Ours, MIT. ts_tape alone plays a tape of exactly 1,048,576 bytes (its limit) to the end: positions need 21 bits. The second user is a plain memory here; the timer is hurried
// (before every clock tt = 1 and sub = 7, both public), so every interval takes a few clocks, and each interval's length is read as the timer loads it. Every length is compared with the
// TAP rules (tests/fpga-board.mjs tapeplay). 16 blocks of 2 + 65534 bytes: the last one ends at 1 MB exactly. Above 1 MB the memory holds another byte, so a position that wraps shows.
#include "Vtape1m.h"
#include "Vtape1m___024root.h"
#include "verilated.h"
#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <vector>
int main() {
  static uint8_t mem[1 << 21];
  for (int i = 0; i < (1 << 21); i++) mem[i] = 0x5A;
  uint32_t x = 12345;
  const int NB = 16, BL = 65534;
  for (int b = 0; b < NB; b++) {
    int at = b * (BL + 2);
    mem[at] = BL & 255; mem[at + 1] = BL >> 8;
    for (int i = 0; i < BL; i++) { x ^= x << 13; x ^= x >> 17; x ^= x << 5; mem[at + 2 + i] = x & 255; }
    mem[at + 2] = (b & 1) ? 0xFF : 0x00;            // headers and data blocks in turn
  }
  std::vector<uint32_t> want;
  for (int b = 0; b < NB; b++) {
    int at = b * (BL + 2) + 2;
    int pilot = mem[at] < 128 ? 8063 : 3223;
    for (int i = 0; i < pilot; i++) want.push_back(2168);
    want.push_back(667); want.push_back(735);
    for (int i = 0; i < BL; i++) for (int k = 7; k >= 0; k--) { uint32_t v = (mem[at + i] >> k) & 1 ? 1710 : 855; want.push_back(v); want.push_back(v); }
    want.push_back(3528); want.push_back(3524472);
  }
  Vtape1m *t = new Vtape1m;
  int wait = 0; long reads = 0; uint32_t top = 0;
  auto tick = [&]() {
    t->clk = 0; t->eval(); t->clk = 1; t->eval();
    if (t->t_req) { wait = 3; if (t->t_we) mem[t->t_addr] = t->t_wdata; else { reads++; if (t->t_addr > top) top = t->t_addr; } }
    else if (wait && !--wait) { t->t_q = mem[t->t_addr]; t->t_done = !t->t_done; }
  };
  t->stock = 1;
  for (int i = 0; i < 8; i++) tick();
  t->ld = 1; t->ld_len = 1 << 20; tick(); t->ld = 0; tick();
  for (int pass = 0; pass < 2; pass++) {             // the second pass: the tape is at its start again after its end
    size_t n = 0, bad = 0, limit = pass ? 100 : want.size(); int flips = 0, last = 1;
    t->ev_play = 1; tick(); t->ev_play = 0;
    bool started = false;
    for (long c = 0; c < 400000000L; c++) {
      t->rootp->ts_tape__DOT__sub = 7;
      tick();
      if (t->playing) started = true; else if (started) break;
      uint32_t tt = t->rootp->ts_tape__DOT__tt;
      if (started && tt != 1) {
        if (t->ear != last) flips++;
        last = t->ear;
        if (n >= want.size() || want[n] != tt) { if (!bad) printf("interval %zu: %u, want %u\n", n, tt, n < want.size() ? want[n] : 0); bad++; }
        n++; t->rootp->ts_tape__DOT__tt = 1;
        if (pass && n == limit) break;
      }
    }
    if (bad || n != limit) { printf("FAIL: pass %d: %zu intervals, want %zu, %zu wrong\n", pass + 1, n, limit, bad); return 1; }
    if (pass == 0) {
      if (t->playing || !t->ear) { printf("FAIL: still playing, or EAR not 1, after the last pause\n"); return 1; }
      printf("1 MB tape: 16 blocks, %zu intervals, all as the TAP rules say; %d EAR edges; the player stopped at the end with EAR 1; %ld reads, highest address %u\n", n, flips, reads, top);
    } else printf("played again: the first 100 intervals are the first block's pilot\n");
  }
  delete t; return 0;
}
