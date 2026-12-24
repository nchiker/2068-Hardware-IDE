// Ours (F7 part 1), MIT. A bit-level SD card in SPI mode, written from F7_BRIEF.md sections 3 and 4.1 (the SD Physical Layer Simplified Specification, SPI mode, as the designer knew it; marks D/C there).
// It shares nothing with the boot program, the JS boot bench or the RTL. Drive it with step(t, sck, mosi, cs_n) once a machine clock (t = machine clock count); it returns MISO.
// Behaviour: idle (not in SPI mode) until CMD0 arrives after >= 74 SCK edges with CS high; checks the CRC7 of CMD0 and CMD8 (wrong: R1 with bit 3, no state change); R1 after NCR bytes of $FF;
// CMD59 (CRC on: every command's CRC7 and every data block's CRC16 are checked, wrong data answers $0B); an unfinished write goes on over CS high;
// CMD8 (R7 for v2, illegal for v1); CMD55/ACMD41 (busy a settable number of times, or never ready); CMD58 (OCR, CCS by variant); CMD16; CMD17 and CMD18 (+CMD12) with a token delay, CRC16-CCITT after each block.
// Variants: nocard (MISO stays high), never_ready, error_sector (an error token $08 in place of $FE), v1 (SDSC: byte addresses, CMD8 illegal).
// It records the shortest SCK period (machine clocks) seen before initialisation ends (bad_slow: above 400 kHz at 28.224 MHz, period < 70.56 clocks) and every command.
#pragma once
#include <cstdint>
#include <vector>
#include <deque>
#include <map>
#include <string>
#include <cstdio>

struct SdCard {
  // configuration
  std::vector<uint8_t> image; bool nocard = false, never_ready = false, v1 = false; int ncr = 1, token_delay = 1, acmd41_busy = 3; long error_sector = -1;
  // state
  bool spi_mode = false, ready = false, acmd = false, stream = false, ccs = true, crc_on = false; long hi_clocks = 0; uint32_t stream_sector = 0; int busy_left = -1;
  int k = 0; uint8_t rxb = 0, ob = 0xFF; int miso = 1; int sck_p = 0, cs_p = 1; uint64_t last_rise = 0; bool have_rise = false;
  std::vector<uint8_t> cmd; std::deque<uint8_t> q;
  // writes (storage S1): kept in memory (written), never in a file. Busy is a number of bytes. write_resp: write number -> data response byte; torn_write: that write
  // stores only its second half; dead_after_write: the card answers nothing after it; refuse_cmd24: R1 for CMD24; status: the second byte of CMD13's R2.
  std::map<uint32_t, std::vector<uint8_t>> written; std::map<int, uint8_t> write_resp; long write_busy = 0; int torn_write = -1, dead_after_write = -1; uint8_t refuse_cmd24 = 0, status = 0;
  int writes = 0; long busy_bytes = 0; bool dead = false, out_was_q = false, ob_busy = false, rx_on = false, rx_data = false; uint32_t rx_sector = 0; std::vector<uint8_t> rx;
  uint8_t cid[16] = {0x03, 0x53, 0x44, 0x54, 0x45, 0x53, 0x54, 0x31, 0x80, 0x12, 0x34, 0x56, 0x78, 0x01, 0x6A, 0x01};
  uint8_t csd2[16] = {0x40, 0x0E, 0x00, 0x32, 0x5B, 0x59, 0x00, 0x00, 0x1D, 0xFF, 0x7F, 0x80, 0x0A, 0x40, 0x00, 0x01};
  uint8_t csd1[16] = {0x00, 0x26, 0x00, 0x32, 0x5F, 0x59, 0x83, 0xC8, 0x3F, 0xFF, 0x7F, 0x80, 0x0A, 0x40, 0x00, 0x01};
  void sector_bytes(uint32_t sector, uint8_t* buf) const { auto w = written.find(sector); if (w != written.end()) { for (int i = 0; i < 512; i++) buf[i] = w->second[i]; return; } for (int i = 0; i < 512; i++) { size_t o = (size_t)sector * 512 + i; buf[i] = o < image.size() ? image[o] : 0; } }
  void power_cycle() { spi_mode = false; ready = false; acmd = false; hi_clocks = 0; busy_left = -1; busy_bytes = 0; cmd.clear(); q.clear(); stream = false; rx_on = false; dead = false; crc_on = false; }
  void finish_write() {
    writes++; rx_on = false; std::vector<uint8_t> d(rx.begin(), rx.begin() + 512);
    if (crc_on && crc16(d.data(), 512) != ((rx[512] << 8) | rx[513])) { writes--; push(0xEB); return; }
    uint8_t resp = write_resp.count(writes) ? write_resp[writes] : 0xE5; push(resp);
    if ((resp & 0x1F) != 0x05) return;
    if (writes == torn_write) { uint8_t old[512]; sector_bytes(rx_sector, old); for (int i = 256; i < 512; i++) d[i] = old[i]; }
    written[rx_sector] = d; busy_bytes = write_busy; if (writes == dead_after_write) dead = true;
  }
  void push_reg(const uint8_t* r) { uint16_t c = crc16(r, 16); push(0xFF); push(0xFE); for (int i = 0; i < 16; i++) push(r[i]); push(c >> 8); push(c & 0xFF); }
  // records
  uint64_t min_period_pre_ready = ~0ull; bool bad_slow = false; struct Rec { int idx; uint32_t arg; bool crc_ok; }; std::vector<Rec> log;
  int block_reads = 0;

