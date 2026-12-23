// Ours (F5 part 1), MIT. Bench of the SDRAM port and controller (tests/fpga-board.mjs sdram): ts_sdram_port + ts_sdram + fpga/sim/sd_model.v on the two clocks of harness.h.
// usage: sdram_bench TSTATES SEED MACH_EDGE [--second N] [--plant ADDR] [--mrst-at T --mrst-len L] [--cluster PERCENT]
// A CPU model drives the machine side as T80 does at 1x (fpga/rtl/stock/ts_mem.v): a read of RAM is ext_rd for the one tick at phase 0 of the second T-state of a cycle, a write is ext_wr for the one tick
// at phase 6 of it; cycles are 3 or 4 T-states (so reads and writes are at least 3 T-states apart), ROM reads (ext_addr[16] = 0, never taken by the port) are mixed in, and stopped T-states are
// inserted at random. Random addresses in $8000-$FFFF with random bytes; the bench keeps its own reference array and compares every byte the machine side receives in ram_q at phase 6 and 7.
// --second N: a second user does N random reads and writes of bank 1 (21-bit byte addresses) while the CPU traffic runs, and checks what it reads against its own reference.
// --plant K: the model flips bit 0 of one lane of the byte at offset K of the cluster window (fault injection, applied to every read of that word); the bench must then report a data error at that byte (exit 1);
// the offset (from $8000) is printed as plant_offset.
// --mrst-at T --mrst-len L: the machine is held in reset (mrst high, no CPU requests) for L T-states starting at T-state T; the refresh must go on.
// --lanes N: instead of random traffic, N random words each get their four bytes written one at a time (random order, random values) with all four bytes read back after every write
// (the other three lanes must be unchanged: DQM); TSTATES is then only a limit.
// --bank2 (F7): the ROM reads of the traffic become reads of bank 2 (rd_sd, rd_b2: a CPU read of {6'b0, ext_addr[14:0]}) and a fifth cycle type writes bank 2 through w2_wr; the bench keeps a reference of the first 32K of bank 2.
// --dma N (F9 part 3): N bursts of the DMA's word jobs (16 to 600 T-states each, the CPU model quiet: the DMA uses only the CPU's two slots, a word read at phase 0 and a word write at phase 6 of every T-state, the read left out in a T-state where slot_want is high),
//   banks 0 (the CPU's own RAM, so the reference array is shared) and 3, random words in a 1,024-word window, every one of the 16 byte masks; every word read is compared with the reference; the CPU traffic between the bursts must see LATE 0.
// --keep N: (nothing else runs) a pattern of N bytes each in HOME RAM, video memory, four 8K pages' worth of added memory and bank 2 is written, the machine is held in reset for --mrst-len T-states with the memory
//   untouched by the bench, and every byte is read back through the port: a reset must keep the SDRAM. Offsets 0 to N/2 - 1 of each region are sequential, the rest spread.
// --cluster P: P percent of the accesses fall in one 256-byte window (64 words, all four byte lanes of each), to find lane errors.
// Prints key=value lines. Exit 1 if any byte was wrong or the second user read wrong, or if the model reported a violation.
#include "Vtop.h"
#include "verilated.h"
#include "harness.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
#include <unordered_map>
#include <algorithm>

static uint64_t rs;
static uint32_t rnd() { rs ^= rs << 13; rs ^= rs >> 7; rs ^= rs << 17; return (uint32_t)(rs >> 11); }

