// Ours (engine core measurement, fpga/ENGINE_BRIEF.md sections 5 and 6), MIT. The Verilator bench: a CPU model that replays a sequence file (made by engine-ref.mjs from core/scld2.js) with the replay rule of
// 6.1, memory models A (zero wait), B (random stalls) and C (a job holds the port 4 clocks), the record RAM (8,192 x 18), the covered map and its recompute (from the front's own window array), and the checks.
//   Vbench SEQ.TXT MEM.BIN [--model A|B|C] [--seed N] [--lose-write] [--dump FILE] [--stats] [--free] [--dumpall] [--hang CLOCKS]
// --free: nothing is compared with the reference (a sequence that stops a FILL at a clock of the test's own choosing); each read prints `READ reg value`. --dumpall: the state is dumped at the end too.
// The first difference is printed (FAIL kind ... cmd=K access=I item=J) and the whole state is dumped; the exit code is 1. A clean run prints `RESULT fails=0 late=...` and, with --stats, the throughput rows.
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <string>
#include <vector>
#include <map>
#include "Vengine_top.h"
#include "Vengine_top___024root.h"
#include "verilated.h"

struct Access { char op; int reg; int val; int gap; int hold; char cls; int P; int tally; int kline = -1; };
static std::vector<Access> acc;
static std::vector<std::vector<uint32_t>> khash;     // hash lists of the K lines
static uint8_t mem[524288];
static uint32_t rec[8192];                            // 18-bit records, {picture, cell}
static uint8_t cov[4096]; static bool any_cov = false;

static const int PICTURE_BYTES = 196608;
struct Geom { int w, h, lb, cols, rows; };
static Geom geom(int mode) { static const Geom g[7] = {{256, 192, 128, 32, 24}, {256, 192, 128, 32, 24}, {256, 192, 256, 32, 24}, {512, 192, 256, 64, 24}, {512, 192, 512, 64, 24}, {512, 384, 256, 64, 48}, {512, 384, 512, 64, 48}}; return g[mode]; }
static uint32_t fnv(const uint8_t* a, size_t n, uint32_t h = 0x811C9DC5u) { for (size_t i = 0; i < n; i++) h = (h ^ a[i]) * 0x01000193u; return h; }
static uint32_t fnv1(uint32_t h, uint8_t b) { return (h ^ b) * 0x01000193u; }

static Vengine_top* top; static VerilatedContext* ctx;
static uint64_t now = 0;
// the front sits one level down in the joined top 
#define FRONT(x) top->rootp->engine_top__DOT__u_e2__DOT__u_front__DOT__##x
static uint8_t wbyte(int i) { return FRONT(wm)[i]; }

