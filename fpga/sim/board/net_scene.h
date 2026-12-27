// Ours (network E3), MIT. The helper board on the whole board machine (tests/fpga-net-scene.mjs): the pretend network the Pico runs on ts_net's two pins,
// bit by bit at 1 Mbaud against the machine's 28.224 MHz. Included by the generated bench when it is built with net.
#include <deque>
#include "../../pico/net_helper/pretend.hpp"

static nethelper::Pretend *netPeer = nullptr;
static std::deque<uint8_t> netDown;
static long netBytesIn = 0, netBytesOut = 0;
static void netToMachine(const nethelper::Bytes &f) { for (const uint8_t b : f) netDown.push_back(b); }
template <class T> static void net_wire(T *top) {       // once a rising edge of clk
  static unsigned long long clocks = 0; static double rxNext = 0, txNext = 0; static int rxBit = 0, rxByte = 0, txState = 0, txBits = 0, txByte = 0; static int level = 1;
  clocks++;
  if (!netPeer) { top->net_rx = 1; return; }
  if (rxBit == 0) { if (!netDown.empty()) { rxByte = netDown.front(); netDown.pop_front(); rxBit = 1; rxNext = clocks + 28.224; level = 0; } }
  else if (clocks >= rxNext) {
    if (rxBit <= 8) { level = (rxByte >> (rxBit - 1)) & 1; rxBit++; rxNext += 28.224; }
    else if (rxBit == 9) { level = 1; rxBit++; rxNext += 28.224; }
    else { rxBit = 0; netBytesIn++; }
  }
  top->net_rx = level;
  if (txState == 0) { if (!top->net_tx) { txState = 1; txNext = clocks + 28.224 * 1.5 - 1; txBits = 0; txByte = 0; } }
  else if (clocks >= txNext) {
    if (txBits < 8) { txByte |= (top->net_tx & 1) << txBits; txBits++; txNext += 28.224; }
    else { txState = 0; netBytesOut++; netPeer->byte(txByte, clocks / 28224); }
  }
  if (clocks % 2048 == 0) netPeer->tick(clocks / 28224);
}
