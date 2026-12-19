// ay_bench: ts_ay alone in Verilator (F4_BRIEF.md part 6 test 3). Applies register writes through the $F5/$F6 port path, then prints `sound` (JT49's summed output) sampled once every 128 clocks
// (8 AY clocks = one tick of core/tsrun/ay.js) for N samples, as decimal numbers on one line. Also `--read N`: the value $F6 gives for register N (after the writes), on a line of its own.
//   ay_bench <samples> [reg=value ...] [--read N]       (reg and value in hex)
// One clock enable every 16 ticks, tick = 1 at every clock, as the machine bench.
#include "Vts_ay.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
static Vts_ay* top;
static void clock_once() { top->clk = 0; top->eval(); top->clk = 1; top->eval(); }
static void write_port(bool sel, int value) { top->wr_sel = sel; top->wr_dat = !sel; top->dout = value; clock_once(); top->wr_sel = 0; top->wr_dat = 0; clock_once(); clock_once(); }
int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  if (argc < 2) { fprintf(stderr, "usage: ay_bench <samples> [reg=value ...] [--read N]\n"); return 2; }
  long samples = atol(argv[1]); long readReg = -1; std::vector<std::pair<int, int>> writes;
  for (int i = 2; i < argc; i++) { std::string a = argv[i]; if (a == "--read" && i + 1 < argc) readReg = strtol(argv[++i], nullptr, 16); else { size_t e = a.find('='); if (e == std::string::npos) { fprintf(stderr, "bad argument %s\n", a.c_str()); return 2; } writes.push_back({ (int)strtol(a.substr(0, e).c_str(), nullptr, 16), (int)strtol(a.substr(e + 1).c_str(), nullptr, 16) }); } }
  top = new Vts_ay; top->tick = 1; top->rst = 1; top->wr_sel = 0; top->wr_dat = 0; top->dout = 0; top->a = 0; top->joy0_n = 0xFF; top->joy1_n = 0xFF;
  clock_once(); clock_once(); top->rst = 0; clock_once();
  for (auto& w : writes) { write_port(true, w.first); write_port(false, w.second); }
  if (readReg >= 0) { write_port(true, (int)readReg); clock_once(); clock_once(); printf("read %02x\n", (int)top->rd_data); }
  for (long s = 0; s < samples; s++) { for (int c = 0; c < 128; c++) clock_once(); printf("%d ", (int)top->sound); }
  printf("\n"); delete top; return 0;
}
