// TS2068 Hardware Lab, MIT license (the repo's). What the bridge works out, with no Arduino or USB calls, so that a unit
// compiles it on the PC (tests/pico-logic.cpp): the keyboards merged into one report, and the mice turned into the three
// bytes the machine's ports give (fpga/PICO_BRIDGE.md, docs/MOUSE_BORDER_SPRITES_PLAN.md 2).
#ifndef TS_BRIDGE_LOGIC_H
#define TS_BRIDGE_LOGIC_H
#include <stdint.h>
#include <string.h>

namespace bridge {

static const uint8_t SLOTS = 12;              // HID interfaces followed at once (CFG_TUH_HID of the Pico build)
static const uint8_t KEYS = 6;
static const uint8_t BOOT_REPORT_LEN = 8;     // a boot keyboard report: modifiers, reserved, six usages
static const uint8_t MOUSE_REPORT_LEN = 3;    // a boot mouse report: buttons, x, y (a wheel may follow: ignored)
static const uint8_t ROLLOVER_ERROR = 0x01;

// ---- keyboards: many mice and receivers show a keyboard interface too, which must not take the real one's place
struct Keyboards {
  struct One { bool used; uint8_t modifier; uint8_t keys[KEYS]; };
  One slot[SLOTS] = {};

  void plug(uint8_t n) { slot[n] = One(); slot[n].used = true; }
  void unplug(uint8_t n) { slot[n] = One(); }
  bool any() const {
    for (uint8_t n = 0; n < SLOTS; n++) if (slot[n].used) return true;
    return false;
  }
  // A rollover error keeps that keyboard's last state.
  void report(uint8_t n, const uint8_t *data, uint16_t len) {
    if (!slot[n].used || len < BOOT_REPORT_LEN || data[2] == ROLLOVER_ERROR) return;
    slot[n].modifier = data[0];
    memcpy(slot[n].keys, data + 2, KEYS);
  }
  // All keyboards as one: the modifiers together, and each usage once, the first six.
  void merged(uint8_t &modifier, uint8_t (&keys)[KEYS]) const {
    uint8_t count = 0;
    modifier = 0;
    memset(keys, 0, KEYS);
    for (uint8_t n = 0; n < SLOTS; n++) {
      if (!slot[n].used) continue;
      modifier |= slot[n].modifier;
      for (uint8_t i = 0; i < KEYS; i++) {
        uint8_t usage = slot[n].keys[i];
        if (usage && count < KEYS && !memchr(keys, usage, count)) keys[count++] = usage;
      }
    }
  }
};

// ---- mice: the port bytes (buttons active low, bit 1 left, bit 0 right; x; y growing as the mouse moves up)
static const int MOUSE_DIVISOR = 4;           // mouse counts to one port count (to be tuned at the board check)
static const int MOUSE_STEP = 33;             // most an axis moves in one frame
static const uint32_t MOUSE_MOVE_MS = 8;      // least time between two movement frames
static const uint32_t MOUSE_REPEAT_MS = 200;  // the last frame again, moved or not
// A 2068 frame is 16.7 ms: at most three movement frames fall in it, 99 counts (the lab's cap too), under the 127 a program can tell apart.
static const uint8_t MOUSE_FRAME_LEN = 6;     // 57 AB 03 buttons x y
static const uint8_t MOUSE_NONE = 0xFF;
static const uint8_t MOUSE_HOME = 0xFE;
static const uint8_t PORT_RIGHT = 0x01, PORT_LEFT = 0x02;

struct Mouse {
  bool used[SLOTS] = {};
  uint8_t held[SLOTS] = {};                   // PORT_ bits that are down
  uint8_t x = MOUSE_HOME, y = MOUSE_HOME;
  int restX = 0, restY = 0;                   // the division's remainder
  int waitingX = 0, waitingY = 0;             // counts not yet sent, at most one step
  uint32_t movedAt = 0, sentAt = 0;
  uint8_t sent[3] = {MOUSE_NONE, MOUSE_NONE, MOUSE_NONE};

  bool present() const {
    for (uint8_t n = 0; n < SLOTS; n++) if (used[n]) return true;
    return false;
  }
  void plug(uint8_t n) {
    if (!present()) { x = y = MOUSE_HOME; restX = restY = waitingX = waitingY = 0; }
    used[n] = true;
    held[n] = 0;
  }
  void unplug(uint8_t n) { used[n] = false; held[n] = 0; }

  static int take(int &rest, int moved, int waiting) {
    rest += moved;
    int counts = rest / MOUSE_DIVISOR;
    rest -= counts * MOUSE_DIVISOR;
    int all = waiting + counts;               // what one step cannot carry is dropped
    return all > MOUSE_STEP ? MOUSE_STEP : all < -MOUSE_STEP ? -MOUSE_STEP : all;
  }
  // A boot mouse report: buttons (bit 0 left, bit 1 right), x right positive, y down positive.
  void report(uint8_t n, const uint8_t *data, uint16_t len) {
    if (!used[n] || len < MOUSE_REPORT_LEN) return;
    held[n] = (uint8_t)((data[0] & 0x01 ? PORT_LEFT : 0) | (data[0] & 0x02 ? PORT_RIGHT : 0));
    waitingX = take(restX, (int8_t)data[1], waitingX);
    waitingY = take(restY, -(int)(int8_t)data[2], waitingY);
  }
  // The three bytes. With a mouse, y is never given as FF (true position kept here), so FF FF FF ("no mouse") is never
  // seen, not even while the FPGA has only some of a frame's bytes.
  void bytes(uint8_t (&out)[3]) const {
    if (!present()) { out[0] = out[1] = out[2] = MOUSE_NONE; return; }
    uint8_t down = 0;
    for (uint8_t n = 0; n < SLOTS; n++) down |= held[n];
    out[0] = MOUSE_NONE ^ down;
    out[1] = x;
    out[2] = y == MOUSE_NONE ? MOUSE_HOME : y;
  }
  void encode(uint8_t (&frame)[MOUSE_FRAME_LEN], uint32_t now) {
    bytes(sent);
    sentAt = now;
    frame[0] = 0x57; frame[1] = 0xAB; frame[2] = 0x03;
    memcpy(frame + 3, sent, 3);
  }
  // Is there a frame to send now? Buttons and plugging at once, movement at most every 8 ms, else the repeat.
  bool due(uint8_t (&frame)[MOUSE_FRAME_LEN], uint32_t now) {
    if (present() && (waitingX || waitingY) && now - movedAt >= MOUSE_MOVE_MS) {
      x = (uint8_t)(x + waitingX);
      y = (uint8_t)(y + waitingY);
      waitingX = waitingY = 0;
      movedAt = now;
    }
    uint8_t current[3];
    bytes(current);
    if (memcmp(current, sent, 3) == 0 && now - sentAt < MOUSE_REPEAT_MS) return false;
    encode(frame, now);
    return true;
  }
};

}  // namespace bridge
#endif
