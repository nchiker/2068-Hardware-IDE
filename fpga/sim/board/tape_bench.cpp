// Ours (F5 part 7), MIT. Bench of the tape (top tape_top; tests/fpga-board.mjs tape): a serial sender on the key stream pin (8N1, DIV machine clocks a bit), a memory for the second user (a plain array, one clock to answer, or the SDRAM
// port and the chip model when the top was built with SDRAM=1), and a recorder of every change of EAR.
// usage: tape_bench SCRIPT [--div N] [--sdram] [--edges FILE]   (--div: the sender's bit time, the top's DIV; --sdram: the top has the SDRAM chain)
// script: SEND hex...  (bytes onto the key stream)   TAP path [chunk [gap]]  (the file as developer frames 57 AB 82 n data sum, chunk bytes (up to 255) a frame, default 255, gap machine clocks of idle after each frame)   TAPBAD path  (the first frame with a wrong sum)
//         OUT port value  (a port write to ts_romctl, hex)   STD v   FETCH [addr]  (one opcode fetch at addr, $00FF if none, with the EXROM in chunk 0)   LISTEN period hi  (from now on a read of port hi:$FE every period clocks; 0 = none)   SCAN frames  (the keyboard scan of the stock ROM: 8 rows
//         and one more read of row $7F, once per frame of 469,504 clocks)   MEM path  (the file into the array memory at 0)   C7 (the port's value)   the writes to bank 2 and to tape space are counted: Q's b2 and tw
//         W n  (n machine clocks, the sender runs)   WSEND  (until the sender has nothing left, plus 3,000 clocks)   MRST v   READ addr n  (SDRAM top: n bytes through the second user, printed R hex)
//         WPLAY limit  (until the tape has played and stopped, at most limit clocks)   WSEND0  (until the sender is idle)   LENWAIT n  (clocks until LEN is n, printed L clocks)   Q  (state: len sum playing hid err tape_err ready viol clocks)   EDGES  (write the recorder's file)
#include "Vtape_top.h"
#include "verilated.h"
#include "harness.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
#include <deque>
#include <sstream>
#include <fstream>
#include <iterator>

static Vtape_top* m; static TwoClock<Vtape_top>* tc = nullptr; static bool sdram = false; static int div_ = 245;
static uint64_t nclk = 0; static std::vector<uint8_t> mem(1 << 21, 0);
static std::deque<int> txq; static int tx_bit = -1, tx_cnt = 0, idle_left = 0; static uint8_t tx_cur = 0;     // txq: a byte (0-255) or 256 + n clocks of idle
static std::vector<std::pair<uint64_t,int>> edges; static int last_ear = -1; static std::string edges_path;
static int pend = 0; static int pend_we = 0; static uint32_t pend_addr = 0; static uint8_t pend_wd = 0; static int ptog = 0;
static int bt_done_prev = 0; static bool bt_busy = false; static std::vector<uint8_t> readback;