static void records_clear() { for (int p = 0; p < 2; p++) for (int c = 0; c < 4096; c++) rec[p * 4096 + c] = 7 << 8; }
static void recompute_cover(int mode) {
  Geom g = geom(mode); memset(cov, 0, sizeof cov); any_cov = false;
  for (int n = 2; n < 8; n++) {
    int w0 = wbyte(n * 16), w1 = wbyte(n * 16 + 1), w2 = wbyte(n * 16 + 2), w3 = wbyte(n * 16 + 3);
    for (int r = w1; r < std::min(g.rows, w1 + w3); r++) for (int c = w0; c < std::min(g.cols, w0 + w2); c++) { cov[r * g.cols + c] = 1; any_cov = true; }
  }
}
static void state_hashes(int mode, std::vector<uint32_t>& h) {
  Geom g = geom(mode); h.clear();
  for (int p = 0; p < 2; p++) for (int y = 0; y < g.h; y++) h.push_back(fnv(mem + p * PICTURE_BYTES + y * g.lb, g.lb));
  uint32_t rest = 0x811C9DC5u;
  for (int p = 0; p < 2; p++) rest = fnv(mem + p * PICTURE_BYTES + g.h * g.lb, PICTURE_BYTES - g.h * g.lb, rest);
  h.push_back(fnv(mem + 2 * PICTURE_BYTES, 524288 - 2 * PICTURE_BYTES, rest));
  auto recs = [&](int p, int from, int to) { uint32_t x = 0x811C9DC5u; for (int c = from; c < to; c++) { uint32_t r = rec[p * 4096 + c]; x = fnv1(x, r & 255); x = fnv1(x, (r >> 8) & 255); x = fnv1(x, (((r >> 16) & 1) << 2) | (((r >> 17) & 1) << 3)); } return x; };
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
static void dump(const char* file) {
  FILE* f = fopen(file, "wb"); if (!f) return;
  fwrite(mem, 1, sizeof mem, f);
  for (int p = 0; p < 2; p++) for (int c = 0; c < 3072; c++) { uint32_t r = rec[p * 4096 + c]; uint8_t t[3] = {(uint8_t)r, (uint8_t)(r >> 8), (uint8_t)((((r >> 16) & 1) << 2) | (((r >> 17) & 1) << 3))}; fwrite(t, 1, 3, f); }
  for (int i = 0; i < 128; i++) fputc(wbyte(i), f);
  fclose(f);
}

static uint64_t rng_s = 1;
static uint32_t rnd() { rng_s ^= rng_s << 13; rng_s ^= rng_s >> 7; rng_s ^= rng_s << 17; return (uint32_t)(rng_s >> 11); }

int main(int argc, char** argv) {
  if (argc < 3) { fprintf(stderr, "usage: Vbench SEQ MEM [--model A|B|C] [--seed N] [--lose-write] [--dump FILE] [--stats]\n"); return 2; }
  char model = 'A'; const char* dumpFile = "dump.bin"; bool stats = false, loseWrite = false, cmdsOut = false; bool lost = false; bool freeRun = false, dumpAll = false; uint64_t hang = 20000000;
  for (int i = 3; i < argc; i++) {
    if (!strcmp(argv[i], "--model") && i + 1 < argc) model = argv[++i][0];
    else if (!strcmp(argv[i], "--seed") && i + 1 < argc) rng_s = strtoull(argv[++i], 0, 10) * 2654435761ull + 88172645463325252ull;
    else if (!strcmp(argv[i], "--dump") && i + 1 < argc) dumpFile = argv[++i];
    else if (!strcmp(argv[i], "--stats")) stats = true;
    else if (!strcmp(argv[i], "--cmds")) cmdsOut = true;
    else if (!strcmp(argv[i], "--free")) freeRun = true;
    else if (!strcmp(argv[i], "--dumpall")) dumpAll = true;
    else if (!strcmp(argv[i], "--hang") && i + 1 < argc) hang = strtoull(argv[++i], 0, 10);
    else if (!strcmp(argv[i], "--lose-write")) loseWrite = true;
  }
  // the sequence
  { FILE* f = fopen(argv[1], "r"); if (!f) { fprintf(stderr, "no %s\n", argv[1]); return 2; }
    static char line[1 << 22];
    while (fgets(line, sizeof line, f)) {
      if (line[0] == 'A') { Access a; char op, cls; if (sscanf(line, "A %c %d %d %d %d %c %d %d", &op, &a.reg, &a.val, &a.gap, &a.hold, &cls, &a.P, &a.tally) != 8) { fprintf(stderr, "bad line\n"); return 2; } a.op = op; a.cls = cls; acc.push_back(a); }
      else if (line[0] == 'K') { std::vector<uint32_t> v; char* p = line + 1; while (*p) { char* e; unsigned long x = strtoul(p, &e, 10); if (e == p) break; v.push_back((uint32_t)x); p = e; } khash.push_back(v); acc.back().kline = (int)khash.size() - 1; }
    }
    fclose(f); }
  { FILE* f = fopen(argv[2], "rb"); if (!f || fread(mem, 1, sizeof mem, f) != sizeof mem) { fprintf(stderr, "no %s\n", argv[2]); return 2; } fclose(f); }
  ctx = new VerilatedContext; top = new Vengine_top{ctx};
  records_clear();
  top->clk = 0; top->rst = 1; top->cpu_req = 0; top->cpu_we = 0; top->cpu_reg = 0; top->cpu_wdata = 0; top->bank_in = 0; top->m_ack = 0; top->m_rvalid = 0; top->m_rdata = 0; top->r_q = 0; top->c_q = 0; top->any_cov = 0;
  top->eval();

  const uint64_t START = 400, HANG = hang;
  size_t ai = 0; bool active = false; uint64_t present = 0, prevPerf = START;
  int fails = 0, cmdIndex = -1; int mode = 0, drawn = 0;
  // memory port model
  bool pend = false; int age = 0, delay = 0; uint32_t pf_addr = 0, pf_be = 0, pf_wdata = 0; bool pf_we = false;
  bool rv_wait = false; uint64_t rv_at = 0; uint32_t rv_data = 0;
  uint32_t next_rq = 0; uint8_t next_cq = 0;
  // the command in flight
  struct Cur { bool on = false; size_t i = 0; uint64_t c0 = 0; char cls = '-'; int P = 0, tally = 0, no = 0; bool pdone = false, rdone = false, late = false; uint64_t R = 0, Prtl = 0; long ports = 0; int cmd = 0; int mode = 0; long long first = -1; } cur;   // first: clocks from the command write to the first memory request (Engine 2 M3a measurement)
  // Why an access may differ from the reference (brief 6.1, as tightened by the mid-step review, fpga/ENGINE_MID_REVIEW.md B2):
  //  late  - held past c0 + P by real work (R > P), or presented while run is high after c0 + P;
  //  stop  - presented while run is high after a stop (command 0) performed while run was high (JS has no running engine);
  //  mode  - a $41 write presented while run is high (it waits for real work in the RTL only);
  //  drift - an earlier excused hold moved the RTL's clocks against the reference's since the last command write, and the reference may still be busy.
  // An excused hold adds (RTL hold - reference hold) to drift; drift is 0 again at the next command write, mode write, or a stop with run low. When drift is 0 an
  // excused RTL hold may be longer than the reference's, never shorter, and a $52 read may show busy where the reference does not, never the reverse.
  // A hold on a register that never waits is always a failure.
  bool dropReq = false; long long drift = 0; bool jsIdle = false, stopRun = false, presRun = false;
  bool fillX = false;     // G3: command 12 (FILL) does not take the lab's time (no slots): its P, tally and the holds and busy bit until the next command are not compared
  std::map<std::string, int> lateBy;
  // statistics: by command number and mode: clocks (R) and slots
  struct St { long n = 0, late = 0; double clocks = 0, slots = 0, ports = 0; double maxratio = 0; }; std::map<int, St> st;
  uint64_t lastRecover = 0; int recoverMode = 0; bool recoverPending = false; uint64_t recoverAt = 0;
  std::vector<uint32_t> hv;
  auto fail = [&](const char* kind, const std::string& what, int cmdNo, int item) {
    printf("FAIL %s cmd=%d access=%d item=%d %s\n", kind, cmdNo, (int)ai, item, what.c_str()); fails++; dump(dumpFile); };
  uint64_t runStart = 0; int cmdsSeen = 0;
  bool st3ok = false; long d14n = 0; uint64_t d14max = 0;      // D14 (F-131): a $52 read may wait only between a command 3 or 4 write and its release, at most 64 clocks after the write
  for (now = 0;; now++) {
    top->rst = now < 8;
    // ---- the CPU presents the next access ----
    if (!active && ai < acc.size() && now >= START + 8 && now >= prevPerf + (uint64_t)acc[ai].gap) {
      present = now; active = true; const Access& a = acc[ai];
      top->cpu_req = 1; top->cpu_we = a.op == 'W'; top->cpu_reg = a.reg - 0x40; top->cpu_wdata = a.op == 'W' ? a.val : 0;
    }
    top->m_rvalid = 0; top->m_rdata = 0; top->m_ack = 0;
    if (rv_wait && now == rv_at) { top->m_rvalid = 1; top->m_rdata = rv_data; rv_wait = false; }
    top->r_q = next_rq; top->c_q = next_cq; top->any_cov = any_cov;
    top->eval();
    if (active && now == present) presRun = top->dbg_run;
    // ---- the memory port ----
    bool req = top->m_req; bool ack = false;
    if (cur.on && cur.first < 0 && req && now > cur.c0) cur.first = (long long)(now - cur.c0);
    if (req) {
      if (!pend) {
        pend = true; age = 0; pf_we = top->m_we; pf_addr = top->m_addr; pf_be = top->m_be; pf_wdata = top->m_wdata;
        delay = model == 'A' ? 0 : model == 'C' ? 3 : (int)(rnd() % 4);
        if (rv_wait) { fail("protocol", "a request between a read's ack and its rvalid", cmdIndex, 0); break; }
        if (!top->dbg_run) { fail("protocol", "a memory request while run is low", cmdIndex, 0); break; }
      } else {
        age++;
        if (pf_we != (bool)top->m_we || pf_addr != top->m_addr || (pf_we && (pf_be != top->m_be || pf_wdata != top->m_wdata))) { fail("protocol", "request fields changed before m_ack", cmdIndex, 0); break; }
      }
      ack = age >= delay;
      if (ack) {
        top->m_ack = 1; top->eval();
        if (!top->m_req || pf_we != (bool)top->m_we || pf_addr != top->m_addr) { fail("protocol", "m_ack changed m_req or its fields (a combinational path)", cmdIndex, 0); break; }
      }
    } else if (pend) { fail("protocol", "m_req dropped before m_ack", cmdIndex, 0); break; }
    if (top->r_we && !top->dbg_run) { fail("protocol", "a record write while run is low", cmdIndex, 0); break; }
    if (top->r_re && !top->dbg_run) { fail("protocol", "a record read while run is low", cmdIndex, 0); break; }
    if (top->r_we && (top->r_addr & 4095) >= 3072) { fail("protocol", "a record write to cell >= 3072", cmdIndex, 0); break; }
    // ---- the CPU access ----
    bool performed = false; int rv = 0;
    if (active && top->cpu_ack) { performed = true; rv = top->cpu_rdata; }
    // sample the state at this clock (before the edge)
    // ---- the command bookkeeping at this clock ----
    if (cur.on) {
      if (!cur.pdone && now > cur.c0 && !top->dbg_busy) {
        cur.Prtl = now - cur.c0; cur.pdone = true;
        if (!freeRun && cur.cls == 'c' && cur.rdone && !cur.late && cur.Prtl != (uint64_t)std::max(cur.P, 1)) { fail("P", "busy ended at " + std::to_string(cur.Prtl) + " clocks, expected " + std::to_string(std::max(cur.P, 1)), cmdIndex, 0); goto done; }
      }
      if (!cur.rdone && cur.cls == 'c' && now == cur.c0 + 1 && !top->dbg_run) { fail("run", "run is not high the clock after the command write", cmdIndex, 0); break; }
      if (!cur.rdone && cur.cls == 'c' && now > cur.c0 + 1 && !top->dbg_run) {
        cur.rdone = true; cur.R = now - cur.c0;
        // run falls: CHECK k, the tally, P
        bool late = cur.R > (uint64_t)std::max(cur.P, 1);
        if (late) { cur.late = true; lateBy["cmd" + std::to_string(cur.cmd)]++; }
        state_hashes(cur.mode, hv);
        const Access& ca = acc[cur.i];
        if (!freeRun && ca.kline >= 0) { const auto& e = khash[ca.kline]; for (size_t j = 0; j < e.size() && j < hv.size(); j++) if (e[j] != hv[j]) {
          std::string d = describe(cur.mode, j); const char* kind = d.rfind("picture", 0) == 0 ? "picture" : d.rfind("records", 0) == 0 ? "record" : d.rfind("window", 0) == 0 ? "window" : "memory";
          fail(kind, d, cmdIndex, (int)j); goto done; } }
        if (!freeRun && cur.cmd != 12 && (int)top->dbg_tally != cur.tally) { fail("tally", "tally " + std::to_string(top->dbg_tally) + " expected " + std::to_string(cur.tally), cmdIndex, 0); goto done; }
        if (cmdsOut) printf("CMD %d cmd=%d mode=%d P=%d R=%llu tally=%d late=%d first=%lld\n", cmdIndex, cur.cmd, cur.mode, cur.P, (unsigned long long)cur.R, cur.tally, (int)late, cur.first);
        if (cur.tally > 0) { St& s = st[cur.cmd * 10 + cur.mode]; s.n++; s.clocks += cur.R; s.slots += cur.tally; s.ports += cur.ports; if (late) s.late++;
        if ((double)cur.R / cur.tally > s.maxratio) s.maxratio = (double)cur.R / cur.tally; }
      }
      if (!cur.rdone && cur.cls == 'c' && now - cur.c0 > HANG) { fail("hang", "run has not fallen", cmdIndex, 0); break; }
      if (cur.cls == 'r' && now == cur.c0 + 1) {
        cur.rdone = true; state_hashes(cur.mode, hv); const Access& ca = acc[cur.i];
        if (ca.kline >= 0) { const auto& e = khash[ca.kline]; for (size_t j = 0; j < e.size() && j < hv.size(); j++) if (e[j] != hv[j]) { std::string d = describe(cur.mode, j); fail("picture", d, cmdIndex, (int)j); goto done; } }
        if (top->dbg_busy || top->dbg_run) { fail("P", "busy or run after a refused command", cmdIndex, 0); goto done; }
      }
    }
    if (performed) {
      const Access& a = acc[ai]; uint64_t hold = now - present;
      if (getenv("ENGINE_TRACE") && ai < 40) printf("T now=%llu i=%zu %c reg=%x val=%d rv=%d hold=%llu busy=%d run=%d mode=%d refused=%d\n", (unsigned long long)now, ai, a.op, a.reg, a.val, rv, (unsigned long long)hold, (int)top->dbg_busy, (int)top->dbg_run, (int)top->dbg_mode, (int)FRONT(refused));
      const bool canWait = (a.op == 'W' && (a.reg == 0x50 || a.reg == 0x51 || a.reg == 0x53 || a.reg == 0x55 || a.reg == 0x47 || a.reg == 0x41 || (a.reg == 0x52 && a.val != 0)))
        || (a.op == 'R' && (a.reg == 0x55 || a.reg == 0x57));
      const bool stRead = a.op == 'R' && a.reg == 0x52 && st3ok && hold > 0;
      if (stRead) { d14n++; const uint64_t since = now - cur.c0; if (since > d14max) d14max = since; if (since > 64) { fail("hold", "a $52 read waited " + std::to_string(since) + " clocks after the command 3 write (the bound is 64)", cmdIndex, 0); break; } }
      if (hold > 0 && !canWait && !stRead) { fail("hold", "reg " + std::to_string(a.reg) + " held " + std::to_string(hold) + " clocks: it never waits", cmdIndex, 0); break; }
      const bool lateX = cur.on && cur.cls == 'c' && now >= cur.c0 + (uint64_t)std::max(cur.P, 1) && (top->dbg_run || (cur.rdone && cur.late && present < cur.c0 + cur.R));
      const bool stopX = stopRun && presRun, modeX = a.op == 'W' && a.reg == 0x41 && presRun, driftX = (drift != 0 && !jsIdle) || fillX;
      const bool excuse = lateX || stopX || modeX || driftX || stRead;
      const char* why = stRead ? "status wait (D14)" : driftX ? "drift" : modeX ? "mode during run" : stopX ? "stop during run" : "late";
      if (freeRun) { if (a.op == 'R') printf("READ %x %d\n", a.reg, rv); }
      else if (hold != (uint64_t)a.hold) {
        if (!excuse) { fail("hold", "reg " + std::to_string(a.reg) + " held " + std::to_string(hold) + " clocks, the reference " + std::to_string(a.hold), cmdIndex, 0); break; }
        if (!driftX && (long long)hold < a.hold) { fail("hold", "reg " + std::to_string(a.reg) + " held " + std::to_string(hold) + " clocks, shorter than the reference's " + std::to_string(a.hold) + " (" + why + ")", cmdIndex, 0); break; }
        lateBy[std::string("hold (") + why + ")"]++; drift += (long long)hold - a.hold;
      }
      if (!freeRun && a.op == 'R') {
        int exp = a.val, got = rv;
        // F-131: a held $52 read after a refused or full command 3 (the reference's refused bit set: tally 0, nothing drawn) is released only after the run ends, so busy reads exactly as the reference's (clear).
        // (The review asked for "no lateX"; a refusal's P is 0, so lateX is always true there and would mask it. Late draws keep the busy excuse.)
        const bool exactBusy = stRead && !driftX && (exp & 1);
        if (a.reg == 0x52 && excuse && !exactBusy) {
          if (!driftX && (exp & 0x80) && !(got & 0x80)) { fail("read", "reg 82 read " + std::to_string(rv) + ": not busy where the reference is (" + why + ")", cmdIndex, 0); break; }
          if ((exp ^ got) & 0x80) lateBy[std::string("busy bit (") + why + ")"]++;
          exp &= 0x7F; got &= 0x7F;
        }
        if (exp != got) { fail("read", "reg " + std::to_string(a.reg) + " read " + std::to_string(rv) + ", the reference " + std::to_string(a.val), cmdIndex, 0); break; }
      }
      if (a.op == 'W' && a.reg == 0x41 && top->dbg_run) { fail("protocol", "a mode write performed while run is high", cmdIndex, 0); break; }
      if (a.op == 'W' && (a.reg == 0x41 || (a.reg == 0x52 && a.val == 0)) && cur.on && !cur.pdone) { cur.pdone = true; lateBy["P not compared (stop or mode write)"]++; }
      if (a.op == 'W' && (a.reg == 0x41 || a.reg == 0x52)) st3ok = false;
      if (a.op == 'W' && a.reg == 0x41) { drift = 0; jsIdle = true; stopRun = false; }
      if (a.op == 'W' && a.reg == 0x41) { mode = (a.val >= 1 && a.val <= 6) ? a.val : 0; drawn = 0; records_clear(); recoverPending = true; recoverAt = now + 135; }
      if (a.op == 'W' && a.reg == 0x55) { recoverPending = true; recoverAt = now + 1; }
      if (a.op == 'W' && a.reg == 0x52) {
        if (a.val == 0) { jsIdle = true; if (top->dbg_run) { stopRun = true; lateBy["stop during run"]++; } else { drift = 0; stopRun = false; } }
        else {
          cmdIndex++; drift = 0; jsIdle = false; stopRun = false; fillX = a.val == 12;
          st3ok = a.val == 3 || a.val == 4 /* command 4 (G2): its program says first whether operation 3 refuses it */; cur = Cur(); cur.on = true; cur.i = ai; cur.c0 = now; cur.cls = a.cls; cur.P = a.P; cur.tally = a.tally; cur.no = cmdIndex; cur.cmd = a.val; cur.mode = mode;
          if (a.cls == 'r' || a.val == 12) cur.pdone = true;
        }
      }
      prevPerf = now; active = false; ai++; dropReq = true;
    }
    // ---- the memory port: apply a taken request, schedule a read's data ----
    if (ack) {
      pend = false; if (cur.on) cur.ports++;      // CS (D15): the port accesses of the command, against the tally (the reference's slot charge)
      if (pf_we) {
        bool drop = false; if (loseWrite && !lost && pf_addr > 20000 && (rnd() % 50) == 0) { bool differs = false; for (int l = 0; l < 4; l++) if (((pf_be >> l) & 1) && mem[pf_addr * 4 + l] != ((pf_wdata >> (8 * l)) & 255)) differs = true; if (differs) { drop = true; lost = true; } }
        if (!drop) for (int l = 0; l < 4; l++) if ((pf_be >> l) & 1) mem[pf_addr * 4 + l] = (pf_wdata >> (8 * l)) & 255;
      } else {
        uint32_t d = mem[pf_addr * 4] | (mem[pf_addr * 4 + 1] << 8) | (mem[pf_addr * 4 + 2] << 16) | ((uint32_t)mem[pf_addr * 4 + 3] << 24);
        int rd = model == 'A' ? 1 : model == 'C' ? 1 : 1 + (int)(rnd() % 4);
        rv_wait = true; rv_at = now + rd; rv_data = d;
      }
    }
    // records and covered map (registered reads)
    next_rq = top->r_re ? rec[top->r_addr & 8191] : 0x2A5A5u; if (top->r_we) rec[top->r_addr & 8191] = top->r_d;
    next_cq = cov[top->c_addr & 4095];
    if (recoverPending && now >= recoverAt) { recompute_cover(mode); recoverPending = false; }
    // the clock edge
    top->clk = 1; top->eval(); top->clk = 0; if (dropReq) { top->cpu_req = 0; dropReq = false; } top->eval();
    if (ai >= acc.size() && !active && (!cur.on || (cur.rdone && cur.pdone) || cur.cls == 's') && now > prevPerf + 50) break;
    if (fails) break;
  }
done:
  if (!fails && dumpAll) dump(dumpFile);
  if (!fails && stats) {
    for (auto& kv : st) printf("STAT cmd=%d mode=%d n=%ld late=%ld clocks_per_slot=%.3f max=%.3f ports=%.0f slots=%.0f\n", kv.first / 10, kv.first % 10, kv.second.n, kv.second.late, kv.second.clocks / std::max(1.0, kv.second.slots), kv.second.maxratio, kv.second.ports, kv.second.slots);
  }
  std::string lates; for (auto& kv : lateBy) lates += " [" + kv.first + "=" + std::to_string(kv.second) + "]";
  if (d14n) printf("D14 %ld held status reads, the worst %llu clocks after the command 3 write\n", d14n, (unsigned long long)d14max);
  printf("CLOCKS %llu\n", (unsigned long long)now);
  printf("LATE%s\n", lates.c_str());
  printf("RESULT fails=%d\n", fails);
  delete top; delete ctx;
  return fails ? 1 : 0;
}
