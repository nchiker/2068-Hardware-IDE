// Ours (network E2), MIT. The web's address rules: app/web-host.js's webUrl, with the part of the browser's URL parser that it leans on. One difference: a name
// written as "xn--..." is passed on as written (the browser refuses a badly formed one; here it then does not resolve).
#include "net_helper.hpp"

namespace nethelper {

bool public_ipv4(uint32_t a) {
  static const struct { uint32_t first; int bits; } NOT_PUBLIC[] = {
      {0x00000000, 8}, {0x0A000000, 8}, {0x64400000, 10}, {0x7F000000, 8}, {0xA9FE0000, 16}, {0xAC100000, 12},
      {0xC0000000, 24}, {0xC0000200, 24}, {0xC0A80000, 16}, {0xC6120000, 15}, {0xC6336400, 24}, {0xCB007100, 24}, {0xE0000000, 3}};
  for (const auto &range : NOT_PUBLIC)
    if ((a >> (32 - range.bits)) == (range.first >> (32 - range.bits))) return false;
  return true;
}

namespace {

int digit(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  return 99;
}

// One part of a dotted address as the URL standard reads it: 0x hex, a leading 0 octal. Held at 2^32 (too big).
bool part_number(const std::string &s, uint64_t &n) {
  if (s.empty()) return false;
  size_t i = 0;
  int base = 10;
  if (s.size() >= 2 && s[0] == '0' && s[1] == 'x') { base = 16; i = 2; }
  else if (s.size() >= 2 && s[0] == '0') { base = 8; i = 1; }
  n = 0;
  for (; i < s.size(); i++) {
    const int d = digit(s[i]);
    if (d >= base) return false;
    n = n * base + d;
    if (n > 0x100000000ULL) n = 0x100000000ULL;
  }
  return true;
}

bool ends_in_number(const std::string &last) {
  if (last.empty()) return false;
  if (last.find_first_not_of("0123456789") == std::string::npos) return true;
  uint64_t n;
  return last.size() >= 2 && last[0] == '0' && last[1] == 'x' && part_number(last, n);
}

bool home_name(const std::string &host) {
  static const char *const NAMES[] = {"localhost", "local", "lan", "home.arpa", "localdomain", "internal", "home", "intranet", "corp", "private", "fritz.box"};
  for (const char *name : NAMES) {
    const std::string n = name;
    if (host == n) return true;
    if (host.size() > n.size() && host.compare(host.size() - n.size() - 1, std::string::npos, "." + n) == 0) return true;
  }
  return false;
}

std::string encoded(const std::string &s, const char *set) {
  static const char HEX[] = "0123456789ABCDEF";
  std::string out;
  for (const char c : s) {
    if (std::string(set).find(c) == std::string::npos) { out += c; continue; }
    out += '%';
    out += HEX[static_cast<uint8_t>(c) >> 4];
    out += HEX[c & 15];
  }
  return out;
}

// 1 for ".", 2 for "..", with "%2e" for either dot; 0 otherwise.
int dots(const std::string &s) {
  int n = 0;
  for (size_t i = 0; i < s.size(); n++) {
    if (s[i] == '.') i++;
    else if (s.size() - i >= 3 && s[i] == '%' && s[i + 1] == '2' && (s[i + 2] == 'e' || s[i + 2] == 'E')) i += 3;
    else return 0;
  }
  return n <= 2 ? n : 0;
}

std::string path_of(const std::string &path) {       // "" or "/..."
  std::vector<std::string> kept;
  size_t at = 1;
  if (path.empty()) return "/";
  for (;;) {
    const size_t slash = path.find('/', at);
    const bool last = slash == std::string::npos;
    const std::string segment = path.substr(at, last ? std::string::npos : slash - at);
    const int d = dots(segment);
    if (d == 2 && !kept.empty()) kept.pop_back();
    if (d && last) kept.push_back("");
    if (!d) kept.push_back(encoded(segment, "\"<>`{}^"));
    if (last) break;
    at = slash + 1;
  }
  std::string out;
  for (const std::string &s : kept) out += "/" + s;
  return out.empty() ? "/" : out;
}

}  // namespace

bool web_url(const std::string &address, std::string &url) {
  if (address.empty()) return false;
  for (const char c : address)
    if (c < '!' || c > '~' || c == 96 || c == '\\') return false;   // 96: the 2068's pound sign
  const size_t end = address.find_first_of("/?#");
  std::string host = address.substr(0, end);
  if (host.empty() || host.find_first_of("@:%[]") != std::string::npos || host.back() == '.') return false;
  for (char &c : host) {
    if (c == '<' || c == '>' || c == '^' || c == '|') return false;
    if (c >= 'A' && c <= 'Z') c += 32;
  }
  std::vector<std::string> parts;
  for (size_t at = 0;;) {
    const size_t dot = host.find('.', at);
    parts.push_back(host.substr(at, dot == std::string::npos ? std::string::npos : dot - at));
    if (dot == std::string::npos) break;
    at = dot + 1;
  }
  if (ends_in_number(parts.back())) {
    if (parts.size() > 4) return false;
    uint64_t value = 0;
    for (size_t i = 0; i < parts.size(); i++) {
      uint64_t n;
      if (!part_number(parts[i], n)) return false;
      if (i + 1 < parts.size()) {
        if (n > 255) return false;
        value |= n << (24 - 8 * i);
      } else {
        if (n >= (1ULL << (8 * (5 - parts.size())))) return false;
        value |= n;
      }
    }
    const uint32_t a = static_cast<uint32_t>(value);
    if (!public_ipv4(a)) return false;
    host = std::to_string(a >> 24) + "." + std::to_string(a >> 16 & 255) + "." + std::to_string(a >> 8 & 255) + "." + std::to_string(a & 255);
  }
  if (host.find('.') == std::string::npos || host.back() == '.' || home_name(host)) return false;

  std::string rest = end == std::string::npos ? "" : address.substr(end);
  std::string fragment, query;
  bool has_fragment = false, has_query = false;
  const size_t hash = rest.find('#');
  if (hash != std::string::npos) { has_fragment = true; fragment = rest.substr(hash + 1); rest.resize(hash); }
  const size_t mark = rest.find('?');
  if (mark != std::string::npos) { has_query = true; query = rest.substr(mark + 1); rest.resize(mark); }
  url = "https://" + host + path_of(rest);
  if (has_query) url += "?" + encoded(query, "\"<>'");
  if (has_fragment) url += "#" + encoded(fragment, "\"<>`");
  return true;
}

}  // namespace nethelper
