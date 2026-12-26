// Ours (network E2), MIT. The helper board's logic (fpga/REMAINING_PLAN.md part E; the wire: fpga/NET_WIRE.md): the machine's questions, the link between
// machines (a port of app/link-host.js: docs/NETWORK.md's blocks, numbers, retries, mailbox), the web's address rules (app/web-host.js) and one web stream a
// handle. Plain C++17: no board calls, no threads, no clock of its own. The board (E4, E5: not written) supplies Platform and calls byte(), packet(), tick()
// and the web_ functions, all from one thread. Not tried on any board.
#pragma once
#include <cstddef>
#include <cstdint>
#include <deque>
#include <map>
#include <string>
#include <vector>

namespace nethelper {

using Bytes = std::vector<uint8_t>;

// Error codes, as core/net-part.js's.
enum Error : uint8_t { E_OFF = 1, E_NOTFOUND = 2, E_REFUSED = 3, E_TOOBIG = 4, E_FAILED = 5, E_STATE = 8, E_NOTBUILT = 10, E_TAKEN = 11, E_NOBODY = 9 };

struct Platform {
  virtual void reply(const Bytes &frame) = 0;                  // bytes for the machine
  virtual void send(const Bytes &block) = 0;                   // a link block for the other machines (UDP port 20680)
  virtual void fetch(unsigned id, const std::string &url) = 0; // start a GET (https only, no redirects); answered by web_*
  virtual void stop(unsigned id) = 0;                          // that fetch is no longer wanted
  virtual ~Platform() = default;
};

// What a program wrote after "w:" -> the https address to ask for; false: refused.
bool web_url(const std::string &address, std::string &url);
// An IPv4 address (host byte order) on the public internet. The board must ask this of what a name resolved to.
bool public_ipv4(uint32_t address);

struct Options {
  uint32_t id = 1;                       // random, not 0: chosen by the board at start
  uint32_t retry_ms = 600, tries = 5, full_ms = 200, list_ms = 1000, claim_ms = 300;
};

class Helper {
 public:
  Helper(Platform &platform, const Options &options);
  void set_on(bool on, uint64_t now);                  // the switch (NET/WIFI.TXT, the network joined)
  void byte(uint8_t value, uint64_t now);              // from the machine
  void packet(const Bytes &block, uint64_t now);       // from another machine
  void tick(uint64_t now);                             // time passes: retries, time limits. Call every few ms
  bool next_timer(uint64_t &at) const;                 // when tick() next has a link timer to run

  void web_status(unsigned id, int status, uint64_t now);
  size_t web_data(unsigned id, const uint8_t *data, size_t n, uint64_t now);  // bytes taken; offer the rest later
  size_t web_room(unsigned id) const;
  void web_done(unsigned id, uint64_t now);
  void web_fail(unsigned id, uint64_t now);

 private:
  static constexpr int HANDLES = 4;
  struct Result { uint8_t status; Bytes data; };       // the wire's: 0 ok, 1 pending, 2 end, $80 | error
  struct Web {
    unsigned id = 0;
    bool answered = false, done = false;
    uint8_t error = 0;
    std::deque<uint8_t> buffer;
    size_t total = 0;
    uint64_t heard = 0, waited = 0, looked = 0;
  };
  struct Link {
    uint8_t number = 0;
    bool file = false, sent = false, has_program = false;
    Bytes out, program;
    size_t at = 0;
    uint32_t target = 0;
    unsigned job = 0, task = 0;                        // the message on its way, the send or close that waits for it
    uint8_t result = 0;                                // as the wire's status
  };
  struct Ask { uint8_t result = 1; Bytes data; };      // CAT "n:" and FORMAT "n:"
  enum class Kind { none, web, link, ask };
  struct Handle { Kind kind = Kind::none; unsigned serial = 0, offs = 0; Web web; Link link; Ask ask; };

