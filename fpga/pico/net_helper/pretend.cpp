// Ours (network E3), MIT. See pretend.hpp.
#include "pretend.hpp"

namespace nethelper {

namespace {
enum : uint8_t { HELLO = 1, LINK = 6, PUSH = 7, SEND = 8, SENT = 10, RECEIVE = 11, CLAIM = 14, RESULT = 15, PENDING = 1 };
Options options(uint32_t id, uint32_t claim_ms) {
  Options o;
  o.id = id;
  o.claim_ms = claim_ms;
  o.list_ms = claim_ms * 3;
  return o;
}
}  // namespace

Pretend::Pretend(Out to_machine, uint32_t claim_ms) : out_(to_machine), a_(near_, options(0x2068, claim_ms)), b_(far_, options(0x20682, claim_ms)) {
  near_.p = this;
  far_.p = this;
  a_.set_on(true, 0);
  b_.set_on(true, 0);
}

void Pretend::byte(uint8_t value, uint64_t now) { a_.byte(value, now); }

uint8_t Pretend::ask(uint8_t op, const Bytes &data, Bytes *more, uint64_t now) {
  Bytes f = {0x5A, ++seq_, op, static_cast<uint8_t>(data.size() & 255), static_cast<uint8_t>(data.size() >> 8)};
  f.insert(f.end(), data.begin(), data.end());
  uint8_t sum = 0;
  for (size_t i = 1; i < f.size(); i++) sum += f[i];
  f.push_back(static_cast<uint8_t>(-sum));
  answer_.clear();
  for (const uint8_t v : f) b_.byte(v, now);
  if (answer_.size() < 8) return 0x80;
  if (more) more->assign(answer_.begin() + 7, answer_.end() - 1);
  return answer_[5];
}

void Pretend::machine2(uint64_t now) {
  Bytes more;
  if (step_ == 0) {
    ask(HELLO, {1, 1}, nullptr, now);
    ask(CLAIM, {0, 2}, nullptr, now);       // machine 2, so that the machine that asks takes 1
    step_ = 1;
  } else if (step_ == 1) {
    if (ask(RESULT, {0}, nullptr, now) == PENDING) return;
    ask(LINK, {1, 1, 0}, nullptr, now);     // a line to machine 1
    step_ = 2;
  } else if (step_ == 2) {
    const uint8_t status = ask(RECEIVE, {1, 128}, &more, now);
    if (status & 0x80) { ask(LINK, {1, 1, 0}, nullptr, now); line_.clear(); return; }
    if (status != 0) return;
    line_.insert(line_.end(), more.begin(), more.end());
    if (line_.empty() || line_.back() != 13) return;
    static const char HEAD[] = "2 got: ";
    line_.insert(line_.begin(), HEAD, HEAD + sizeof HEAD - 1);
    for (size_t at = 0; at < line_.size(); at += 128) {
      Bytes piece = {1};
      piece.insert(piece.end(), line_.begin() + at, line_.begin() + (at + 128 < line_.size() ? at + 128 : line_.size()));
      ask(PUSH, piece, nullptr, now);
    }
    line_.clear();
    ask(SEND, {1}, nullptr, now);
    step_ = 3;
  } else if (ask(SENT, {1}, nullptr, now) != PENDING) {
    step_ = 2;
  }
}

void Pretend::tick(uint64_t now) {
  a_.tick(now);
  b_.tick(now);
  machine2(now);
  // blocks are passed on after the call that sent them has returned
  for (int round = 0; round < 8 && (!to_far_.empty() || !to_near_.empty()); round++) {
    std::vector<Bytes> far, near;
    far.swap(to_far_);
    near.swap(to_near_);
    for (const Bytes &b : far) b_.packet(b, now);
    for (const Bytes &b : near) a_.packet(b, now);
  }
  for (const Fetch &f : fetches_) {
    const std::string page = "Pretend web page from the Pico.\nYou asked for " + f.url + "\n";
    a_.web_status(f.id, 200, now);
    a_.web_data(f.id, reinterpret_cast<const uint8_t *>(page.data()), page.size(), now);
    a_.web_done(f.id, now);
  }
  fetches_.clear();
}

}  // namespace nethelper
