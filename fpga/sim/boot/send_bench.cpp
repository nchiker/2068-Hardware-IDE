// Ours (send from the PC), MIT. The unit fpga-send-rtl: ts_send alone. The bus is driven as ts_machine drives it (io_rd_start, some clocks, io_rd_take where the CPU takes the byte); the line at the pins' bit times.
#include <cstdio>
#include <cstdint>
#include <vector>
#include "Vts_send.h"
#include "verilated.h"

static Vts_send* d; static int fails = 0;
static std::vector<int> line; static size_t lp = 0;   // rx line, one value a clock
static std::vector<int> txs;                          // tx line, one value a clock
static void tick() { d->rx = lp < line.size() ? line[lp++] : 1; d->clk = 0; d->eval(); d->clk = 1; d->eval(); txs.push_back(d->tx); }
static void ticks(int n) { while (n--) tick(); }
#define CHECK(c, m) do { if (!(c)) { printf("FAIL %s\n", m); fails++; } else printf("PASS %s\n", m); } while (0)
static void queue(const std::vector<uint8_t>& b, int div) { for (uint8_t c : b) { for (int i = 0; i < div; i++) line.push_back(0); for (int k = 0; k < 8; k++) for (int i = 0; i < div; i++) line.push_back((c >> k) & 1); for (int i = 0; i < div; i++) line.push_back(1); } }
static void drain() { while (lp < line.size()) tick(); ticks(8); }
static int rd(int a) { d->io_addr = a; d->io_rd_start = 1; tick(); d->io_rd_start = 0; ticks(20); d->io_rd_take = 1; tick(); d->io_rd_take = 0; int v = d->sel ? d->q : -1; ticks(10); return v; }   // q is sampled after the take, as T80 does (fpga-send-machine)
static void wr(int a, int v) { d->io_addr = a; d->io_wdata = v; d->io_wr = 1; tick(); d->io_wr = 0; ticks(10); }
static uint32_t crcz(const std::vector<uint8_t>& b) { uint32_t c = ~0u; for (uint8_t x : b) { c ^= x; for (int i = 0; i < 8; i++) c = (c & 1) ? (c >> 1) ^ 0xEDB88320u : c >> 1; } return ~c; }
static uint32_t crcrd() { uint32_t v = 0; for (int i = 0; i < 4; i++) v |= (uint32_t)rd(0xD5) << (8 * i); return v; }

int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv); d = new Vts_send;
  d->on = 0; d->io_wr = 0; d->io_rd_start = 0; d->io_rd_take = 0; d->io_addr = 0; d->io_wdata = 0; ticks(10);
  std::vector<uint8_t> msg; for (int i = 0; i < 700; i++) msg.push_back((uint8_t)(i * 37 + 5 + (i >> 8)));
  // off: nothing is selected, nothing is kept, the line idles, writes do nothing
  queue({ 0x54, 0x53, 0x57, 0xAB }, 245); drain();
  bool idle = true; txs.clear(); wr(0xD1, 0x55); ticks(3000); for (int v : txs) idle = idle && v;
  CHECK(rd(0xD3) == -1 && rd(0xD1) == -1 && idle && !d->active, "off: no port, the line idles");
  d->on = 1; ticks(5);
  CHECK(rd(0xD3) == 0, "on: empty, whatever came while off");
  CHECK(rd(0xD7) == -1 && rd(0xC1) == -1, "other ports not claimed");
  // receive, at both rates, with the CRC; two reads in a row give two bytes
  for (int div : { 245, 61 }) {
    wr(0xD5, div); wr(0xD3, 3); line.clear(); lp = 0; queue(msg, div); drain();
    CHECK((rd(0xD3) & 5) == 1, "bytes wait");
    bool same = true; for (size_t i = 0; i < msg.size(); i++) same = same && rd(0xD1) == msg[i];
    CHECK(same, div == 245 ? "700 bytes in order at 115200" : "700 bytes in order at 460800");
    CHECK((rd(0xD3) & 5) == 0, "then empty");
    CHECK(crcrd() == crcz(msg), "the CRC of what was read");
  }
  // reading while bytes arrive
  { wr(0xD3, 3); line.clear(); lp = 0; queue(msg, 61); size_t got = 0; bool same = true; long guard = 0;
    while (got < msg.size() && guard++ < 2000000) { if (rd(0xD3) & 1) { same = same && rd(0xD1) == msg[got]; got++; } }
    CHECK(same && got == msg.size(), "read as they come"); }
  // the CRC feed port, and a transmitted byte counts too
  wr(0xD3, 1); for (uint8_t c : msg) wr(0xD7, c); CHECK(crcrd() == crcz(msg), "the CRC fed at $D7");
  wr(0xD5, 61); wr(0xD3, 1);
  { std::vector<uint8_t> out = { 0x74, 0x78, 0x00, 0xFF, 0x80 }; txs.clear();
    for (uint8_t c : out) { while (rd(0xD3) & 2) ; wr(0xD1, c); }
    ticks(61 * 12);
    std::vector<uint8_t> got; for (size_t i = 1; i < txs.size(); i++) if (txs[i - 1] && !txs[i]) { size_t t = i + 61 + 30; if (t + 8 * 61 >= txs.size()) break; int c = 0; for (int k = 0; k < 8; k++) c |= txs[t + k * 61] << k; got.push_back(c); i = i + 61 * 9 + 30; }
    CHECK(got == out, "transmitted bytes on the line"); CHECK(crcrd() == crcz(out), "the CRC of what was sent"); }
  // overflow is told, and flush empties
  wr(0xD5, 61); wr(0xD3, 3); line.clear(); lp = 0; { std::vector<uint8_t> big(2100, 9); queue(big, 61); } drain();
  CHECK((rd(0xD3) & 5) == 5, "overflow: lost is set"); wr(0xD3, 2); CHECK((rd(0xD3) & 5) == 0, "flush");
  // leaving boot mode: all gone, the divisor back
  wr(0xD5, 61); line.clear(); lp = 0; queue({ 1, 2, 3 }, 61); drain(); CHECK(d->active, "active after a write");
  d->on = 0; ticks(5); CHECK(!d->active && d->tx == 1, "off again"); d->on = 1; ticks(5);
  CHECK(rd(0xD3) == 0, "nothing is left"); line.clear(); lp = 0; queue({ 0xC3 }, 245); drain(); CHECK(rd(0xD1) == 0xC3, "115200 again");
  printf("RESULT fails=%d\n", fails); delete d; return fails ? 1 : 0;
}
