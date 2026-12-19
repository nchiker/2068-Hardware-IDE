// T80 bench (F2): drives the vendored T80s (patched copy, converted to Verilog by the build) with the per-instruction
// vectors and with ZEXDOC / ZEXALL. Bench only: it uses the register-load and readout ports that the patch adds.
//   t80_bench vec [--stall SEED] FILE.txt...     the vector files in the text format of vec2txt.mjs
//   t80_bench zex FILE.com [MAXTICKS]            a CP/M exerciser, the call at address 5 trapped as tests/zex.mjs does
//
// How a T-state is sampled (fpga/figures/t80-vectors.md): one clock edge is one T-state. After each rising edge the outputs are read
// ("row k": the state the CPU holds during T-state k), then the bench drives DI for the next edge. The pins of the real Z80
// (the vectors) are compared with T80s' registered outputs as they are after that edge. MREQ during refresh (RFSH_n low) is not in
// the vectors, so it is masked and not compared (nothing counts it). M1 and RFSH pins are never compared either (no such pins in the vectors); M1 is checked only through the instruction length.
// The end of an instruction is the next M1 whose opcode is not a second byte of the same instruction. The registers are read
// with WAIT_n held low there: T80 then stays in T2 of that M1 (PC and R not yet advanced for the next instruction).
#include "VT80s.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <string>
#include <vector>
#include <map>
#include <array>
#include <chrono>
#include <fstream>

typedef uint8_t u8;
typedef uint16_t u16;
static VT80s* top;
static u8 mem[65536];
static uint64_t g_ticks = 0;
static uint32_t rng = 1;
static uint32_t rnd() { rng = rng * 1664525u + 1013904223u; return rng >> 16; }
static u8 di_val = 0xFF;

static void edge() { top->CLK = 0; top->eval(); top->CLK = 1; top->eval(); g_ticks++; }
static uint32_t getbits(const uint32_t* w, int lo, int n) { uint32_t r = 0; for (int i = 0; i < n; i++) { int b = lo + i; r |= ((w[b >> 5] >> (b & 31)) & 1u) << i; } return r; }
static void setbits(uint32_t* w, int lo, int n, uint32_t v) { for (int i = 0; i < n; i++) { int b = lo + i; if ((v >> i) & 1) w[b >> 5] |= 1u << (b & 31); else w[b >> 5] &= ~(1u << (b & 31)); } }

enum { K_FLAGS, K_FLAGS_XY, K_REGS, K_WZ, K_Q, K_P, K_EI, K_IFF, K_MEM, K_PORT, K_LEN, K_ADDR, K_PINS, K_DATA, K_COUNT };
static const char* KNAME[K_COUNT] = { "flags", "flags_xy", "regs", "memptr", "q", "p", "ei", "iff_im", "memory", "port", "length", "bus_addr", "bus_pins", "bus_data" };

struct ER { int a, d; char p[5]; };
struct Vec {
  std::string name; int I[25], G[25];
  std::vector<std::pair<int, int>> ram, fram;
  std::vector<std::array<int, 3>> ports;
  std::vector<ER> cyc;
};
struct Row { int a, d; char p[5]; bool rfsh; };

// The bus model: memory and ports, and the data bus that T80s samples. Events are the first sample of a strobe.
struct Bus {
  std::vector<std::array<int, 3>>* ports = nullptr; size_t pos = 0; bool port_err = false; std::string port_msg;
  std::vector<int> written; bool prev_rd = false, prev_wr = false;
  void reset() { pos = 0; port_err = false; port_msg.clear(); written.clear(); prev_rd = prev_wr = false; di_val = 0xFF; }
  void step() {
    bool rd = !top->RD_n, wr = !top->WR_n, io = !top->IORQ_n, mq = !top->MREQ_n;
    int a = top->A;
    if (io && !top->M1_n) { di_val = 0xFF; prev_rd = rd; prev_wr = wr; return; }   // interrupt acknowledge: the device puts 0xFF on the bus (IORQ only, no RD)
    if (rd && !prev_rd) {
      if (io) {
        if (ports && pos < ports->size() && (*ports)[pos][2] == 0 && (*ports)[pos][0] == a) di_val = (*ports)[pos++][1];
        else { if (!port_err) { char b[96]; snprintf(b, sizeof b, "IN %04x unexpected (next expected %s)", a, ports && pos < ports->size() ? "other" : "none"); port_msg = b; } port_err = true; di_val = 0xFF; }
      } else if (mq) di_val = mem[a];
    }
    if (wr && !prev_wr) {
      if (io) {
        if (ports && pos < ports->size() && (*ports)[pos][2] == 1 && (*ports)[pos][0] == a && (*ports)[pos][1] == top->DO) pos++;
        else { if (!port_err) { char b[96]; snprintf(b, sizeof b, "OUT %04x,%02x unexpected", a, top->DO); port_msg = b; } port_err = true; }
      } else if (mq) { mem[a] = top->DO; written.push_back(a); }
    }
    prev_rd = rd; prev_wr = wr;
  }
};
static Bus bus;

