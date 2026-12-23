// Ours (W2), MIT. The bench of the read buffer (buf_top.v): it plays the CPU's memory cycles (the ticks of a T-state at 1x, 2x, 4x, the waits of rd_wait and wr_wait), the DMA, the engine, the display, and keeps
// its own copy of the memory. Every byte a read gives is compared with that copy.
//   Vbench check SEED STEPS EDGE   (EDGE 0-3: the SDRAM clock of each group of four on which clk_mach rises, harness.h) the directed cases, then STEPS random ones. Prints CHECK reads R hits H stale S wrong W (wrong: any read, hit or not; stale: from a hit).
//   Vbench replay FILE [SPEED] a recorded access stream (tests/fpga-buf.mjs, speed): speed code 2 (4x, the default) or 3 (8x), the display fetching the video mode's words a line. Prints REPLAY reads, hits, wait ticks.
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <string>
#include <vector>
#include "Vtop.h"
#include "verilated.h"
#include "harness.h"

static Vtop* m; static TwoClock<Vtop>* clk;
static uint8_t mem[4][1 << 21];
static long ticks = 0; static int eff = 2; static long reads = 0, hits = 0, stale = 0, wrong = 0, waitTicks = 0, maxWait = 0, shown = 0;
static int dispWords = 0, dispLeft = 0, dispAt = 0; static long late = 0;
static uint32_t rs = 1; static uint32_t rnd(uint32_t n) { rs ^= rs << 13; rs ^= rs >> 17; rs ^= rs << 5; return rs % n; }

// one machine tick: the inputs as they stand are sampled at the edge that ends it
static int sampled = 0;      // the byte as the CPU's data input has it just before the edge that ends the tick (at 4x rd_q changes inside the tick)
static void tick() {
  long line = ticks / 1792;
  if (ticks % 1792 == 0) { if (dispLeft) late++; dispLeft = (dispWords && line % 262 < 192) ? dispWords : 0; }
  m->sc_d_req = dispLeft > 0; m->sc_d_addr = (line % 262) * 128 + dispAt; m->eval();
  bool ack = m->sc_d_ack;
  m->ph = ticks & 7;
  uint64_t mc = clk->mach_clocks;
  do { sampled = m->fast4 ? m->fast_b : m->ram_q; clk->step_sd(); } while (clk->mach_clocks == mc);      // the sample is the one of the SDRAM clock in which the machine edge comes
  if (ack) { dispLeft--; dispAt = (dispAt + 1) & 127; }
  m->ext_rd = 0; m->ext_wr = 0; m->rslot_ev = 0; m->dma_go = 0; m->d_rd = 0; m->d_wr = 0; m->w2_wr = 0; m->bd_we = 0;
  ticks++;
}
static void idle(long n) { while (n-- > 0) tick(); }
static int L() { return 8 >> eff; }
static void speed(int e) { while (ticks & 7) tick(); eff = e; m->eff = e; idle(8); }

// the physical byte of a CPU address, as ts_board_mem and the port form it
struct Where { uint32_t ea; bool b2, ov; uint32_t ova; int bank; uint32_t a; };
static Where at(int bank, uint32_t a, bool ov = false) {
  Where w{0, false, false, 0, bank, a};
  if (bank == 0) w.ea = 0x10000 | (a & 0x7FFF);
  else if (bank == 3) w.ea = 0x600000 | a;
  else if (bank == 1) { w.ea = 0x400000 | (a & 0x7FFFF); w.a = 0x100000 | (a & 0x7FFFF); }
  else if (ov) { w.ov = true; w.b2 = true; w.ova = a; w.ea = 0x4000; }
  else { w.b2 = true; w.ea = a & 0x7FFF; w.a = a & 0x7FFF; }
  return w;
}
static void drive(const Where& w) { m->ext_addr = w.ea; m->ext_ov = w.ov; m->ov_addr = w.ova; m->rd_sd = 1; m->rd_b2 = w.b2; }

