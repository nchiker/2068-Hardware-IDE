// Ours (F7 part 1), MIT. Bench of ts_spi (tests/fpga-rom.mjs spi): the SPI master against a plain bit-level slave (edge checks) and against sd_card_model.h (the start-up of F7_BRIEF.md 4.1, typed here, and block reads).
// usage: spi_bench CARD_IMAGE [--plant edge|fast|crc]     Prints PASS name / FAIL name: detail / INFO ... lines; the plants each break one check on purpose.
// The bench plays the CPU's port writes and reads at the boot program's spacing: a fast byte is written, read 11 T-states later (an IN), the next byte follows after 45 T-states in all; a slow byte is
// written and BUSY is polled every 11 T-states (one T-state is 8 machine clocks).
#include "Vts_spi.h"
#include "verilated.h"
#include "sd_card_model.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <functional>
#include <string>

static Vts_spi* m; static uint64_t T = 0; static int fails = 0;
static std::function<int(uint64_t, int, int, int)> slave = [](uint64_t, int, int, int) { return 1; };
static const char* plant = ""; static int miso_lat = 1, mi_prev = 1;
// pin monitor
struct Mon { int sck = 0, mosi = 1, busy = 0; bool in_xfer = false; long rises = 0, busy_clocks = 0; uint64_t last_rise = 0; long min_per = 1 << 30, max_per = 0; long mosi_bad = 0; } mon;
static void PASS(const char* n) { printf("PASS %s\n", n); }
static void FAIL(const std::string& n, const std::string& d = "") { printf("FAIL %s: %s\n", n.c_str(), d.c_str()); fails++; }
static void check(bool ok, const std::string& n, const std::string& d = "") { if (ok) PASS(n.c_str()); else FAIL(n, d); }

static uint32_t lcg = 12345; static uint8_t rnd() { lcg = lcg * 1664525u + 1013904223u; return lcg >> 24; }

// the plain slave of test 1: sends `resp`, records what it receives
struct Plain { int k = 0, sck_p = 0; uint8_t resp = 0xFF, got = 0, rx = 0; int miso = 1; int n_rise = 0;
  int step(int sck, int mosi, int cs_n) { if (cs_n) { k = 0; sck_p = sck; return 1; }
    if (sck && !sck_p) { rx = (rx << 1) | mosi; k++; n_rise++; if (k == 8) { got = rx; } }
    if (!sck && sck_p) { if (k == 8) k = 0; miso = (resp >> (7 - k)) & 1; }
    sck_p = sck; return miso; } };


