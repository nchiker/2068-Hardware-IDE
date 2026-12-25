// Ours (step EB, fpga/ENGINE_MEMORY_BRIEF.md 7.1), MIT. The bench of the engine's buffer (ebuf_top.v): it plays the engine core (one request a tick, one read outstanding, as scld2_mc_mem), the CPU and the
// display, and keeps its own copy of video memory and of the CPU's RAM. Every word the engine reads and every byte the CPU reads is compared; video memory is compared at the end of every command and, whole, at
// the end of the run. Commands: random reads and writes on 8 to 48 words close together, overlapping copies (any byte offset), 16-colour dot copies, runs of reads; speeds 1x, 1x held, 2x, 4x, 8x; the display
// at 0, 32, 64 or 128 words a line; the CPU's own RAM traffic beside it; video memory changed by the CPU between two commands, the next command reading there first.
//   Vbench SEED COMMANDS [EDGE]    (EDGE 0-3: the SDRAM clock of each group of four on which clk_mach rises, harness.h)
// Output: EBUF commands C reads R writes W cpu P wrong X cpuwrong Y memwrong Z viol V late L gap G disp D dispwrong E. Exit 1 on any wrong, violation, late line, or a command that does not end (STUCK).
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <deque>
#include <vector>
#include <algorithm>
#include "Vtop.h"
#include "verilated.h"
#include "harness.h"

static Vtop* m; static TwoClock<Vtop>* clk;
static const uint32_t VWORDS = 1u << 17, VBASE = 0xC0000;      // video memory's words; its place in the chip model (bank 1, byte $100000)
static uint32_t vref[VWORDS]; static uint8_t ram[0x8000];
static long ticks = 0; static int eff = 0, held = 0;
static long nreads = 0, nwrites = 0, ncpu = 0, wrong = 0, cpuwrong = 0, memwrong = 0, late = 0, shown = 0, cmdNo = 0;
static uint32_t rs = 1; static uint32_t rnd(uint32_t n) { rs ^= rs << 13; rs ^= rs >> 17; rs ^= rs << 5; return rs % n; }
static uint32_t rnd32() { uint32_t a = rnd(0x10000), b = rnd(0x10000); return a << 16 | b; }

// ---- the engine
enum Kind { NOP, RD, WR, COPYW, RMW, PIX };
struct Op { Kind k; uint32_t a; int be; uint32_t val; int rsh; bool dn; int sn, dnib; };
static std::vector<Op> prog; static size_t pc = 0; static int phase = 0; static bool outst = false, running = false, startPulse = false;
static uint32_t expect = 0, expectAt = 0, sw0 = 0, sw1 = 0, lastRead[2] = {0, 0}, lastWrite = 0, lo = VWORDS, hi = 0; static bool wrote = false, readDn = false;
static uint32_t merge(uint32_t o, uint32_t n, int be) { for (int i = 0; i < 4; i++) if (be >> i & 1) o = (o & ~(0xFFu << (8 * i))) | (n & (0xFFu << (8 * i))); return o; }
static uint32_t nibShift(int n) { return 8 * (n >> 1) + ((n & 1) ? 0 : 4); }
static uint32_t wdata(const Op& o) {
  if (o.k == COPYW) return o.rsh ? (sw0 >> (8 * o.rsh)) | (sw1 << (32 - 8 * o.rsh)) : sw0;
  if (o.k == PIX) { uint32_t v = (sw0 >> nibShift(o.sn)) & 15; return (sw1 & ~(15u << nibShift(o.dnib))) | (v << nibShift(o.dnib)); }     // sw0 the source word, sw1 the destination just read
  if (o.k == RMW) return sw1 ^ o.val;
  return o.val;
}

// ---- the display (R3a): as scld2_disp, one word a tick, lines of 32, 64 or 128 words; it reads the top 4096 words of video memory, which no command writes, and every word is compared, in order
static const uint32_t DWORDS = 4096, DBASE = VWORDS - DWORDS;
static int dispWords = 0, dispLeft = 0, dispAt = 0;
static std::deque<uint32_t> dexp;
static long ndisp = 0, dispwrong = 0;
static int sampled = 0;

