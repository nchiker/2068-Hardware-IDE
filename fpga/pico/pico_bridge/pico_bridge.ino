// TS2068 Hardware Lab: USB keyboard to FPGA bridge for a Raspberry Pi Pico or an RP2040-Zero. MIT license (the repo's).
// Uses the Adafruit TinyUSB library (MIT) and Adafruit NeoPixel (LGPL-3).
// Frame and wiring: fpga/PICO_BRIDGE.md. The keyboard plugs into the board's own USB port
// (native USB host, not PIO USB); power comes in on the 5V pin (Zero) or VBUS, pin 40 (Pico).
// Build: arduino-cli compile -b rp2040:rp2040:BOARD:usbstack=tinyusb_host fpga/pico/pico_bridge
//   BOARD: rpipico (Raspberry Pi Pico) or waveshare_rp2040_zero

#include "Adafruit_TinyUSB.h"
#ifdef ARDUINO_RASPBERRY_PI_PICO
#define PLAIN_LED // one green LED, no colours
#else
#include <Adafruit_NeoPixel.h>
#endif

#ifndef FRAME_TX_PIN
#define FRAME_TX_PIN 0 // UART0 TX. 0 for loose wires; 12 for the carrier board's SPI trace
#endif

static const uint8_t DEBUG_TX_PIN = 4; // UART1: plain text messages, 115200
static const uint8_t DEBUG_RX_PIN = 5;
static const uint32_t BAUD = 115200;
static const uint8_t KEYS = 6;
static const uint8_t BOOT_REPORT_LEN = 8;
static const uint8_t ROLLOVER_ERROR = 0x01;

Adafruit_USBH_Host USBHost;

static uint8_t sentModifier = 0;
static uint8_t sentKeys[KEYS] = {0};
static uint8_t keyboardAddress = 0; // 0: none
static uint8_t keyboardInstance = 0;
static bool needReceive = false;

static bool keyDown() {
  bool down = sentModifier != 0;
  for (uint8_t i = 0; i < KEYS; i++) down = down || sentKeys[i] != 0;
  return down;
}

#ifdef PLAIN_LED
static const uint8_t LED_PIN = 25;
static const uint32_t BLINK_MS = 500;

static void beginLed() { pinMode(LED_PIN, OUTPUT); }

// Slow blink: waiting for a keyboard. On: keyboard ready. Off: a key is down.
static void showState() {
  if (!keyboardAddress) digitalWrite(LED_PIN, (millis() / BLINK_MS) & 1);
  else digitalWrite(LED_PIN, !keyDown());
}
#else
static const uint8_t LED_PIN = 16;  // the Zero's colour LED
static const uint8_t LED_LEVEL = 8; // dim
Adafruit_NeoPixel led(1, LED_PIN, NEO_GRB + NEO_KHZ800);

static void beginLed() { led.begin(); }

static void showColour(uint8_t red, uint8_t green, uint8_t blue) {
  led.setPixelColor(0, led.Color(red, green, blue));
  led.show();
}

// Green: waiting for a keyboard. Blue: keyboard ready. White: a key is down.
static void showState() {
  if (!keyboardAddress) showColour(0, LED_LEVEL, 0);
  else if (keyDown()) showColour(LED_LEVEL, LED_LEVEL, LED_LEVEL);
  else showColour(0, 0, LED_LEVEL);
}
#endif

// 57 AB 01 mm 00 u1..u6, back to back (the FPGA drops a frame with a 2 ms gap)
static void sendFrame(uint8_t modifier, const uint8_t *keys) {
  uint8_t frame[5 + KEYS] = {0x57, 0xAB, 0x01, modifier, 0x00};
  memcpy(frame + 5, keys, KEYS);
  Serial1.write(frame, sizeof frame);
}

// One frame for every change of the report
static void report(uint8_t modifier, const uint8_t *keys) {
  if (modifier == sentModifier && memcmp(keys, sentKeys, KEYS) == 0) return;
  sentModifier = modifier;
  memcpy(sentKeys, keys, KEYS);
  sendFrame(modifier, keys);
  Serial2.printf("keys %02x: %02x %02x %02x %02x %02x %02x\r\n", modifier,
                 keys[0], keys[1], keys[2], keys[3], keys[4], keys[5]);
  showState();
}

static void releaseAll() {
  static const uint8_t none[KEYS] = {0};
  report(0, none);
}

void setup() {
  beginLed();
  showState();
  Serial1.setTX(FRAME_TX_PIN);
  Serial1.begin(BAUD);
  Serial2.setTX(DEBUG_TX_PIN);
  Serial2.setRX(DEBUG_RX_PIN);
  Serial2.begin(BAUD);
  Serial2.println("pico_bridge");
  sendFrame(0, sentKeys); // the FPGA may hold keys from before a restart
  USBHost.begin(0);
}

void loop() {
  USBHost.task();
#ifdef PLAIN_LED
  showState(); // keeps the blink going
#endif
  if (needReceive && keyboardAddress)
    needReceive = !tuh_hid_receive_report(keyboardAddress, keyboardInstance);
}

void tuh_hid_mount_cb(uint8_t address, uint8_t instance, uint8_t const *, uint16_t) {
  if (keyboardAddress || tuh_hid_interface_protocol(address, instance) != HID_ITF_PROTOCOL_KEYBOARD)
    return; // one keyboard; mice and game pads are not handled yet
  keyboardAddress = address;
  keyboardInstance = instance;
  needReceive = true;
  Serial2.printf("keyboard at address %u\r\n", address);
  showState();
}

void tuh_hid_umount_cb(uint8_t address, uint8_t instance) {
  if (address != keyboardAddress || instance != keyboardInstance) return;
  releaseAll();
  keyboardAddress = 0;
  needReceive = false;
  Serial2.println("keyboard removed");
  showState();
}

void tuh_hid_report_received_cb(uint8_t address, uint8_t instance, uint8_t const *data, uint16_t len) {
  if (address != keyboardAddress || instance != keyboardInstance) return;
  // boot report: modifiers, reserved, six usages. A rollover error keeps the last state.
  if (len >= BOOT_REPORT_LEN && data[2] != ROLLOVER_ERROR) report(data[0], data + 2);
  needReceive = true;
}