static void sample(Row& r) {
  r.a = top->A;
  r.p[0] = top->RD_n ? '-' : 'r'; r.p[1] = top->WR_n ? '-' : 'w'; r.p[2] = top->MREQ_n ? '-' : 'm'; r.p[3] = top->IORQ_n ? '-' : 'i'; r.p[4] = 0;
  r.rfsh = !top->RFSH_n;
  r.d = top->WR_n ? -1 : (int)top->DO;
}

static void reset_cpu() {
  top->RESET_n = 0; top->CEN = 1; top->WAIT_n = 1; top->INT_n = 1; top->NMI_n = 1; top->BUSRQ_n = 1; top->OUT0 = 0; top->DIRSet = 0; top->DI = 0xFF;
  edge(); edge(); top->RESET_n = 1;
}
// DIR layout (T80.vhd): A F A' F' I R SP PC, 8 register pairs (BC DE HL IX BC' DE' HL' IY), IM(2), IFF1, IFF2.
static void load_regs(const int* I /* order of vec2txt I */, int pc_override = -1) {
  uint32_t* w = &top->DIR[0];
  for (int i = 0; i < 7; i++) w[i] = 0;
  int a = I[0], b = I[1], c = I[2], d = I[3], e = I[4], f = I[5], h = I[6], l = I[7], ir = I[8], r = I[9], wz = I[11], ix = I[12], iy = I[13], af_ = I[14], bc_ = I[15], de_ = I[16], hl_ = I[17], im = I[18], q = I[20], iff1 = I[21], iff2 = I[22], pc = I[23], sp = I[24];
  if (pc_override >= 0) pc = pc_override;
  setbits(w, 0, 8, a); setbits(w, 8, 8, f); setbits(w, 16, 8, af_ >> 8); setbits(w, 24, 8, af_ & 255); setbits(w, 32, 8, ir); setbits(w, 40, 8, r);
  setbits(w, 48, 16, sp); setbits(w, 64, 16, pc);
  setbits(w, 80, 16, (b << 8) | c); setbits(w, 96, 16, (d << 8) | e); setbits(w, 112, 16, (h << 8) | l); setbits(w, 128, 16, ix);
  setbits(w, 144, 16, bc_); setbits(w, 160, 16, de_); setbits(w, 176, 16, hl_); setbits(w, 192, 16, iy);
  setbits(w, 208, 2, im); setbits(w, 210, 1, iff1); setbits(w, 211, 1, iff2);
  top->DIRWZ = wz; top->DIRQ = q != 0; top->DIRSet = 1; top->CEN = 1;
  edge();
  top->DIRSet = 0;
}
struct Final { int v[25]; };   // order of G in vec2txt
static void read_regs(Final& f) {
  const uint32_t* w = &top->REG[0];
  int* g = f.v;
  g[0] = getbits(w, 0, 8); g[5] = getbits(w, 8, 8);
  int bc = getbits(w, 80, 16), de = getbits(w, 96, 16), hl = getbits(w, 112, 16);
  g[1] = bc >> 8; g[2] = bc & 255; g[3] = de >> 8; g[4] = de & 255; g[6] = hl >> 8; g[7] = hl & 255;
  g[8] = getbits(w, 32, 8); g[9] = getbits(w, 40, 8);
  g[10] = (getbits(w, 16, 8) << 8) | getbits(w, 24, 8);
  g[11] = getbits(w, 144, 16); g[12] = getbits(w, 160, 16); g[13] = getbits(w, 176, 16);
  g[14] = getbits(w, 128, 16); g[15] = getbits(w, 192, 16);
  g[16] = getbits(w, 64, 16); g[17] = getbits(w, 48, 16);
  g[18] = top->BWZ; g[19] = getbits(w, 210, 1); g[20] = getbits(w, 211, 1); g[21] = getbits(w, 208, 2);
  g[22] = top->BSetEI; g[23] = 0; g[24] = top->BQ;
}
static const char* GN[25] = { "a", "b", "c", "d", "e", "f", "h", "l", "i", "r", "af_", "bc_", "de_", "hl_", "ix", "iy", "pc", "sp", "wz", "iff1", "iff2", "im", "ei", "p", "q" };

