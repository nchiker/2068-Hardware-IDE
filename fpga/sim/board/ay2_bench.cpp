// Ours (fpga/REMAINING_PLAN.md part B), MIT. The bench of ay2_top (tests/fpga-ay2.mjs). Script lines:
//   RST                reset
//   W port value       a port write (hex), then idle clocks
//   R port             read: prints "R xx" (gw_q for $2F, ay_q for $F6)
//   K hex              the new keys held (28 bits)
//   F addr f4          an instruction fetch at addr with $F4 = f4 (hex)
//   S n                n samples of the two chips, one every 128 clocks: "S ay1 ay2"
//   A n                n audio frames: "A smp" each
//   Q                  "Q quiet"
#include "Vay2_top.h"
#include "verilated.h"
#include <cstdio>
#include <string>
#include <sstream>
#include <fstream>

static Vay2_top* m;
static void clk() { m->clk = 0; m->eval(); m->clk = 1; m->eval(); }
static void idle(int n) { for (int i = 0; i < n; i++) clk(); }

int main(int argc, char** argv) {
  if (argc < 2) return 2;
  m = new Vay2_top; m->rst = 1; m->f4 = 0; idle(32); m->rst = 0; idle(300);
  std::ifstream f(argv[1]); std::string line;
  while (std::getline(f, line)) {
    std::istringstream is(line); std::string cmd; if (!(is >> cmd)) continue;
    if (cmd == "RST") { m->rst = 1; idle(32); m->rst = 0; idle(300); }
    else if (cmd == "W") { unsigned p, v; is >> std::hex >> p >> v; m->io_addr = p; m->io_wdata = v; m->io_wr = 1; clk(); m->io_wr = 0; idle(4); }
    else if (cmd == "K") { unsigned v; is >> std::hex >> v; m->newkeys = v; idle(4); }
    else if (cmd == "R") { unsigned p; is >> std::hex >> p; m->io_addr = p; idle(4); printf("R %02x\n", p == 0xF6 ? m->ay_q : m->gw_q); }
    else if (cmd == "F") { unsigned a, f4; is >> std::hex >> a >> f4; m->a = a; m->f4 = f4; m->fetch_go = 1; clk(); m->fetch_go = 0; idle(300); m->f4 = 0; }
    else if (cmd == "S") { long n; is >> n; for (long i = 0; i < n; i++) { idle(128); printf("S %u %u\n", (unsigned)m->ay1, (unsigned)m->ay2); } }
    else if (cmd == "A") { long n; is >> n; for (long i = 0; i < n;) { clk(); if (m->frame_tick) { printf("A %d\n", (int)(short)m->smp); i++; } } }
    else if (cmd == "Q") printf("Q %d\n", m->quiet);
  }
  delete m; return 0;
}
