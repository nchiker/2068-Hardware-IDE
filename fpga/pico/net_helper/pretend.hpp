// Ours (network E3), MIT. A pretend network for the helper's logic, for the present Pico (no Wi-Fi) and the benches: a second Helper in the same board is
// machine 2 (it answers every line with "2 got: " and the line), and every w: address gets the same short page. Nothing leaves the board. Plain C++17.
#pragma once
#include "net_helper.hpp"

namespace nethelper {

class Pretend {
 public:
  // to_machine: the bytes for the 2068's machine; claim_ms: how long a number is listened for (the benches shorten it)
  using Out = void (*)(const Bytes &);
  Pretend(Out to_machine, uint32_t claim_ms = 300);
  void byte(uint8_t value, uint64_t now);   // from the machine
  void tick(uint64_t now);                  // call often

 private:
  struct Near : Platform {                  // the machine's own helper
    Pretend *p;
    void reply(const Bytes &f) override { p->out_(f); }
    void send(const Bytes &b) override { p->to_far_.push_back(b); }
    void fetch(unsigned id, const std::string &url) override { p->fetches_.push_back({id, url}); }
    void stop(unsigned) override {}
  };
  struct Far : Platform {                   // machine 2's
    Pretend *p;
    void reply(const Bytes &f) override { p->answer_ = f; }
    void send(const Bytes &b) override { p->to_near_.push_back(b); }
    void fetch(unsigned, const std::string &) override {}
    void stop(unsigned) override {}
  };
  struct Fetch { unsigned id; std::string url; };

  uint8_t ask(uint8_t op, const Bytes &data, Bytes *more, uint64_t now);  // machine 2 asks its helper; returns the status
  void machine2(uint64_t now);

  Out out_;
  Near near_;
  Far far_;
  Helper a_, b_;
  std::vector<Bytes> to_far_, to_near_;
  std::vector<Fetch> fetches_;
  Bytes answer_, line_;
  uint8_t seq_ = 0;
  int step_ = 0;                            // 0 greet, 1 waiting for number 2, 2 receiving, 3 sending
};

}  // namespace nethelper