// a read of len T-states; flushAt: a dma_go pulse that many ticks after the read's first (-1: none). Returns the byte the CPU takes.
static int rd(const Where& w, int len = 3, int flushAt = -1, bool check = true) {
  drive(w); m->ext_rd = 1; m->eval();
  bool hit = m->hit; int l = L(), n = 0, byte, waited = 0;
  for (;;) {
    if (n == flushAt) m->dma_go = 1;
    m->eval();
    if (n >= 2 * l - 1 && (eff == 0 || !m->rd_wait)) { tick(); byte = sampled; n++; break; }
    if (n >= 2 * l - 1) waited++;
    tick(); n++;
    if (n > 400) { printf("STUCK: a read at tick %ld\n", ticks); exit(1); }
  }
  reads++; if (hit) hits++; waitTicks += waited; if (waited > maxWait) maxWait = waited;
  if (check && byte != mem[w.bank][w.a]) { wrong++; if (hit) stale++; if (shown++ < 8) printf("WRONG: tick %ld bank %d address %06x gives %02x, memory has %02x%s\n", ticks, w.bank, w.a, byte, mem[w.bank][w.a], hit ? " (a hit)" : ""); }
  for (int k = 0; k < (len - 2) * l; k++) { if (len == 4 && k == 0) m->rslot_ev = 1; tick(); }
  return byte;
}
static void wr(const Where& w, int v) {
  int l = L(), n = 0;
  drive(w); m->ext_wdata = v;
  for (;;) {
    if (n == l) m->ext_wr = 1;
    m->eval();
    if (n >= 2 * l - 1 && !m->wr_wait) { tick(); n++; break; }
    tick(); n++;
    if (n > 400) { printf("STUCK: a write at tick %ld\n", ticks); exit(1); }
  }
  mem[w.bank][w.a] = v;
  for (int k = 0; k < l; k++) tick();
}
// the movers: one word job to bank 0 or 3 (a write under mask), when the port has none
static void djob(int bank, uint32_t a, uint32_t word, int mask) {
  int n = 0; while (m->d_busy) { tick(); if (++n > 400) { printf("STUCK: a DMA job\n"); exit(1); } }
  m->d_wr = 1; m->d_bank = bank; m->d_addr = a & ~3u; m->d_wword = word; m->d_wmask = mask;
  for (int i = 0; i < 4; i++) if (mask >> i & 1) mem[bank][(a & ~3u) + i] = word >> (8 * i);
  tick(); tick();
}
// a DMA as the machine runs it: the go, two T-states, the hold with the movers busy
static void dma(int bank, uint32_t a, int words, bool cpuRuns = false) {
  m->dma_go = 1; tick(); idle(2 * L()); m->mv_busy = 1; m->hold_run = !cpuRuns; idle(2);
  for (int i = 0; i < words; i++) djob(bank, a + 4 * i, rnd(0xFFFFFFFFu), 15);
  int n = 0; while (m->d_busy) { tick(); if (++n > 400) exit(1); }
  m->mv_busy = 0; m->hold_run = 0; idle(2 * L());
}
static void reset() { m->mrst = 1; m->mv_busy = 0; m->hold_run = 0; idle(60); m->mrst = 0; }
// the engine writes a word of video memory, and the bench goes on when the port has taken it
static void engine(uint32_t a, uint32_t word) {
  m->ej_v = 1; m->ej_we = 1; m->ej_addr = a >> 2; m->ej_be = 15; m->ej_wd = word;
  for (int n = 0; ; n++) { m->eval(); bool t = m->ej_take; tick(); if (t) break; if (n > 400) exit(1); }
  m->ej_v = 0; int n = 0; while (!m->ej_idle) { tick(); if (++n > 400) exit(1); }
  for (int i = 0; i < 4; i++) mem[1][0x100000 + (a & ~3u) + i] = word >> (8 * i);
}
// a boot port's write to bank 2 (then, as in the machine, a reset)
static void boot(uint32_t a, int v) { m->w2_wr = 1; m->w2_addr = a; m->w2_data = v; tick(); idle(12); mem[2][a] = v; }

static const uint32_t SIZE[4] = {0x8000, 0x80000, 0x10000, 0x10000};
static void preload() {
  for (int b = 0; b < 4; b++) {
    uint32_t base = b == 1 ? 0x100000 : 0;
    for (uint32_t a = 0; a < (b == 1 ? 0x1000u : SIZE[b]); a += 4) {
      uint32_t v = rnd(0xFFFFFFFFu) | 0x01010101u;
      m->bd_we = 1; m->bd_word = (b << 19) | ((base + a) >> 2); m->bd_din = v; tick();
      for (int i = 0; i < 4; i++) mem[b][base + a + i] = v >> (8 * i);
    }
  }
}
// an address from a small set, so that lines are met again, and lines of different banks and addresses fall on one index
static Where pick() {
  int bank = rnd(8); bank = bank < 3 ? 0 : bank < 5 ? 3 : bank < 7 ? 2 : 1;
  uint32_t a = (rnd(3) << (7 + rnd(5))) + rnd(4) * 4 + rnd(4) + (rnd(8) == 0 ? rnd(0x1000) & ~3u : 0);
  a &= (bank == 1 ? 0xFFF : SIZE[bank] - 1);
  return at(bank, a, bank == 2 && rnd(2));
}

