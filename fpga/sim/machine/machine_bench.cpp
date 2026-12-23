// Machine bench (F4): drives the whole stock machine in Verilator (top machine_top, ts_machine and the outside-memory model) and writes its trace in the
// format of fpga/sim/trace/format.mjs, to be compared with the JS machine's trace by compare.mjs and frames.mjs (fpga/F4_BRIEF.md section 7).
//   machine_bench <js-prefix> <out-prefix> [--replay stop,int] [--hdl-ports LIST] [--ext-latency N] [--no-regs]
//                 [--plant-mem A] [--plant-stop R] [--plant-int F] [--plant-pix F,X,Y] [--frames]
// From the JS files it reads the header, record 0 of .ins (the starting registers), .ram (RAM at row 0), and per row only the INPUT bits and din: INT, STOP, NMI
// and din (bytes 3 to 5) — and of those only the ones asked for: --replay takes the clock stops and/or INT from the JS rows, --hdl-ports names the ports whose
// `in` data the HDL supplies (the others take the JS row's din). It NEVER reads a JS output (addr, dout, output flags, cycle, pos) or a later record.
// Ticks: one clock cycle is one tick (tick = 1 all the time); a row is 8 ticks. The first tick of a row (the edge ending phase 7 of the row before) is where
// the CPU's clock edge happens; the row's outputs are sampled right after it, and din, INT and STOP are what was presented at that edge.
#include "Vmachine.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <string>
#include <vector>
#include <chrono>

typedef uint8_t u8; typedef uint16_t u16; typedef uint32_t u32;
static Vmachine* top;

static void tick_eval() { top->clk = 0; top->eval(); top->clk = 1; top->eval(); }
static u32 getbits(const u32* w, int lo, int n) { u32 r = 0; for (int i = 0; i < n; i++) { int b = lo + i; r |= ((w[b >> 5] >> (b & 31)) & 1u) << i; } return r; }
static void setbits(u32* w, int lo, int n, u32 v) { for (int i = 0; i < n; i++) { int b = lo + i; if ((v >> i) & 1) w[b >> 5] |= 1u << (b & 31); else w[b >> 5] &= ~(1u << (b & 31)); } }

struct Regs { int pc, sp, af, bc, de, hl, ix, iy, af_, bc_, de_, hl_, wz, i, r; int iff1, iff2, im, q; };
static void load_regs(const Regs& g) {                 // DIR layout (T80.vhd): A F A' F' I R SP PC, BC DE HL IX BC' DE' HL' IY, IM(2), IFF1, IFF2
  u32* w = &top->dbg_dir[0];
  for (int i = 0; i < 7; i++) w[i] = 0;
  setbits(w, 0, 8, g.af >> 8); setbits(w, 8, 8, g.af & 255); setbits(w, 16, 8, g.af_ >> 8); setbits(w, 24, 8, g.af_ & 255); setbits(w, 32, 8, g.i); setbits(w, 40, 8, g.r);
  setbits(w, 48, 16, g.sp); setbits(w, 64, 16, g.pc);
  setbits(w, 80, 16, g.bc); setbits(w, 96, 16, g.de); setbits(w, 112, 16, g.hl); setbits(w, 128, 16, g.ix);
  setbits(w, 144, 16, g.bc_); setbits(w, 160, 16, g.de_); setbits(w, 176, 16, g.hl_); setbits(w, 192, 16, g.iy);
  setbits(w, 208, 2, g.im); setbits(w, 210, 1, g.iff1); setbits(w, 211, 1, g.iff2);
  top->dbg_dirwz = g.wz; top->dbg_dirq = g.q != 0; top->dbg_dirset = 1; top->dbg_cen_in = 1; top->dbg_hold = 1;
  tick_eval();
  top->dbg_dirset = 0; top->dbg_hold = 0; top->dbg_cen_in = 0;
}
static Regs read_regs(int& ei, int& q, int& iff1, int& iff2, int& im) {
  const u32* w = &top->dbg_reg[0];
  Regs g{};
  g.af = (getbits(w, 0, 8) << 8) | getbits(w, 8, 8); g.af_ = (getbits(w, 16, 8) << 8) | getbits(w, 24, 8);
  g.i = getbits(w, 32, 8); g.r = getbits(w, 40, 8); g.sp = getbits(w, 48, 16); g.pc = getbits(w, 64, 16);
  g.bc = getbits(w, 80, 16); g.de = getbits(w, 96, 16); g.hl = getbits(w, 112, 16); g.ix = getbits(w, 128, 16);
  g.bc_ = getbits(w, 144, 16); g.de_ = getbits(w, 160, 16); g.hl_ = getbits(w, 176, 16); g.iy = getbits(w, 192, 16);
  im = getbits(w, 208, 2); iff1 = getbits(w, 210, 1); iff2 = getbits(w, 211, 1);
  g.wz = top->dbg_bwz; ei = top->dbg_bsetei; q = top->dbg_bq;
  return g;
}