struct Result { unsigned mask = 0; std::string sig[K_COUNT]; std::string detail; int fx = 0; };

static bool is_prefix(int op) { return op == 0xCB || op == 0xED || op == 0xDD || op == 0xFD; }

static Result run_vec(const Vec& v, uint32_t stall_seed) {
  Result res;
  std::vector<int> touched;
  for (auto& m : v.ram) { mem[m.first] = (u8)m.second; touched.push_back(m.first); }
  bus.reset(); bus.ports = const_cast<std::vector<std::array<int, 3>>*>(&v.ports);
  reset_cpu(); load_regs(v.I);
  std::vector<Row> rows; bool pending = false; int ctx = 0, prev_m1n = 1; bool done = false;
  if (stall_seed) rng = stall_seed;
  while (!done) {
    if (stall_seed) { while ((rnd() & 3) == 0) { top->CEN = 0; edge(); } top->CEN = 1; }
    top->DI = di_val; edge();
    int m1n = top->M1_n;
    if (!m1n && prev_m1n) {                                     // an M1 starts: is it a new instruction?
      int op = mem[top->A];
      if (rows.empty()) { pending = is_prefix(op); ctx = op; }
      else if (!pending) done = true;
      else if ((ctx == 0xDD || ctx == 0xFD) && (op == 0xDD || op == 0xFD || op == 0xED)) done = true;
      else pending = false;
    }
    prev_m1n = m1n;
    if (done) break;
    Row r; sample(r); rows.push_back(r);
    bus.step();
    if (rows.size() > 80) break;
  }
  // the registers, read with WAIT_n low so the next instruction has not started
  top->WAIT_n = 0; top->CEN = 1; top->DI = di_val; edge(); edge(); top->WAIT_n = 1;
  Final fin; read_regs(fin);
  const int* G = v.G;
  unsigned mk = 0; std::string rn;
  int fdiff = fin.v[5] ^ G[5];
  if (fdiff & ~0x28) { mk |= 1u << K_FLAGS; char b[16]; snprintf(b, sizeof b, "F^%02x", fdiff); res.sig[K_FLAGS] = b; res.fx = fdiff; }
  else if (fdiff) { mk |= 1u << K_FLAGS_XY; char b[16]; snprintf(b, sizeof b, "F^%02x", fdiff); res.sig[K_FLAGS_XY] = b; res.fx = fdiff; }
  static const int REGI[] = { 0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17 };
  for (int i : REGI) if (fin.v[i] != G[i]) { mk |= 1u << K_REGS; rn += GN[i]; rn += ' '; }
  if (!rn.empty()) res.sig[K_REGS] = rn;
  if (fin.v[18] != G[18]) {
    mk |= 1u << K_WZ;
    int d = (G[18] - fin.v[18]) & 0xFFFF;
    res.sig[K_WZ] = d == 1 ? "wz is one less than expected" : ((fin.v[18] ^ G[18]) & 0xFF) == 0 ? "wz high byte differs" : ((fin.v[18] ^ G[18]) >> 8) == 0 ? "wz low byte differs" : "wz both bytes differ";
  }
  // Q: the vector holds the flags the instruction wrote, 0 if it wrote none; an instruction that wrote F = 0 looks the same as none
  if ((fin.v[24] != 0) != (G[24] != 0) && !(fin.v[24] && !G[24] && G[5] == 0)) { mk |= 1u << K_Q; res.sig[K_Q] = fin.v[24] ? "q set, expected clear" : "q clear, expected set"; }
  // label, not a measurement: every LD A,I / LD A,R vector (expected p = 1) is marked, whatever T80 does
  if (G[23]) { mk |= 1u << K_P; res.sig[K_P] = "p expected, not modelled"; }
  if (fin.v[22] != G[22]) { mk |= 1u << K_EI; res.sig[K_EI] = fin.v[22] ? "ei set, expected clear" : "ei clear, expected set"; }
  if (fin.v[19] != G[19] || fin.v[20] != G[20] || fin.v[21] != G[21]) { mk |= 1u << K_IFF; res.sig[K_IFF] = "iff/im"; }
  // memory: every expected cell, and no write outside the expected cells
  bool memerr = false;
  for (auto& m : v.fram) if (mem[m.first] != m.second) memerr = true;
  for (int a : bus.written) { bool found = false; for (auto& m : v.fram) if (m.first == a) found = true; if (!found) memerr = true; }
  if (memerr) { mk |= 1u << K_MEM; res.sig[K_MEM] = "memory"; }
  if (bus.port_err || bus.pos != v.ports.size()) { mk |= 1u << K_PORT; res.sig[K_PORT] = bus.port_err ? bus.port_msg.substr(0, 3) : "port access missing"; }
  // the bus
  if (rows.size() != v.cyc.size()) { mk |= 1u << K_LEN; char b[24]; snprintf(b, sizeof b, "len%+d", (int)rows.size() - (int)v.cyc.size()); res.sig[K_LEN] = b; }
  size_t n = rows.size() < v.cyc.size() ? rows.size() : v.cyc.size();
  for (size_t k = 0; k < n; k++) {
    const Row& g = rows[k]; const ER& e = v.cyc[k]; char gp[5]; memcpy(gp, g.p, 5);
    if (g.rfsh && gp[2] == 'm') gp[2] = '-';
    if (g.a != e.a && !(mk & (1u << K_ADDR))) { mk |= 1u << K_ADDR; char b[48]; snprintf(b, sizeof b, "addr row%zu", k + 1); res.sig[K_ADDR] = b; }
    if (strcmp(gp, e.p) && !(mk & (1u << K_PINS))) { mk |= 1u << K_PINS; char b[48]; snprintf(b, sizeof b, "%s>%s", e.p, gp); res.sig[K_PINS] = b; }
    if (e.p[1] == 'w' && gp[1] == 'w' && g.d != e.d && !(mk & (1u << K_DATA))) { mk |= 1u << K_DATA; res.sig[K_DATA] = "write data"; }
  }
  res.mask = mk;
  if (mk) {
    std::string d = v.name + ": ";
    if (mk & ((1u << K_FLAGS) | (1u << K_FLAGS_XY))) { char b[64]; snprintf(b, sizeof b, "F got %02x want %02x; ", fin.v[5], G[5]); d += b; }
    if (mk & (1u << K_REGS)) { d += "regs " + rn; for (int i : REGI) if (fin.v[i] != G[i]) { char b[40]; snprintf(b, sizeof b, "(%s %x/%x) ", GN[i], fin.v[i], G[i]); d += b; } }
    if (mk & (1u << K_Q)) d += res.sig[K_Q] + "; ";
    if (mk & (1u << K_WZ)) { char b[40]; snprintf(b, sizeof b, "wz %04x/%04x ", fin.v[18], G[18]); d += b; }
    if (mk & (1u << K_LEN)) { char b[40]; snprintf(b, sizeof b, "T %zu/%zu ", rows.size(), v.cyc.size()); d += b; }
    if (mk & ((1u << K_ADDR) | (1u << K_PINS) | (1u << K_DATA))) {
      d += "got";
      for (auto& r : rows) { char b[40]; snprintf(b, sizeof b, " %04x:%s%s", r.a, r.p, r.rfsh ? "R" : ""); d += b; }
      d += " want";
      for (auto& e : v.cyc) { char b[40]; snprintf(b, sizeof b, " %04x:%s", e.a, e.p); d += b; }
    }
    res.detail = d;
  }
  for (int a : touched) mem[a] = 0;
  for (int a : bus.written) mem[a] = 0;
  return res;
}

