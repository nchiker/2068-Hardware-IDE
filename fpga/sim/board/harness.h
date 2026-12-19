// Ours (F5 part 0), MIT. The two-clock bench harness of F5_BRIEF.md 4.2, for Verilator models that have the inputs clk_sd, clk_mach and clk_pix.
// One SDRAM clock is 8 time units; clk_mach (a quarter of clk_sd, as rPLL A's CLKOUTD) is 32 units and rises on SDRAM rising edge number mach_edge (0-3) of each group of four, so its rising edge
// is at t = 8 * mach_edge (mod 32); clk_pix has the machine's frequency (32 units) and rises at t = 4 * pix_phase (mod 32), pix_phase in eighths of a period (0-7). No bench may depend on which
// phase the board has (U), so every bench that crosses a clock runs at more than one (mach_edge, pix_phase).
#pragma once
#include <cstdint>

template <class V> struct TwoClock {
  V* m; unsigned mach_edge, pix_phase; uint64_t t = 0, sd_clocks = 0, mach_clocks = 0, pix_clocks = 0;
  TwoClock(V* model, unsigned machEdge = 0, unsigned pixPhase = 0) : m(model), mach_edge(machEdge & 3), pix_phase(pixPhase & 7) { set(); m->eval(); }
  void set() {
    m->clk_sd = (t % 8) < 4;
    m->clk_mach = ((t + 32 - 8 * mach_edge) % 32) < 16;
    m->clk_pix = ((t + 32 - 4 * pix_phase) % 32) < 16;
  }
  // advance one SDRAM clock (two half steps of 4 units); fn(sd_rising_before_eval) is not needed: benches look at the model's outputs after each step
  void step_sd() {
    for (int i = 0; i < 2; i++) {
      bool sd0 = m->clk_sd, mc0 = m->clk_mach, px0 = m->clk_pix;
      t += 4; set();
      if (!sd0 && m->clk_sd) sd_clocks++;
      if (!mc0 && m->clk_mach) mach_clocks++;
      if (!px0 && m->clk_pix) pix_clocks++;
      m->eval();
    }
  }
  // the SDRAM clock count within the machine period (0-3 of the group) and the machine clock count: for benches that number T-state phases
  unsigned sd_in_mach() const { return (unsigned)((sd_clocks + 4 - mach_edge) % 4); }
};
