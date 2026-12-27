// SCLD 2 rest R2 (tests/fpga-scld2r2.mjs), ours, MIT. scld2_conn driven as the machine drives it: the video stream (a line 1,792 clocks, a pixel every 2), the frame and line-39 ticks, registers
// written one access at a time, and the two memory users it needs, played from one video memory: the display's word requests and the sprites' row jobs (LAT clocks from the job to the first word).
// L n [c]: the accesses after it, in this frame, start at machine line n, clock c (0 to 1,791). mem.bin: the video memory at the start (524,288 bytes).
// F v (in a script, read at once) sets the stock flash phase. With --tall each frame is 384 rows: two for each screen line (modes 5 and 6; in other modes the line twice).
// Usage: Vbench script out mem.bin [--lat N] [--tall]. The script, a line each: F (a frame starts), W reg val, R reg (the value goes to "r <value>" on stdout), V addr val (a video memory byte), E (the frame runs
// to its end; its picture area goes to out: 192 x 512 16-bit words, bit 8 = stock). W and R run from machine line 1 on and must be done before line 39.
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <string>
#include <vector>
#include <deque>
#include <fstream>
#include <sstream>
#include "Vtop.h"
#include "verilated.h"

static Vtop* top;
static std::vector<uint8_t> vmem(1 << 19, 0);
static long lat = 60;
static uint32_t word(uint32_t w) { uint32_t a = (w << 2) & 0x7FFFF; return vmem[a] | (vmem[a + 1] << 8) | (vmem[a + 2] << 16) | ((uint32_t)vmem[a + 3] << 24); }

struct Op { char t; int a, v; };          // L a [c]: the accesses after it wait for machine line a, clock c (they may then run past line 39; from line 261 on, into line 0)
static int atLine = 1, atClock = 0;
static std::deque<Op> ops;
static int opGap = 0, opState = 0;                 // 0 idle, 1 request up, 2 the clock after the ack (read data)
static long sprDue = -1, clocks = 0; static int sprK = -1;
static std::deque<std::pair<long, uint32_t>> dq;
static bool tall = false;
static std::vector<uint16_t> pic(192 * 512, 0x1FF);
static int line = 0, lc = 0;                       // the machine line and the clock in it
static long held = 0, heldMax = 0;                 // clocks a $84 write is held

static void tick() {
  // inputs for this clock
  top->frame_tick = line == 0 && lc == 0;
  top->latch_tick = line == 39 && lc == 0;
  while (opState == 0 && !ops.empty() && ops.front().t == 'F') { top->flash = ops.front().a; ops.pop_front(); }
  top->s_valid = lc & 1; top->s_line = line; top->s_col = lc >> 1; top->s_c = 0;
  while (opState == 0 && !ops.empty() && ops.front().t == 'L') { atLine = ops.front().a; atClock = ops.front().v; ops.pop_front(); }
  if (opState == 0 && opGap == 0 && (line > atLine || (line == atLine && lc >= atClock)) && !ops.empty()) {
    if (line >= 39 && atLine < 38) { printf("FAIL the script's writes did not end before line 39\n"); exit(1); }
    top->c_req = 1; top->c_we = ops.front().t == 'W'; top->c_reg = ops.front().a - 0x40; top->c_wdata = ops.front().v; opState = 1;
  }
  // the display's words
  top->d_rvalid = !dq.empty() && dq.front().first <= clocks; if (top->d_rvalid) { top->d_rdata = dq.front().second; dq.pop_front(); }
  // the sprites' job
  top->sp_rwe = 0;
  if (sprDue < 0 && top->sp_t != top->sp_rt) { sprDue = clocks + lat; sprK = 0; }
  if (sprDue >= 0 && clocks >= sprDue && sprK < 4) { top->sp_rwe = 1; top->sp_wa = (top->sp_b << 2) | sprK; top->sd_rd = word(((uint32_t)top->sp_line << 2) + sprK); }
  top->clk = 0; top->clk_sd = 0; top->eval();
  top->d_ack = top->d_req && (clocks & 1);
  top->eval();
  if (top->d_ack) dq.push_back({clocks + 4, word(top->d_addr)});
  bool acked = opState == 1 && top->c_ack;
  top->clk = 1; top->clk_sd = 1; top->eval();
  if (top->sp_rwe && ++sprK == 4) { top->sp_rt = !top->sp_rt; sprDue = -1; }
  if (top->o_valid) {
    int l = top->o_line, c = top->o_col;
    if (l >= 40 && l <= 231 && c >= 128 && c < 640) {
      uint16_t v = (top->o_stock << 8) | top->o_idx;
      if (!tall) pic[(l - 40) * 512 + (c - 128)] = v;
      else {
        pic[(2 * (l - 40) + (top->o_two ? top->o_sub : 0)) * 512 + (c - 128)] = v;
        if (!top->o_two) pic[(2 * (l - 40) + 1) * 512 + (c - 128)] = v;
      }
    }
  }
  if (acked) { if (ops.front().t == 'R') printf("r %d\n", (int)top->c_rdata); ops.pop_front(); opState = 0; opGap = 4; top->c_req = 0; }     // the byte as the gateway takes it: the clock after the ack
  else if (opState == 0 && opGap) opGap--;
  clocks++;
  if (opState == 1 && ops.front().t == 'W' && ops.front().a == 0x52 && ops.front().v == 0x84) { if (++held > heldMax) heldMax = held; } else held = 0;
  if (++lc == 1792) { lc = 0; if (++line == 262) line = 0; }
}