static void directed() {
  Where x = at(0, 0), y = at(0, 0x1000 | 1), z = at(3, 0x1000 | 1), v = at(1, 0x20);
  rd(x);                                                              // the first read after the reset: LUT RAM's zeros are a valid tag
  // a write updates a present line, byte by byte
  for (int i = 0; i < 4; i++) { rd(at(0, 0x200 + i)); wr(at(0, 0x200 + i), 0x40 + i); idle(4); rd(at(0, 0x200 + i)); }
  // a DMA empties the buffer
  rd(y); idle(8); rd(y); dma(0, y.a, 1); idle(40); rd(y);
  // the tag holds the bank
  idle(8); rd(y); rd(z); rd(y); rd(z);
  // a fill after a flush: a flush during a read, then the movers change the word
  idle(40); rd(x, 3, 1); idle(8); m->mv_busy = 1; djob(0, 0, 0x55AA1234u, 15); m->mv_busy = 0; idle(48); rd(x); rd(x);
  // the buffer off while the movers are busy: the CPU reads during the DMA
  m->dma_go = 1; tick(); idle(48); m->mv_busy = 1; idle(2); rd(y); idle(8); djob(0, y.a, 0x99887766u, 15); idle(8); rd(y); m->mv_busy = 0; idle(48);
  // video memory is never held
  rd(v); idle(8); rd(v); engine(0x20, 0x13572468u); idle(20); rd(v);
  // speed 1x between a fill and a hit: writes at 1x reach the line, a DMA at 1x empties it
  rd(y); speed(0); wr(y, 0x11); rd(y); speed(2); rd(y); speed(0); dma(0, y.a, 1); speed(2); rd(y);
  // added memory, the command bank and the ROM region; a boot port's write
  Where c = at(2, 0x2004, true), h = at(2, 0x2004); rd(c); rd(h); rd(c); boot(0x2004, 0x7E); idle(48); rd(c); rd(h);
  // a machine reset
  rd(y); idle(8); reset(); idle(40); rd(y);
  // W3 (8x): a CPU write posted while a DMA job waits behind a read in flight goes after it (the write is the newer one)
  speed(3); idle(40);
  for (int i = 0; i < 8; i++) {
    Where t = at(0, 0x400 + 8 * i + i % 4), o = at(0, 0x1800 + 4 * i);
    drive(o); m->ext_rd = 1; tick();
    uint32_t dw = 0x01020304u * (i + 1); for (int j = 0; j < 4; j++) mem[0][(t.a & ~3u) + j] = dw >> (8 * j);
    m->d_wr = 1; m->d_bank = 0; m->d_addr = t.a & ~3u; m->d_wword = dw; m->d_wmask = 15;
    if (i & 1) { tick(); }                                            // the write one tick after the DMA's job, or in the same tick
    drive(t); m->ext_wr = 1; m->ext_wdata = 0xE0 + i; mem[0][t.a] = 0xE0 + i; tick(); idle(3); int n = 0; while (m->d_busy) { tick(); if (++n > 400) exit(1); } idle(40); rd(t);
  }
  speed(2);
}
static void randomly(long steps) {
  for (long s = 0; s < steps; s++) {
    uint32_t k = rnd(1000);
    if (k < 560) rd(pick(), rnd(3) ? 3 : 4, rnd(150) == 0 ? (int)rnd(3) : -1);
    else if (k < 870) { Where w = pick(); if (w.bank == 2) w = at(0, w.a & 0x7FFF); wr(w, rnd(256)); }
    else if (k < 900) idle(rnd(40));
    else if (k < 915) { int b = rnd(2) ? 0 : 3; dma(b, pick().a & (SIZE[b] - 32), 1 + rnd(6)); }
    else if (k < 935) { int b = rnd(2) ? 0 : 3; uint32_t a = (rnd(3) << (7 + rnd(5))) & (SIZE[b] - 32);      // the CPU reads while the movers write
      m->dma_go = 1; tick(); idle(rnd(48)); m->mv_busy = 1; idle(2);
      for (int i = 0; i < 8; i++) { if (rnd(2)) rd(at(b, a + rnd(16))); else if (eff == 3 && rnd(2)) wr(at(b, a + rnd(16)), rnd(256)); else djob(b, a + 4 * rnd(4), rnd(0xFFFFFFFFu), 1 + rnd(15)); idle(rnd(4)); }
      int n = 0; while (m->d_busy) { tick(); if (++n > 400) exit(1); } m->mv_busy = 0; idle(4); }
    else if (k < 955) speed(rnd(4));
    else if (k < 975) engine(rnd(0x400) * 4, rnd(0xFFFFFFFFu));
    else if (k < 980) { speed(2 + rnd(2)); reset(); if (rnd(2)) idle(rnd(60)); }
    else if (k < 983) { boot(rnd(0x8000), rnd(256)); reset(); }
    else if (k < 995) { Where a = pick(); rd(a); idle(rnd(6)); rd(a); }
    else if (eff == 0) speed(1 + rnd(3));
  }
}