// ---- the sprites (R2): a row job of 4 words at a time, halves in turn, from the display's words (no command writes them); the job's words and the half before it are compared when it is answered
static long nspr = 0, sprwrong = 0, sprAt = 0; static int sprT = 0, sprB = 0, sprGap = 0; static bool sprOut = false; static uint32_t sprLine[2] = {0, 0}; static bool sprHas[2] = {false, false};
static void sprites() {
  if (sprOut && m->sp_rt == sprT) {
    sprOut = false; sprHas[sprB] = true; nspr++;
    for (int h = 0; h < 2; h++) for (int k = 0; k < 4 && sprHas[h]; k++) {
      m->sp_qa = h * 4 + k; m->eval(); uint32_t want = vref[sprLine[h] * 4 + k];
      if (m->sp_q != want && sprwrong++ < 8) printf("WRONG: command %ld tick %ld sprite word %d of half %d %08x, wants %08x\n", cmdNo, ticks, k, h, (unsigned)m->sp_q, want);
    }
    sprGap = rnd(24);
  } else if (sprOut && ticks - sprAt > 20000) { printf("STUCK: a sprite job, command %ld\n", cmdNo); exit(1); }
  if (!sprOut && dispWords) {
    if (sprGap) sprGap--;
    else { sprB = !sprB; sprLine[sprB] = DBASE / 4 + rnd(DWORDS / 4); sprHas[sprB] = false; sprT = !sprT; m->sp_b = sprB; m->sp_line = sprLine[sprB]; m->sp_t = sprT; sprOut = true; sprAt = ticks; }
  }
}

static void tick() {
  long line = ticks / 1792;
  if (ticks % 1792 == 0) { if (dispLeft) late++; dispLeft = (dispWords && line % 262 < 192) ? dispWords : 0; }
  sprites();
  m->sc_d_req = dispLeft > 0; m->sc_d_addr = DBASE + (((line % 262) * 128 + dispAt) & (DWORDS - 1));
  m->ph = ticks & 7; m->rslot_ev = eff && (ticks & 7) == 1;
  // the engine's request of this tick
  m->start = startPulse; m->m_req = 0; m->m_we = 0; const Op* o = 0; bool write = false;
  if (running && !startPulse && !outst && pc < prog.size()) {
    o = &prog[pc];
    if (o->k != NOP) {
      write = o->k == WR || o->k == COPYW || ((o->k == RMW || o->k == PIX) && phase == 2);
      m->m_req = 1; m->m_we = write; m->m_addr = o->a; m->m_be = write ? o->be : 15; m->m_wdata = write ? wdata(*o) : 0;
    }
  }
  m->eval();
  bool ack = m->sc_d_ack, acc = m->m_req && m->m_ack; uint32_t wd = m->m_wdata;
  uint64_t mc = clk->mach_clocks;
  do { sampled = m->fast4 ? m->fast_b : m->ram_q; clk->step_sd(); } while (clk->mach_clocks == mc);
  if (ack) { dispLeft--; dispAt = (dispAt + 1) & 127; dexp.push_back(vref[m->sc_d_addr]); }
  if (m->sc_d_rvalid) {
    ndisp++;
    if (dexp.empty()) { if (dispwrong++ < 8) printf("WRONG: command %ld tick %ld a display word nobody asked for\n", cmdNo, ticks); }
    else { if (m->sc_d_rdata != dexp.front()) { if (dispwrong++ < 8) printf("WRONG: command %ld tick %ld display word %08x, wants %08x\n", cmdNo, ticks, (unsigned)m->sc_d_rdata, dexp.front()); } dexp.pop_front(); }
  }
  startPulse = false;
  if (o && o->k == NOP) pc++;
  if (acc) {
    if (write) {
      vref[o->a] = merge(vref[o->a], wd, o->be); nwrites++; lastWrite = o->a; wrote = true; lo = std::min(lo, o->a); hi = std::max(hi, o->a); phase = 0; pc++;
    } else {
      outst = true; expect = vref[o->a]; expectAt = o->a; readDn = o->dn; nreads++; lastRead[1] = lastRead[0]; lastRead[0] = o->a;
      if (o->k == RD) pc++; else phase = 1;
    }
  }
  if (m->m_rvalid) {
    if (!outst) { wrong++; if (shown++ < 8) printf("WRONG: command %ld tick %ld a word with no read waiting\n", cmdNo, ticks); }
    else {
      uint32_t got = m->m_rdata;
      if (got != expect) { wrong++; if (shown++ < 8) printf("WRONG: command %ld tick %ld word %05x gives %08x, memory has %08x\n", cmdNo, ticks, expectAt, got, expect); }
      if (readDn) { sw1 = sw0; sw0 = got; } else { sw0 = sw1; sw1 = got; }
      outst = false; if (phase == 1) phase = 2;
    }
  }
  m->ext_rd = 0; m->ext_wr = 0; m->bd_we = 0;
  ticks++;
}
static void idle(long n) { while (n-- > 0) tick(); }
static int L() { return 8 >> eff; }