static bool read_vec(std::ifstream& in, Vec& v) {
  std::string tag;
  if (!(in >> tag)) return false;
  if (tag != "V") return false;
  in >> v.name;
  in >> tag; for (int i = 0; i < 25; i++) in >> v.I[i];
  int n; in >> tag >> n; v.ram.resize(n); for (auto& m : v.ram) in >> m.first >> m.second;
  in >> tag >> n; v.ports.resize(n); for (auto& p : v.ports) in >> p[0] >> p[1] >> p[2];
  in >> tag; for (int i = 0; i < 25; i++) in >> v.G[i];
  in >> tag >> n; v.fram.resize(n); for (auto& m : v.fram) in >> m.first >> m.second;
  in >> tag >> n; v.cyc.resize(n); for (auto& c : v.cyc) { std::string p; in >> c.a >> c.d >> p; memcpy(c.p, p.c_str(), 5); }
  in >> tag;   // E
  return true;
}

struct Sig { long n = 0; std::string first; };

static int main_vec(int argc, char** argv) {
  uint32_t stall = 0; int i = 2;
  if (i < argc && !strcmp(argv[i], "--stall")) { stall = (uint32_t)atoi(argv[i + 1]); if (!stall) stall = 1; i += 2; }
  std::map<std::string, Sig> sigs; long total = 0, bad = 0; long kt[K_COUNT] = {0};
  for (; i < argc; i++) {
    std::ifstream in(argv[i]); if (!in) { fprintf(stderr, "cannot open %s\n", argv[i]); return 2; }
    std::string base = argv[i]; size_t sl = base.find_last_of('/'); if (sl != std::string::npos) base = base.substr(sl + 1);
    size_t dot = base.find('.'); if (dot != std::string::npos) base = base.substr(0, dot);
    long n = 0, f = 0, kc[K_COUNT] = {0}; int shown = 0;
    Vec v;
    while (read_vec(in, v)) {
      Result r = run_vec(v, stall ? stall + (uint32_t)n * 7919u : 0);
      n++;
      if (r.mask) {
        f++;
        for (int k = 0; k < K_COUNT; k++) if (r.mask & (1u << k)) {
          kc[k]++;
          std::string key = std::string(KNAME[k]) + ": " + r.sig[k];
          Sig& s = sigs[key]; if (s.n++ == 0) s.first = base + " " + v.name;
        }
        if (shown < 2) { printf("X %s %s\n", base.c_str(), r.detail.c_str()); shown++; }
      }
    }
    printf("S %s %ld %ld", base.c_str(), n, f);
    for (int k = 0; k < K_COUNT; k++) { printf(" %ld", kc[k]); kt[k] += kc[k]; }
    printf("\n");
    total += n; bad += f;
  }
  for (auto& s : sigs) printf("G\t%s\t%ld\t%s\n", s.first.c_str(), s.second.n, s.second.first.c_str());
  printf("T %ld %ld", total, bad); for (int k = 0; k < K_COUNT; k++) printf(" %ld", kt[k]); printf("\n");
  fflush(stdout);
  return 0;
}