  struct Job {                                         // one message being sent to one machine
    int handle = 0;
    unsigned serial = 0;
    uint8_t type = 0;
    Bytes data;
    uint16_t message = 0, block = 0;
    uint32_t tried = 0;
    bool full = false, sending = false;                // sending: it has a number and its blocks go out
    bool closing = false;                              // CLOSE: the end mark follows
    unsigned task = 0;
    uint64_t due = 0, order = 0;
  };
  struct Item { uint64_t at; bool end; Bytes bytes; size_t read; };
  struct Part { bool used = false; uint16_t message = 0; uint8_t type = 0; uint16_t next = 0; Bytes bytes; };
  struct Box {
    uint32_t id = 0;
    uint8_t from = 0;
    uint64_t heard = 0;
    std::deque<Item> unread, shouts;
    size_t bytes = 0;
    bool has_program = false;
    Bytes program;
    Part partial, shout;
    bool has_last = false, has_done = false;
    uint16_t last_message = 0, last_block = 0, done = 0;
    uint8_t last_type = 0;
  };
  // Who waits for the numbers to answer "who": a claim (want 0: the lowest free) or a list.
  struct Then { int what; int handle; unsigned serial; unsigned job; uint8_t number; };
  struct Listen { uint64_t due, order; std::map<uint8_t, uint32_t> found; bool list; unsigned epoch; uint8_t want; std::vector<Then> then; };

  Platform &out_;
  Options opt_;
  uint64_t now_ = 0, order_ = 0, arrival_ = 0, held_ = 0;
  bool on_ = false, chosen_ = false, claiming_ = false;
  uint8_t number_ = 0;
  uint16_t messages_ = 0;
  unsigned epoch_ = 0, serials_ = 0, offs_ = 0;       // offs_: times switched off
  // Switched off now, or since this handle's link or question was made: its job or listen is gone and never ends.
  bool stale(const Handle &at) const { return !on_ || at.offs != offs_; }
  Handle handles_[HANDLES];
  std::vector<Box> boxes_;                             // in the order the senders were first heard
  std::map<unsigned, Job> jobs_;
  std::map<uint8_t, uint64_t> wanted_;
  std::vector<Listen> listens_;

  // the wire
  Bytes got_, last_key_, last_reply_;
  uint64_t got_at_ = 0;
  void question(uint8_t seq, uint8_t op, const Bytes &data);
  Result perform(uint8_t op, const Bytes &data);
  void release(int h);

  // the web
  Web *web_of(unsigned id);
  const Web *web_of(unsigned id) const;
  void web_end(Web &web, uint8_t error);
  Result web_read(Web &web, size_t n);

  // the link
  void post(uint8_t type, uint8_t flags, uint8_t to, uint32_t target, uint16_t message, uint16_t block, const uint8_t *data, size_t n);
  void here(uint8_t to, uint32_t target);
  bool settled() const { return now_ - held_ >= opt_.claim_ms; }
  void hold(uint8_t number);
  void listen(uint32_t ms, bool list, uint8_t want, std::vector<Then> then);
  void ensure_number(Then then);
  void run(const Then &then, bool fine);
  void fire(size_t listen);
  void empty();
  void leave();
  void transfer(int h, uint8_t type, Bytes data, unsigned task, bool closing);
  void send_out(int h, bool closing);
  void end_mark(int h, unsigned task);
  void finished(int h, unsigned serial, unsigned task, uint8_t status);
  void settle_job(unsigned id, uint8_t status);
  void transmit(const Job &job);
  void arm(Job &job, uint32_t ms);
  void answered(unsigned id, uint8_t type, uint32_t sender, uint8_t from, uint16_t message, uint16_t block);
  void drop_link(int h);
  bool push(Link &link, uint8_t byte);
  Result receive(Link &link, size_t n);
  bool waited_for(uint8_t from) const;
  Box *box_of(uint32_t sender, uint8_t from, uint8_t to);
  uint8_t store(uint32_t sender, uint8_t from, uint8_t to, uint8_t type, uint8_t flags, uint16_t message, uint16_t block, const Bytes &data);
  void store_shout(uint32_t sender, uint8_t from, uint8_t type, uint8_t flags, uint16_t message, uint16_t block, const Bytes &data);
};

}  // namespace nethelper
