// Ours (F5 part 0), MIT. The pin table of the stock machine on the Tang Nano 20K (F5_BRIEF.md 4.3, decision F-51): the one place the pins are written.
// fpga/gen-board.mjs makes ts.cst from it; tests/fpga-board.mjs gen checks the file against it and the table against the rules below.
// Marks: V measured on the board, C consensus (NextNano's pin file and README, Sipeed's wiki), U unknown. The SDRAM has no pin lines: its ports carry Gowin's own names (fpga/stuck/F1-1.md).
"use strict";

const LV = 'IO_TYPE=LVCMOS33';
const LVDS = 'IO_TYPE=LVDS25 PULL_MODE=NONE DRIVE=3.5 BANK_VCCIO=3.3';
const LED = 'IO_TYPE=LVCMOS33 PULL_MODE=UP DRIVE=8 BANK_VCCIO=3.3';
const ROWS = [26, 27, 16, 15, 28, 25, 29, 30];      // membrane rows A8-A15 (NextNano's README; F-41 (3))
const COLS = [73, 74, 80, 85, 77];                  // membrane columns D0-D4

// { port, pins: 'a' or 'a,b' (a differential pair), set: the IO_PORT words, mark }
export const PINS = [
  { port: 'clk27', pins: '4', set: LV + ' PULL_MODE=NONE', mark: 'V' },
  { port: 'clk_ms', pins: '10', set: LV + ' PULL_MODE=NONE', mark: 'V' },
  { port: 'O_tmds_clk_p', pins: '33,34', set: LVDS, mark: 'V' },
  { port: 'O_tmds_data_p[0]', pins: '35,36', set: LVDS, mark: 'V' },
  { port: 'O_tmds_data_p[1]', pins: '37,38', set: LVDS, mark: 'V' },
  { port: 'O_tmds_data_p[2]', pins: '39,40', set: LVDS, mark: 'V' },
  { port: 'uart_tx', pins: '69', set: LV + ' PULL_MODE=UP DRIVE=8', mark: 'V' },
  { port: 'key_rx_dev', pins: '70', set: LV + ' PULL_MODE=UP', mark: 'V (echo bitstream, part 0)' },
  { port: 'key_rx_pico', pins: '71', set: LV + ' PULL_MODE=UP', mark: 'C, U' },
  // network E3: the serial line to the helper board (fpga/NET_WIRE.md). Pulled up: nothing wired, no byte ever comes
  { port: 'net_tx', pins: '52', set: LV + ' PULL_MODE=UP DRIVE=8', mark: 'C, U' },
  { port: 'net_rx', pins: '53', set: LV + ' PULL_MODE=UP', mark: 'C, U' },
  ...ROWS.map((p, i) => ({ port: 'kb_row[' + i + ']', pins: String(p), set: LV + ' PULL_MODE=NONE DRIVE=8', mark: 'C' })),
  ...COLS.map((p, i) => ({ port: 'kb_col[' + i + ']', pins: String(p), set: LV + ' PULL_MODE=UP', mark: 'C' })),
  { port: 'pa_en', pins: '51', set: LV + ' PULL_MODE=NONE DRIVE=8', mark: 'C' },
  { port: 'i2s_din', pins: '54', set: LV + ' PULL_MODE=NONE DRIVE=8', mark: 'C' },
  { port: 'i2s_lrck', pins: '55', set: LV + ' PULL_MODE=NONE DRIVE=8', mark: 'C' },
  { port: 'i2s_bclk', pins: '56', set: LV + ' PULL_MODE=NONE DRIVE=8', mark: 'C' },
  ...[17, 18, 19, 20].map((p, i) => ({ port: 'O_led[' + (i + 2) + ']', pins: String(p), set: LED, mark: 'V' })),
  { port: 'btn_s1', pins: '88', set: LV + ' PULL_MODE=NONE', mark: 'C' },
  // F7: the microSD slot in SPI mode (F7_BRIEF.md 2.3, part 0's reading: NextNano's source/nextNano.cst, the Sipeed schematic was not reached): CS = DAT3, MOSI = CMD, SCK = CLK, MISO = DAT0. Outputs from registers, MISO pulled up (no card reads $FF).
  { port: 'sd_cs_n', pins: '81', set: LV + ' PULL_MODE=NONE DRIVE=8', mark: 'C' },
  { port: 'sd_mosi', pins: '82', set: LV + ' PULL_MODE=NONE DRIVE=8', mark: 'C' },
  { port: 'sd_sck', pins: '83', set: LV + ' PULL_MODE=NONE DRIVE=8', mark: 'C' },
  { port: 'sd_miso', pins: '84', set: LV + ' PULL_MODE=UP', mark: 'C' },
];

