// Ours (connected stage C2, fpga/SCLD2_CONNECT_BRIEF.md 7), MIT. The Verilator bench of part C2 (tests/fpga-scld2c.mjs): scld2_conn (the engine, the registers and palette, the records, the display and the engine's SDRAM client, c2_top.v) with
// a CPU model, the stock pixel stream and a memory model, against core/scld2.js through a sequence file (fpga/sim/scld2/engine-ref.mjs's format: "A op reg val gap hold cls P tally", "K hashes" after a command; here also "S n" and its "K").
//   Vbench SEQ.TXT MEM.BIN [--model A|B] [--seed N] [--plant SLOTPRI] [--dump PREFIX] [--cmds]
// The CPU model presents each access gap clocks (at least 12) after the previous one, holds it to c_ack, takes a read's c_rdata the clock after c_ack (J3) and checks that c_wait is high in every clock from the second to c_ack of a held access.
// A $52 read is a poll: while its busy bit is set it is presented again after 16 clocks (the engine is slower than the pace once it works through the memory's slot, difference SC4); the other bits are compared. A command's end is the fall of run;
// the state (pictures, records, windows) is compared with the K line once the engine's job register is empty. The memory model: one slot every 8 clocks (clock % 8 == 3), every 20th taken by refresh (model B also loses a slot in 4 at random),
// the display first, then the engine (SLOTPRI: the engine first); a read's word comes back 15 clocks later (B: 12-24, in order a port). The stream runs all the time (one pixel every 2 clocks, 896 x 262, as c1_bench.cpp);
// at an "S n" item, once the engine is idle, the frame two frames on is written to PREFIX.n.bin (640 x 240 x 3) and the K line is compared.
// Output: FAIL kind cmd=k access=i item=j ..., CMD lines, "LATE n", "CLOCKS n", "RESULT fails=n".
#include "Vc2_top.h"
#include "Vc2_top___024root.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <string>
#include <vector>
#include <deque>
// sd_wa: {the word again for byte lanes 3, 2, 1, half, word} (ts_sdram.v's copies)
#define SDWA(h, k) ((h) * 4 + (k) + (k) * 0xA8)
#include <algorithm>