// ---- the CPU (as buf_bench.cpp): a read or write of its RAM (bank 0) or of video memory (bank 1), with the port's waits
static int rd(uint32_t ea) {
  m->ext_addr = ea; m->ext_rd = 1; m->eval(); int l = L(), n = 0, byte;
  for (;;) {
    m->eval();
    if (n >= 2 * l - 1 && (eff == 0 || !m->rd_wait)) { tick(); byte = sampled; break; }
    tick(); if (++n > 2000) { printf("STUCK: a CPU read, command %ld\n", cmdNo); exit(1); }
  }
  for (int k = 0; k < l; k++) tick();
  ncpu++; return byte;
}
static void wr(uint32_t ea, int v) {
  int l = L(), n = 0;
  m->ext_addr = ea; m->ext_wdata = v;
  for (;;) {
    if (n == l) m->ext_wr = 1;
    m->eval();
    if (n >= 2 * l - 1 && !m->wr_wait) { tick(); break; }
    tick(); if (++n > 2000) { printf("STUCK: a CPU write, command %ld\n", cmdNo); exit(1); }
  }
  for (int k = 0; k < l; k++) tick();
  ncpu++;
}
static void cpuRam() {
  uint32_t a = rnd(0x8000);
  if (rnd(3)) { int b = rd(0x10000 | a); if (b != ram[a]) { cpuwrong++; if (shown++ < 8) printf("WRONG: command %ld CPU byte %04x gives %02x, has %02x\n", cmdNo, a, b, ram[a]); } }
  else { int v = rnd(256); wr(0x10000 | a, v); ram[a] = v; }
}

static uint32_t chip(uint32_t w) { m->bd_word = w; m->eval(); return m->bd_q; }