static void tick(int data_wr = 0, int ctl_wr = 0, int wdata = 0, int rst = 0) {
  m->data_wr = data_wr; m->ctl_wr = ctl_wr; m->wdata = wdata; m->rst = rst; m->clk = 0; m->eval(); m->clk = 1; m->eval(); T++;
  int sck = m->spi_sck, mosi = m->spi_mosi, cs_n = m->spi_cs_n;
  int mi = slave(T, sck, mosi, cs_n);
  if (!strcmp(plant, "edge") && m->fast) { if (!sck && mon.sck) miso_lat = mi_prev; /* the model's MISO is seen one bit late: at each falling edge the old bit stays */ } else miso_lat = mi;
  m->spi_miso = (!strcmp(plant, "edge") && m->fast) ? miso_lat : mi; mi_prev = mi;
  // monitor
  if (sck && !mon.sck) { if (mon.rises) { long p = (long)(T - mon.last_rise); if (p < mon.min_per) mon.min_per = p; if (p > mon.max_per) mon.max_per = p; } mon.last_rise = T; mon.rises++; }
  if (mosi != mon.mosi && !((mon.sck && !sck) || (!mon.busy && m->busy))) mon.mosi_bad++;
  if (m->busy) mon.busy_clocks++;
  mon.sck = sck; mon.mosi = mosi; mon.busy = m->busy;
}
static void idle(long n) { for (long i = 0; i < n; i++) tick(); }
static void wr_data(int b) { tick(1, 0, b); }
static uint16_t crc16b(const uint8_t* p, int n);
// the CRC16 of the bytes written (ctl bit 4 clears it, bit 5 sends it, bit 6 inverts it), against the bytes a plain slave receives
static void test_crc() {
  Plain pl; slave = [&](uint64_t, int sck, int mosi, int cs_n) { return pl.step(sck, mosi, cs_n); };
  auto byte = [&](int b) { wr_data(b); while (m->busy) tick(); return (int)pl.got; };
  auto ctl = [](int v) { tick(0, 1, v); };
  long bad = 0, badinv = 0;
  for (int block = 0; block < 4; block++) {
    static uint8_t d[512]; int n = block == 0 ? 1 : 512; for (int i = 0; i < n; i++) d[i] = block == 3 ? 0xFF : rnd();
    int inv = block & 1;
    ctl(3); byte(rnd()); ctl(3 | 0x10); for (int i = 0; i < n; i++) if (byte(d[i]) != d[i]) bad++;
    ctl(3 | 0x20 | (inv ? 0x40 : 0)); int hi = byte(rnd()), lo = byte(rnd()); ctl(3);
    uint16_t want = crc16b(d, n) ^ (inv ? 0xFFFF : 0);
    if (((hi << 8) | lo) != want) (inv ? badinv : bad)++;
    if (byte(0x5C) != 0x5C) bad++;                        // the data port sends the CPU's byte again
  }
  check(!bad, "t1 CRC: cleared by ctl bit 4, sent high byte first while bit 5 is set", std::to_string(bad) + " wrong");
  check(!badinv, "t1 CRC: inverted with bit 6", std::to_string(badinv) + " wrong");
  ctl(0); idle(5);
}
static int ctl_v = 0;
static void wr_ctl(int cs, int fast) { ctl_v = cs | (fast << 1); tick(0, 1, ctl_v); }
// the hold: an access of the data port that finds a transfer running keeps the CPU waiting until it is over; at rest there is no wait
static void test_hold() {
  auto acc = [](void) { m->data_acc = 1; m->clk = 0; m->eval(); int h = m->hold; tick(); m->data_acc = 0; return h; };
  wr_ctl(1, 1); idle(2);
  check(!acc() && !m->hold, "t1 hold: none for an access with no transfer running");
  wr_data(0x5A); idle(5);
  int first = acc(); long held = 0, early = 0; while (m->busy) { if (m->hold) held++; else early++; tick(); }
  tick();
  check(first && held > 0 && !early && !m->hold, "t1 hold: from an access during a transfer until the transfer is over", "first " + std::to_string(first) + " held " + std::to_string(held) + " not held " + std::to_string(early) + " after " + std::to_string((int)m->hold));
  wr_ctl(0, 0); idle(5);
}
static int status() { return (m->busy << 7) | (m->fast << 1) | m->cs; }

static void test1() {
  Plain pl; slave = [&](uint64_t, int sck, int mosi, int cs_n) { return pl.step(sck, mosi, cs_n); };
  for (int fast = 0; fast < 2; fast++) {
    char nm[64]; wr_ctl(1, fast); tick(); tick();
    check(m->spi_cs_n == 0 && m->cs == 1 && m->fast == fast, fast ? "t1 fast: CS follows bit 0, FAST set" : "t1 slow: CS follows bit 0, FAST clear");
    int want_busy = fast ? 32 : 576, want_per = fast ? 4 : 72; long bad_busy = 0, bad_per = 0, bad_rx = 0, bad_tx = 0, bad_rises = 0, bad_mosi = 0;
    for (int i = 0; i < 256; i++) {
      uint8_t tx = rnd(); pl.resp = tx ^ 0x5A; pl.miso = pl.resp >> 7; pl.n_rise = 0; mon.rises = 0; mon.busy_clocks = 0; mon.min_per = 1 << 30; mon.max_per = 0; mon.mosi_bad = 0;
      int a = rnd() % 3; idle(a);
      wr_data(tx); idle(1);
      if (i % 16 == 5) { wr_data(0x77); }                  // a write while BUSY is ignored
      while (m->busy) tick();
      if (mon.busy_clocks != want_busy) bad_busy++;
      if (mon.min_per != want_per || mon.max_per != want_per) bad_per++;
      if (pl.got != tx) bad_tx++;
      if (m->rdata != pl.resp) bad_rx++;
      if (pl.n_rise != 8 || mon.rises != 8) bad_rises++;
      if (mon.mosi_bad) bad_mosi++;
    }
    snprintf(nm, sizeof nm, "%s", fast ? "fast" : "slow");
    check(!bad_busy, std::string("t1 ") + nm + ": BUSY high exactly " + std::to_string(want_busy) + " clocks (256 bytes)", std::to_string(bad_busy) + " bytes differ");
    check(!bad_per, std::string("t1 ") + nm + ": SCK period " + std::to_string(want_per) + " clocks", std::to_string(bad_per) + " bytes differ");
    check(!bad_tx && !bad_rx, std::string("t1 ") + nm + ": byte sent equals byte received by the slave, rdata equals the slave's byte", "tx bad " + std::to_string(bad_tx) + " rx bad " + std::to_string(bad_rx));
    check(!bad_rises, std::string("t1 ") + nm + ": 8 rising edges a transfer");
    check(!bad_mosi, std::string("t1 ") + nm + ": MOSI changes only at falling edges or before the first rise");
  }
  // mrst aborts cleanly
  wr_ctl(1, 0); wr_data(0xA5); idle(100); tick(0, 0, 0, 1); tick();
  check(!m->busy && !m->cs && !m->fast && !m->spi_sck && m->spi_mosi && m->spi_cs_n, "t1 reset: BUSY, CS, FAST and SCK clear, MOSI high, CS pin high");
  idle(10); wr_ctl(0, 0); idle(5);
}