struct Access { char op; int reg; int val; int gap; int hold; char cls; int P; int tally; int kline = -1; };
static std::vector<Access> acc;
static std::vector<std::vector<uint32_t>> khash;
static uint8_t mem[524288];
static const int PICTURE_BYTES = 196608;
struct Geom { int w, h, lb, cols, rows; };
static Geom geom(int mode) { static const Geom g[7] = {{256, 192, 128, 32, 24}, {256, 192, 128, 32, 24}, {256, 192, 256, 32, 24}, {512, 192, 256, 64, 24}, {512, 192, 512, 64, 24}, {512, 384, 256, 64, 48}, {512, 384, 512, 64, 48}}; return g[mode]; }
static uint32_t fnv(const uint8_t* a, size_t n, uint32_t h = 0x811C9DC5u) { for (size_t i = 0; i < n; i++) h = (h ^ a[i]) * 0x01000193u; return h; }
static uint32_t fnv1(uint32_t h, uint8_t b) { return (h ^ b) * 0x01000193u; }
static Vc2_top* top; static VerilatedContext* ctx;
#define ROOT(x) top->rootp->c2_top__DOT__u_conn__DOT__##x
static uint8_t wbyte(int i) { return ROOT(u_e2__DOT__u_front__DOT__wm)[i]; }
static uint32_t recw(int c) { return c < 1024 ? ROOT(u_rec__DOT__ram00)[c] : c < 2048 ? ROOT(u_rec__DOT__ram01)[c - 1024] : ROOT(u_rec__DOT__ram02)[c - 2048]; }
static void state_hashes(int mode, std::vector<uint32_t>& h) {
  Geom g = geom(mode); h.clear();
  for (int p = 0; p < 2; p++) for (int y = 0; y < g.h; y++) h.push_back(fnv(mem + p * PICTURE_BYTES + y * g.lb, g.lb));
  uint32_t rest = 0x811C9DC5u;
  for (int p = 0; p < 2; p++) rest = fnv(mem + p * PICTURE_BYTES + g.h * g.lb, PICTURE_BYTES - g.h * g.lb, rest);
  h.push_back(fnv(mem + 2 * PICTURE_BYTES, 524288 - 2 * PICTURE_BYTES, rest));
  // records: picture 0 from the RTL; picture 1 stays cleared (the script never draws to it)
  auto recs = [&](int p, int from, int to) { uint32_t x = 0x811C9DC5u; for (int c = from; c < to; c++) { uint32_t r = p == 0 ? recw(c) : (7u << 8); x = fnv1(x, r & 255); x = fnv1(x, (r >> 8) & 255); x = fnv1(x, (((r >> 16) & 1) << 2) | (((r >> 17) & 1) << 3)); } return x; };
  for (int p = 0; p < 2; p++) for (int r = 0; r < g.rows; r++) h.push_back(recs(p, r * g.cols, (r + 1) * g.cols));
  for (int p = 0; p < 2; p++) h.push_back(recs(p, g.cols * g.rows, 3072));
  for (int n = 0; n < 8; n++) { uint32_t x = 0x811C9DC5u; for (int i = 0; i < 16; i++) x = fnv1(x, wbyte(n * 16 + i)); h.push_back(x); }
}
static std::string describe(int mode, size_t j) {
  Geom g = geom(mode); char b[160]; size_t k = j;
  for (int p = 0; p < 2; p++) { if (k < (size_t)g.h) { snprintf(b, sizeof b, "picture %d row %zu", p, k); return b; } k -= g.h; }
  if (k == 0) return "video memory outside the pictures"; k--;
  for (int p = 0; p < 2; p++) { if (k < (size_t)g.rows) { snprintf(b, sizeof b, "records %d row %zu", p, k); return b; } k -= g.rows; }
  for (int p = 0; p < 2; p++) { if (k == 0) { snprintf(b, sizeof b, "records %d beyond the mode's cells", p); return b; } k--; }
  snprintf(b, sizeof b, "window %zu bytes", k); return b;
}
static void dump_state(const char* file) {
  FILE* f = fopen(file, "wb"); if (!f) return;
  fwrite(mem, 1, sizeof mem, f);
  for (int p = 0; p < 2; p++) for (int c = 0; c < 3072; c++) { uint32_t r = p == 0 ? recw(c) : (7u << 8); uint8_t t[3] = {(uint8_t)r, (uint8_t)(r >> 8), (uint8_t)((((r >> 16) & 1) << 2) | (((r >> 17) & 1) << 3))}; fwrite(t, 1, 3, f); }
  for (int i = 0; i < 128; i++) fputc(wbyte(i), f);
  fclose(f);
}
static uint64_t rng_s = 1;
static uint32_t rnd() { rng_s ^= rng_s << 13; rng_s ^= rng_s >> 7; rng_s ^= rng_s << 17; return (uint32_t)(rng_s >> 11); }