// replay: each record three 32-bit words: gap (ticks since the access before ended), the byte address, flags: bit 0 write, bit 1 a 4 T-state fetch, bit 2 memory that is not in the SDRAM, bit 3 the run phase
// begins here (the figures are counted from it), bits 4-5 the SDRAM bank, bits 8-10 the SCLD 2's video mode (what the display fetches a line)
static void replay(const char* path) {
  static const int WORDS[8] = {0, 32, 64, 64, 128, 128, 256, 256};
  FILE* f = fopen(path, "rb"); if (!f) { perror(path); exit(2); }
  uint32_t r[3]; long sd = 0, wwait = 0, t0 = ticks, hits0 = 0, wait0 = 0, sd0 = 0, ww0 = 0; bool ran = false;
  while (fread(r, 4, 3, f) == 3) {
    int fl = r[2], bank = fl >> 4 & 3; uint32_t a = r[1];
    if (fl & 8) { t0 = ticks; hits0 = hits; wait0 = waitTicks; sd0 = sd; ww0 = wwait; maxWait = 0; ran = true; continue; }
    dispWords = WORDS[fl >> 8 & 7];
    idle(r[0]);
    int len = (fl & 2) ? 4 : 3;
    if (fl & 4) { idle(len * L()); continue; }
    Where w{0, false, false, 0, bank, a};
    if (bank == 0) w.ea = 0x10000 | (a & 0x7FFF); else if (bank == 3) w.ea = 0x600000 | a; else w.ea = 0x400000 | (a & 0x7FFFF);
    if (fl & 1) { long b = ticks; wr(w, a & 255); wwait += ticks - b - 3 * L(); }
    else { rd(w, len, -1, false); sd++; }
  }
  fclose(f);
  if (!ran) { printf("STUCK: no run phase\n"); exit(1); }
  printf("REPLAY ticks %ld sdreads %ld hits %ld readwait %ld writewait %ld max %ld late %ld gap %d\n", ticks - t0, sd - sd0, hits - hits0, waitTicks - wait0, wwait - ww0, maxWait, late, (int)m->gap_max);
}

int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  if (argc < 3) return 2;
  m = new Vtop; clk = new TwoClock<Vtop>(m, argc > 4 ? atoi(argv[4]) : 0, 0);
  m->rst_sd_n = 0; m->mrst = 1; m->eff = eff; idle(4); m->rst_sd_n = 1;
  int n = 0; while (!m->ready_m) { tick(); if (++n > 100000) { printf("STUCK: the SDRAM does not start\n"); return 1; } }
  std::string mode = argv[1];
  if (mode == "check") {
    rs = atoi(argv[2]) * 2654435761u + 1;
    preload(); idle(20); m->mrst = 0; idle(40);
    directed();
    printf("DIRECTED reads %ld hits %ld stale %ld wrong %ld\n", reads, hits, stale, wrong);
    randomly(argc > 3 ? atol(argv[3]) : 0);
    printf("CHECK reads %ld hits %ld stale %ld wrong %ld viol %u gap %d\n", reads, hits, stale, wrong, (unsigned)m->viol, (int)m->gap_max);
  } else {
    eff = argc > 3 ? atoi(argv[3]) : 2; m->eff = eff;
    m->mrst = 0; idle(40); while (ticks & 7) tick();
    replay(argv[2]);
  }
  delete m; return 0;
}
