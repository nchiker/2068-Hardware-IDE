// Ours (connected stage C1, fpga/SCLD2_CONNECT_BRIEF.md 7), MIT. The Verilator bench of part C1 (tests/fpga-scld2c.mjs): scld2_regs, scld2_pal and scld2_disp (c1_top.v) against core/scld2.js.
//   Vbench --mem MEM.BIN --mode N --script FILE [--model A|B] [--seed N] [--frames N] [--dump FILE]
// MEM.BIN is the 512 KB video memory (words little-endian). The script's lines: "W reg val" and "R reg" (reg = the register number, 0x40 up), executed one after another 16 clocks apart after the reset (they wait for the
// palette loader when the chip holds them); a line starting "@N" runs when the stream's clock is N or later. Then the stock pixel stream runs --frames frames (one pixel every 2 clocks, columns 0-895 of lines
// 0-261, 1,792 clocks a line; the stock colour of pixel (line, col) is (7 * line + 3 * col + line / 8) & 15), the memory model answers the display's word requests, and the last frame's window
// (pix_line 16-255, pix_col 64-703) is written to --dump as 640 x 240 x 3 bytes (r, g, b).
// The memory model: one slot every 8 clocks (clock % 8 == 3) takes a request, except every 20th (a refresh; model B also loses a slot in 4 at random); the word comes back 15 clocks later (model B: 12-24, never out of order).
// Output lines: "READ reg value hold line frame" for every R, "LATE n", "WBASE n", "FRAMES n", "RESULT".
#include "Vtop.h"
#include "verilated.h"
#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include <deque>
#include <fstream>
#include <sstream>