// ---------- the SD start-up of 4.1 (bytes typed here) ----------
static int xfer(int b) {
  int fast = m->fast;
  wr_data(b);
  if (fast) { idle(87); if (m->busy) FAIL("fast byte still BUSY at the IN"); int r = m->rdata; idle(45 * 8 - 88); return r; }
  for (;;) { idle(87); if (!(status() & 0x80)) break; }
  return m->rdata;
}
struct Resp { int r1; uint8_t x[4]; int polls; };
static Resp command(const uint8_t* c, int extra) {
  Resp r{0xFF, {0, 0, 0, 0}, 0}; int f = m->fast; wr_ctl(1, f); xfer(0xFF);
  for (int i = 0; i < 6; i++) xfer(c[i]);
  for (int i = 0; i < 10; i++) { r.r1 = xfer(0xFF); r.polls++; if (!(r.r1 & 0x80)) break; }
  if (!(r.r1 & 0x80)) for (int i = 0; i < extra; i++) r.x[i] = xfer(0xFF);
  wr_ctl(0, f); xfer(0xFF); return r;
}
enum Start { OK, NOCARD, NOTSTART };
struct Card { Start st; bool v2, ccs; };
static const uint8_t CMD0[] = {0x40, 0, 0, 0, 0, 0x95}, CMD0_BAD[] = {0x40, 0, 0, 0, 0, 0x94}, CMD8[] = {0x48, 0, 0, 0x01, 0xAA, 0x87}, CMD55[] = {0x77, 0, 0, 0, 0, 0x65},
  ACMD41_V2[] = {0x69, 0x40, 0, 0, 0, 0x77}, ACMD41_V1[] = {0x69, 0, 0, 0, 0, 0xE5}, CMD58[] = {0x7A, 0, 0, 0, 0, 0xFD}, CMD16[] = {0x50, 0, 0, 0x02, 0, 0x15};