// ---- the commands
static void gap(uint32_t n) { while (n-- > 0) prog.push_back({NOP, 0, 0, 0, 0, false, 0, 0}); }
static void randomOps(uint32_t base) {
  uint32_t span = 8 + rnd(41), a = base, n = 100 + rnd(300);
  for (uint32_t i = 0; i < n; i++) {
    a = rnd(4) == 0 ? base + rnd(span) : base + (a - base + (rnd(2) ? 1 : span - 1)) % span;
    uint32_t t = rnd(20); bool dn = rnd(2);
    if (t < 8) prog.push_back({RD, a, 15, 0, 0, dn, 0, 0});
    else if (t < 14) prog.push_back({WR, a, (int)(1 + rnd(15)), rnd32(), 0, false, 0, 0});
    else if (t < 17) prog.push_back({RMW, a, (int)(1 + rnd(15)), rnd32(), 0, false, 0, 0});
    else gap(rnd(8) == 0 ? 5 + rnd(30) : 1 + rnd(3));
  }
}
// a copy as the core's loop: bytes, overlapping, any offset, rows 128 words apart
static void copy(uint32_t base) {
  int x = rnd(60), dx = rnd(3) == 0 ? rnd(200) : (int)rnd(41) - 20, dy = rnd(4) == 0 ? 0 : (int)rnd(5) - 2; int wb = 1 + rnd(120), rows = 1 + rnd(12);
  bool back = dx > 0, down = dy > 0;
  uint32_t S = base * 4 + 2048 + 100 + x, D = S + dy * 512 + dx;
  for (int r = 0; r < rows; r++) {
    int rr = down ? rows - 1 - r : r; uint32_t s = S + rr * 512, d = D + rr * 512;
    uint32_t dw0 = d >> 2, dw1 = (d + wb - 1) >> 2, nw = dw1 - dw0 + 1; int rsh = ((int)(s - (d & 3)) % 4 + 4) % 4; int fm = (15 << (d & 3)) & 15, lm = 15 >> (3 - ((d + wb - 1) & 3));
    uint32_t src = (s - (d & 3)) >> 2;
    gap(4);
    prog.push_back({RD, back ? src + nw : src, 15, 0, 0, back, 0, 0});
    for (uint32_t j = 0; j < nw; j++) {
      uint32_t i = back ? nw - 1 - j : j;
      prog.push_back({RD, back ? src + i : src + i + 1, 15, 0, 0, back, 0, 0});
      gap(1);
      int be = 15; if (i == 0) be &= fm; if (i == nw - 1) be &= lm;
      prog.push_back({COPYW, dw0 + i, be, 0, rsh, false, 0, 0});
    }
    gap(4);
  }
}
// a 16-colour copy dot by dot: read the source word, read the destination word, write it with one dot changed
static void pixels(uint32_t base) {
  int dx = rnd(3) == 0 ? rnd(100) : (int)rnd(21) - 10, dy = rnd(3) == 0 ? 0 : (int)rnd(3) - 1; int n = 1 + rnd(80), rows = 1 + rnd(5); bool back = dx > 0, down = dy > 0;
  uint32_t S = base * 8 + 2048 + rnd(60), D = S + dy * 1024 + dx;
  for (int r = 0; r < rows; r++) {
    int rr = down ? rows - 1 - r : r; gap(9);
    for (int q = 0; q < n; q++) {
      int i = back ? n - 1 - q : q; uint32_t s = S + rr * 1024 + i, d = D + rr * 1024 + i;
      prog.push_back({RD, s >> 3, 15, 0, 0, false, 0, 0});
      prog.push_back({PIX, d >> 3, 1 << ((d & 7) >> 1), 0, 0, false, (int)(s & 7), (int)(d & 7)});
    }
    gap(4);
  }
}
// runs of reads and writes one word after another, both ways, with nothing between
static void streams(uint32_t base) {
  for (int k = 0, n = 2 + rnd(6); k < n; k++) {
    uint32_t len = 4 + rnd(40), a = base + rnd(32); bool down = rnd(2), write = rnd(3) == 0;
    for (uint32_t i = 0; i < len; i++) { uint32_t w = down ? a + len - 1 - i : a + i; if (write) prog.push_back({WR, w, rnd(4) ? 15 : (int)(1 + rnd(15)), rnd32(), 0, false, 0, 0}); else prog.push_back({RD, w, 15, 0, 0, down, 0, 0}); }
    if (rnd(2)) gap(rnd(12));
  }
}

