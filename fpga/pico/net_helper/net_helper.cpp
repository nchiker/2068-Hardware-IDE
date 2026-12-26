// Ours (network E2), MIT. See net_helper.hpp. The link is app/link-host.js in C++, its promises written out: what waits for "who is there" is a list of Then on
// the Listen that asked. tests/fpga-net-helper.mjs runs both on the same questions, blocks and clock and compares everything they send.
#include "net_helper.hpp"

#include <algorithm>

namespace nethelper {

namespace {

constexpr uint8_t QSYNC = 0x5A, ASYNC = 0xA5, WIRE_VERSION = 1, HELLO_RESET = 2;
constexpr size_t QUESTION_MOST = 260;
constexpr uint64_t GAP_MS = 100;
enum Op : uint8_t { HELLO = 1, WEB, OPENED, READ, CLOSE, LINK, PUSH, SEND, FINISH, SENT, RECEIVE, DROP, LIST, CLAIM, RESULT, NUMBER };
constexpr uint8_t OK = 0, PENDING = 1, END = 2, ERROR = 0x80;

constexpr size_t HEADER = 22, BLOCK_BYTES = 1024, SENDERS = 4, TEXT_ROOM = 4096, PROGRAM_MOST = 65536, UNREAD_MOST = 512, SHOUT_ROOM = 1024,
                 SHOUT_MOST = 32;
enum Type : uint8_t { T_TEXT = 1, T_PROGRAM, T_END, T_DROP, T_WHO, T_HERE, T_TAKEN, T_FULL, T_NO };
constexpr uint8_t LAST = 1, SETTLED = 2, HIGHEST = 64;
constexpr uint16_t LATE = 1024;
constexpr uint64_t WANTED_MS = 1000;

constexpr size_t WEB_BUFFER = 4096, WEB_MOST = 1 << 20;
constexpr uint64_t SILENCE_MS = 15000, TOTAL_MS = 60000;

enum { THEN_JOB, THEN_LIST, THEN_CLAIM, THEN_CLAIMED, THEN_NONE };

uint32_t le(const Bytes &p, size_t at, int n) {
  uint32_t v = 0;
  for (int i = n - 1; i >= 0; i--) v = v << 8 | p[at + i];
  return v;
}

}  // namespace

Helper::Helper(Platform &platform, const Options &options) : out_(platform), opt_(options) {}

// ---- the wire --------------------------------------------------------------------------------------------------------
void Helper::byte(uint8_t value, uint64_t now) {
  tick(now);
  if (!got_.empty() && now - got_at_ > GAP_MS) got_.clear();
  got_at_ = now;
  if (got_.empty() && value != QSYNC) return;
  got_.push_back(value);
  if (got_.size() < 5) return;
  const size_t n = got_[3] | got_[4] << 8;
  if (n > QUESTION_MOST) { got_.clear(); return; }
  if (got_.size() < 6 + n) return;
  uint8_t sum = 0;
  for (size_t i = 1; i < got_.size(); i++) sum += got_[i];
  if (sum == 0) question(got_[1], got_[2], Bytes(got_.begin() + 5, got_.begin() + 5 + n));
  got_.clear();
}

void Helper::question(uint8_t seq, uint8_t op, const Bytes &data) {
  Bytes key = {seq, op};
  key.insert(key.end(), data.begin(), data.end());
  if (key != last_key_ || op == HELLO) {              // a question repeated is answered again, not done again
    const Result r = perform(op, data);
    const size_t n = 2 + r.data.size();
    Bytes f = {ASYNC, seq, op, static_cast<uint8_t>(n & 255), static_cast<uint8_t>(n >> 8), r.status, on_ ? number_ : uint8_t(0)};
    f.insert(f.end(), r.data.begin(), r.data.end());
    uint8_t sum = 0;
    for (size_t i = 1; i < f.size(); i++) sum += f[i];
    f.push_back(static_cast<uint8_t>(-sum));
    last_key_ = key;
    last_reply_ = f;
  }
  out_.reply(last_reply_);
}

void Helper::release(int h) {
  Handle &at = handles_[h];
  if (at.kind == Kind::web && at.web.id) out_.stop(at.web.id);
  if (at.kind == Kind::link) drop_link(h);
  at = Handle();
}

Helper::Result Helper::perform(uint8_t op, const Bytes &d) {
  const Result fine{OK, {}}, not_here{ERROR | E_FAILED, {}};
  if (op == HELLO) {
    for (int h = 0; h < HANDLES; h++) release(h);
    if (d.size() > 1 && d[1] == HELLO_RESET && on_) {  // the mailbox is emptied and a chosen number forgotten
      if (chosen_ || !number_) leave();
      else empty();
      ensure_number({THEN_NONE, 0, 0, 0, 0});
    }
    return {OK, {WIRE_VERSION, on_ ? uint8_t(1) : uint8_t(0), 1}};
  }
  if (op == NUMBER) return fine;
  if (d.empty() || d[0] >= HANDLES) return not_here;
  const int h = d[0];
  const uint8_t second = d.size() > 1 ? d[1] : 0;
  Handle &at = handles_[h];
  switch (op) {
    case WEB: {
      release(h);
      at.kind = Kind::web;
      std::string url;
      if (!on_) at.web.error = E_OFF;
      else if (!web_url(std::string(d.begin() + 1, d.end()), url)) at.web.error = E_REFUSED;
      else {
        at.web.id = ++serials_;
        at.web.heard = at.web.looked = now_;
        out_.fetch(at.web.id, url);
      }
      return fine;
    }
    case OPENED:
      if (at.kind != Kind::web) return not_here;
      if (at.web.error && (!at.web.answered || at.web.buffer.empty())) return {uint8_t(ERROR | at.web.error), {}};
      return {at.web.answered ? OK : PENDING, {}};
    case READ: return at.kind == Kind::web ? web_read(at.web, second) : not_here;
    case CLOSE: release(h); return fine;
    case LINK:
      release(h);
      at.kind = Kind::link;
      at.serial = ++serials_;
      at.offs = offs_;
      at.link.number = second;
      at.link.file = d.size() > 2 && d[2] != 0;
      return fine;
    case PUSH:
      if (at.kind != Kind::link) return not_here;
      for (size_t i = 1; i < d.size(); i++)
        if (!push(at.link, d[i])) return {ERROR | E_TOOBIG, {}};
      return fine;
    case SEND:
    case FINISH: {
      if (at.kind != Kind::link) return not_here;
      Link &link = at.link;
      if (link.result == PENDING) return {ERROR | E_STATE, {}};  // one message at a time (the machine drops first)
      if (op == FINISH && !link.file && !link.out.empty() && link.out.back() != 13) push(link, 13);
      link.task = ++serials_;
      link.result = PENDING;
      send_out(h, op == FINISH);
      return fine;
    }
    case SENT: {
      if (at.kind != Kind::link) return not_here;
      if (stale(at)) return {ERROR | E_OFF, {}};
      if (at.link.result != PENDING) return {at.link.result, {}};
      const auto job = jobs_.find(at.link.job);
      return {PENDING, {job != jobs_.end() && job->second.full ? uint8_t(1) : uint8_t(0)}};
    }
    case RECEIVE:
      if (at.kind != Kind::link) return not_here;
      if (stale(at)) return {ERROR | E_OFF, {}};
      return receive(at.link, second);
    case DROP:
      if (at.kind == Kind::link) drop_link(h);
      return fine;
    case LIST:
    case CLAIM:
      release(h);
      at.kind = Kind::ask;
      at.serial = ++serials_;
      at.offs = offs_;
      ensure_number({op == LIST ? THEN_LIST : THEN_CLAIM, h, at.serial, 0, second});
      return fine;
    case RESULT:
      if (at.kind != Kind::ask) return not_here;
      if (stale(at)) return {ERROR | E_OFF, {}};
      return {at.ask.result, at.ask.data};
    default: return not_here;
  }
}

// ---- the web ---------------------------------------------------------------------------------------------------------
const Helper::Web *Helper::web_of(unsigned id) const {
  for (const Handle &h : handles_)
    if (h.kind == Kind::web && h.web.id == id && id) return &h.web;
  return nullptr;
}
Helper::Web *Helper::web_of(unsigned id) { return const_cast<Web *>(static_cast<const Helper *>(this)->web_of(id)); }

void Helper::web_end(Web &web, uint8_t error) {
  if (web.done || web.error) return;
  web.error = error;
  out_.stop(web.id);
}

void Helper::web_status(unsigned id, int status, uint64_t now) {
  Web *web = web_of(id);
  if (!web || web->error || web->done) return;
  web->heard = now;
  if (status == 200) web->answered = true;
  else web_end(*web, status == 404 || status == 410 ? E_NOTFOUND : E_FAILED);
}

size_t Helper::web_room(unsigned id) const {
  const Web *web = web_of(id);
  return web && !web->error && !web->done ? WEB_BUFFER - web->buffer.size() : 0;
}

size_t Helper::web_data(unsigned id, const uint8_t *data, size_t n, uint64_t now) {
  Web *web = web_of(id);
  if (!web || !web->answered || web->error || web->done) return 0;
  web->heard = now;
  const size_t take = std::min(n, WEB_BUFFER - web->buffer.size());
  if (web->total + take > WEB_MOST) { web_end(*web, E_TOOBIG); return 0; }
  web->buffer.insert(web->buffer.end(), data, data + take);
  web->total += take;
  return take;
}

void Helper::web_done(unsigned id, uint64_t now) {
  Web *web = web_of(id);
  if (!web || web->error) return;
  web->heard = now;
  if (web->answered) web->done = true;
  else web_end(*web, E_FAILED);
}

void Helper::web_fail(unsigned id, uint64_t now) {
  Web *web = web_of(id);
  if (!web) return;
  web->heard = now;
  web_end(*web, E_FAILED);
}

Helper::Result Helper::web_read(Web &web, size_t n) {
  if (!web.buffer.empty()) {
    const size_t take = std::min(n, web.buffer.size());
    Result r{OK, Bytes(web.buffer.begin(), web.buffer.begin() + take)};
    web.buffer.erase(web.buffer.begin(), web.buffer.begin() + take);
    return r;
  }
  if (web.error) return {uint8_t(ERROR | web.error), {}};
  return {web.done ? END : PENDING, {}};
}

// ---- numbers ---------------------------------------------------------------------------------------------------------
void Helper::post(uint8_t type, uint8_t flags, uint8_t to, uint32_t target, uint16_t message, uint16_t block, const uint8_t *data, size_t n) {
  Bytes p = {'T', 'N', 1, type, flags, to, number_, 0};
  const uint32_t words[2] = {opt_.id, target};
  for (const uint32_t w : words)
    for (int i = 0; i < 4; i++) p.push_back(w >> (8 * i) & 255);
  const uint16_t shorts[3] = {message, block, static_cast<uint16_t>(n)};
  for (const uint16_t s : shorts) { p.push_back(s & 255); p.push_back(s >> 8); }
  if (n) p.insert(p.end(), data, data + n);
  out_.send(p);
}

void Helper::here(uint8_t to, uint32_t target) { post(T_HERE, LAST | (settled() ? SETTLED : 0), to, target, 0, 0, nullptr, 0); }

void Helper::hold(uint8_t number) {
  number_ = number;
  held_ = now_;
  if (number) here(0, 0);
}

void Helper::listen(uint32_t ms, bool list, uint8_t want, std::vector<Then> then) {
  listens_.push_back({now_ + ms, ++order_, {}, list, epoch_, want, std::move(then)});
  post(T_WHO, LAST, 0, 0, 0, 0, nullptr, 0);
}

void Helper::ensure_number(Then then) {
  if (!on_) { run(then, false); return; }
  if (number_) { run(then, true); return; }
  if (claiming_) {
    for (Listen &l : listens_)
      if (!l.list && l.want == 0) { l.then.push_back(then); return; }
  }
  claiming_ = true;
  listen(opt_.claim_ms, false, 0, {then});
}

void Helper::run(const Then &then, bool fine) {
  if (then.what == THEN_NONE) return;
  if (then.what == THEN_JOB) {
    const auto found = jobs_.find(then.job);
    if (found == jobs_.end()) return;                  // dropped meanwhile
    Job &job = found->second;
    if (!fine) { settle_job(then.job, ERROR | E_OFF); return; }
    if (handles_[job.handle].link.number == 0) {       // to all: sent once, nothing waits
      for (;;) {
        transmit(job);
        if (size_t(job.block + 1) * BLOCK_BYTES >= job.data.size()) break;
        job.block++;
      }
      settle_job(then.job, OK);
      return;
    }
    job.sending = true;
    transmit(job);
    arm(job, opt_.retry_ms);
    return;
  }
  Handle &at = handles_[then.handle];
  const bool still = at.kind == Kind::ask && at.serial == then.serial;
  if (then.what == THEN_LIST) {
    if (!fine) { if (still) at.ask.result = ERROR | E_FAILED; return; }
    listen(opt_.list_ms, true, 0, {then});
    return;
  }
  // THEN_CLAIM: whatever the first answer, take the number asked for
  listen(opt_.claim_ms, false, then.number, {{THEN_CLAIMED, then.handle, then.serial, 0, then.number}});
}

void Helper::fire(size_t index) {
  Listen l = std::move(listens_[index]);
  listens_.erase(listens_.begin() + index);
  if (l.list) {
    Handle &at = handles_[l.then[0].handle];
    if (at.kind != Kind::ask || at.serial != l.then[0].serial) return;
    at.ask.data = {number_};
    for (const auto &entry : l.found)
      if (entry.first != number_) at.ask.data.push_back(entry.first);
    at.ask.result = OK;
    return;
  }
  bool fine = false;
  if (l.epoch == epoch_) {
    const int first = l.want ? l.want : 1, last = l.want ? l.want : HIGHEST;
    for (int c = first; c <= last && !fine; c++) {
      if (l.found.count(c)) continue;
      if (c != number_) hold(c);
      fine = true;
    }
  }
  if (l.want == 0 && !l.then.empty() && l.then[0].what != THEN_CLAIMED) claiming_ = false;
  for (const Then &then : l.then) {
    if (then.what != THEN_CLAIMED) { run(then, fine); continue; }
    chosen_ = chosen_ || fine;
    Handle &at = handles_[then.handle];
    if (at.kind == Kind::ask && at.serial == then.serial) at.ask.result = fine ? OK : ERROR | E_TAKEN;
  }
}

void Helper::empty() {
  boxes_.clear();
  wanted_.clear();
  std::vector<unsigned> sending;
  for (const auto &job : jobs_)
    if (job.second.sending) sending.push_back(job.first);
  for (const unsigned id : sending) settle_job(id, ERROR | E_OFF);
}

// The number is given up and whatever waits is forgotten.
void Helper::leave() {
  epoch_++;
  claiming_ = false;
  chosen_ = false;
  empty();
  jobs_.clear();
  listens_.clear();
  hold(0);
}

void Helper::set_on(bool on, uint64_t now) {
  now_ = std::max(now_, now);
  if (on == on_) return;
  on_ = on;
  if (!on_) {
    offs_++;
    leave();
    for (Handle &h : handles_) {                       // what was fetched is dropped too, as in the lab
      if (h.kind != Kind::web) continue;
      if (!h.web.done && !h.web.error) out_.stop(h.web.id);
      h.web.error = E_OFF;
      h.web.buffer.clear();
    }
    return;
  }
  ensure_number({THEN_NONE, 0, 0, 0, 0});
}

// ---- time ------------------------------------------------------------------------------------------------------------
bool Helper::next_timer(uint64_t &at) const {
  bool any = false;
  for (const auto &job : jobs_)
    if (job.second.sending && (!any || job.second.due < at)) { at = job.second.due; any = true; }
  for (const Listen &l : listens_)
    if (!any || l.due < at) { at = l.due; any = true; }
  return any;
}

void Helper::tick(uint64_t now) {
  const uint64_t step = now > now_ ? now - now_ : 0;
  for (;;) {                                           // the link's timers, each at its own time, the earliest first
    unsigned job = 0;
    size_t listen = 0;
    int kind = 0;
    uint64_t due = 0, order = 0;
    for (const auto &j : jobs_)
      if (j.second.sending && (!kind || j.second.due < due || (j.second.due == due && j.second.order < order)))
        kind = 1, job = j.first, due = j.second.due, order = j.second.order;
    for (size_t i = 0; i < listens_.size(); i++)
      if (!kind || listens_[i].due < due || (listens_[i].due == due && listens_[i].order < order))
        kind = 2, listen = i, due = listens_[i].due, order = listens_[i].order;
    if (!kind || due > now) break;
    now_ = std::max(now_, due);
    if (kind == 2) { fire(listen); continue; }
    Job &j = jobs_[job];
    if (++j.tried >= opt_.tries) { settle_job(job, ERROR | E_NOBODY); continue; }
    transmit(j);
    arm(j, opt_.retry_ms);
  }
  now_ = std::max(now_, now);
  // The web's limits. Only time in which the network could have sent counts: a program that reads slowly is not a fault.
  for (Handle &h : handles_) {
    if (h.kind != Kind::web || h.web.error || h.web.done) continue;
    if (h.web.buffer.size() >= WEB_BUFFER) { h.web.heard = now_; continue; }
    h.web.waited += step;
    if (now_ - h.web.heard >= SILENCE_MS || h.web.waited >= TOTAL_MS) web_end(h.web, E_FAILED);
  }
}

// ---- sending ---------------------------------------------------------------------------------------------------------
void Helper::transmit(const Job &job) {
  const Link &link = handles_[job.handle].link;
  const size_t from = std::min(job.data.size(), size_t(job.block) * BLOCK_BYTES), to = std::min(job.data.size(), from + BLOCK_BYTES);
  const bool last = size_t(job.block + 1) * BLOCK_BYTES >= job.data.size();
  post(job.type, last ? LAST : 0, link.number, link.target, job.message, job.block, job.data.data() + from, to - from);
}

void Helper::arm(Job &job, uint32_t ms) {
  job.due = now_ + ms;
  job.order = ++order_;
}

// A link's send or close is over.
void Helper::finished(int h, unsigned serial, unsigned task, uint8_t status) {
  Handle &at = handles_[h];
  if (at.kind == Kind::link && at.serial == serial && at.link.task == task) at.link.result = status;
}

void Helper::transfer(int h, uint8_t type, Bytes data, unsigned task, bool closing) {
  const unsigned id = ++serials_;
  Job &job = jobs_[id];
  job.handle = h;
  job.serial = handles_[h].serial;
  job.type = type;
  job.data = std::move(data);
  job.message = ++messages_;
  job.task = task;
  job.closing = closing;
  handles_[h].link.job = id;
  ensure_number({THEN_JOB, h, job.serial, id, 0});
}

void Helper::end_mark(int h, unsigned task) {
  Link &link = handles_[h].link;
  if (!link.sent || link.number == 0) { finished(h, handles_[h].serial, task, OK); return; }
  transfer(h, T_END, {}, task, false);
}

void Helper::send_out(int h, bool closing) {
  Link &link = handles_[h].link;
  if (link.out.empty()) {
    if (closing) end_mark(h, link.task);
    else link.result = OK;
    return;
  }
  Bytes data;
  data.swap(link.out);
  transfer(h, link.file ? T_PROGRAM : T_TEXT, std::move(data), link.task, closing);
}

void Helper::settle_job(unsigned id, uint8_t status) {
  const auto found = jobs_.find(id);
  if (found == jobs_.end()) return;
  const Job job = std::move(found->second);
  jobs_.erase(found);
  Handle &at = handles_[job.handle];
  const bool still = at.kind == Kind::link && at.serial == job.serial;
  if (status == OK && job.type != T_END && still) at.link.sent = true;
  if (status == OK && job.closing && still && at.link.task == job.task) { end_mark(job.handle, job.task); return; }
  finished(job.handle, job.serial, job.task, status);
}

void Helper::answered(unsigned id, uint8_t type, uint32_t sender, uint8_t from, uint16_t message, uint16_t block) {
  const auto found = jobs_.find(id);
  if (found == jobs_.end()) return;
  Job &job = found->second;
  Link &link = handles_[job.handle].link;
  if (message != job.message || block != job.block || (link.target ? sender != link.target : from != link.number)) return;
  link.target = sender;                                // from now on this machine, whatever its number becomes
  if (type == T_NO) { settle_job(id, ERROR | E_FAILED); return; }
  job.tried = 0;
  job.full = type == T_FULL;
  if (job.full) { arm(job, opt_.full_ms); return; }
  if (size_t(job.block + 1) * BLOCK_BYTES >= job.data.size()) { settle_job(id, OK); return; }
  job.block++;
  transmit(job);
  arm(job, opt_.retry_ms);
}

bool Helper::push(Link &link, uint8_t byte) {
  if (link.out.size() >= (link.file ? PROGRAM_MOST : TEXT_ROOM)) return false;
  link.out.push_back(byte);
  return true;
}

// The unfinished message goes, at both ends.
void Helper::drop_link(int h) {
  Link &link = handles_[h].link;
  const unsigned id = link.job;
  link.job = 0;
  link.task = 0;
  link.result = OK;
  link.out.clear();
  const auto found = jobs_.find(id);
  if (found == jobs_.end()) return;
  const bool sending = found->second.sending;
  const uint16_t message = found->second.message;
  jobs_.erase(found);
  if (sending && on_) post(T_DROP, LAST, link.number, link.target, message, 0, nullptr, 0);
}

// ---- the mailbox -----------------------------------------------------------------------------------------------------
bool Helper::waited_for(uint8_t from) const {
  const auto found = wanted_.find(from);
  return found != wanted_.end() && now_ - found->second < WANTED_MS;
}

Helper::Box *Helper::box_of(uint32_t sender, uint8_t from, uint8_t to) {
  Box *box = nullptr;
  for (Box &b : boxes_)
    if (b.id == sender) box = &b;
  if (!box) {
    const auto mail = [](const Box &b) { return !b.unread.empty() || b.has_program || b.partial.used; };
    if (boxes_.size() >= SENDERS) {
      int old = -1;
      for (size_t i = 0; i < boxes_.size(); i++) {
        const Box &b = boxes_[i];
        if (waited_for(b.from) || (to == 0 && mail(b))) continue;
        if (old < 0 || mail(b) < mail(boxes_[old]) || (mail(b) == mail(boxes_[old]) && b.heard < boxes_[old].heard)) old = i;
      }
      if (old < 0) return nullptr;
      boxes_.erase(boxes_.begin() + old);
    }
    boxes_.push_back(Box());
    box = &boxes_.back();
    box->id = sender;
  }
  box->from = from;
  box->heard = ++arrival_;
  return box;
}

void Helper::store_shout(uint32_t sender, uint8_t from, uint8_t type, uint8_t flags, uint16_t message, uint16_t block, const Bytes &data) {
  Box *box = box_of(sender, from, 0);
  if (!box || type != T_TEXT) return;
  Part &part = box->shout;
  if (block == 0) { part = Part(); part.used = true; part.message = message; }
  if (!part.used || part.message != message || part.next != block || part.bytes.size() + data.size() > TEXT_ROOM) return;
  part.bytes.insert(part.bytes.end(), data.begin(), data.end());
  part.next++;
  if (!(flags & LAST)) return;
  box->shouts.push_back({++arrival_, false, std::move(part.bytes), 0});
  part = Part();
  const auto size = [box]() {
    size_t n = 0;
    for (const Item &i : box->shouts) n += i.bytes.size() - i.read;
    return n;
  };
  while (box->shouts.size() > 1 && (box->shouts.size() > SHOUT_MOST || size() > SHOUT_ROOM)) box->shouts.pop_front();
}

uint8_t Helper::store(uint32_t sender, uint8_t from, uint8_t to, uint8_t type, uint8_t flags, uint16_t message, uint16_t block, const Bytes &data) {
  Box *box = box_of(sender, from, to);
  if (!box) return T_FULL;
  if (box->has_last && box->last_message == message && box->last_type == type && block <= box->last_block) return T_TAKEN;  // a repeat
  if (box->has_done && static_cast<uint16_t>(box->done - message) < LATE) return T_TAKEN;  // a late copy of an earlier one
  if (type == T_END) {
    if (box->unread.size() >= UNREAD_MOST) return T_FULL;
    box->unread.push_back({++arrival_, true, {}, 0});
    box->has_done = true;
    box->done = message;
  } else {
    Part &part = box->partial;
    if (block == 0) { part = Part(); part.used = true; part.message = message; part.type = type; }
    if (!part.used || part.message != message || part.type != type || part.next != block) return T_NO;
    const size_t size = part.bytes.size() + data.size();
    if (type == T_TEXT) {
      if (size > TEXT_ROOM) { part = Part(); return T_NO; }
      if (box->bytes + size > TEXT_ROOM || box->unread.size() >= UNREAD_MOST) return T_FULL;
    } else if (size > PROGRAM_MOST) { part = Part(); return T_NO; }
    part.bytes.insert(part.bytes.end(), data.begin(), data.end());
    part.next++;
    if (flags & LAST) {
      if (type == T_PROGRAM) { box->program = std::move(part.bytes); box->has_program = true; }  // the unread one is replaced
      else {
        box->bytes += part.bytes.size();
        box->unread.push_back({++arrival_, false, std::move(part.bytes), 0});
      }
      part = Part();
      box->has_done = true;
      box->done = message;
    }
  }
  box->has_last = true;
  box->last_message = message;
  box->last_type = type;
  box->last_block = block;
  return T_TAKEN;
}

void Helper::packet(const Bytes &p, uint64_t now) {
  tick(now);
  if (!on_) return;
  if (p.size() < HEADER || p[0] != 'T' || p[1] != 'N' || p[2] != 1) return;
  const uint8_t type = p[3], flags = p[4], to = p[5], from = p[6];
  const uint32_t sender = le(p, 8, 4), target = le(p, 12, 4);
  const uint16_t message = le(p, 16, 2), block = le(p, 18, 2);
  const Bytes data(p.begin() + HEADER, p.end());
  if (le(p, 20, 2) != data.size() || data.size() > BLOCK_BYTES || to > HIGHEST || from > HIGHEST || type < T_TEXT || type > T_NO || !sender) return;
  if (sender == opt_.id) return;
  if (type == T_WHO) { if (number_) here(from, sender); return; }
  if (type == T_HERE) {
    if (target && target != opt_.id) return;
    if (from)
      for (Listen &l : listens_) l.found[from] = sender;
    if (!from || from != number_) return;
    // Two machines with one number: the one that has held it longer keeps it, else the lower id.
    const bool theirs = (flags & SETTLED) != 0, mine = settled();
    if (theirs == mine ? sender < opt_.id : theirs) { hold(0); ensure_number({THEN_NONE, 0, 0, 0, 0}); }
    else if (!target) here(from, sender);
    return;
  }
  if (!(target ? target == opt_.id : to == 0 || (number_ != 0 && to == number_))) return;
  if (type == T_TAKEN || type == T_FULL || type == T_NO) {
    std::vector<unsigned> sending;
    for (const auto &job : jobs_)
      if (job.second.sending) sending.push_back(job.first);
    for (const unsigned id : sending) answered(id, type, sender, from, message, block);
    return;
  }
  if (type == T_DROP) {
    for (Box &b : boxes_)
      if (b.id == sender && b.partial.used && b.partial.message == message) b.partial = Part();
    return;
  }
  if (to == 0) store_shout(sender, from, type, flags, message, block, data);
  else post(store(sender, from, to, type, flags, message, block, data), LAST, from, sender, message, block, nullptr, 0);
}

// ---- reading ---------------------------------------------------------------------------------------------------------
Helper::Result Helper::receive(Link &link, size_t n) {
  wanted_[link.number] = now_;
  if (link.file) {
    if (!link.has_program) {
      Box *newest = nullptr;
      for (Box &b : boxes_)
        if (b.from == link.number && b.has_program && (!newest || b.heard > newest->heard)) newest = &b;
      if (!newest) return {PENDING, {}};
      link.program = std::move(newest->program);
      newest->has_program = false;
      newest->program.clear();
      link.has_program = true;
      link.at = 0;
    }
    const size_t take = std::min(n, link.program.size() - link.at);
    Bytes bytes(link.program.begin() + link.at, link.program.begin() + link.at + take);
    link.at += take;
    return {bytes.empty() ? END : OK, bytes};
  }
  Box *box = nullptr;
  std::deque<Item> *list = nullptr;
  for (Box &b : boxes_) {
    if (link.number && b.from != link.number) continue;
    std::deque<Item> &items = link.number ? b.unread : b.shouts;  // n:0 reads only what was sent to all
    if (!items.empty() && (!list || items.front().at < list->front().at)) box = &b, list = &items;
  }
  if (!list) return {PENDING, {}};
  Item &item = list->front();
  if (item.end) { list->pop_front(); return {END, {}}; }
  const size_t take = std::min(n, item.bytes.size() - item.read);
  Bytes bytes(item.bytes.begin() + item.read, item.bytes.begin() + item.read + take);
  item.read += take;
  if (list == &box->unread) box->bytes -= take;
  if (item.read >= item.bytes.size()) list->pop_front();
  return {bytes.empty() ? END : OK, bytes};
}

}  // namespace nethelper
