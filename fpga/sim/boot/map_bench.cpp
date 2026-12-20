// Ours (F7 part 3), MIT. The free-running bench of the unit fpga-rom-map (tests/fpga-rom.mjs map): board_machine_top built with BOOT_RUN (ts_machine with TRACE_BENCH, ts_board_mem with the SDRAM model,
// ts_romctl with ts_spi, boot image = fpga/sim/boot/maptest.asm). usage: map_bench B2OUT [MAXCLK]. It reports key=value lines:
// the reads of the markers and ports as maptest stored them (display RAM), the machine's state at the first opcode fetch after the hand-over (PC, F4, FF, border, the eight registers that must be 0, the byte
// fetched), ts_romctl's registers at the end, the image counter, the SPI pins' movements, and bank 2's first $10100 bytes written to the file B2OUT.
#include "Vmap.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
typedef uint32_t u32; typedef uint8_t u8;
static Vmap* top; static int prevclk = 0;
static void ev() {
  if (top->clk && !prevclk) { top->clk_sd = 1; top->eval(); for (int i = 0; i < 3; i++) { top->clk_sd = 0; top->eval(); top->clk_sd = 1; top->eval(); } top->clk_sd = 0; top->eval(); }
  else top->eval();
  prevclk = top->clk;
}
static void cycle() { top->clk = 1; ev(); top->clk = 0; ev(); }
static u32 getbits(const u32* w, int lo, int n) { u32 v = 0; for (int i = 0; i < n; i++) { int b = lo + i; v |= ((w[b >> 5] >> (b & 31)) & 1u) << i; } return v; }
static u8 dram(int a) { top->bd_addr = a & 0x3FFF; top->eval(); return top->bd_q; }
int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv);
  if (argc < 2) { printf("usage: map_bench B2OUT [MAXCLK]\n"); return 2; }
  const char* b2out = argv[1]; long maxclk = argc > 2 ? atol(argv[2]) : 600000;
  top = new Vmap;
  top->clk = 0; top->clk_sd = 0; top->tick = 1; top->rst = 1; top->keys_n = 0xFFFFFFFFFFULL; top->ear = 1; top->joy0_n = 0xFF; top->joy1_n = 0xFF; top->dbg_wait_n = 1; top->ov_di = 0xFF;
  top->sd_miso = 1; top->menu_ev = 0; top->eval();
  for (int i = 0; i < 8; i++) cycle();
  top->rst = 0;
  long hand = -1, first_fetch = -1, post = 0; bool halted_after = false;
  int ff_pc = -1, ff_di = -1, ff_f4 = -1, ff_ff = -1, ff_border = -1; u32 regs_bad = 0; std::string regs_bad_names; bool seen_fetch = false, in_first = false;
  long sd_before = 0, sd_after = 0; int ps_cs = 1, ps_sck = 0, ps_mosi = 1; int last_st = 0; long boot_halt = 0;
  for (long n = 0; n < maxclk; n++) {
    cycle();
    int st = top->rc_st;
    if (hand < 0 && top->rc_pulse) hand = n;
    if (st != last_st) last_st = st;
    // the SPI pins: any movement is counted, before and after the hand-over
    if (top->sd_cs_n != ps_cs || top->sd_sck != ps_sck || top->sd_mosi != ps_mosi) { if (hand < 0) sd_before++; else sd_after++; ps_cs = top->sd_cs_n; ps_sck = top->sd_sck; ps_mosi = top->sd_mosi; }
    // the first opcode fetch after the reset that the hand-over made: M1 + MREQ + RD at address 0, with the reset pulse over
    bool m1 = (top->dbg_pins >> 4) & 1, mreq = (top->dbg_pins >> 2) & 1, rd = top->dbg_pins & 1, halt = (top->dbg_pins >> 6) & 1;
    if (in_first && !(m1 && mreq && rd)) in_first = false;      // the first fetch is over: later fetches at 0 (a second reset) are not recorded
    if (hand >= 0 && !top->rc_pulse && m1 && mreq && rd && top->dbg_a == 0 && top->dbg_cen && (in_first || !seen_fetch)) {
      if (!seen_fetch) {
        in_first = true;
        seen_fetch = true; first_fetch = n; ff_pc = top->dbg_a; ff_f4 = top->dbg_f4; ff_ff = top->dbg_ff; ff_border = top->border_q;
        const u32* w = &top->dbg_reg[0];
        struct { const char* nm; int lo; } R[] = { {"BC", 80}, {"DE", 96}, {"HL", 112}, {"IX", 128}, {"BC'", 144}, {"DE'", 160}, {"HL'", 176}, {"IY", 192} };
        for (auto& r : R) if (getbits(w, r.lo, 16) != 0) { regs_bad++; regs_bad_names += std::string(r.nm) + " "; }
      }
      ff_di = top->dbg_di;                                       // the byte on the bus at the last enabled clock of the fetch
    }
    if (hand >= 0 && seen_fetch && halt) { halted_after = true; if (++post > 400) break; }
    if (hand < 0 && halt) boot_halt++;
  }
  printf("hand=%ld\nfirst_fetch=%ld\nfetch_pc=%d\nfetch_di=%d\nfetch_f4=%d\nfetch_ff=%d\nfetch_border=%d\nregs_bad=%u\nregs_bad_names=%s\n", hand, first_fetch, ff_pc, ff_di, ff_f4, ff_ff, ff_border, regs_bad, regs_bad_names.empty() ? "-" : regs_bad_names.c_str());
  printf("halted=%d\nboot_halt=%ld\nsd_before=%ld\nsd_after=%ld\n", halted_after ? 1 : 0, boot_halt, sd_before, sd_after);
  printf("st=%d\nsrc=%d\nbanks=%d\nhome_sd=%d\nex_sd=%d\nmenu_asked=%d\n", (int)top->rc_st, (int)top->rc_src, (int)top->rc_banks, (int)top->rc_home_sd, (int)top->rc_ex_sd, (int)top->rc_menu_asked);
  { char nm[9]; for (int i = 0; i < 8; i++) nm[i] = (char)((top->rc_name >> (8 * (7 - i))) & 0xFF); nm[8] = 0; printf("name=%s\n", nm); }
  printf("img_t=%d\nimg_len=%u\nimg_sum=%u\nimg_err=%d\n", (int)top->img_t, (unsigned)top->img_len, (unsigned)top->img_sum, (int)top->img_err);
  auto line = [&](const char* k, int base, int len) { printf("%s=", k); for (int i = 0; i < len; i++) printf("%02x", dram(base + i - 0x4000)); printf("\n"); };
  line("markers", 0x6000, 6); line("boot_ports", 0x6010, 6); line("run_ports", 0x6100, 8);
  FILE* f = fopen(b2out, "wb"); if (!f) { fprintf(stderr, "cannot write %s\n", b2out); return 2; }
  for (int a = 0; a < 0x10100; a++) { top->b2_addr = a; top->eval(); fputc(top->b2_q, f); }
  fclose(f);
  delete top; return 0;
}
