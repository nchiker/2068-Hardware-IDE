// Ours (network E3), MIT. The serial bench of ts_net (tests/fpga-net-rtl.mjs): one command a line on stdin, one answer line each. The serial line is bit by bit
// (28 clocks a bit). With "helper 1" the pretend network the Pico runs (fpga/pico/net_helper/pretend.cpp) is on the line.
#include <cstdio>
#include <cstdlib>
#include <deque>
#include <iostream>
#include <sstream>
#include <string>

#include "Vnet.h"
#include "verilated.h"
#include "../../pico/net_helper/pretend.hpp"

static Vnet *top;
static unsigned long long clocks = 0;
static std::deque<uint8_t> toRtl, seen;          // bytes still to go down the line to ts_net; bytes ts_net has sent
static int rxBit = 0, rxLeft = 0, rxByte = 0, rxDiv = 28;
static int txState = 0, txLeft = 0, txByte = 0, txBits = 0, badStop = 0;
static nethelper::Pretend *helper = nullptr;
static void toMachine(const nethelper::Bytes &f) { for (const uint8_t b : f) toRtl.push_back(b); }

static void tick() {
  // the line into ts_net
  if (rxLeft == 0) {
    if (rxBit == 0 && !toRtl.empty()) { rxByte = toRtl.front(); toRtl.pop_front(); rxBit = 1; rxLeft = rxDiv; top->rx = 0; }
    else if (rxBit >= 1 && rxBit <= 8) { top->rx = (rxByte >> (rxBit - 1)) & 1; rxBit++; rxLeft = rxDiv; }
    else if (rxBit == 9) { top->rx = 1; rxBit = 10; rxLeft = rxDiv; }
    else { rxBit = 0; top->rx = 1; }
  }
  if (rxLeft) rxLeft--;
  top->clk = 0; top->eval(); top->clk = 1; top->eval(); clocks++;
  // the line out of ts_net: sampled in the middle of each bit, at the exact 1 Mbaud the Pico uses (28.224 clocks)
  static double next = 0;
  if (txState == 0) { if (!top->tx) { txState = 1; next = clocks + 28.224 * 1.5 - 1; txBits = 0; txByte = 0; } }
  else if (clocks >= next) {
    if (txBits < 8) { txByte |= (top->tx & 1) << txBits; txBits++; next += 28.224; }
    else {
      if (!top->tx) badStop++;
      seen.push_back(txByte);
      if (helper) helper->byte(txByte, clocks / 28224);
      txState = 0;
    }
  }
  if (helper && clocks % 2048 == 0) helper->tick(clocks / 28224);
}
static void ticks(long n) { while (n-- > 0) tick(); }

static int in(int port, int vis, int regsel) {
  top->vis = vis; top->reg_sel = regsel; top->io_addr = port; ticks(3);
  top->io_rd_start = 1; tick(); top->io_rd_start = 0; ticks(3);
  const int v = top->sel ? top->q : -1;
  top->io_rd_take = 1; tick(); top->io_rd_take = 0; ticks(2);
  return v;
}
static void out(int port, int vis, int regsel, int v) {
  top->vis = vis; top->reg_sel = regsel; top->io_addr = port; top->io_wdata = v; ticks(2);
  top->io_wr = 1; tick(); top->io_wr = 0; ticks(2);
}

int main(int argc, char **argv) {
  Verilated::commandArgs(argc, argv);
  top = new Vnet;
  top->rx = 1; top->on = 1; top->loaded = 1; top->rst = 1; ticks(8); top->rst = 0; ticks(16);
  std::string line;
  while (std::getline(std::cin, line)) {
    std::istringstream is(line);
    std::string c; long a = 0, b = 0;
    is >> c >> a >> b;
    long ans = 0;
    if (c == "r") ans = in(0x2F, 0, 0xD0 + a);
    else if (c == "w") out(0x2F, 0, 0xD0 + a, b);
    else if (c == "vr") ans = in(a, 1, 0);
    else if (c == "vw") out(a, 1, 0, b);
    else if (c == "leave") { out(0xE1, 1, 0, 0); top->vis = 0; }
    else if (c == "trap") ans = top->trap;
    else if (c == "rst") { top->rst = 1; ticks(4); top->rst = 0; ticks(16); }
    else if (c == "forget") { top->forget = 1; ticks(1); top->forget = 0; ticks(16); }
    else if (c == "conf") { top->on = a; top->loaded = b; ticks(8); }
    else if (c == "boot") { top->boot = a; ticks(8); }
    else if (c == "idle") ticks(a);
    else if (c == "rx") toRtl.push_back(a);
    else if (c == "div") rxDiv = a;
    else if (c == "rpt") {               // stock's error path: fetch $0054, the code is read, fetch $0055
      top->home0 = 1;
      if (b) { top->a = 0x54; top->fetch_go = 1; tick(); top->fetch_go = 0; ticks(3); top->di_take = a; top->read_take = 1; tick(); top->read_take = 0; ticks(3); }
      top->a = 0x55; top->fetch_go = 1; tick(); top->fetch_go = 0; ticks(3); top->home0 = 0;
    }
    else if (c == "tx") { std::string s; while (!seen.empty()) { s += std::to_string(seen.front()) + " "; seen.pop_front(); } printf("= %s\n", s.c_str()); fflush(stdout); continue; }
    else if (c == "badstop") ans = badStop;
    else if (c == "helper") helper = new nethelper::Pretend(toMachine, 20);
    else { fprintf(stderr, "unknown command %s\n", c.c_str()); return 2; }
    printf("= %ld\n", ans);
    fflush(stdout);
  }
  return 0;
}