  static uint8_t crc7(const uint8_t* p, int n) { uint8_t c = 0; for (int i = 0; i < n; i++) for (int b = 7; b >= 0; b--) { int in = (p[i] >> b) & 1, top = (c >> 6) & 1; c = (c << 1) & 0x7F; if (in ^ top) c ^= 0x09; } return c; }
  static uint16_t crc16(const uint8_t* p, int n) { uint16_t c = 0; for (int i = 0; i < n; i++) { c ^= (uint16_t)p[i] << 8; for (int b = 0; b < 8; b++) c = (c & 0x8000) ? (c << 1) ^ 0x1021 : (c << 1); } return c; }
  uint8_t idle_bit() const { return ready ? 0x00 : 0x01; }
  void push(uint8_t b) { q.push_back(b); }
  void respond(uint8_t r1) { for (int i = 0; i < ncr; i++) push(0xFF); push(r1); }
  void push_block(uint32_t sector) {
    for (int i = 0; i < token_delay; i++) push(0xFF);
    if ((long)sector == error_sector) { push(0x08); stream = false; return; }
    uint8_t buf[512]; sector_bytes(sector, buf);
    push(0xFE); for (int i = 0; i < 512; i++) push(buf[i]); uint16_t c = crc16(buf, 512); push(c >> 8); push(c & 0xFF); block_reads++;
  }
  void command(const uint8_t* c) {
    int idx = c[0] & 0x3F; uint32_t arg = ((uint32_t)c[1] << 24) | (c[2] << 16) | (c[3] << 8) | c[4];
    bool crc_ok = (c[5] == (uint8_t)((crc7(c, 5) << 1) | 1));
    log.push_back({acmd ? 100 + idx : idx, arg, crc_ok});
    bool was_acmd = acmd; acmd = false;
    if (!spi_mode) { if (idx == 0 && hi_clocks >= 74 && crc_ok) { spi_mode = true; ready = false; respond(0x01); } else if (idx == 0 && hi_clocks >= 74) { respond(0x09); } return; }
    if ((idx == 0 || idx == 8 || crc_on) && !crc_ok) { respond(0x08 | idle_bit()); return; }
    if (was_acmd && idx == 41) {
      if (never_ready) { respond(0x01); return; }
      if (busy_left < 0) busy_left = acmd41_busy;
      if (busy_left > 0) { busy_left--; respond(0x01); } else { ready = true; respond(0x00); }
      return;
    }
    switch (idx) {
      case 0: ready = false; busy_left = -1; stream = false; respond(0x01); break;
      case 8: if (v1) respond(0x05); else { respond(0x01); push(0x00); push(0x00); push((arg >> 8) & 0x0F); push(arg & 0xFF); } break;
      case 55: acmd = true; respond(idle_bit()); break;
      case 58: respond(idle_bit()); push(ready ? (0x80 | (v1 ? 0 : 0x40)) : 0x00); push(0xFF); push(0x80); push(0x00); break;
      case 16: respond(idle_bit()); break;
      case 9: case 10: if (!ready) { respond(0x04 | idle_bit()); break; } respond(0x00); push_reg(idx == 10 ? cid : (v1 ? csd1 : csd2)); break;
      case 13: respond(idle_bit()); push(status); break;
      case 59: crc_on = arg & 1; respond(idle_bit()); break;
      case 24: if (!ready) { respond(0x04 | idle_bit()); break; } if (refuse_cmd24) { respond(refuse_cmd24); break; } respond(0x00); rx_on = true; rx_data = false; rx.clear(); rx_sector = v1 ? arg / 512 : arg; break;
      case 17: case 18: {
        if (!ready) { respond(0x04 | idle_bit()); break; }
        uint32_t s = v1 ? arg / 512 : arg; respond(0x00); push_block(s); stream = (idx == 18) && (long)s != error_sector; stream_sector = s + 1; break; }
      case 12: q.clear(); stream = false; push(0xFF); push(0x00); break;
      default: respond(0x04 | idle_bit()); break;
    }
  }
  // one machine clock
  int step(uint64_t t, int sck, int mosi, int cs_n) {
    if (nocard || dead) return 1;
    if (cs_n) {
      if (sck && !sck_p) hi_clocks++;
      k = 0; cmd.clear(); while (!q.empty()) q.pop_front(); stream = false; ob = 0xFF; miso = 1; cs_p = 1; sck_p = sck; have_rise = false; return 1;
    }
    if (cs_p) { k = 0; ob_busy = busy_bytes > 0; ob = ob_busy ? 0x00 : 0xFF; miso = ob >> 7; out_was_q = false; }      // a busy card holds its line low as soon as it is selected      // CS has just gone low
    cs_p = 0;
    if (sck && !sck_p) {                             // rising edge: take MOSI
      if (have_rise && !ready && !bad_slow) { uint64_t p = t - last_rise; if (p < min_period_pre_ready) min_period_pre_ready = p; if (p * 400000ull < 28224000ull) bad_slow = true; }
      last_rise = t; have_rise = true;
      rxb = (rxb << 1) | (mosi & 1); k++;
      if (k == 8) {
        if (ob_busy) { busy_bytes--; ob_busy = false; }      // a busy byte counts when it has been clocked out, not when it is loaded
        if (rx_on && q.empty() && !out_was_q) {      // CMD24: the token, 512 bytes, 2 of CRC
          if (rx_data) { rx.push_back(rxb); if (rx.size() == 514) finish_write(); } else if (rxb == 0xFE) rx_data = true;
        } else {
          if (cmd.empty()) { if ((rxb & 0xC0) == 0x40) cmd.push_back(rxb); } else cmd.push_back(rxb);
          if (cmd.size() == 6) { uint8_t c[6]; for (int i = 0; i < 6; i++) c[i] = cmd[i]; cmd.clear(); command(c); }
        }
      }
    }
    if (!sck && sck_p) {                             // falling edge: the card changes MISO
      if (k == 8) { k = 0; out_was_q = !q.empty(); if (!q.empty()) { ob = q.front(); q.pop_front(); } else if (busy_bytes > 0) { ob = 0x00; ob_busy = true; } else if (stream) { push_block(stream_sector++); ob = q.front(); q.pop_front(); } else ob = 0xFF; }
      miso = (ob >> (7 - k)) & 1;
    }
    sck_p = sck; return miso;
  }
};