// (a macro: top and hdlPort are main's)
#define OV_CHECK() do { if (top->ov_di_en && hdlPort[top->dbg_a & 255] && (top->dbg_pins & IORQ) && (top->dbg_pins & RD)) ovBad++; } while (0)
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
static int get16(const u8* p) { return p[0] | (p[1] << 8); }
static u32 get32(const u8* p) { return (u32)p[0] | ((u32)p[1] << 8) | ((u32)p[2] << 16) | ((u32)p[3] << 24); }
static void put_rec(u8* p, u32 row, int type, int state, const Regs& g) {
  p[0] = row & 255; p[1] = (row >> 8) & 255; p[2] = (row >> 16) & 255; p[3] = (row >> 24) & 255; p[4] = type; p[5] = state;
  const int v[13] = { g.pc, g.sp, g.af, g.bc, g.de, g.hl, g.ix, g.iy, g.af_, g.bc_, g.de_, g.hl_, g.wz };
  for (int n = 0; n < 13; n++) put16(p + 6 + 2 * n, v[n]);
  p[32] = g.i; p[33] = g.r; p[34] = 0; p[35] = 0;
}
static std::string replace_first(std::string s, const std::string& from, const std::string& to) {
  size_t p = s.find(from); if (p == std::string::npos) { fprintf(stderr, "the JS header has no %s\n", from.c_str()); exit(2); }
  return s.replace(p, from.size(), to);
}
static void json_escape_into(std::string& o, const std::string& s) { for (char c : s) { if (c == '"' || c == '\\') o += '\\'; o += c; } }
static std::vector<u8> make_header(const std::vector<u8>& js, size_t hl, const char* kind, const std::string& options, const std::string& from, const std::string& driven) {
  std::string t((const char*)js.data(), hl); while (!t.empty() && (t.back() == '\n' || t.back() == ' ')) t.pop_back();
  t = replace_first(t, "\"side\":\"js\"", "\"side\":\"hdl\"");
  size_t kp = t.find("\"kind\":\""); if (kp == std::string::npos) { fprintf(stderr, "no kind in header\n"); exit(2); }
  size_t ke = t.find('"', kp + 8); t.replace(kp + 8, ke - kp - 8, kind);
  std::string o; json_escape_into(o, options);
  t = replace_first(t, "\"options\":\"\"", "\"options\":\"" + o + "\"");
  std::string f; json_escape_into(f, from);
  t.pop_back(); t += ",\"inputFrom\":\"" + f + "\",\"driven\":" + driven + "}";
  if (t.size() > hl - 1) { fprintf(stderr, "the HDL header is %zu bytes, longer than %zu\n", t.size(), hl - 1); exit(2); }
  std::vector<u8> out(hl, ' '); memcpy(out.data(), t.data(), t.size()); out[hl - 1] = '\n';
  return out;
}
static std::string json_get_str(const std::string& h, const char* key) {   // "key":"value" in a compact header (strings without escapes)
  std::string k = std::string("\"") + key + "\":\""; size_t p = h.find(k); if (p == std::string::npos) return "";
  p += k.size(); return h.substr(p, h.find('"', p) - p);
}
static long json_get_num(const std::string& h, const char* key, long dflt) {
  std::string k = std::string("\"") + key + "\":"; size_t p = h.find(k); if (p == std::string::npos) return dflt;
  return atol(h.c_str() + p + k.size());
}
static int hexv(const std::string& s) { return (int)strtol(s.c_str(), nullptr, 16); }