struct Op { bool wr; int reg, val; long at; };
int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  std::string memf, scriptf, dumpf; int mode = 0, frames = 1; char model = 'A'; uint32_t seed = 1;
  for (int i = 1; i < argc; i++) {
    std::string a = argv[i];
    if (a == "--mem") memf = argv[++i]; else if (a == "--mode") mode = atoi(argv[++i]); else if (a == "--script") scriptf = argv[++i];
    else if (a == "--model") model = argv[++i][0]; else if (a == "--seed") seed = atoi(argv[++i]); else if (a == "--frames") frames = atoi(argv[++i]); else if (a == "--dump") dumpf = argv[++i];
  }
  std::vector<uint8_t> mem(524288, 0);
  if (!memf.empty()) { std::ifstream f(memf, std::ios::binary); f.read((char*)mem.data(), mem.size()); }
  std::vector<Op> pre, timed;
  if (!scriptf.empty()) {
    std::ifstream f(scriptf); std::string line;
    while (std::getline(f, line)) {
      std::istringstream ss(line); std::string t; ss >> t; if (t.empty()) continue;
      long at = -1; if (t[0] == '@') { at = atol(t.c_str() + 1); ss >> t; }
      Op op{t == "W", 0, 0, at}; ss >> std::hex >> op.reg; if (op.wr) ss >> std::dec >> op.val;
      (at < 0 ? pre : timed).push_back(op);
    }
  }
  Vtop* top = new Vtop;
  uint64_t rng = seed * 2654435761u + 12345; auto rnd = [&]() { rng = rng * 6364136223846793005ULL + 1442695040888963407ULL; return (uint32_t)(rng >> 33); };
  auto tick = [&]() { top->clk = 1; top->eval(); top->clk = 0; top->eval(); };
  top->mode = mode; top->rst = 1; top->cpu_req = 0; top->s_valid = 0; top->d_ack = 0; top->d_rvalid = 0; top->frame_tick = 0; top->line_in = 0;
  for (int i = 0; i < 8; i++) tick();
  top->rst = 0;
  // ---- the CPU accesses
  struct Cur { bool on = false; Op op; uint64_t present = 0; } cur;
  size_t pi = 0, ti = 0; uint64_t gapUntil = 0; bool dropReq = false;
  // ---- the stream and the memory
  bool streaming = false; uint64_t sclk = 0, now = 8; long frameNo = 0; int curLine = 0, curCol = 0;
  struct Req { uint64_t at; uint32_t data; }; std::deque<Req> inflight; uint64_t lastAt = 0; long slotN = 0;
  std::vector<uint8_t> frame(640 * 240 * 3, 0); long frameCapt = -1; std::vector<uint8_t> shown(640 * 240 * 3, 0); long shownFrame = -1;
  long totalClocks = 0; const long lineClk = 1792; bool done = false;
  for (;; now++) {
    // CPU access
    if (!cur.on && (pi < pre.size() || (streaming && ti < timed.size() && (long)sclk >= timed[ti].at)) && now >= gapUntil) {
      const bool isPre = pi < pre.size(); cur.op = isPre ? pre[pi++] : timed[ti++]; cur.on = true; cur.present = now;
      top->cpu_req = 1; top->cpu_we = cur.op.wr; top->cpu_reg = cur.op.reg - 0x40; top->cpu_wdata = cur.op.wr ? cur.op.val : 0; top->line_in = curLine;
    }
    if (pi >= pre.size() && !streaming && !cur.on) { streaming = true; sclk = 0; }
    // the stream
    top->s_valid = 0; top->frame_tick = 0;
    if (streaming) {
      if ((sclk & 1) == 0) {
        uint64_t k = sclk / 2; int line = (int)((k / 896) % 262), col = (int)(k % 896); curLine = line; curCol = col;
        top->s_valid = 1; top->s_line = line; top->s_col = col; top->s_c = (7 * line + 3 * col + line / 8) & 15;
        if (line == 0 && col == 0) { top->frame_tick = 1; frameNo = (long)(k / (896 * 262)); }
      }
      top->line_in = curLine;
    }
    // the memory: answers due now
    top->d_rvalid = 0; top->d_rdata = 0; top->d_ack = 0;
    if (!inflight.empty() && inflight.front().at <= now) { top->d_rvalid = 1; top->d_rdata = inflight.front().data; inflight.pop_front(); }
    top->eval();
    if (top->d_req && (now % 8) == 3) {
      slotN++;
      bool lose = (slotN % 20) == 19 || (model == 'B' && (rnd() % 4) == 0);
      if (!lose) {
        top->d_ack = 1; top->eval(); uint32_t a = top->d_addr; uint32_t w = (a < 131072) ? (mem[a * 4] | (mem[a * 4 + 1] << 8) | (mem[a * 4 + 2] << 16) | ((uint32_t)mem[a * 4 + 3] << 24)) : 0;
        uint64_t lat = model == 'B' ? 12 + rnd() % 13 : 15; uint64_t at = now + lat; if (at <= lastAt) at = lastAt + 1; lastAt = at; inflight.push_back({at, w});
      }
    }
    // the CPU access performed
    if (cur.on && top->cpu_ack) {
      if (!cur.op.wr) printf("READ %x %d %llu %d %ld\n", cur.op.reg, (int)top->cpu_rdata, (unsigned long long)(now - cur.present), curLine, frameNo);
      cur.on = false; dropReq = true; gapUntil = now + 16;      // the request stays high through this clock's edge, which performs the access
    }
    // the output pixel
    if (top->r_valid && top->r_line >= 16 && top->r_line < 256 && top->r_col >= 64 && top->r_col < 704) {
      if (frameCapt != frameNo) { frameCapt = frameNo; }
      size_t o = ((size_t)(top->r_line - 16) * 640 + (top->r_col - 64)) * 3; uint32_t c = top->r_rgb;
      frame[o] = (c >> 16) & 255; frame[o + 1] = (c >> 8) & 255; frame[o + 2] = c & 255;
    }
    if (streaming && curLine == 261 && curCol == 895 && (sclk & 1) == 0 && frameNo + 1 >= frames) { done = true; }
    if (streaming) sclk++;
    tick();
    if (dropReq) { top->cpu_req = 0; dropReq = false; top->eval(); }
    if (done) { for (int i = 0; i < 40; i++) { top->s_valid = 0; top->d_ack = 0; top->d_rvalid = 0; top->eval();
        if (top->r_valid && top->r_line >= 16 && top->r_line < 256 && top->r_col >= 64 && top->r_col < 704) { size_t o = ((size_t)(top->r_line - 16) * 640 + (top->r_col - 64)) * 3; uint32_t c = top->r_rgb; frame[o] = (c >> 16) & 255; frame[o + 1] = (c >> 8) & 255; frame[o + 2] = c & 255; }
        tick(); } break; }
    if (now > 40000000ULL) { printf("FAIL hang\n"); return 1; }
  }
  if (!dumpf.empty()) { FILE* f = fopen(dumpf.c_str(), "wb"); fwrite(frame.data(), 1, frame.size(), f); fclose(f); }
  printf("LATE %d\nWBASE %d\nFRAMES %ld\nRESULT ok\n", (int)top->late_lines, (int)top->wbase, frameNo + 1);
  delete top; return 0;
}