static void command(bool again) {
  static uint32_t base = 1024; static const int WORDS[4] = {0, 32, 64, 128};
  // a new speed and display load, with nothing running
  int s = rnd(5); while (ticks & 7) tick(); held = s == 1; eff = s < 2 ? 0 : s - 1; m->eff = eff; m->sc_hold = held; dispWords = WORDS[rnd(4)]; idle(16);
  prog.clear(); pc = 0; phase = 0; lo = VWORDS; hi = 0; wrote = false;
  if (!again) base = 1024 + rnd(VWORDS - 8192);
  else {
    // the CPU changes the words last read, and the command reads them first
    for (int i = 0; i < 2; i++) { uint32_t w = lastRead[i], b = rnd(4); int v = rnd(256); wr(0x400000 | (w * 4 + b), v); vref[w] = merge(vref[w], (uint32_t)v << (8 * b), 1 << b); prog.push_back({RD, w, 15, 0, 0, false, 0, 0}); }
  }
  switch (rnd(4)) { case 0: randomOps(base); break; case 1: copy(base); break; case 2: pixels(base); break; default: streams(base); }
  bool busy = !held && rnd(2);
  startPulse = true; running = true; tick();
  long since = ticks; size_t at = 0;
  while (pc < prog.size() || outst) {
    if (busy) cpuRam(); else tick();
    if (pc != at) { at = pc; since = ticks; } else if (ticks - since > 200000) { printf("STUCK: command %ld does not go on at op %zu\n", cmdNo, pc); exit(1); }
  }
  // the core waits at DONE until m_idle
  for (long n = 0; !m->m_idle; n++) { tick(); if (n > 200000) { printf("STUCK: command %ld does not end\n", cmdNo); exit(1); } }
  running = false;
  if (wrote) {
    // straight after "free" the CPU reads the last word written (LEAPNEXT_CHANGES row 8)
    uint32_t b = rnd(4); int got = rd(0x400000 | (lastWrite * 4 + b)), want = (vref[lastWrite] >> (8 * b)) & 255;
    if (got != want) { memwrong++; if (shown++ < 8) printf("WRONG: command %ld byte %u of word %05x straight after the end gives %02x, wants %02x\n", cmdNo, b, lastWrite, got, want); }
    idle(16);
    for (uint32_t w = lo; w <= hi; w++) if (chip(VBASE + w) != vref[w]) { memwrong++; if (shown++ < 8) printf("WRONG: command %ld word %05x in memory %08x, wants %08x\n", cmdNo, w, chip(VBASE + w), vref[w]); vref[w] = chip(VBASE + w); }
  }
}

int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  if (argc < 3) { fprintf(stderr, "usage: Vbench SEED COMMANDS [EDGE]\n"); return 2; }
  rs = atoi(argv[1]) * 2654435761u + 1; long commands = atol(argv[2]);
  m = new Vtop; clk = new TwoClock<Vtop>(m, argc > 3 ? atoi(argv[3]) : 0, 0);
  m->rst_sd_n = 0; m->mrst = 1; idle(4); m->rst_sd_n = 1;
  for (long n = 0; !m->ready_m; n++) { tick(); if (n > 100000) { printf("STUCK: the SDRAM does not start\n"); return 1; } }
  for (uint32_t w = 0; w < VWORDS; w++) { vref[w] = rnd32(); m->bd_we = 1; m->bd_word = VBASE + w; m->bd_din = vref[w]; tick(); }
  for (uint32_t a = 0; a < 0x8000; a += 4) { uint32_t v = rnd32(); m->bd_we = 1; m->bd_word = a >> 2; m->bd_din = v; tick(); for (int i = 0; i < 4; i++) ram[a + i] = v >> (8 * i); }
  m->mrst = 0; idle(64);
  for (cmdNo = 0; cmdNo < commands; cmdNo++) {
    command(cmdNo > 0 && rnd(3) == 0);
    if (wrong + cpuwrong + memwrong + dispwrong + sprwrong > 20) break;                        // enough to say it
  }
  dispWords = 0; idle(2000);
  if (!dexp.empty()) { dispwrong++; printf("WRONG: at the end %zu display words have not come back\n", dexp.size()); }
  for (uint32_t w = 0; w < VWORDS; w++) if (chip(VBASE + w) != vref[w]) { memwrong++; if (shown++ < 8) printf("WRONG: at the end word %05x in memory %08x, wants %08x\n", w, chip(VBASE + w), vref[w]); }
  printf("EBUF commands %ld reads %ld writes %ld cpu %ld wrong %ld cpuwrong %ld memwrong %ld viol %u late %ld gap %d disp %ld dispwrong %ld spr %ld sprwrong %ld\n", cmdNo, nreads, nwrites, ncpu, wrong, cpuwrong, memwrong, (unsigned)m->viol, late, (int)m->gap_max, ndisp, dispwrong, nspr, sprwrong);
  bool bad = wrong || cpuwrong || memwrong || dispwrong || sprwrong || !ndisp || !nspr || m->viol || late || m->gap_max >= 1757;
  delete m; return bad ? 1 : 0;
}