static int main_zex(int argc, char** argv) {
  if (argc < 3) return 2;
  uint64_t maxticks = argc > 3 ? strtoull(argv[3], 0, 10) : ~0ull;
  std::ifstream in(argv[2], std::ios::binary); if (!in) { fprintf(stderr, "cannot open %s\n", argv[2]); return 2; }
  in.read((char*)mem + 0x100, 0xF000 - 0x100);
  mem[5] = 0xC9; mem[6] = 0x00; mem[7] = 0xF0;
  bus.reset(); bus.ports = nullptr;
  reset_cpu();
  int I[25] = {0}; I[23] = 0x100; I[24] = 0xFFFF; load_regs(I);
  auto t0 = std::chrono::steady_clock::now();
  int prev_m1n = 1; uint64_t start = g_ticks; long ok = 0, err = 0; std::string out, line;
  auto emit = [&](char c) { out += c; if (c == '\n') { fputs(line.c_str(), stdout); fputc('\n', stdout); fflush(stdout); line.clear(); } else if (c != '\r') line += c; };
  while (g_ticks - start < maxticks) {
    top->DI = di_val; edge();
    int m1n = top->M1_n;
    if (!m1n && prev_m1n) {
      int a = top->A;
      if (a == 0) break;
      if (a == 5) {
        const uint32_t* w = &top->REG[0];
        int c = getbits(w, 80, 8), de = getbits(w, 96, 16);
        if (c == 2) emit((char)(de & 255));
        else if (c == 9) for (int p = de; mem[p & 0xFFFF] != '$'; p++) emit((char)mem[p & 0xFFFF]);
      }
    }
    prev_m1n = m1n;
    bus.step();
  }
  if (!line.empty()) { fputs(line.c_str(), stdout); fputc('\n', stdout); }
  for (size_t p = 0; (p = out.find(" OK", p)) != std::string::npos; p += 3) ok++;
  for (size_t p = 0; (p = out.find("ERROR", p)) != std::string::npos; p += 5) err++;
  double s = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  bool finished = top->A == 0 || g_ticks - start < maxticks;
  printf("\nzex: %ld OK, %ld ERROR; %llu T-states in %.0f s (%.2f MHz of simulated clock); %s\n", ok, err, (unsigned long long)(g_ticks - start), s, (g_ticks - start) / s / 1e6, finished ? "finished" : "stopped at the tick limit");
  return 0;
}