int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  if (argc < 3) return 2;
  for (int i = 4; i < argc; i++) if (std::string(argv[i]) == "--lat" && i + 1 < argc) lat = atol(argv[++i]);
  for (int i = 4; i < argc; i++) if (std::string(argv[i]) == "--tall") { tall = true; pic.assign(384 * 512, 0x1FF); }
  top = new Vtop;
  top->rst = 1; top->c_req = 0; top->sp_rt = 0;
  for (int i = 0; i < 16; i++) { top->clk = 0; top->clk_sd = 0; top->eval(); top->clk = 1; top->clk_sd = 1; top->eval(); }
  top->rst = 0;
  std::ifstream in(argv[1]); std::string s; FILE* out = fopen(argv[2], "wb"); if (!out) return 2;
  FILE* mf = fopen(argv[3], "rb"); if (!mf || fread(vmem.data(), 1, vmem.size(), mf) != vmem.size()) return 2; fclose(mf);
  for (long i = 0; i < 5000; i++) tick();          // the reset's sweeps and the palette loader
  while (line != 0 || lc != 0) tick();
  long frames = 0;
  while (std::getline(in, s)) {
    std::istringstream ss(s); char t = 0; ss >> t;
    if (t == 'V') { long a; int v; ss >> a >> v; vmem[a & 0x7FFFF] = v; }
    else if (t == 'L') { Op o{'L', 0, 0}; ss >> o.a; if (!(ss >> o.v)) o.v = 0; ops.push_back(o); }
    else if (t == 'W') { Op o{'W', 0, 0}; ss >> o.a >> o.v; ops.push_back(o); }
    else if (t == 'R') { Op o{'R', 0, 0}; ss >> o.a; ops.push_back(o); }
    else if (t == 'F') { Op o{'F', 0, 0}; ss >> o.a; ops.push_back(o); }
    else if (t == 'E') {
      do tick(); while (line != 0 || lc != 0);
      if (!ops.empty() && atLine >= 261) { atLine = 0; atClock = 0; while (!ops.empty() && line < 2) tick(); }     // asked at the frame's end: answered in the next line 0
      if (!ops.empty()) { printf("FAIL the frame ended with accesses left\n"); return 1; }
      fwrite(pic.data(), 2, pic.size(), out); std::fill(pic.begin(), pic.end(), 0x1FF); frames++; atLine = 1; atClock = 0;
    }
  }
  printf("late %d unfinished %d frames %ld\nheld %ld\n", (int)top->late_lines, (int)top->sp_unfin, frames, heldMax);
  fclose(out); delete top; return 0;
}