// Pins F5 keeps free (F5_BRIEF.md F-51): 11 and 13 (MS5351 CLK1, CLK2; 13 is also NextNano's BL616 SPI clock), 75, 76, 86 (NextNano's BL616 SPI), 41 and 42 (reserved for PS/2, F-41).
export const NOT_USED = [11, 13, 41, 42, 75, 76, 86];
// Pins 80 and 85 (membrane columns D2 and D3) are also the microSD socket's DAT2 and DAT1 (C): no microSD card in the socket while the membrane is wired.
export const SHARED_WITH_SD = [80, 85];

// SD_PHASE: the SDRAM chip clock's phase step (0-15, 0.554 ns a step at 112.896 MHz), the middle of tester X's window read on the board 2026-12-19: USING PHASE A (10) CAP 0 WINDOW 11
// (F-43: p = 10 because c is 0 and w is 11, 8 or more). Fixed, no calibration at power-on.
export const SD_PHASE = 10;

// The friend's carrier board (fpga/PICO_BRIDGE.md, its own build: carrier_top.v, carrier.cst). Its parts drive pins our builds drive, so: the key stream comes in on 42 (the RP2040-Zero's GP12, not on 71), pin 73 is the reset button (low when
// pressed), the onboard amplifier is held off (51) and no I2S wire is driven, the Wi-Fi module's (54, 56), the Zero's (76, 80), the clock module's (16, 27) and the SD slot's DAT1 (85) pins are only inputs, and there is no keyboard matrix.
// Nothing here is measured: no carrier board seen yet. Only the pins of the parts that both builds use are taken from PINS.
const CARRIER_KEPT = /^(clk27|clk_ms|O_tmds_.*|uart_tx|key_rx_dev|pa_en|O_led\[\d\]|btn_s1|sd_.*)$/;
const IN_PULL = LV + ' PULL_MODE=UP', IN_HIZ = LV + ' PULL_MODE=NONE';
export const CARRIER_PINS = [
  ...PINS.filter((e) => CARRIER_KEPT.test(e.port)),
  { port: 'key_rx_zero', pins: '42', set: IN_PULL, mark: 'U' },
  { port: 'reset_n', pins: '73', set: IN_PULL, mark: 'U' },           // the carrier's pull-up is not connected (its designer, 2026-12-22): the FPGA's own
  { port: 'wifi_rxd', pins: '54', set: IN_PULL, mark: 'U' },          // the ESP's RXD (our side would send it, when that is designed)
  { port: 'wifi_txd', pins: '56', set: IN_PULL, mark: 'U' },          // the ESP drives it
  { port: 'spk_lrck', pins: '55', set: IN_PULL, mark: 'U' },          // the Tang's amplifier's LRCK: off with 51 low
  { port: 'zero_gp10', pins: '76', set: IN_PULL, mark: 'U' },         // also goes to the Tang's BL616
  { port: 'zero_gp11', pins: '80', set: IN_PULL, mark: 'U' },         // also the SD slot's DAT2
  { port: 'clk_scl', pins: '16', set: IN_HIZ, mark: 'U' },            // the clock module (DS3231), 4.7k pull-ups on the carrier
  { port: 'clk_sda', pins: '27', set: IN_HIZ, mark: 'U' },
  { port: 'sd_dat1', pins: '85', set: IN_PULL, mark: 'C' },           // the SD slot's DAT1, held high as NextNano does
];

export const pinsOf = (e) => e.pins.split(',').map(Number);

const HEADER = '// Tang Nano 20K, GW2AR-LV18QN88C8/I7: the stock machine (F5). Generated by fpga/gen-board.mjs from fpga/boards/tangnano20k/pins.mjs: edit that, not this. The SDRAM has no pin lines (fpga/stuck/F1-1.md). Ours (F5), MIT.\n';
const CARRIER_HEADER = '// Tang Nano 20K on the friend\'s carrier board (fpga/PICO_BRIDGE.md). Generated by fpga/gen-board.mjs from fpga/boards/tangnano20k/pins.mjs: edit that, not this. No carrier board seen yet. Ours, MIT.\n';
const lines = (pins) => pins.map((e) => 'IO_LOC "' + e.port + '" ' + e.pins + ';\nIO_PORT "' + e.port + '" ' + e.set + ';\n').join('');
export const cstText = () => HEADER + lines(PINS);
export const carrierCstText = () => CARRIER_HEADER + lines(CARRIER_PINS);
