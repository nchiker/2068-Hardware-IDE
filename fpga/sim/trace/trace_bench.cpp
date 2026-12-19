// Trace bench (F3): drives the vendored T80s (patched copy, converted to Verilog by fpga/sim/t80/lib.mjs) with the INPUTS recorded in a JS trace
// (data bus, interrupt line, clock stop) and records T80's own outputs and registers in the same format (fpga/F3_BRIEF.md sections 3 and 4.4).
//   trace_bench <js-prefix> <out-prefix> [--no-regs] [--slip R]
// From the JS files it reads, per row: din, INT, STOP, NMI (bytes 3 to 5 of a row) and nothing else of the row; from the JS .ins only record 0
// (the starting registers). With stops after (F-25) it drives INT_n from each row's own flag. It never reads a JS output (addr, dout, output flags, cycle, pos) or a later record. One clock edge is one T-state.
#include "VT80s.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <string>
#include <vector>
#include <chrono>

typedef uint8_t u8;
typedef uint16_t u16;
typedef uint32_t u32;
static VT80s* top;

static void edge() { top->CLK = 0; top->eval(); top->CLK = 1; top->eval(); }
static u32 getbits(const u32* w, int lo, int n) { u32 r = 0; for (int i = 0; i < n; i++) { int b = lo + i; r |= ((w[b >> 5] >> (b & 31)) & 1u) << i; } return r; }
static void setbits(u32* w, int lo, int n, u32 v) { for (int i = 0; i < n; i++) { int b = lo + i; if ((v >> i) & 1) w[b >> 5] |= 1u << (b & 31); else w[b >> 5] &= ~(1u << (b & 31)); } }

static void reset_cpu() {
  top->RESET_n = 0; top->CEN = 1; top->WAIT_n = 1; top->INT_n = 1; top->NMI_n = 1; top->BUSRQ_n = 1; top->OUT0 = 0; top->DIRSet = 0; top->DI = 0xFF;
  edge(); edge(); top->RESET_n = 1;
}

// the starting registers of record 0, as the format stores them (REG_NAMES order)
struct Regs { int pc, sp, af, bc, de, hl, ix, iy, af_, bc_, de_, hl_, wz, i, r; int iff1, iff2, im, q; };
// DIR layout (T80.vhd): A F A' F' I R SP PC, 8 register pairs (BC DE HL IX BC' DE' HL' IY), IM(2), IFF1, IFF2.
static void load_regs(const Regs& g) {
  u32* w = &top->DIR[0];
  for (int i = 0; i < 7; i++) w[i] = 0;
  setbits(w, 0, 8, g.af >> 8); setbits(w, 8, 8, g.af & 255); setbits(w, 16, 8, g.af_ >> 8); setbits(w, 24, 8, g.af_ & 255); setbits(w, 32, 8, g.i); setbits(w, 40, 8, g.r);
  setbits(w, 48, 16, g.sp); setbits(w, 64, 16, g.pc);
  setbits(w, 80, 16, g.bc); setbits(w, 96, 16, g.de); setbits(w, 112, 16, g.hl); setbits(w, 128, 16, g.ix);
  setbits(w, 144, 16, g.bc_); setbits(w, 160, 16, g.de_); setbits(w, 176, 16, g.hl_); setbits(w, 192, 16, g.iy);
  setbits(w, 208, 2, g.im); setbits(w, 210, 1, g.iff1); setbits(w, 211, 1, g.iff2);
  top->DIRWZ = g.wz; top->DIRQ = g.q != 0; top->DIRSet = 1; top->CEN = 1;
  edge();
  top->DIRSet = 0;
}
static Regs read_regs(int& ei, int& q, int& iff1, int& iff2, int& im) {
  const u32* w = &top->REG[0];
  Regs g{};
  g.af = (getbits(w, 0, 8) << 8) | getbits(w, 8, 8); g.af_ = (getbits(w, 16, 8) << 8) | getbits(w, 24, 8);
  g.i = getbits(w, 32, 8); g.r = getbits(w, 40, 8); g.sp = getbits(w, 48, 16); g.pc = getbits(w, 64, 16);
  g.bc = getbits(w, 80, 16); g.de = getbits(w, 96, 16); g.hl = getbits(w, 112, 16); g.ix = getbits(w, 128, 16);
  g.bc_ = getbits(w, 144, 16); g.de_ = getbits(w, 160, 16); g.hl_ = getbits(w, 176, 16); g.iy = getbits(w, 192, 16);
  im = getbits(w, 208, 2); iff1 = getbits(w, 210, 1); iff2 = getbits(w, 211, 1);
  g.wz = top->BWZ; ei = top->BSetEI; q = top->BQ;
  return g;
}