// --keep: the SDRAM's contents across a machine reset.
static int keep_run(Vtop* m, TwoClock<Vtop>& c, long n, long mrst_len) {
  struct Cell { int region; uint32_t ea; uint8_t val; };                // region: 0 HOME RAM, 1 video, 2 added, 3 bank 2
  static const char* NAMES[4] = {"home", "video", "added", "bank2"};
  static const uint32_t ADDED_PAGE[4] = {0x000000, 0x010000, 0x100000, 0x1FE000};   // 8K pages at the bottom, low, middle and top of the 2 MB
  std::vector<Cell> cells; std::unordered_map<uint32_t, bool> used;
  for (int r = 0; r < 4; r++) for (long i = 0; i < n; i++) {
    uint32_t ea, key;
    do {
      bool seq = i < n / 2; uint32_t x = rnd();
      if (r == 0) ea = 0x010000 | (seq ? (uint32_t)i : (x & 0x7FFF));
      else if (r == 1) ea = 0x400000 | (seq ? (uint32_t)i : (x & 0x7FFFF));
      else if (r == 2) ea = 0x600000 | (ADDED_PAGE[i & 3] + (seq ? (uint32_t)i : (x & 0x1FFF)));
      else ea = seq ? (uint32_t)i : (x & 0x7FFF);
      key = ea | (r == 3 ? 0x800000u : 0);
    } while (used.count(key));
    used[key] = true; cells.push_back({r, ea, (uint8_t)(1 + rnd() % 255)});          // never 0: a cleared byte shows
  }
  unsigned ph = 7; long t = 0, step = 0, at = 0, wrong = 0, wrong_in[4] = {0, 0, 0, 0}, first = -1; long ref_before = 0, ref_after = 0, chk = -1;
  bool started = false, run = false; int state = 0;                      // 0 write, 1 settle, 2 reset, 3 settle, 4 read
  while (c.sd_clocks < 400000000L) {
    long mach_before = c.mach_clocks; c.step_sd();
    if (!run && c.sd_clocks == 20) { m->rst_sd_n = 1; run = true; }
    if (c.mach_clocks == mach_before) continue;
    ph = (ph + 1) & 7; m->ph = ph; m->ext_rd = 0; m->ext_wr = 0; m->w2_wr = 0;
    if (!started && m->ready_m) { started = true; m->mrst = 0; }
    if (!started) continue;
    if (ph == 0) t++;
    if (ph == 6 && chk >= 0) {
      const Cell& k = cells[chk];
      if (m->ram_q != k.val) { wrong++; wrong_in[k.region]++; if (first < 0) first = chk; if (wrong < 4) printf("keep: %s at %06x gave %02x want %02x\n", NAMES[k.region], k.ea, m->ram_q, k.val); }
      chk = -1;
    }
    bool slot = (t & 3) == 0;                                            // one access every 4 T-states
    if (state == 0 && ph == 6 && slot) {
      const Cell& k = cells[at];
      if (k.region == 3) { m->w2_addr = k.ea; m->w2_data = k.val; m->w2_wr = 1; } else { m->ext_addr = k.ea; m->ext_wdata = k.val; m->ext_wr = 1; }
      if (++at == (long)cells.size()) { state = 1; step = t + 16; }
    } else if (state == 1 && ph == 0 && t >= step) { state = 2; step = t + mrst_len; ref_before = m->cnt_ref; m->mrst = 1; }
    else if (state == 2 && ph == 0 && t >= step) { state = 3; step = t + 16; ref_after = m->cnt_ref; m->mrst = 0; }
    else if (state == 3 && ph == 0 && t >= step) { state = 4; at = 0; }
    if (state == 4 && ph == 0 && slot) {
      if (at == (long)cells.size()) break;
      const Cell& k = cells[at]; m->ext_addr = k.ea; m->rd_sd = 1; m->rd_b2 = k.region == 3; m->ext_rd = 1; chk = at++;
    }
  }
  printf("keep_cells=%zu\nkeep_read=%ld\nkeep_wrong=%ld\nkeep_wrong_home=%ld\nkeep_wrong_video=%ld\nkeep_wrong_added=%ld\nkeep_wrong_bank2=%ld\n", cells.size(), at, wrong, wrong_in[0], wrong_in[1], wrong_in[2], wrong_in[3]);
  printf("reset_refreshes=%ld\nviol=%u\nmodel_max_gap=%u\n", ref_after - ref_before, m->viol, m->max_gap);
  return (wrong || at != (long)cells.size() || m->viol) ? 1 : 0;
}