static Card startup(bool early_fast = false, bool bad_crc = false, int* polls_max = nullptr) {
  Card c{NOTSTART, false, false}; int pm = 0;
  wr_ctl(0, 0); for (int i = 0; i < 10; i++) xfer(0xFF);
  Resp r{}; bool ok = false;
  for (int t = 0; t < 10; t++) { r = command(bad_crc ? CMD0_BAD : CMD0, 0); pm = std::max(pm, r.polls); if (r.r1 == 0x01) { ok = true; break; } }
  if (!ok) { c.st = (r.r1 == 0xFF) ? NOCARD : NOTSTART; if (polls_max) *polls_max = pm; return c; }
  r = command(CMD8, 4); pm = std::max(pm, r.polls);
  if (r.r1 == 0x01 && r.x[2] == 0x01 && r.x[3] == 0xAA) c.v2 = true; else if (r.r1 & 0x04) c.v2 = false; else { if (polls_max) *polls_max = pm; return c; }
  if (early_fast) wr_ctl(0, 1);
  bool rdy = false;
  for (int t = 0; t < 60; t++) { command(CMD55, 0); r = command(c.v2 ? ACMD41_V2 : ACMD41_V1, 0); pm = std::max(pm, r.polls); if (r.r1 == 0x00) { rdy = true; break; } }
  if (!rdy) { if (polls_max) *polls_max = pm; return c; }
  c.ccs = false;
  if (c.v2) { r = command(CMD58, 4); pm = std::max(pm, r.polls); if (r.r1 != 0 || !(r.x[0] & 0x80)) { if (polls_max) *polls_max = pm; return c; } c.ccs = r.x[0] & 0x40; }
  if (!c.ccs) { r = command(CMD16, 0); if (r.r1 != 0) return c; }
  wr_ctl(0, 1); c.st = OK; if (polls_max) *polls_max = pm; return c;
}
static uint16_t crc16b(const uint8_t* p, int n) { uint16_t crc = 0; for (int i = 0; i < n; i++) { uint8_t x = (crc >> 8) ^ p[i]; x ^= x >> 4; crc = (crc << 8) ^ ((uint16_t)x << 12) ^ ((uint16_t)x << 5) ^ x; } return crc; }
static std::vector<uint8_t> IMG;
// read one block after the command went out (CS low, in the middle of a command): returns 0 ok, 1 error token, 2 timeout, 3 crc
static int read_block(uint8_t* buf, int* tok) {
  int t = 0xFF; for (int i = 0; i < 100; i++) { t = xfer(0xFF); if (t != 0xFF) break; }
  *tok = t; if (t != 0xFE) return (t & 0xF0) == 0 ? 1 : 2;
  for (int i = 0; i < 512; i++) buf[i] = xfer(0xFF); int c1 = xfer(0xFF), c2 = xfer(0xFF);
  return (crc16b(buf, 512) == ((c1 << 8) | c2)) ? 0 : 3;
}
static int cmd17(Card& c, long sector, uint8_t* buf, int* tok) {
  uint32_t a = c.ccs ? sector : sector * 512; uint8_t cm[6] = {0x51, (uint8_t)(a >> 24), (uint8_t)(a >> 16), (uint8_t)(a >> 8), (uint8_t)a, 0x01};
  wr_ctl(1, 1); xfer(0xFF); for (int i = 0; i < 6; i++) xfer(cm[i]);
  int r1 = 0xFF; for (int i = 0; i < 10; i++) { r1 = xfer(0xFF); if (!(r1 & 0x80)) break; }
  int rc = r1 == 0 ? read_block(buf, tok) : 4; wr_ctl(0, 1); xfer(0xFF); return rc;
}
static bool same(const uint8_t* b, long sector) { for (int i = 0; i < 512; i++) { size_t o = sector * 512 + i; if (b[i] != (o < IMG.size() ? IMG[o] : 0)) return false; } return true; }

