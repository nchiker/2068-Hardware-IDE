// Verilator bench for ts_bcd (F-37, ours, MIT): 9 digits from 30 bits, many values. Usage: bcd_bench (no arguments).
#include "Vts_bcd.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
int main() {
  Verilated::commandArgs(0, (const char **)nullptr);
  Vts_bcd *t = new Vts_bcd; int errors = 0, n = 0; srand(12345);
  uint32_t vals[] = {0, 1, 9, 10, 99, 100, 28224000, 28125000, 999999999, 123456789, 100000000, 1000000, 65535, 65536};
  auto run = [&](uint32_t v) {
    t->val = v;
    for (int i = 0; i < 80; i++) { t->clk = 0; t->eval(); t->clk = 1; t->eval(); }
    uint64_t want = 0; uint32_t x = v; for (int d = 0; d < 9; d++) { want |= (uint64_t)(x % 10) << (4 * d); x /= 10; }
    if (t->bcd != want) { errors++; if (errors < 10) printf("ERROR: %u gave %09llx, wanted %09llx\n", v, (unsigned long long)t->bcd, (unsigned long long)want); }
    n++;
  };
  for (uint32_t v : vals) run(v);
  for (int i = 0; i < 3000; i++) run(((uint32_t)rand() * 7919u + (uint32_t)rand()) % 1000000000u);
  printf("%s: %d values, %d errors\n", errors ? "FAIL" : "PASS", n, errors);
  delete t; return errors ? 1 : 0;
}