// Interrupt scenarios (the vectors never raise one). Input, per scenario (whitespace-separated, as vec2txt.mjs):
//   N name | R pc sp im iff1 iff2 i r a f bc de hl | M n addr val... | K kind handler raise (0 INT, 1 NMI; the line goes active after
//   "raise" T-states and is held; an INT is released when the acknowledge is seen) | E.   Output: Z name ticks sp iff1 iff2 r f ret_lo ret_hi   (ticks -1: no handler fetch in 400 T)
// ticks = T-states from the first T-state of the first instruction to the T-state before the handler's first M1 begins.
static int main_int(int argc, char** argv) {
  std::ifstream in(argv[2]); if (!in) return 2;
  std::string tag;
  top->NMI_n = 1; top->INT_n = 1; edge();
  while (in >> tag) {
    std::string name; in >> name;
    int I[25] = {0}; int pc, sp, im, iff1, iff2, ir, r, a, f, bc, de, hl; int n, kind, handler, raise;
    in >> tag >> pc >> sp >> im >> iff1 >> iff2 >> ir >> r >> a >> f >> bc >> de >> hl;
    I[1] = bc >> 8; I[2] = bc & 255; I[3] = de >> 8; I[4] = de & 255; I[6] = hl >> 8; I[7] = hl & 255;
    I[23] = pc; I[24] = sp; I[18] = im; I[21] = iff1; I[22] = iff2; I[8] = ir; I[9] = r; I[0] = a; I[5] = f;
    in >> tag >> n; std::vector<int> touched;
    for (int i = 0; i < n; i++) { int ad, v; in >> ad >> v; mem[ad] = (u8)v; touched.push_back(ad); }
    in >> tag >> kind >> handler >> raise; in >> tag;
    bus.reset(); bus.ports = nullptr; reset_cpu();
    top->NMI_n = 1; top->INT_n = 1; load_regs(I);
    if (raise == 0) { if (kind == 0) top->INT_n = 0; else top->NMI_n = 0; }
    int ticks = -1, prev_m1n = 1, count = 0; bool acked = false;
    for (int k = 0; k < 400; k++) {
      top->DI = di_val; edge(); count++;
      if (raise && count == raise) { if (kind == 0) top->INT_n = 0; else top->NMI_n = 0; }
      int m1n = top->M1_n;
      if (!top->IORQ_n && !m1n && !acked) { acked = true; top->INT_n = 1; }
      if (!m1n && prev_m1n && (int)top->A == handler) { ticks = count - 1; break; }
      prev_m1n = m1n;
      bus.step();
    }
    top->WAIT_n = 0; top->DI = di_val; edge(); edge(); top->WAIT_n = 1;
    Final fin; read_regs(fin);
    int spn = fin.v[17];
    printf("Z %s %d %d %d %d %d %d %d %d\n", name.c_str(), ticks, spn, fin.v[19], fin.v[20], fin.v[9], fin.v[5], mem[spn & 0xFFFF], mem[(spn + 1) & 0xFFFF]);
    for (int ad : touched) mem[ad] = 0;
    for (int ad : bus.written) mem[ad] = 0;
    top->NMI_n = 1; top->INT_n = 1; edge();    // an edge with NMI high: T80 keeps the last NMI level in a variable that reset does not touch
  }
  return 0;
}

int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  top = new VT80s;
  top->CLK = 0; top->RESET_n = 0; top->CEN = 1; top->WAIT_n = 1; top->INT_n = 1; top->NMI_n = 1; top->BUSRQ_n = 1; top->OUT0 = 0; top->DIRSet = 0; top->DI = 0xFF;
  top->eval();
  if (argc < 2) { fprintf(stderr, "usage: t80_bench vec|zex ...\n"); return 2; }
  int rc = !strcmp(argv[1], "vec") ? main_vec(argc, argv) : !strcmp(argv[1], "zex") ? main_zex(argc, argv) : !strcmp(argv[1], "int") ? main_int(argc, argv) : 2;
  delete top;
  return rc;
}