int main(int argc, char** argv) {
  if (argc < 3) { fprintf(stderr, "usage: Vbench SEQ MEM [--model A|B] [--seed N] [--plant SLOTPRI] [--dump PREFIX] [--cmds]\n"); return 2; }
  char model = 'A'; std::string dumpPrefix = "dump"; bool cmdsOut = false, slotpri = false;
  for (int i = 3; i < argc; i++) {
    std::string a = argv[i];
    if (a == "--model" && i + 1 < argc) model = argv[++i][0];
    else if (a == "--seed" && i + 1 < argc) rng_s = strtoull(argv[++i], 0, 10) * 2654435761ull + 88172645463325252ull;
    else if (a == "--dump" && i + 1 < argc) dumpPrefix = argv[++i];
    else if (a == "--cmds") cmdsOut = true;
    else if (a == "--plant" && i + 1 < argc) { std::string p = argv[++i]; if (p == "SLOTPRI") slotpri = true; }
  }
  { FILE* f = fopen(argv[1], "r"); if (!f) { fprintf(stderr, "no %s\n", argv[1]); return 2; }
    static char line[1 << 22];
    while (fgets(line, sizeof line, f)) {
      if (line[0] == 'A') { Access a; char op, cls; if (sscanf(line, "A %c %d %d %d %d %c %d %d", &op, &a.reg, &a.val, &a.gap, &a.hold, &cls, &a.P, &a.tally) != 8) { fprintf(stderr, "bad line\n"); return 2; } a.op = op; a.cls = cls; acc.push_back(a); }
      else if (line[0] == 'S') { Access a; a.op = 'S'; a.reg = atoi(line + 2); a.val = 0; a.gap = 0; a.hold = 0; a.cls = '-'; a.P = 0; a.tally = 0; acc.push_back(a); }
      else if (line[0] == 'K') { std::vector<uint32_t> v; char* p = line + 1; while (*p) { char* e; unsigned long x = strtoul(p, &e, 10); if (e == p) break; v.push_back((uint32_t)x); p = e; } khash.push_back(v); acc.back().kline = (int)khash.size() - 1; }
    }
    fclose(f); }
  { FILE* f = fopen(argv[2], "rb"); if (!f || fread(mem, 1, sizeof mem, f) != sizeof mem) { fprintf(stderr, "no %s\n", argv[2]); return 2; } fclose(f); }
  ctx = new VerilatedContext; top = new Vc2_top{ctx};
  auto tick = [&]() { top->clk = 1; top->eval(); top->clk = 0; top->eval(); };
  top->clk = 0; top->rst = 1; top->c_req = 0; top->c_we = 0; top->c_reg = 0; top->c_wdata = 0; top->s_valid = 0; top->frame_tick = 0; top->line_in = 0; top->clk_sd = 0; top->ej_tk = 0; top->er_t = 0; top->sd_wa = 0; top->sd_rwe = 0; top->sd_ra = 0; top->sd_rd = 0; top->d_ack = 0; top->d_rvalid = 0; top->d_rdata = 0;
  top->eval();
  const uint64_t START = 400, HANG = 400000000ULL;
  size_t ai = 0; bool active = false; uint64_t present = 0, prevPerf = START, pollAt = 0;
  int fails = 0, cmdIndex = -1, mode = 0;
  struct Q { uint64_t at; uint32_t data; }; std::deque<Q> dq; struct R { uint64_t at; int h; uint32_t w[4]; }; std::deque<R> eq; uint64_t dLast = 0, eLast = 0; long slotN = 0;
  bool readPending = false; uint64_t readAt = 0; int readVal = 0, readReg = 0; size_t readItem = 0;
  struct Cur { bool on = false; size_t i = 0; uint64_t c0 = 0; char cls = '-'; int P = 0, tally = 0, no = 0; bool rdone = false, cmp = false; uint64_t R = 0; int cmd = 0; int mode = 0; } cur;
  uint64_t sclk = 0; long frameNo = 0; int curLine = 0, curCol = 0;
  std::vector<uint8_t> frame(640 * 240 * 3, 0); long snapTarget = -1; int snapNo = 0; bool snapActive = false;
  std::vector<uint32_t> hv;
  uint64_t waitFrom = 0; bool inHeld = false;
  auto fail = [&](const char* kind, const std::string& what, int cmdNo, int item) { printf("FAIL %s cmd=%d access=%d item=%d %s\n", kind, cmdNo, (int)ai, item, what.c_str()); fails++; dump_state((dumpPrefix + ".state.bin").c_str()); };
  auto compareState = [&](size_t idx, int m, const char* where) -> bool {
    state_hashes(m, hv);
    const Access& ca = acc[idx];
    if (ca.kline >= 0) { const auto& e = khash[ca.kline]; for (size_t j = 0; j < e.size() && j < hv.size(); j++) if (e[j] != hv[j]) {
      std::string d = describe(m, j); const char* kind = d.rfind("picture", 0) == 0 ? "picture" : d.rfind("records", 0) == 0 ? "record" : d.rfind("window", 0) == 0 ? "window" : "memory";
      fail(kind, d + " (" + where + ")", cmdIndex, (int)j); return false; } }
    return true;
  };
  uint64_t now = 0;
  for (now = 0;; now++) {
    top->rst = now < 8;
    // ---- the stream: one pixel every 2 clocks from clock 8
    top->s_valid = 0; top->frame_tick = 0;
    if (now >= 8) {
      if ((sclk & 1) == 0) {
        uint64_t k = sclk / 2; int line = (int)((k / 896) % 262), col = (int)(k % 896); curLine = line; curCol = col;
        top->s_valid = 1; top->s_line = line; top->s_col = col; top->s_c = (7 * line + 3 * col + line / 8) & 15;
        if (line == 0 && col == 0) { top->frame_tick = 1; frameNo = (long)(k / (896 * 262)); }
      }
      top->line_in = curLine;
    }
    // ---- the CPU presents the next access
    if (!active && !cur.cmp && !snapActive && ai < acc.size() && acc[ai].op != 'S' && now >= START + 8 && !readPending && now >= prevPerf + (uint64_t)std::max(acc[ai].gap, 12) && now >= pollAt) {
      present = now; active = true; const Access& a = acc[ai]; inHeld = false;
      top->c_req = 1; top->c_we = a.op == 'W'; top->c_reg = a.reg - 0x40; top->c_wdata = a.op == 'W' ? a.val : 0;
    }
    // ---- the memory's answers due now
    top->d_rvalid = 0; top->d_rdata = 0; top->d_ack = 0;
    if (!dq.empty() && dq.front().at <= now) { top->d_rvalid = 1; top->d_rdata = dq.front().data; dq.pop_front(); }
    if (!eq.empty() && eq.front().at <= now) {      // a line read: four words into the engine's read line, then er_t
      for (int k = 0; k < 4; k++) { top->sd_rwe = 1; top->sd_ra = eq.front().h * 4 + k; top->sd_rd = eq.front().w[k]; top->eval(); top->clk_sd = 1; top->eval(); top->clk_sd = 0; top->eval(); }
      top->sd_rwe = 0; top->er_t = !top->er_t; eq.pop_front(); }
    top->eval();
    // ---- the memory slot
    if ((now % 8) == 3 && now >= 8) {
      slotN++;
      bool lose = (slotN % 20) == 19 || (model == 'B' && (rnd() % 4) == 0);
      if (!lose) {
        bool job = top->ej_t != top->ej_tk;
        bool useE = slotpri ? job : (!top->d_req && job);
        if (!useE && top->d_req) {
          top->d_ack = 1; top->eval(); uint32_t a = top->d_addr; uint32_t w = (a < 131072) ? (mem[a * 4] | (mem[a * 4 + 1] << 8) | (mem[a * 4 + 2] << 16) | ((uint32_t)mem[a * 4 + 3] << 24)) : 0;
          uint64_t lat = model == 'B' ? 12 + rnd() % 13 : 15; uint64_t at = now + lat; if (at <= dLast) at = dLast + 1; dLast = at; dq.push_back({at, w});
        } else if (useE) {
          uint32_t a = top->ej_line * 4u; int h = top->ej_h;
          if (top->ej_we) { top->sd_wa = SDWA(h, 0); top->eval(); top->clk_sd = 1; top->eval(); top->clk_sd = 0; top->eval();      // the port's clock after it names the half: the enables are registered
            for (int k = 0; k < 4; k++) { top->sd_wa = SDWA(h, k); top->eval(); for (int l = 0; l < 4; l++) if ((top->sd_wm >> l) & 1) mem[(a + k) * 4 + l] = (top->sd_wq >> (8 * l)) & 255; } }
          else { R r; r.h = h; for (int k = 0; k < 4; k++) { uint32_t x = a + k; r.w[k] = (x < 131072) ? (mem[x * 4] | (mem[x * 4 + 1] << 8) | (mem[x * 4 + 2] << 16) | ((uint32_t)mem[x * 4 + 3] << 24)) : 0; }
            uint64_t lat = model == 'B' ? 12 + rnd() % 13 : 15; r.at = now + lat; if (r.at <= eLast) r.at = eLast + 1; eLast = r.at; eq.push_back(r); }
          top->ej_tk = top->ej_t;
        }
      }
    }
    // ---- the CPU access
    if (active && top->c_ack) {
      const Access& a = acc[ai]; uint64_t hold = now - present;
      if (hold >= 1 && !top->c_wait) { fail("wait", "c_wait is low in the clock c_ack ends a held access of register " + std::to_string(a.reg), cmdIndex, 0); break; }
      if (a.op == 'R') { readPending = true; readAt = now + 1; readReg = a.reg; readItem = ai; }
      // protocol: c_wait is high from the clock after the presentation to the ack's clock
      if (a.op == 'W' && a.reg == 0x41) { mode = (a.val >= 1 && a.val <= 6) ? a.val : 0; }
      if (a.op == 'W' && a.reg == 0x52 && a.val != 0) {
        cmdIndex++; cur = Cur(); cur.on = true; cur.i = ai; cur.c0 = now; cur.cls = a.cls; cur.P = a.P; cur.tally = a.tally; cur.no = cmdIndex; cur.cmd = a.val; cur.mode = mode;
        if (a.cls == 'r') { cur.cmp = false; }
      }
      (void)hold;
      prevPerf = now; active = false; if (a.op != 'R') ai++;
      top->c_req = top->c_req;   // stays high through this clock's edge
    } else if (active) {
      uint64_t k = now - present;
      if (k >= 1 && !top->c_wait) { fail("wait", "c_wait is low " + std::to_string(k) + " clocks into a held access of register " + std::to_string(acc[ai].reg), cmdIndex, 0); break; }
    }
    // ---- a read's data, the clock after c_ack (J3)
    if (readPending && now == readAt) {
      readPending = false; const Access& a = acc[readItem]; int rv = top->c_rdata;
      if (top->c_wait && !(active)) { fail("wait", "c_wait still high where c_rdata is taken (register " + std::to_string(a.reg) + ")", cmdIndex, 0); break; }
      int exp = a.val, got = rv;
      if (a.reg == 0x52) {
        if (got & 0x80) { pollAt = now + 16; /* busy: present the same read again */ }
        else { exp &= 0x7F; got &= 0x7F; if (exp != got) { fail("read", "reg 82 read " + std::to_string(rv) + ", the reference " + std::to_string(a.val), cmdIndex, 0); break; } ai++; }
      } else {
        if (exp != got) { fail("read", "reg " + std::to_string(a.reg) + " read " + std::to_string(rv) + ", the reference " + std::to_string(a.val), cmdIndex, 0); break; }
        ai++;
      }
    }
    // ---- the command's end
    if (cur.on) {
      if (cur.cls == 'c' && !cur.rdone && now == cur.c0 + 1 && !top->dbg_run) { fail("run", "run is not high the clock after the command write", cmdIndex, 0); break; }
      if (cur.cls == 'c' && !cur.rdone && now > cur.c0 + 1 && !top->dbg_run) {
        cur.rdone = true; cur.R = now - cur.c0; cur.cmp = true;
        if ((int)top->dbg_tally != cur.tally) { fail("tally", "tally " + std::to_string(top->dbg_tally) + " expected " + std::to_string(cur.tally), cmdIndex, 0); break; }
        if (cmdsOut) printf("CMD %d cmd=%d mode=%d P=%d R=%llu tally=%d\n", cmdIndex, cur.cmd, cur.mode, cur.P, (unsigned long long)cur.R, cur.tally);
      }
      if (cur.cls == 'r' && !cur.rdone && now == cur.c0 + 1) { cur.rdone = true; cur.cmp = true; if (top->dbg_busy || top->dbg_run) { fail("P", "busy or run after a refused command", cmdIndex, 0); break; } }
      if (cur.cls == 's' && !cur.rdone) { cur.rdone = true; }
      if (cur.cmp && top->ej_t == top->ej_tk && eq.empty()) { cur.cmp = false; if (!compareState(cur.i, cur.mode, "after the command")) break; }
      if (cur.cls == 'c' && !cur.rdone && now - cur.c0 > 200000000ULL) { fail("hang", "run has not fallen", cmdIndex, 0); break; }
    }
    // ---- a snapshot item: the engine idle, then the frame two frames on
    if (!active && !cur.cmp && !snapActive && !readPending && ai < acc.size() && acc[ai].op == 'S' && now >= START + 8 && !top->dbg_run && !top->dbg_busy && top->ej_t == top->ej_tk && eq.empty() && now >= pollAt) {
      if (!compareState(ai, mode, "at the snapshot")) break;
      snapActive = true; snapNo = acc[ai].reg; snapTarget = frameNo + 2;
    }
    // ---- the output pixel
    if (top->r_valid && top->r_line >= 16 && top->r_line < 256 && top->r_col >= 64 && top->r_col < 704 && snapActive && frameNo == snapTarget) {
      size_t o = ((size_t)(top->r_line - 16) * 640 + (top->r_col - 64)) * 3; uint32_t c = top->r_rgb;
      frame[o] = (c >> 16) & 255; frame[o + 1] = (c >> 8) & 255; frame[o + 2] = c & 255;
    }
    if (snapActive && frameNo == snapTarget + 1) {          // the frame has ended
      char nm[300]; snprintf(nm, sizeof nm, "%s.%d.bin", dumpPrefix.c_str(), snapNo); FILE* f = fopen(nm, "wb"); fwrite(frame.data(), 1, frame.size(), f); fclose(f);
      printf("SNAP %d late=%d\n", snapNo, (int)top->late_lines); snapActive = false; ai++;
    }
    if (now >= 8) sclk++;
    tick();
    if (!active && top->c_req) { top->c_req = 0; top->eval(); }
    if (active == false && ai < acc.size() && false) {}
    if (ai >= acc.size() && !active && !cur.cmp && !snapActive && !readPending && now > prevPerf + 50) break;
    if (fails) break;
    if (now > HANG) { printf("FAIL hang\n"); fails++; break; }
  }
  printf("CLOCKS %llu\n", (unsigned long long)now);
  printf("LATE %d\n", (int)top->late_lines);
  printf("RESULT fails=%d\n", fails);
  delete top; delete ctx;
  return fails ? 1 : 0;
}
