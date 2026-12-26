// Ours (network E2), MIT. The helper on a PC, driven by tests/fpga-net-helper.mjs over a pipe: a clock, the machine's bytes, the other machines' blocks and a
// web that the test plays. One command a line; what the helper sends is printed, then ".".
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <sstream>

#include "../net_helper.hpp"

using nethelper::Bytes;

namespace {
std::string hex(const Bytes &b) {
  static const char H[] = "0123456789abcdef";
  std::string s;
  for (const uint8_t v : b) { s += H[v >> 4]; s += H[v & 15]; }
  return s;
}
Bytes unhex(const std::string &s) {
  Bytes b;
  for (size_t i = 0; i + 1 < s.size(); i += 2) b.push_back(std::strtoul(s.substr(i, 2).c_str(), nullptr, 16));
  return b;
}
struct Pipe : nethelper::Platform {
  void reply(const Bytes &f) override { std::printf("a %s\n", hex(f).c_str()); }
  void send(const Bytes &p) override { std::printf("p %s\n", hex(p).c_str()); }
  void fetch(unsigned id, const std::string &url) override { std::printf("f %u %s\n", id, url.c_str()); }
  void stop(unsigned id) override { std::printf("x %u\n", id); }
};
}  // namespace

int main(int argc, char **argv) {
  Pipe pipe;
  nethelper::Options o;
  if (argc > 5) {
    o.id = std::atoi(argv[1]);
    o.retry_ms = std::atoi(argv[2]);
    o.full_ms = std::atoi(argv[3]);
    o.list_ms = std::atoi(argv[4]);
    o.claim_ms = std::atoi(argv[5]);
  }
  nethelper::Helper helper(pipe, o);
  uint64_t now = 0;
  std::string line;
  while (std::getline(std::cin, line)) {
    std::istringstream in(line);
    std::string command, a;
    in >> command >> a;
    if (command == "t") { now += std::strtoull(a.c_str(), nullptr, 10); helper.tick(now); }
    else if (command == "on") helper.set_on(a == "1", now);
    else if (command == "q") for (const uint8_t b : unhex(a)) helper.byte(b, now);
    else if (command == "p") helper.packet(unhex(a), now);
    else if (command == "u") {                         // the address rules alone ("u <address in hex>")
      const Bytes raw = unhex(a);
      std::string url;
      if (nethelper::web_url(std::string(raw.begin(), raw.end()), url)) std::printf("u %s\n", url.c_str());
    } else if (command == "i") std::printf("i %d\n", nethelper::public_ipv4(std::strtoul(a.c_str(), nullptr, 10)) ? 1 : 0);
    else {
      const unsigned id = std::atoi(a.c_str());
      std::string more;
      in >> more;
      if (command == "ws") helper.web_status(id, std::atoi(more.c_str()), now);
      else if (command == "wd") { const Bytes d = unhex(more); std::printf("w %zu\n", helper.web_data(id, d.data(), d.size(), now)); }
      else if (command == "we") helper.web_done(id, now);
      else if (command == "wf") helper.web_fail(id, now);
    }
    std::printf(".\n");
    std::fflush(stdout);
  }
  return 0;
}