// ---- the format (fpga/sim/trace/format.mjs) ----
enum { RD = 1, WR = 2, MREQ = 4, IORQ = 8, M1 = 16, RFSH = 32, HALT = 64, INT = 256, STOP = 512, NMI = 1024 };
static const int ROW_BYTES = 8, REC_BYTES = 36;
static std::vector<u8> slurp(const std::string& path) {
  FILE* f = fopen(path.c_str(), "rb"); if (!f) { fprintf(stderr, "cannot open %s\n", path.c_str()); exit(2); }
  std::vector<u8> v; u8 buf[1 << 16]; size_t n;
  while ((n = fread(buf, 1, sizeof buf, f)) > 0) v.insert(v.end(), buf, buf + n);
  fclose(f); return v;
}
static size_t header_len(const std::vector<u8>& v, const char* name) {
  for (size_t i = 0; i < v.size() && i < 4096; i++) if (v[i] == '\n') return i + 1;
  fprintf(stderr, "%s: no header\n", name); exit(2);
}
static void put16(u8* p, int v) { p[0] = v & 255; p[1] = (v >> 8) & 255; }
static void put_rec(u8* p, u32 row, int type, int state, const Regs& g) {
  p[0] = row & 255; p[1] = (row >> 8) & 255; p[2] = (row >> 16) & 255; p[3] = (row >> 24) & 255; p[4] = type; p[5] = state;
  const int v[13] = { g.pc, g.sp, g.af, g.bc, g.de, g.hl, g.ix, g.iy, g.af_, g.bc_, g.de_, g.hl_, g.wz };
  for (int n = 0; n < 13; n++) put16(p + 6 + 2 * n, v[n]);
  p[32] = g.i; p[33] = g.r; p[34] = 0; p[35] = 0;
}
static int get16(const u8* p) { return p[0] | (p[1] << 8); }

// the header of the output: the JS header with side, kind and options changed and inputFrom added (text edit; the JS writer writes compact JSON)
static std::string replace_first(std::string s, const std::string& from, const std::string& to) {
  size_t p = s.find(from); if (p == std::string::npos) { fprintf(stderr, "the JS header has no %s\n", from.c_str()); exit(2); }
  return s.replace(p, from.size(), to);
}
static void json_escape_into(std::string& o, const std::string& s) { for (char c : s) { if (c == '"' || c == '\\') o += '\\'; o += c; } }
static std::vector<u8> make_header(const std::vector<u8>& js, size_t hl, const char* kind, const std::string& options, const std::string& from) {
  std::string t((const char*)js.data(), hl); while (!t.empty() && (t.back() == '\n' || t.back() == ' ')) t.pop_back();
  t = replace_first(t, "\"side\":\"js\"", "\"side\":\"hdl\"");
  size_t kp = t.find("\"kind\":\""); if (kp == std::string::npos) { fprintf(stderr, "no kind in header\n"); exit(2); }
  size_t ke = t.find('"', kp + 8); t.replace(kp + 8, ke - kp - 8, kind);
  std::string o; json_escape_into(o, options);
  t = replace_first(t, "\"options\":\"\"", "\"options\":\"" + o + "\"");
  std::string f; json_escape_into(f, from);
  t.pop_back(); t += ",\"inputFrom\":\"" + f + "\"}";
  if (t.size() > hl - 1) { fprintf(stderr, "the HDL header is %zu bytes, longer than %zu\n", t.size(), hl - 1); exit(2); }
  std::vector<u8> out(hl, ' '); memcpy(out.data(), t.data(), t.size()); out[hl - 1] = '\n';
  return out;
}