int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  if (argc < 3) { fprintf(stderr, "usage: machine_bench <js-prefix> <out-prefix> [--replay stop,int] [--hdl-ports LIST] [--ext-latency N] [--no-regs] [--plant-mem HEXADDR17] [--plant-stop R] [--plant-int F] [--plant-pix F,X,Y] [--frames]\n  --plant-int: the frame's interrupt request is held off for its first T (video T 0 of frame F)\n  --plant-mem: the 17-bit outside-memory address in hex (bit 16 = RAM, else ROM images: EXROM 4000-5FFF); bit 0 of the first byte read from it is flipped\n"); return 2; }
  std::string jsP = argv[1], outP = argv[2], options, hdlPorts = "all";
  bool tickMode = false;                                // F10 (F-99): trace version 2, one row a tick (the JS file is a version 2 trace)
  bool cyc1Mode = false; long c1n[4] = { 0, 0, 0, 0 }, c1bad = 0, c1firstBad = -1; int c1kind = -1, c1shown = 0;   // F10 (part 3): --cyc1 checks T80's cycle kind in every T1 row (patch 0003: 11 fetch, 01 read, 10 write, 00 other) against the pins the cycle then shows
  bool noregs = false, replayStop = false, replayInt = false, wantFrames = false; int latency = 2; long plantMem = -1, plantStop = -1, plantInt = -1, plantPix[3] = { -1, 0, 0 };
  auto note = [&](const std::string& s) { options += (options.empty() ? "" : " "); options += s; };
  for (int i = 3; i < argc; i++) {
    std::string a = argv[i];
    if (a == "--no-regs") { noregs = true; note(a); }
    else if (a == "--replay" && i + 1 < argc) { std::string v = argv[++i]; replayStop = v.find("stop") != std::string::npos; replayInt = v.find("int") != std::string::npos; note(a + " " + v); }
    else if (a == "--hdl-ports" && i + 1 < argc) { hdlPorts = argv[++i]; note(a + " " + hdlPorts); }
    else if (a == "--ext-latency" && i + 1 < argc) { latency = atoi(argv[++i]); note(a + " " + std::to_string(latency)); }
    else if (a == "--plant-mem" && i + 1 < argc) { plantMem = strtol(argv[++i], nullptr, 16); note(a + " " + std::to_string(plantMem)); }
    else if (a == "--plant-stop" && i + 1 < argc) { plantStop = atol(argv[++i]); note(a + " " + std::to_string(plantStop)); }
    else if (a == "--frames") { wantFrames = true; note(a); }
    else if (a == "--cyc1") { cyc1Mode = true; note(a); }
    else if (a == "--plant-pix" && i + 1 < argc) { std::string v = argv[++i]; note(a + " " + v); sscanf(v.c_str(), "%ld,%ld,%ld", &plantPix[0], &plantPix[1], &plantPix[2]); }
    else if (a == "--plant-int" && i + 1 < argc) { plantInt = atol(argv[++i]); note(a + " " + std::to_string(plantInt)); }
    else { fprintf(stderr, "unknown option %s\n", a.c_str()); return 2; }
  }
  // which low port bytes the HDL supplies on an IN: a table of 256
  bool hdlPort[256]; memset(hdlPort, 0, sizeof hdlPort);
  { std::string l = hdlPorts + ","; size_t p = 0;
    while (p < l.size()) { size_t e = l.find(',', p); std::string w = l.substr(p, e - p); p = e + 1;
      if (w == "all") for (int b = 0; b < 256; b++) hdlPort[b] = true;
      else if (w == "odd") { for (int b = 1; b < 256; b += 2) if (b != 0xFF) hdlPort[b] = true; }
      else if (w == "even") { for (int b = 0; b < 256; b += 2) if (b != 0xF4 && b != 0xF6) hdlPort[b] = true; }
      else if (!w.empty()) hdlPort[strtol(w.c_str(), nullptr, 16) & 255] = true; } }
  // the JS row's byte must never reach a port the HDL supplies: an IN from one with the override set is counted, and the run fails (W1: a version 1 row is 8 ticks, and above 1x the address moves inside it)
  long ovBad = 0;
  std::vector<u8> jr = slurp(jsP + ".rows"), ji = slurp(jsP + ".ins"), jram = slurp(jsP + ".ram"), jinp = slurp(jsP + ".inputs");
  size_t hr = header_len(jr, "rows"), hi = header_len(ji, "ins"), hm = header_len(jram, "ram"), hp = header_len(jinp, "inputs");
  std::string jr_hdr(jr.begin(), jr.begin() + (hr < jr.size() ? hr : jr.size()));      // the header text: spd.tape at row 0
  const size_t nInputs = (jinp.size() - hp) / 16;      // the key (and later stick) events of the scenario: u32 row, u8 kind, data (F4_BRIEF.md 6.2)
  size_t nextInput = 0; std::string audioLog; int lastSpk = 0, lastMic = 0;
  size_t N = (jr.size() - hr) / ROW_BYTES;
  if (ji.size() < hi + REC_BYTES) { fprintf(stderr, "the JS .ins has no record 0\n"); return 2; }
  if (jram.size() != hm + 49152) { fprintf(stderr, "the JS .ram is not 49152 bytes\n"); return 2; }
  std::string jhead((const char*)jr.data(), hr);
  size_t mp = jhead.find("\"machine\":"); if (mp == std::string::npos) { fprintf(stderr, "the JS header has no machine field\n"); return 2; }
  std::string mach = jhead.substr(mp);
  const int f4v = hexv(json_get_str(mach, "f4")), ffv = hexv(json_get_str(mach, "ff"));
  const long startTick = json_get_num(jhead, "startTick", 0), firstFS = json_get_num(jhead, "firstFrameStart", 0), frameTicks = json_get_num(jhead, "frameTicks", 58688 * 8);
  const long plantIntRow = plantInt >= 0 ? (plantInt * frameTicks + firstFS - startTick) / 8 : -1;     // the row of video T 0 of frame plantInt
  const long vt0 = json_get_num(mach, "vt0", 0), ph0 = json_get_num(mach, "ph0", 0), nFrames = json_get_num(jhead, "frames", 0);
  tickMode = json_get_num(jhead, "version", 1) == 2;      // a version 2 JS trace (one row a tick) is answered with a version 2 HDL trace
  const int borderv = hexv(json_get_str(mach, "border")), flashv = hexv(json_get_str(mach, "flash"));
  Regs g0{};
  { const u8* p = ji.data() + hi; int st = p[5];
    g0.pc = get16(p + 6); g0.sp = get16(p + 8); g0.af = get16(p + 10); g0.bc = get16(p + 12); g0.de = get16(p + 14); g0.hl = get16(p + 16); g0.ix = get16(p + 18); g0.iy = get16(p + 20);
    g0.af_ = get16(p + 22); g0.bc_ = get16(p + 24); g0.de_ = get16(p + 26); g0.hl_ = get16(p + 28); g0.wz = get16(p + 30); g0.i = p[32]; g0.r = p[33];
    g0.iff1 = st & 1; g0.iff2 = (st >> 1) & 1; g0.im = (st >> 2) & 3; g0.q = (st >> 5) & 1; }

  top = new Vmachine;
  auto idle_inputs = [&]() {
    top->tick = 1; top->rst = 0; top->keys_n = 0xFFFFFFFFFFULL; top->ear = 1; top->tape = (jr_hdr.find("\"tape\":1") != std::string::npos) ? 1 : 0; top->joy0_n = 0xFF; top->joy1_n = 0xFF; top->lat = latency; top->plant_en = 0; top->plant_addr = 0; top->mbd_we = 0; top->mbd_addr = 0; top->mbd_din = 0;
    top->dbg_wait_n = 1; top->dbg_hold = 0; top->dbg_cen_in = 0; top->dbg_dirset = 0; top->dbg_dirwz = 0; top->dbg_dirq = 0;
    top->ov_stop_en = 0; top->ov_stop = 0; top->ov_int_en = 0; top->ov_int = 0; top->ov_di_en = 0; top->ov_di = 0xFF;
    top->pl_border = 0; top->pl_mic = 0; top->pl_spk = 0; top->pl_frames = 0; top->pl_req = 0; top->pl_ayw_en = 0; top->pl_ayw_sel = 0; top->pl_ayw_val = 0;
    top->pl_en = 0; top->pl_f4 = 0; top->pl_ff = 0; top->pl_ph = 0; top->pl_lt = 0; top->pl_line = 0; top->bd_we = 0; top->bd_addr = 0; top->bd_din = 0;
  };
  idle_inputs(); top->dbg_hold = 1; top->clk = 0; top->rst = 1; top->eval();      // held from the start: the CPU takes no edge until the first row's
  if (plantMem >= 0) { top->plant_en = 1; top->plant_addr = (u32)plantMem; }
  // reset, then the RAM backdoor, then the register load and the preload of the machine's own registers (held: the machine does not move)
  tick_eval(); tick_eval(); top->rst = 0;
  for (int a = 0; a < 16384; a++) { top->bd_we = 1; top->bd_addr = a; top->bd_din = jram[hm + a]; tick_eval(); }
  top->bd_we = 0;
  for (int a = 0; a < 32768; a++) { top->mbd_we = 1; top->mbd_addr = a; top->mbd_din = jram[hm + 16384 + a]; tick_eval(); }
  top->mbd_we = 0;
  top->pl_en = 1; top->pl_f4 = f4v; top->pl_ff = ffv; top->pl_border = borderv & 7;
  top->pl_frames = (flashv - (vt0 == 0 ? 1 : 0)) & 255;      // the machine counts at the last tick of a frame, which is the first tick when it starts at video T 0
  { long vt = vt0; int ph = (int)ph0 - 1; if (ph < 0) { ph = 7; vt -= 1; if (vt < 0) vt += 58688; } top->pl_ph = ph; top->pl_lt = (u32)(vt % 224); top->pl_line = (u32)(vt / 224); }      // the tick before the first row (version 1: ph0 is 0, the phase before it is 7 of the T before)
  top->pl_req = (int)json_get_num(mach, "irq", 0);                      // the interrupt request as the JS machine holds it at row 0 (a snapshot's)
  tick_eval(); top->pl_en = 0;
  { // the AY's registers and select, written through its own port path (a snapshot's; all 0 for a fresh machine)
    const std::string ayRegs = json_get_str(mach, "ayRegs"); const int aySel = hexv(json_get_str(mach, "aySel"));
    auto ayw = [&](bool sel, int v) { top->pl_ayw_en = 1; top->pl_ayw_sel = sel; top->pl_ayw_val = v; tick_eval(); top->pl_ayw_en = 0; tick_eval(); tick_eval(); };
    for (int r = 0; r < 16 && (size_t)(2 * r + 1) < ayRegs.size(); r++) { ayw(true, r); ayw(false, hexv(ayRegs.substr(2 * r, 2))); }
    ayw(true, aySel);
  }
  auto t0 = std::chrono::steady_clock::now();
  load_regs(g0);                                       // the load edge is not a row

  std::vector<u8> outRows(N * ROW_BYTES, 0), outRecs; outRecs.reserve(1 << 20);
  // the picture: a frame is the window pixels (lines 16-255, columns 64-703) between the first and the last one
  const size_t FRAME_BYTES = 640 * 240;
  std::vector<u8> framesOut(wantFrames ? (size_t)nFrames * FRAME_BYTES : 0); long curFrame = -1;
  auto grab = [&]() {
    if (!wantFrames || !top->pix_valid) return;
    int ln = top->pix_line, col = top->pix_col;
    if (ln < 16 || ln >= 256 || col < 64 || col >= 704) return;
    int x = col - 64, y = ln - 16;
    if (x == 0 && y == 0) curFrame++;
    if (curFrame < 0 || curFrame >= nFrames) return;
    int c = top->pix_c; if (c == 8) c = 0;
    framesOut[curFrame * FRAME_BYTES + (size_t)y * 640 + x] = c;
  };
  enum { S_START, S_XY, S_SECOND, S_CHAIN } st = S_START;
  bool prevM1High = true; int since = 0;
  bool newrec = false, opcPending = false, wantWait = false; size_t curRec = 0; long records = 0;
  const u8* jin = jr.data() + hr;
  if (!tickMode) for (size_t k = 0; k < N; k++) {
    const u8* in = jin + k * ROW_BYTES;
    int jdin = in[3], jfl = (in[4] | (in[5] << 8));
    // the overrides for the edge that produces row k (set on the tick that is the edge; held through the ticks before it, where they do nothing)
    top->ov_stop_en = replayStop || ((long)k == plantStop); top->ov_stop = replayStop ? ((jfl & STOP) ? 1 : 0) : 0;
    if ((long)k == plantStop) top->ov_stop = 0;
    top->ov_int_en = replayInt || k == plantIntRow; top->ov_int = (replayInt && k != plantIntRow && (jfl & INT)) ? 1 : 0;
    top->clk = 0; top->eval();                         // settle the combinational outputs for this edge
    int low = top->dbg_a & 255;
    top->ov_di_en = hdlPort[low] ? 0 : 1; top->ov_di = jdin;
    top->dbg_wait_n = wantWait ? 0 : 1;
    top->eval();
    // what is presented at this edge
    int pdin = top->dbg_di, pint = top->dbg_int_n ? 0 : 1, pcen = top->dbg_cen;
    OV_CHECK(); top->clk = 1; top->eval(); grab();
    // the scenario's input events from the first tick of their row (after the edge that produces it: a read at the previous row's edge still sees the old keys)
    while (nextInput < nInputs && get32(jinp.data() + hp + nextInput * 16) <= (u32)k) {
      const u8* e = jinp.data() + hp + nextInput * 16;
      if (e[4] == 0) { unsigned long long v = 0; for (int r = 0; r < 8; r++) v |= (unsigned long long)(e[5 + r] & 0x1F) << (5 * r); top->keys_n = v; }
      else if (e[4] == 1) { top->joy0_n = e[5]; top->joy1_n = e[6]; }
      else if (e[4] == 2) { top->tape = e[5] & 1; }                 // F10 (F-161): the tape flag (the player plays), at the row of the first tick after the JS deck's change
      else if (e[4] == 3) { top->ear = e[5] & 1; }                  // F10 (F-161): the EAR level JS returned on a ULA port read while the deck plays
      else { fprintf(stderr, "unknown input kind %d\n", e[4]); return 2; }
      nextInput++;
    }
    { int spk = top->speaker, mic = top->mic; if (spk != lastSpk || mic != lastMic) { audioLog += std::to_string(k) + " " + std::to_string(spk) + " " + std::to_string(mic) + "\n"; lastSpk = spk; lastMic = mic; } }
    bool stop = !pcen;
    // sample the row's outputs
    int flags = top->dbg_pins;
    if (cyc1Mode && !stop) {                          // one row per non-stop T-state: a T1 row opens a cycle; the first row after it that shows a memory read, write or fetch names the kind
      if (top->dbg_t1) {
        if (c1kind >= 0) { c1n[c1kind]++; if (c1shown != c1kind) { c1bad++; if (c1firstBad < 0) c1firstBad = (long)k; } }
        c1kind = top->dbg_cyc1; c1shown = 0;
      } else if (c1kind >= 0 && c1shown == 0) {
        if ((flags & MREQ) && (flags & RD)) c1shown = (flags & M1) ? 3 : 1;
        else if ((flags & MREQ) && (flags & WR)) c1shown = 2;
      }
    }
    int addr = top->dbg_a, dout = (flags & WR) ? (int)top->dbg_do : 0;
    u8* o = outRows.data() + k * ROW_BYTES;
    put16(o, addr); o[2] = dout; o[3] = pdin; put16(o + 4, flags | (pint ? INT : 0) | (stop ? STOP : 0)); o[6] = 0; o[7] = 0;
    top->dbg_wait_n = 1;
    if (!stop) {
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
          if (!(flags & RD)) { outRecs[curRec + 4] = 1; opcPending = false; st = S_START; }     // RD high: an interrupt acknowledge
          else if (!noregs) {                          // read the registers at this T2 with an extra edge: the machine held, WAIT_n low
            top->dbg_hold = 1; top->dbg_cen_in = 1; top->dbg_wait_n = 0; top->clk = 0; top->eval(); top->clk = 1; top->eval();
            top->dbg_hold = 0; top->dbg_cen_in = 0; top->dbg_wait_n = 1;
            int ei, q, iff1, iff2, im; Regs g = read_regs(ei, q, iff1, iff2, im);
            bool halted = (flags & HALT) != 0;
            int stt = (iff1 ? 1 : 0) | (iff2 ? 2 : 0) | (im << 2) | (ei ? 16 : 0) | (q ? 32 : 0) | (halted ? 64 : 0);
            put_rec(outRecs.data() + curRec, (u32)(outRecs[curRec] | (outRecs[curRec + 1] << 8) | (outRecs[curRec + 2] << 16) | ((u32)outRecs[curRec + 3] << 24)), outRecs[curRec + 4], stt, g);
          }
        }
        if (since == 3 && opcPending) {
          opcPending = false;
          int op = pdin; bool pre = (op == 0xDD || op == 0xFD);
          if (st == S_START) st = pre ? S_XY : (op == 0xCB || op == 0xED) ? S_SECOND : S_START;
          else if (st == S_XY || st == S_CHAIN) st = pre ? S_CHAIN : (op == 0xED) ? S_SECOND : S_START;
          else st = S_START;
        }
      }
      prevM1High = !m1low;
    }
    // the other seven ticks of the row
    for (int t = 0; t < 7; t++) { top->clk = 0; top->eval(); top->ov_di_en = hdlPort[top->dbg_a & 255] ? 0 : 1; top->clk = 1; top->eval(); grab(); }
  } else {
    // ---- version 2 (F-99): one row a tick. Row t = the machine during tick t (the outputs after the edge that ended tick t - 1); INT and CE are what is presented at the edge that ends the tick; STOP = the CPU is held:
    // a tick that follows a due clock enable that was withheld, up to and including the tick whose edge gives it (due: the speed generator's c_last, which is phase 7 at 1x). din is what is presented at that edge.
    bool holding = false, tstate = true; int lastCeDin = 0xFF; bool haveFirst = false;
    {   // the edge that ends tick -1 (it starts the first T-state), as the first row's edge in version 1
      const u8* in = jin; int jfl = in[4] | (in[5] << 8);
      top->ov_stop_en = 0; top->ov_stop = 0; top->ov_int_en = replayInt; top->ov_int = (replayInt && (jfl & INT)) ? 1 : 0;
      top->clk = 0; top->eval(); int low = top->dbg_a & 255; top->ov_di_en = hdlPort[low] ? 0 : 1; top->ov_di = in[3]; top->dbg_wait_n = 1; top->eval();
      OV_CHECK(); top->clk = 1; top->eval(); grab(); (void)haveFirst;
    }
    for (size_t t = 0; t < N; t++) {
      const u8* in = jin + t * ROW_BYTES;
      int jdin = in[3], jfl = (in[4] | (in[5] << 8));
      top->ov_stop_en = 0; top->ov_stop = 0;
      top->ov_int_en = replayInt; top->ov_int = (replayInt && (jfl & INT)) ? 1 : 0;
      // the input events of the scenario, after the edge that ended the tick before
      while (nextInput < nInputs && get32(jinp.data() + hp + nextInput * 16) <= (u32)t) {
        const u8* e = jinp.data() + hp + nextInput * 16;
        if (e[4] == 0) { unsigned long long v = 0; for (int r = 0; r < 8; r++) v |= (unsigned long long)(e[5 + r] & 0x1F) << (5 * r); top->keys_n = v; }
        else if (e[4] == 1) { top->joy0_n = e[5]; top->joy1_n = e[6]; }
      else if (e[4] == 2) { top->tape = e[5] & 1; }                 // F10 (F-161): the tape flag (the player plays), at the row of the first tick after the JS deck's change
      else if (e[4] == 3) { top->ear = e[5] & 1; }                  // F10 (F-161): the EAR level JS returned on a ULA port read while the deck plays
      else { fprintf(stderr, "unknown input kind %d\n", e[4]); return 2; }
        nextInput++;
      }
      top->clk = 0; top->eval();
      int low = top->dbg_a & 255;
      top->ov_di_en = hdlPort[low] ? 0 : 1; top->ov_di = jdin;
      top->dbg_wait_n = wantWait ? 0 : 1;
      top->eval();
      int pdin = top->dbg_di, pint = top->dbg_int_n ? 0 : 1, pcen = top->dbg_cen, due = top->dbg_due;
      { int spk = top->speaker, mic = top->mic; if (spk != lastSpk || mic != lastMic) { audioLog += std::to_string(t) + " " + std::to_string(spk) + " " + std::to_string(mic) + "\n"; lastSpk = spk; lastMic = mic; } }
      int flags = top->dbg_pins, addr = top->dbg_a, dout = (flags & WR) ? (int)top->dbg_do : 0;
      u8* o = outRows.data() + t * ROW_BYTES;
      put16(o, addr); o[2] = dout; o[3] = pdin; put16(o + 4, flags | (pint ? INT : 0) | (holding ? STOP : 0) | (pcen ? 2048 : 0)); o[6] = 0; o[7] = 0;
      if (tstate && !holding) {                       // the first tick of a T-state that runs: version 1's row logic
        bool m1low = flags & M1;
        if (m1low && prevM1High) {
          bool haltNow = flags & HALT;
          newrec = haltNow || st == S_START || st == S_CHAIN;
          if (newrec) { outRecs.resize(outRecs.size() + REC_BYTES, 0); curRec = outRecs.size() - REC_BYTES; Regs z{}; put_rec(outRecs.data() + curRec, (u32)t, haltNow ? 3 : 0, 128, z); records++; }
          opcPending = !haltNow;
          if (haltNow) st = S_START;
          since = 1;
          wantWait = newrec && !noregs;
        } else if (since > 0) {
          since++;
          wantWait = false;
          if (since == 2 && newrec) {
            if (!(flags & RD)) { outRecs[curRec + 4] = 1; opcPending = false; st = S_START; }
            else if (!noregs) {
              top->dbg_hold = 1; top->dbg_cen_in = 1; top->dbg_wait_n = 0; top->clk = 0; top->eval(); top->clk = 1; top->eval();
              top->dbg_hold = 0; top->dbg_cen_in = 0; top->dbg_wait_n = 1; top->clk = 0; top->eval();
              int ei, q, iff1, iff2, im; Regs g = read_regs(ei, q, iff1, iff2, im);
              bool halted = (flags & HALT) != 0;
              int stt = (iff1 ? 1 : 0) | (iff2 ? 2 : 0) | (im << 2) | (ei ? 16 : 0) | (q ? 32 : 0) | (halted ? 64 : 0);
              put_rec(outRecs.data() + curRec, (u32)(outRecs[curRec] | (outRecs[curRec + 1] << 8) | (outRecs[curRec + 2] << 16) | ((u32)outRecs[curRec + 3] << 24)), outRecs[curRec + 4], stt, g);
            }
          }
          if (since == 3 && opcPending) {
            opcPending = false;
            int op = lastCeDin; bool pre = (op == 0xDD || op == 0xFD);       // the byte the CPU took at the edge that ended T2
            if (st == S_START) st = pre ? S_XY : (op == 0xCB || op == 0xED) ? S_SECOND : S_START;
            else if (st == S_XY || st == S_CHAIN) st = pre ? S_CHAIN : (op == 0xED) ? S_SECOND : S_START;
            else st = S_START;
          }
        }
        prevM1High = !m1low;
      }
      if (pcen) lastCeDin = pdin;
      OV_CHECK(); top->clk = 1; top->eval(); grab();
      if (pcen) { holding = false; tstate = true; } else { tstate = false; if (due) holding = true; }
    }
  }
  double secs = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
  // the RAM at the end
  std::vector<u8> ramend(49152);
  for (int a = 0; a < 16384; a++) { top->bd_addr = a; top->eval(); ramend[a] = top->bd_q; }
  for (int a = 0; a < 32768; a++) { top->mbd_addr = a; top->eval(); ramend[16384 + a] = top->mbd_q; }
  const std::string driven = std::string("{\"din\":\"hdl\",\"inPorts\":\"") + hdlPorts + "\",\"stop\":\"" + (replayStop ? "js" : "hdl") + "\",\"int\":\"" + (replayInt ? "js" : "hdl") + "\",\"latency\":" + std::to_string(latency) + "}";
  std::vector<u8> h1 = make_header(jr, hr, "rows", options, jsP, driven), h2 = make_header(ji, hi, "ins", options, jsP, driven), h3 = make_header(jram, hm, "ramend", options, jsP, driven);
  if (wantFrames) {
    if (curFrame + 1 < nFrames) { fprintf(stderr, "only %ld of %ld frames were completed\n", curFrame + 1, nFrames); return 2; }
    if (plantPix[0] >= 0 && plantPix[0] < nFrames) { u8& p = framesOut[plantPix[0] * FRAME_BYTES + plantPix[2] * 640 + plantPix[1]]; p = (p ^ 1) & 15; }
    std::vector<u8> h4 = make_header(jr, hr, "frames", options, jsP, driven);
    FILE* ff2 = fopen((outP + ".frames").c_str(), "wb"); if (!ff2) return 2;
    fwrite(h4.data(), 1, h4.size(), ff2); fwrite(framesOut.data(), 1, framesOut.size(), ff2); fclose(ff2);
  }
  FILE* f = fopen((outP + ".rows").c_str(), "wb"); if (!f) { fprintf(stderr, "cannot write %s.rows\n", outP.c_str()); return 2; }
  fwrite(h1.data(), 1, h1.size(), f); fwrite(outRows.data(), 1, outRows.size(), f); fclose(f);
  f = fopen((outP + ".ins").c_str(), "wb"); if (!f) return 2;
  fwrite(h2.data(), 1, h2.size(), f); fwrite(outRecs.data(), 1, outRecs.size(), f); fclose(f);
  f = fopen((outP + ".ramend").c_str(), "wb"); if (!f) return 2;
  fwrite(h3.data(), 1, h3.size(), f); fwrite(ramend.data(), 1, ramend.size(), f); fclose(f);
  { FILE* fa = fopen((outP + ".audio").c_str(), "w"); if (fa) { fputs(audioLog.c_str(), fa); fclose(fa); } }      // row, speaker, mic at each change
  printf("machine_bench: %zu rows, %ld records, %.1f s, %.0f rows a second\n", N, records, secs, N / (secs > 0 ? secs : 1e-9));
  if (cyc1Mode) printf("CYC1 other %ld read %ld write %ld fetch %ld mismatches %ld first %ld\n", c1n[0], c1n[1], c1n[2], c1n[3], c1bad, c1firstBad);
  if (cyc1Mode && c1bad) { delete top; return 1; }
  delete top;
  if (ovBad) { fprintf(stderr, "OVERRIDE: %ld ticks with the JS byte on an IN from a port --hdl-ports names\n", ovBad); return 1; }
  return 0;
}