int main(int argc, char** argv) {
  if (argc < 4) { printf("usage: sdram_bench TSTATES SEED MACH_EDGE [options]\n"); return 2; }
  long tstates = atol(argv[1]); rs = 0x9E3779B97F4A7C15ull ^ (uint64_t)atol(argv[2]) * 0x2545F4914F6CDD1Dull; unsigned mach_edge = atoi(argv[3]);
  long keep_n = 0, dma_n = 0, second_n = 0, plant = -1, mrst_at = -1, mrst_len = 0, lanes_n = 0; int cluster = 50; bool bank2 = false, dma_noskip = false;
  for (int i = 4; i < argc; i++) {
    if (!strcmp(argv[i], "--second") && i + 1 < argc) second_n = atol(argv[++i]);
    else if (!strcmp(argv[i], "--plant") && i + 1 < argc) plant = strtol(argv[++i], 0, 0);
    else if (!strcmp(argv[i], "--mrst-at") && i + 1 < argc) mrst_at = atol(argv[++i]);
    else if (!strcmp(argv[i], "--mrst-len") && i + 1 < argc) mrst_len = atol(argv[++i]);
    else if (!strcmp(argv[i], "--lanes") && i + 1 < argc) lanes_n = atol(argv[++i]);
    else if (!strcmp(argv[i], "--bank2")) bank2 = true;
    else if (!strcmp(argv[i], "--keep") && i + 1 < argc) keep_n = atol(argv[++i]);
    else if (!strcmp(argv[i], "--dma") && i + 1 < argc) dma_n = atol(argv[++i]);
    else if (!strcmp(argv[i], "--dma-noskip")) dma_noskip = true;          // planted fault: the DMA ignores slot_want
    else if (!strcmp(argv[i], "--cluster") && i + 1 < argc) cluster = atoi(argv[++i]);
  }
  for (int i = 0; i < 20; i++) rnd();
  struct Step { int type; uint16_t addr; uint8_t data; }; std::vector<Step> script; size_t sp = 0; bool use_script = lanes_n > 0;
  for (long w = 0; w < lanes_n; w++) {
    uint16_t base = 0x8000 + ((rnd() & 0x7FFF) & ~3); int order[4] = {0, 1, 2, 3}; for (int i = 3; i > 0; i--) std::swap(order[i], order[rnd() % (i + 1)]);
    for (int k = 0; k < 4; k++) { script.push_back({2, (uint16_t)(base + order[k]), (uint8_t)(rnd() & 0xFF)}); for (int l = 0; l < 4; l++) script.push_back({1, (uint16_t)(base + l), 0}); }
  }
  Vtop* m = new Vtop; TwoClock<Vtop> c(m, mach_edge, 0);
  m->rst_sd_n = 0; m->mrst = 1; m->ph = 7; m->ext_addr = 0; m->ext_rd = 0; m->ext_wr = 0; m->ext_wdata = 0; m->t_req = 0; m->t_we = 0; m->t_addr = 0; m->t_wdata = 0; m->gap_clr = 0; m->rd_sd = 0; m->rd_b2 = 0; m->d_rd = 0; m->d_wr = 0; m->d_bank = 0; m->d_addr = 0; m->d_wword = 0; m->d_wmask = 0; m->w2_wr = 0; m->w2_addr = 0; m->w2_data = 0;
  m->eval();
  if (keep_n) return keep_run(m, c, keep_n, mrst_len);
  std::vector<uint8_t> ref(32768, 0), refb2(32768, 0); long reads_b2 = 0, writes_b2 = 0; bool want_w2 = false;
  std::vector<uint8_t> ref_dummy; std::unordered_map<uint32_t, uint8_t> ref2;
  // power-up log: the first commands after the reset is released
  struct Cmd { long clk; const char* name; int a; }; std::vector<Cmd> cmds; long before_wait = 0; const long RELEASE_AT = 20; long release_clock = -1;
  long errors = 0, first_err_addr = -1, first_err_got = 0, first_err_want = 0, reads = 0, writes = 0, rom_reads = 0;
  long lat_min = 1 << 30, lat_max = 0; long lat_hist[64] = {0};
  long slots = 0, slots_lost = 0, lost_run = 0, lost_run_max = 0;  long second_done = 0, second_err = 0, second_ops = 0; bool second_busy = false; bool second_is_read = false; uint32_t second_addr = 0; uint8_t second_want = 0; bool tdone_prev = false;
  long secs_issued = 0;
  // the DMA model (--dma)
  long dma_bursts = 0, dma_left = 0, dma_reads = 0, dma_writes = 0, dma_skipped = 0, dma_errors = 0, dma_masks_seen = 0; std::unordered_map<uint32_t, uint32_t> ref3w; bool dma_chk = false; uint32_t dma_want = 0; unsigned dma_mask_hist = 0; int dma_next_bank = 0; uint32_t dma_waddr = 0;
  const uint32_t DMA_BASE = 0x1000;
  unsigned ph = 7; long tcount = 0; long tick_t0_edge = 0;   // the sd clock index of the machine edge that started tick 0 of the current T-state
  // cycle state
  int cyc_len = 0, cyc_row = 0; int cyc_type = 0; /* 0 fetch(RAM read) 1 memread 2 memwrite 3 ROM fetch */ long pause = 0; bool want_rd = false, want_wr = false;
  uint16_t req_addr = 0; uint8_t req_data = 0; bool req_is_ram = true;
  uint8_t expect_chk = 0; bool chk = false;
  uint16_t cl_base = 0x8000 + (rnd() & 0x7F00);       // the cluster window (256 bytes)
  long plant_off = -1; if (plant >= 0) { plant_off = (cl_base - 0x8000) + (plant & 0xFF); m->fault_en = 1; m->fault_addr = (uint32_t)(plant_off >> 2); m->fault_mask = 1u << (8 * (plant_off & 3)); m->eval(); }
  bool in_mrst = false; bool started = false; long start_t = 0; long wr_t_last = -100;
  long total_sd = 0;  // initial: run until the first machine edge (ph 7 -> 0 on the first one)
  const long LIMIT = 400000000L;
  bool run_released = false; long machine_edges = 0;
  while (c.sd_clocks < LIMIT) {
    long mach_before = c.mach_clocks;
    c.step_sd();
    total_sd = c.sd_clocks;
    // the command bus at the edge just taken
    if (m->clk_sd) {
      if (!m->cs_n) {
        bool ras = m->ras_n, cas = m->cas_n, we = m->we_n; const char* n = 0;
        if (!ras && cas && we) n = "ACTIVE"; else if (!ras && !cas && we) n = "REFRESH"; else if (ras && !cas) n = we ? "READ" : "WRITE"; else if (!ras && cas && !we) n = "PRECHARGE"; else if (!ras && !cas && !we) n = "MODE";
        if (n && release_clock >= 0 && cmds.size() < 8 && (strcmp(n, "ACTIVE") && strcmp(n, "READ") && strcmp(n, "WRITE"))) cmds.push_back({c.sd_clocks - release_clock, n, (int)m->a});
        if (n && release_clock >= 0 && c.sd_clocks - release_clock < 22500) before_wait++;
      }
    }
    if (!run_released && c.sd_clocks == RELEASE_AT) { m->rst_sd_n = 1; run_released = true; release_clock = c.sd_clocks; }
    // slots (dbg_slot is a pulse of one SDRAM clock)
    if (m->clk_sd && m->dbg_slot && !m->mrst && started) {
      slots++;
      if (m->dbg_slot_lost) { slots_lost++; lost_run++; if (lost_run > lost_run_max) lost_run_max = lost_run; } else lost_run = 0;
    }
    if (m->clk_sd && m->dbg_rd_load && started) {
      long rel = (c.sd_clocks + 1) - tick_t0_edge; if (rel < 0) rel = 0; if (rel < 64) lat_hist[rel]++; lat_min = std::min(lat_min, rel); lat_max = std::max(lat_max, rel);
    }
    // second user: completion
    if (second_busy && m->t_done != tdone_prev) {
      tdone_prev = m->t_done; second_busy = false; second_done++;
      if (second_is_read) { uint8_t got = m->t_q; if (got != second_want) { second_err++; if (second_err < 4) printf("second user: read of %06x gave %02x, want %02x\n", second_addr, got, second_want); } }
    }
    if (c.mach_clocks == mach_before) continue;                 // no machine edge in this SDRAM clock
    // ----- a machine edge: tick n begins; the CPU model's outputs change now
    machine_edges++;
    ph = (ph + 1) & 7;
    m->ph = ph; m->ext_rd = 0; m->ext_wr = 0; m->w2_wr = 0; m->d_rd = 0; m->d_wr = 0;
    if (m->t_req) m->t_req = 0;
    if (ph == 0) { tick_t0_edge = c.sd_clocks; }
    // the machine is ready when the SDRAM controller says so
    if (!started && m->ready_m) { started = true; m->mrst = 0; start_t = tcount; }
    if (!started) continue;
    // check the bytes at tick 6 and 7
    if ((ph == 6 || ph == 7) && chk) {
      if (m->ram_q != expect_chk) { errors++; if (first_err_addr < 0) { first_err_addr = req_addr & 0x7FFF; first_err_got = m->ram_q; first_err_want = expect_chk; } if (errors < 4) printf("data error: offset %04x got %02x want %02x (T-state %ld, phase %u)\n", req_addr & 0x7FFF, m->ram_q, expect_chk, tcount, ph); }
      if (ph == 7) chk = false;
    }
    if ((ph == 6 || ph == 7) && dma_chk) {
      if (!m->d_ok || m->d_q != dma_want) { dma_errors++; if (dma_errors < 4) printf("dma read error: word %05x ok %d got %08x want %08x\n", dma_waddr, (int)m->d_ok, m->d_q, dma_want); }
      if (ph == 7) dma_chk = false;
    }
    if (ph == 0) {
      tcount++;
      if (((tcount - start_t >= tstates) || (use_script && sp >= script.size() && cyc_len == 0 && !chk)) && !second_busy) break;
      // machine reset window
      if (mrst_at >= 0 && tcount - start_t == mrst_at) { in_mrst = true; m->mrst = 1; }
      if (in_mrst && tcount - start_t == mrst_at + mrst_len) { in_mrst = false; m->mrst = 0; }
      // the next cycle
      if (dma_left == 0 && dma_bursts < dma_n && cyc_len == 0 && !chk && !want_rd && !want_wr && (rnd() % 32) == 0) { dma_left = 16 + rnd() % 585; dma_bursts++; }
      if (!in_mrst && dma_left == 0) {
        if (pause > 0) pause--;
        else if (cyc_len == 0) {
          int r = rnd() % 100; cyc_type = bank2 ? (r < 45 ? 0 : r < 65 ? 1 : r < 80 ? 2 : r < 90 ? 3 : 4) : (r < 45 ? 0 : r < 65 ? 1 : r < 85 ? 2 : 3); cyc_len = (cyc_type == 0 || cyc_type == 3) ? 4 : 3; cyc_row = 0;
          if (use_script) { if (sp < script.size()) { cyc_type = script[sp].type; cyc_len = 3; } else cyc_len = 0; }
        }
        if (cyc_len > 0) {
          want_rd = want_wr = want_w2 = false;
          if (cyc_row == 1) {
            uint32_t r = rnd();
            if (use_script) { req_addr = script[sp].addr; req_data = script[sp].data; req_is_ram = true; if (cyc_type == 2) want_wr = true; else want_rd = true; sp++; } else {
            bool cl = (int)(r % 100) < cluster; uint16_t off = cl ? (uint16_t)(0x8000 + (cl_base - 0x8000) + (rnd() & 0xFF)) : (uint16_t)(0x8000 + (rnd() & 0x7FFF));
            req_addr = off; req_data = rnd() & 0xFF;
            if (cyc_type == 4) { want_w2 = true; req_is_ram = false; req_addr = rnd() & 0x7FFF; }
            else if (cyc_type == 3) { want_rd = true; req_is_ram = false; req_addr = bank2 ? (rnd() & 0x7FFF) : (rnd() & 0x3FFF); }
            else { req_is_ram = true; if (cyc_type == 2) want_wr = true; else want_rd = true; }
            }
          }
          cyc_row++;
          if (cyc_row >= cyc_len) { cyc_len = 0; int r = rnd() % 100; pause = r < 85 ? 0 : r < 97 ? 1 + rnd() % 4 : 5 + rnd() % 60; }
        }
      }
      // the second user may start a request now (a request lasts one tick; t_req with stable data)
      if (second_n > 0 && !second_busy && secs_issued < second_n && (rnd() & 3) == 0 && started) {
        second_addr = rnd() & 0x1FFFFF; second_is_read = (rnd() & 1) != 0; uint8_t d = rnd() & 0xFF;
        m->t_addr = second_addr; m->t_we = !second_is_read; m->t_wdata = d; m->t_req = 1; second_busy = true; secs_issued++; second_ops++;
        if (second_is_read) { auto it = ref2.find(second_addr); second_want = it == ref2.end() ? 0 : it->second; } else ref2[second_addr] = d;
        tdone_prev = m->t_done;
      }
    }
    if (dma_left > 0 && !in_mrst) {
      if (ph == 0) {
        if (m->slot_want && !dma_noskip) dma_skipped++;
        else { int bk = (rnd() & 1) ? 3 : 0; uint32_t w = DMA_BASE + (rnd() % 1024); dma_waddr = w; dma_next_bank = bk; m->d_bank = bk; m->d_addr = w << 2; m->d_rd = 1; dma_reads++;
          if (bk == 0) { uint32_t o = w << 2; dma_want = ref[o] | (ref[o+1] << 8) | (ref[o+2] << 16) | ((uint32_t)ref[o+3] << 24); } else { auto it = ref3w.find(w); dma_want = it == ref3w.end() ? 0 : it->second; }
          dma_chk = true; }
      }
      if (ph == 6) {
        int bk = (rnd() & 1) ? 3 : 0; uint32_t w = DMA_BASE + (rnd() % 1024); uint32_t val = rnd() ^ (rnd() << 16); unsigned mk = rnd() & 15;
        m->d_bank = bk; m->d_addr = w << 2; m->d_wword = val; m->d_wmask = mk; m->d_wr = 1; dma_writes++; dma_mask_hist |= 1u << mk;
        if (bk == 0) { uint32_t o = w << 2; for (int l = 0; l < 4; l++) if (mk & (1 << l)) ref[o + l] = (val >> (8 * l)) & 255; }
        else { uint32_t old = ref3w.count(w) ? ref3w[w] : 0; for (int l = 0; l < 4; l++) if (mk & (1 << l)) old = (old & ~(0xFFu << (8 * l))) | (val & (0xFFu << (8 * l))); ref3w[w] = old; }
        dma_left--;
      }
    }
    // the requests of the cycle model, at their phases
    if (ph == 0 && want_rd && !in_mrst) {
      m->ext_addr = (req_is_ram ? 0x10000 : 0) | (req_addr & 0x7FFF); m->ext_rd = 1; m->rd_sd = req_is_ram || bank2; m->rd_b2 = !req_is_ram && bank2;
      if (req_is_ram) { reads++; expect_chk = ref[req_addr & 0x7FFF]; chk = true; } else if (bank2) { reads_b2++; expect_chk = refb2[req_addr & 0x7FFF]; chk = true; } else { rom_reads++; chk = false; }
      want_rd = false;
    }
    if (ph == 6 && want_w2 && !in_mrst) { m->w2_wr = 1; m->w2_addr = req_addr; m->w2_data = req_data; refb2[req_addr & 0x7FFF] = req_data; writes_b2++; want_w2 = false; wr_t_last = tcount; }
    if (ph == 6 && want_wr && !in_mrst) {
      m->ext_addr = 0x10000 | (req_addr & 0x7FFF); m->ext_wdata = req_data; m->ext_wr = 1; ref[req_addr & 0x7FFF] = req_data; writes++; want_wr = false; wr_t_last = tcount;
    }
  }
  // the whole cluster window and a sample of the rest, read back one byte at a time by the CPU model is covered by the traffic above; here the end state
  printf("tstates=%ld\nmach_edge=%u\nreads=%ld\nwrites=%ld\nrom_reads=%ld\nerrors=%ld\nreads_b2=%ld\nwrites_b2=%ld\n", tcount - start_t, mach_edge, reads, writes, rom_reads, errors, reads_b2, writes_b2);
  if (plant_off >= 0) printf("plant_offset=0x%lx\n", plant_off);
  if (first_err_addr >= 0) printf("first_error_offset=0x%lx\nfirst_error_got=0x%lx\nfirst_error_want=0x%lx\n", first_err_addr, first_err_got, first_err_want);
  printf("read_load_clock_min=%ld\nread_load_clock_max=%ld\n", lat_min == (1 << 30) ? -1 : lat_min, lat_max);
  printf("late=%u\nviol=%u\nviol_mask=0x%x\nmodel_nref=%u\nmodel_max_gap=%u\nport_gap_max=%u\nport_cnt_ref=%u\ncnt_rd=%u\ncnt_wr=%u\ninited=%d\n", m->late_cnt, m->viol, m->viol_mask, m->nref, m->max_gap, m->gap_max, m->cnt_ref, m->cnt_rd, m->cnt_wr, m->inited);
  printf("slots=%ld\nslots_lost=%ld\nslot_lost_run_max=%ld\n", slots, slots_lost, lost_run_max);
  printf("dma_bursts=%ld\ndma_reads=%ld\ndma_writes=%ld\ndma_reads_skipped=%ld\ndma_errors=%ld\ndma_masks_seen=%u\n", dma_bursts, dma_reads, dma_writes, dma_skipped, dma_errors, __builtin_popcount(dma_mask_hist));
  printf("second_ops=%ld\nsecond_done=%ld\nsecond_errors=%ld\n", second_ops, second_done, second_err);
  printf("sd_clocks=%ld\npowerup_commands_before_22500=%ld\ncmd_count=%zu\n", total_sd, before_wait, cmds.size());
  for (size_t i = 0; i < cmds.size() && i < 4; i++) printf("cmd%zu=%s@%ld a=0x%x\n", i, cmds[i].name, cmds[i].clk, cmds[i].a);
  printf("lat_hist="); for (int i = 0; i < 64; i++) if (lat_hist[i]) printf("%d:%ld ", i, lat_hist[i]); printf("\n");
  bool bad = errors || second_err || m->viol || dma_errors;
  delete m; return bad ? 1 : 0;
}
