// Ours (SCLD 2 rest R5, tests/fpga-scld2r5.mjs), MIT. scld2_cover alone: replays a text file of writes and checks. Lines: M mode; W address data (the window-record write port);
// Q cell expected (c_q one clock after the address); R cell expected (the same with q_row: the cell's whole row); U cell desc first cnt (a run query: c_q one clock after, then run_cnt when run_busy falls, at most 64 clocks, the address changing meanwhile); A expected (any_cov). Prints the first difference and RESULT fails=N.
#include <cstdio>
#include <cstring>
#include "Vtop.h"
#include "verilated.h"
static Vtop *top;
static void tick() { top->clk = 0; top->eval(); top->clk = 1; top->eval(); }
int main(int argc, char **argv) {
  Verilated::commandArgs(argc, argv);
  top = new Vtop;
  FILE *f = argc > 1 ? fopen(argv[1], "r") : nullptr;
  if (!f) { fprintf(stderr, "no input\n"); return 2; }
  char op; unsigned a, b, set = 0; long fails = 0, checks = 0;
  top->we = 0; top->mode = 0; top->c_addr = 0; top->q_row = 0; top->q_run = 0; top->q_desc = 0; tick();
  while (fscanf(f, " %c", &op) == 1) {
    if (op == 'M') { if (fscanf(f, "%u", &a) != 1) return 2; top->mode = a; set++; }
    else if (op == 'W') { if (fscanf(f, "%u %u", &a, &b) != 2) return 2; top->we = 1; top->wa = a; top->wd = b; tick(); top->we = 0; }
    else if (op == 'Q') { if (fscanf(f, "%u %u", &a, &b) != 2) return 2; top->c_addr = a; tick(); checks++; if (top->c_q != b) { if (!fails++) printf("FAIL set %u mode %d cell %u: c_q %d, the lab %u\n", set, top->mode, a, top->c_q, b); } }
    else if (op == 'R') { if (fscanf(f, "%u %u", &a, &b) != 2) return 2; top->c_addr = a; top->q_row = 1; tick(); top->q_row = 0; checks++; if (top->c_q != b) { if (!fails++) printf("FAIL set %u mode %d row of cell %u: c_q %d, the lab %u\n", set, top->mode, a, top->c_q, b); } }
    else if (op == 'U') { unsigned d, first; if (fscanf(f, "%u %u %u %u", &a, &d, &first, &b) != 4) return 2; top->c_addr = a; top->q_desc = d; top->q_run = 1; tick(); top->q_run = 0; top->q_desc = 0; checks++;
      unsigned got = top->c_q; int n = 0; while (top->run_busy && n++ < 70) { top->c_addr = (a * 7 + n * 131) & 4095; tick(); }
      if (got != first || top->run_busy || top->run_cnt != b) { if (!fails++) printf("FAIL set %u mode %d run of cell %u desc %u: c_q %u count %u busy %u, the lab %u count %u\n", set, top->mode, a, d, got, top->run_cnt, top->run_busy, first, b); } }
    else if (op == 'A') { if (fscanf(f, "%u", &b) != 1) return 2; tick(); checks++; if (top->any_cov != b) { if (!fails++) printf("FAIL set %u mode %d: any_cov %d, the lab %u\n", set, top->mode, top->any_cov, b); } }
    else return 2;
  }
  printf("checks %ld sets %u\nRESULT fails=%ld\n", checks, set, fails);
  delete top;
  return fails ? 1 : 0;
}