static void test2(int ncr, const char* tag) {
  SdCard card; card.image = IMG; card.ncr = ncr; card.token_delay = 2; card.acmd41_busy = 3;
  slave = [&](uint64_t t, int sck, int mosi, int cs_n) { return card.step(t, sck, mosi, cs_n); };
  std::string p = std::string("t2 SDHC NCR ") + std::to_string(ncr) + ": ";
  int pm = 0; Card c = startup(!strcmp(plant, "fast"), !strcmp(plant, "crc"), &pm);
  check(c.st == OK && c.v2 && c.ccs, p + "start-up reaches ready, v2, CCS 1", "state " + std::to_string(c.st));
  check(pm <= 9, p + "R1 found within 10 polls", "max polls " + std::to_string(pm));
  int seq[] = {0, 8, 55, 141, 55, 141, 55, 141, 55, 141, 58}; bool seq_ok = card.log.size() == 11; for (size_t i = 0; seq_ok && i < 11; i++) seq_ok = card.log[i].idx == seq[i];
  check(seq_ok, p + "the card saw CMD0, CMD8, 4 x (CMD55, ACMD41), CMD58", "saw " + std::to_string(card.log.size()) + " commands");
  check(!card.bad_slow, p + "SCK never above 400 kHz before initialisation ends", "shortest period " + std::to_string(card.min_period_pre_ready) + " clocks");
  if (c.st != OK) return;
  uint8_t buf[512]; int tok;
  for (long s : {0L, 1L, 4000L}) { int rc = cmd17(c, s, buf, &tok); check(rc == 0 && same(buf, s), p + "CMD17 sector " + std::to_string(s) + " equals the file", "rc " + std::to_string(rc) + " token " + std::to_string(tok)); }
  { // CMD18 sectors 10-13 then CMD12
    uint32_t a = 10; uint8_t cm[6] = {0x52, 0, 0, 0, (uint8_t)a, 0x01}; wr_ctl(1, 1); xfer(0xFF); for (int i = 0; i < 6; i++) xfer(cm[i]);
    int r1 = 0xFF; for (int i = 0; i < 10; i++) { r1 = xfer(0xFF); if (!(r1 & 0x80)) break; }
    bool all = r1 == 0; for (int s = 10; s < 14 && all; s++) { int rc = read_block(buf, &tok); all = rc == 0 && same(buf, s); }
    const uint8_t c12[] = {0x4C, 0, 0, 0, 0, 0x01}; for (int i = 0; i < 6; i++) xfer(c12[i]);
    int r = 0xFF; for (int i = 0; i < 10; i++) { r = xfer(0xFF); if (!(r & 0x80)) break; }
    wr_ctl(0, 1); xfer(0xFF);
    check(all && r == 0, p + "CMD18 sectors 10-13 equal the file, CMD12 answered 00", "r1 " + std::to_string(r1) + " cmd12 " + std::to_string(r));
  }
  card.nocard = false;
}
static void test_v1() {
  SdCard card; card.image = IMG; card.v1 = true; card.ncr = 1; slave = [&](uint64_t t, int sck, int mosi, int cs_n) { return card.step(t, sck, mosi, cs_n); };
  Card c = startup(); check(c.st == OK && !c.v2 && !c.ccs, "t2 SDSC v1: CMD8 illegal, ACMD41 with HCS 0, CMD16, byte addresses");
  bool had16 = false; for (auto& r : card.log) if (r.idx == 16) had16 = true; check(had16, "t2 SDSC v1: CMD16 sent");
  uint8_t buf[512]; int tok; int rc = cmd17(c, 1, buf, &tok); check(rc == 0 && same(buf, 1), "t2 SDSC v1: CMD17 sector 1 by byte address equals the file");
}
static void test_odd() {
  { SdCard card; card.image = IMG; card.nocard = true; slave = [&](uint64_t t, int sck, int mosi, int cs_n) { return card.step(t, sck, mosi, cs_n); }; Card c = startup(); check(c.st == NOCARD, "t2 no card: every byte $FF, start-up says no card"); }
  { SdCard card; card.image = IMG; card.never_ready = true; slave = [&](uint64_t t, int sck, int mosi, int cs_n) { return card.step(t, sck, mosi, cs_n); }; Card c = startup(); check(c.st == NOTSTART, "t2 never ready: ACMD41 answers 01 for 60 tries, start-up says did not start"); }
  { SdCard card; card.image = IMG; card.error_sector = 7; slave = [&](uint64_t t, int sck, int mosi, int cs_n) { return card.step(t, sck, mosi, cs_n); }; Card c = startup();
    uint8_t buf[512]; int tok = 0; int rc = cmd17(c, 7, buf, &tok); check(c.st == OK && rc == 1 && tok == 0x08, "t2 error token: sector 7 gives $08 in place of $FE", "rc " + std::to_string(rc) + " token " + std::to_string(tok));
    rc = cmd17(c, 6, buf, &tok); check(rc == 0 && same(buf, 6), "t2 error token: sector 6 still reads"); }
}

int main(int argc, char** argv) {
  Verilated::commandArgs(argc, argv); m = new Vts_spi;
  if (argc < 2) { fprintf(stderr, "usage: spi_bench IMAGE [--plant edge|fast|crc]\n"); return 2; }
  { std::ifstream f(argv[1], std::ios::binary); IMG.assign(std::istreambuf_iterator<char>(f), {}); }
  for (int i = 2; i + 1 < argc; i++) if (!strcmp(argv[i], "--plant")) plant = argv[i + 1];
  m->spi_miso = 1; m->rst = 0; m->data_wr = m->ctl_wr = 0; m->wdata = 0; tick(0, 0, 0, 1); tick();
  test1();
  test_hold();
  test_crc();
  if (!strcmp(plant, "")) { test2(0, "0"); test2(8, "8"); test_v1(); test_odd(); } else test2(1, "1");
  printf("RESULT fails=%d\n", fails); return 0;
}