int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  if (argc < 3) { fprintf(stderr, "usage: trace_bench <js-prefix> <out-prefix> [--no-regs] [--slip R]\n"); return 2; }
  std::string jsP = argv[1], outP = argv[2], options; bool noregs = false; long slip = -1;
  for (int i = 3; i < argc; i++) {
    if (!strcmp(argv[i], "--no-regs")) { noregs = true; options += (options.empty() ? "" : " "); options += "--no-regs"; }
    else if (!strcmp(argv[i], "--slip") && i + 1 < argc) { slip = atol(argv[++i]); options += (options.empty() ? "" : " "); options += "--slip " + std::to_string(slip); }
    else { fprintf(stderr, "unknown option %s\n", argv[i]); return 2; }
  }
  std::vector<u8> jr = slurp(jsP + ".rows"), ji = slurp(jsP + ".ins");
  size_t hr = header_len(jr, "rows"), hi = header_len(ji, "ins");
  // F-25: with "stops":"after" the waits are drawn after the T-state that causes them, and INT for row k is row k's own flag
  bool stopsAfter = std::string((const char*)jr.data(), hr).find("\"stops\":\"after\"") != std::string::npos;
  size_t N = (jr.size() - hr) / ROW_BYTES;
  if (ji.size() < hi + REC_BYTES) { fprintf(stderr, "the JS .ins has no record 0\n"); return 2; }
  // record 0 only
  Regs g0{};
  { const u8* p = ji.data() + hi; int st = p[5];
    g0.pc = get16(p + 6); g0.sp = get16(p + 8); g0.af = get16(p + 10); g0.bc = get16(p + 12); g0.de = get16(p + 14); g0.hl = get16(p + 16); g0.ix = get16(p + 18); g0.iy = get16(p + 20);
    g0.af_ = get16(p + 22); g0.bc_ = get16(p + 24); g0.de_ = get16(p + 26); g0.hl_ = get16(p + 28); g0.wz = get16(p + 30); g0.i = p[32]; g0.r = p[33];
    g0.iff1 = st & 1; g0.iff2 = (st >> 1) & 1; g0.im = (st >> 2) & 3; g0.q = (st >> 5) & 1; }

  top = new VT80s;
  top->CLK = 0; top->RESET_n = 0; top->CEN = 1; top->WAIT_n = 1; top->INT_n = 1; top->NMI_n = 1; top->BUSRQ_n = 1; top->OUT0 = 0; top->DIRSet = 0; top->DI = 0xFF;
  top->eval();
  auto t0 = std::chrono::steady_clock::now();
  reset_cpu(); load_regs(g0);                      // the load edge is not a row

  std::vector<u8> outRows(N * ROW_BYTES, 0), outRecs; outRecs.reserve(1 << 20);
  enum { S_START, S_XY, S_SECOND, S_CHAIN } st = S_START;
  bool prevM1High = true; int since = 0;           // non-stop rows since the M1 start (1 on the start row); 0 = none being followed
  bool newrec = false, opcPending = false, wantWait = false; size_t curRec = 0;
  long lastRun = -1; long records = 0;
  const u8* jin = jr.data() + hr;
  for (size_t k = 0; k < N; k++) {
    const u8* in = jin + k * ROW_BYTES;
    int din = in[3], inflags = (in[4] | (in[5] << 8)) & (INT | STOP | NMI);   // the input bits only
    bool stop = inflags & STOP, nmi = inflags & NMI;
    bool isSlip = (long)k == slip;
    // INT_n from the row just after the previous row with CEN = 1 (stops before); the row's own flag (stops after)
    size_t j = stopsAfter ? k : (size_t)(lastRun + 1); if (j > k) j = k;
    int intj = (jin[j * ROW_BYTES + 4] | (jin[j * ROW_BYTES + 5] << 8)) & INT;   // only the INT bit of that row is looked at
    int outDin = din, outFlagsIn = (intj ? INT : 0) | (stop ? STOP : 0) | (nmi ? NMI : 0);
    top->DI = din; top->NMI_n = nmi ? 0 : 1; top->BUSRQ_n = 1; top->INT_n = intj ? 0 : 1;
    top->WAIT_n = (wantWait && !stop && !isSlip) ? 0 : 1;
    if (isSlip) {                                  // one extra edge with the clock held, written as row R with the JS row's inputs
      top->CEN = 0; edge();
      outFlagsIn = (inflags & INT) | (inflags & NMI);   // input flags copied from JS row R, STOP clear
    } else if (stop) { top->CEN = 0; edge(); }
    else { top->CEN = 1; edge(); lastRun = (long)k; }
    // sample the outputs
    int flags = (top->RD_n ? 0 : RD) | (top->WR_n ? 0 : WR) | (top->MREQ_n ? 0 : MREQ) | (top->IORQ_n ? 0 : IORQ) | (top->M1_n ? 0 : M1) | (top->RFSH_n ? 0 : RFSH) | (top->HALT_n ? 0 : HALT);
    int addr = top->A, dout = top->WR_n ? 0 : (int)top->DO;
    u8* o = outRows.data() + k * ROW_BYTES;
    put16(o, addr); o[2] = dout; o[3] = outDin; put16(o + 4, flags | outFlagsIn); o[6] = 0; o[7] = 0;
    top->WAIT_n = 1;
    if (stop) continue;                            // stop rows are skipped when looking for M1 starts
    // M1 tracking: the state machine of the brief
    bool m1low = flags & M1;
    if (m1low && prevM1High) {
      bool haltNow = flags & HALT;
      newrec = haltNow || st == S_START || st == S_CHAIN;
      if (newrec) {
        outRecs.resize(outRecs.size() + REC_BYTES, 0); curRec = outRecs.size() - REC_BYTES;
        Regs z{}; put_rec(outRecs.data() + curRec, (u32)k, haltNow ? 3 : 0, 128, z); records++;
      }
      opcPending = !haltNow;
      if (haltNow) st = S_START;
      since = 1;
      wantWait = newrec && !noregs;
    } else if (since > 0) {
      since++;
      wantWait = false;
      if (since == 2 && newrec) {
        if (!(flags & RD)) {                       // RD high: an interrupt acknowledge
          outRecs[curRec + 4] = 1; opcPending = false; st = S_START;
        } else if (!noregs) {                      // an instruction (or a halted cycle): read the registers at this T2, with the clock held by WAIT_n
          top->WAIT_n = 0; top->CEN = 1; top->DI = din; top->INT_n = intj ? 0 : 1; edge(); top->WAIT_n = 1;
          int ei, q, iff1, iff2, im; Regs g = read_regs(ei, q, iff1, iff2, im);
          bool halted = !top->HALT_n;
          int stt = (iff1 ? 1 : 0) | (iff2 ? 2 : 0) | (im << 2) | (ei ? 16 : 0) | (q ? 32 : 0) | (halted ? 64 : 0);
          put_rec(outRecs.data() + curRec, (u32)(outRecs[curRec] | (outRecs[curRec + 1] << 8) | (outRecs[curRec + 2] << 16) | ((u32)outRecs[curRec + 3] << 24)), outRecs[curRec + 4], stt, g);
        }
      }
      if (since == 3 && opcPending) {
        opcPending = false;
        int op = din; bool pre = (op == 0xDD || op == 0xFD);
        if (st == S_START) st = pre ? S_XY : (op == 0xCB || op == 0xED) ? S_SECOND : S_START;
        else if (st == S_XY || st == S_CHAIN) st = pre ? S_CHAIN : (op == 0xED) ? S_SECOND : S_START;
        else st = S_START;                         // the second byte of CB or ED
      }
    }
    prevM1High = !m1low;
  }
  double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  // write the files
  std::vector<u8> h1 = make_header(jr, hr, "rows", options, jsP), h2 = make_header(ji, hi, "ins", options, jsP);
  FILE* f = fopen((outP + ".rows").c_str(), "wb"); if (!f) { fprintf(stderr, "cannot write %s.rows\n", outP.c_str()); return 2; }
  fwrite(h1.data(), 1, h1.size(), f); fwrite(outRows.data(), 1, outRows.size(), f); fclose(f);
  f = fopen((outP + ".ins").c_str(), "wb"); if (!f) return 2;
  fwrite(h2.data(), 1, h2.size(), f); fwrite(outRecs.data(), 1, outRecs.size(), f); fclose(f);
  printf("trace_bench: %zu rows, %ld records, %.1f s, %.0f rows a second\n", N, records, secs, N / (secs > 0 ? secs : 1e-9));
  delete top;
  return 0;
}
