// Ours (storage S1), MIT. Replays what the card write check did on the JS card (fpga/sim/store/check-bench.mjs, record) into the bit-level card of
// fpga/sim/spi/sd_card_model.h: every byte the C++ card gives back must be the byte the JS card gave. Lines: "s0"/"s1" chip select off/on, "b MOSI MISO",
// "dead" (card pulled), "cycle" (power back). Arguments: image trace [key=value ...] (v1 ncr busy refuse status torn deadafter errsector resp=N:BYTE).
#include "sd_card_model.h"
#include <cstdlib>
#include <cstring>
#include <fstream>
int main(int argc, char** argv) {
  if (argc < 3) return 2;
  SdCard c;
  { std::ifstream f(argv[1], std::ios::binary); if (!f) return 2; c.image.assign(std::istreambuf_iterator<char>(f), std::istreambuf_iterator<char>()); }
  for (int i = 3; i < argc; i++) {
    std::string a = argv[i]; size_t e = a.find('='); std::string k = a.substr(0, e); const char* v = a.c_str() + e + 1; long n = std::atol(v);
    if (k == "v1") c.v1 = n; else if (k == "ncr") c.ncr = n; else if (k == "busy") c.write_busy = n; else if (k == "refuse") c.refuse_cmd24 = n; else if (k == "status") c.status = n;
    else if (k == "torn") c.torn_write = n; else if (k == "deadafter") c.dead_after_write = n; else if (k == "errsector") c.error_sector = n;
    else if (k == "resp") c.write_resp[n] = std::atol(std::strchr(v, ':') + 1); else return 2;
  }
  std::ifstream t(argv[2]); std::string line; uint64_t clk = 0; int cs_n = 1; long bytes = 0;
  auto tick = [&](int sck, int mosi) { clk += 40; return c.step(clk, sck, mosi, cs_n); };
  while (std::getline(t, line)) {
    if (line == "s0") { cs_n = 1; tick(0, 1); } else if (line == "s1") { cs_n = 0; tick(0, 1); }
    else if (line == "dead") c.dead = true; else if (line == "cycle") c.power_cycle();
    else if (line[0] == 'b') {
      int mosi = std::atoi(line.c_str() + 1), want = std::atoi(line.c_str() + line.find(' ') + 1), got = 0;
      for (int b = 7; b >= 0; b--) { int m = (mosi >> b) & 1; got = (got << 1) | (tick(0, m) & 1); tick(1, m); }
      bytes++;
      if (got != want) { printf("byte %ld: sent %d, the JS card gave %d, this card %d\n", bytes, mosi, want, got); return 1; }
    }
  }
  printf("%ld bytes equal, %d writes\n", bytes, c.writes);
  return 0;
}