static long l_per = 0, l_cnt = 0; static int l_hi = 0; static long b2n = 0, twn = 0;
static void after_edge() {
  nclk++;
  m->io_rd = 0; m->fetch_go = 0;
  if (l_per > 0 && ++l_cnt >= l_per) { l_cnt = 0; m->io_a = (l_hi << 8) | 0xFE; m->io_rd = 1; }
  if (m->ear != last_ear) { last_ear = m->ear; edges.push_back({nclk, last_ear}); }
  if (!sdram) {
    if (m->t_req) { pend = 1; pend_we = m->t_we; pend_addr = m->t_addr; pend_wd = m->t_wdata; }
    else if (pend == 1) { pend = 0; if (pend_we) mem[pend_addr] = pend_wd; else m->t_q_in = mem[pend_addr]; ptog ^= 1; m->t_done_in = ptog; }
  }
}
static void drive_rx() {
  int level = 1;
  if (idle_left > 0) { idle_left--; m->rx_dev = 1; return; }
  if (tx_bit < 0 && !txq.empty()) { int v = txq.front(); txq.pop_front(); if (v >= 256) { idle_left = v - 256; m->rx_dev = 1; return; } tx_cur = (uint8_t)v; tx_bit = 0; tx_cnt = div_; }
  if (tx_bit >= 0) {
    level = tx_bit == 0 ? 0 : tx_bit <= 8 ? (tx_cur >> (tx_bit - 1)) & 1 : 1;
    if (--tx_cnt == 0) { tx_cnt = div_; if (++tx_bit > 9) tx_bit = -1; }
  }
  m->rx_dev = level;
}
// a write of the boot ports is seen before the edge that moves the address on
static void take_w2() { if (m->w2_wr) { if (m->w2_tape) { twn++; if (!sdram) mem[m->w2_addr] = m->w2_data; } else b2n++; } }
static void clock_once() {
  drive_rx();
  if (sdram) { m->eval(); take_w2(); for (int i = 0; i < 4; i++) tc->step_sd(); }
  else { m->clk_mach = 0; m->eval(); take_w2(); m->clk_mach = 1; m->eval(); }
  after_edge();
}
static void run(long n) { for (long i = 0; i < n; i++) clock_once(); }
static int gap_clocks = 0;
static void send_frame(const std::vector<uint8_t>& d, bool bad) {
  txq.push_back(0x57); txq.push_back(0xAB); txq.push_back(0x82); txq.push_back((uint8_t)d.size()); uint8_t s = 0; for (uint8_t b : d) { txq.push_back(b); s += b; } txq.push_back(bad ? (uint8_t)(s ^ 0x55) : s); if (gap_clocks > 0) txq.push_back(256 + gap_clocks);
}
int main(int argc, char** argv) {
  if (argc < 2) { printf("usage: tape_bench SCRIPT [--div N] [--sdram] [--edges FILE]\n"); return 2; }
  for (int i = 2; i < argc; i++) { if (!strcmp(argv[i], "--div")) div_ = atoi(argv[++i]); else if (!strcmp(argv[i], "--sdram")) sdram = true; else if (!strcmp(argv[i], "--edges")) edges_path = argv[++i]; }
  m = new Vtape_top; m->mrst = 1; m->rx_dev = 1; m->rx_pico = 1; m->t_done_in = 0; m->t_q_in = 0; m->bt_en = 0; m->bt_req = 0; m->bt_we = 0; m->bt_addr = 0; m->bt_wdata = 0; m->clk_sd = 0; m->clk_mach = 0; m->clk_pix = 0; m->eval();
  if (sdram) tc = new TwoClock<Vtape_top>(m, 0, 0);
  m->io_wr = 0; m->io_addr = 0; m->io_wdata = 0; m->stock = 0; m->fetch_go = 0; m->ex0 = 0; m->io_rd = 0; m->io_a = 0;
  run(2000); m->mrst = 0;
  if (sdram) { long g = 0; while (!m->ready_m && g++ < 2000000) run(1); }
  std::ifstream f(argv[1]); std::string line;
  while (std::getline(f, line)) {
    std::istringstream is(line); std::string cmd; if (!(is >> cmd)) continue;
    if (cmd == "SEND") { std::string h; while (is >> h) txq.push_back((uint8_t)strtoul(h.c_str(), nullptr, 16)); }
    else if (cmd == "TAP" || cmd == "TAPBAD") {
      std::string p; int chunk = 255; gap_clocks = 0; is >> p >> chunk >> gap_clocks; std::ifstream tf(p, std::ios::binary); std::vector<uint8_t> d((std::istreambuf_iterator<char>(tf)), std::istreambuf_iterator<char>());
      for (size_t o = 0; o < d.size(); o += chunk) { size_t n = std::min<size_t>(chunk, d.size() - o); send_frame(std::vector<uint8_t>(d.begin() + o, d.begin() + o + n), cmd == "TAPBAD" && o == 0); }
    }
    else if (cmd == "OUT") { std::string p, v; is >> p >> v; m->io_addr = strtoul(p.c_str(), 0, 16); m->io_wdata = strtoul(v.c_str(), 0, 16); int g = 0; while (m->ph_o != 6 && g++ < 16) run(1); m->io_wr = 1; run(1); m->io_wr = 0; run(63); }      // the port takes a write strobe at phase 6, as the CPU's
    else if (cmd == "STD") { int v; is >> v; m->stock = v; }
    else if (cmd == "FETCH") { std::string h = "FF"; is >> h; m->io_a = strtoul(h.c_str(), 0, 16); m->ex0 = 1; m->fetch_go = 1; run(1); run(3); }
    else if (cmd == "LISTEN") { std::string h; is >> l_per >> h; l_hi = strtoul(h.c_str(), 0, 16); l_cnt = 0; }
    else if (cmd == "SCAN") { int fr; is >> fr; static const int rows[9] = {0xFE, 0xFD, 0xFB, 0xF7, 0xEF, 0xDF, 0xBF, 0x7F, 0x7F}; for (int k = 0; k < fr; k++) { for (int r = 0; r < 9; r++) { m->io_a = (rows[r] << 8) | 0xFE; m->io_rd = 1; run(1); run(800); } run(469504 - 9 * 801); } }
    else if (cmd == "MEM") { std::string p; is >> p; std::ifstream tf(p, std::ios::binary); std::vector<uint8_t> d((std::istreambuf_iterator<char>(tf)), std::istreambuf_iterator<char>()); for (size_t i = 0; i < d.size(); i++) mem[i] = d[i]; }
    else if (cmd == "C7") { m->io_addr = 0xC7; m->eval(); printf("C7 %u\n", (unsigned)m->c7); }
    else if (cmd == "W") { long n; is >> n; run(n); }
    else if (cmd == "WPLAY") { long lim, g = 0; bool started = false; is >> lim; while (g++ < lim) { run(1); if (m->playing) started = true; else if (started) break; } run(1000); }
    else if (cmd == "WSEND0") { long g = 0; while ((!txq.empty() || tx_bit >= 0 || idle_left > 0) && g++ < 2000000000L) run(1); }
    else if (cmd == "LENWAIT") { long n, g = 0; is >> n; while ((long)m->len != n && g < 5000000) { run(1); g++; } printf("L %ld\n", g); }
    else if (cmd == "WSEND") { long g = 0; while ((!txq.empty() || tx_bit >= 0 || idle_left > 0) && g++ < 2000000000L) run(1); run(3000); }
    else if (cmd == "MRST") { int v; is >> v; m->mrst = v; }
    else if (cmd == "READ") {
      long a, n; is >> a >> n; m->bt_en = 1; printf("R");
      for (long i = 0; i < n; i++) {
        m->bt_addr = a + i; m->bt_we = 0; m->bt_req = 1; int dp = m->bt_q, prevd = 0; (void)dp; (void)prevd;
        // one request clock, then wait for the done toggle: seen as the byte changing is not enough, so watch the port's toggle through a probe: the top gives no done, so wait a fixed 400 clocks (the slot rule gives it well inside)
        run(1); m->bt_req = 0; run(400); printf(" %02x", (unsigned)m->bt_q);
      }
      printf("\n"); m->bt_en = 0;
    }
    else if (cmd == "FILL") { long a, n; int v; is >> a >> n >> v; for (long i = 0; i < n; i++) mem[(a + i) & (mem.size() - 1)] = (uint8_t)v; }     // the array memory only (not the SDRAM top)
    else if (cmd == "PEEK") { long a, n; is >> a >> n; printf("R"); for (long i = 0; i < n; i++) printf(" %02x", (unsigned)mem[(a + i) & (mem.size() - 1)]); printf("\n"); }
    else if (cmd == "Q") printf("Q b2=%ld tw=%ld in=%d len=%u sum=%u playing=%d hid=%u err=%u tape_err=%u ready=%d viol=%u clocks=%llu edges=%zu\n", b2n, twn, (int)m->tape_in, (unsigned)m->len, (unsigned)m->sum, (int)m->playing, (unsigned)m->hid_cnt, (unsigned)m->err_cnt, (unsigned)m->tape_err_cnt, (int)m->ready_m, (unsigned)m->viol, (unsigned long long)nclk, edges.size());
    else if (cmd == "EDGES" && !edges_path.empty()) { FILE* o = fopen(edges_path.c_str(), "w"); for (auto& e : edges) fprintf(o, "%llu %d\n", (unsigned long long)e.first, e.second); fclose(o); }
  }
  delete m; return 0;
}
