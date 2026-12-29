// Ours (F5 part 2), MIT. Builds the machine bench (F4's fpga/sim/machine/machine_bench.cpp) with the board's memory (F5_BRIEF.md part 2: the machine bench's -DBOARD_MEM build): ts_machine and ts_board_mem
// (ROM in block RAM; RAM in the SDRAM through ts_sdram_port and sd_model.v, or with ram = 'bram' in block RAM) in fpga/sim/board/board_machine_top.v, on two clocks.
// F4's bench file is read, never changed: a copy with the two-clock evaluation is made in out/fpga/board/ (every top->eval() becomes ev(), which after a rising edge of clk also gives clk_sd its four rising
// edges, the first one together with clk's; plus the option --mach-edge N: the SDRAM clock has run N edges before the machine's first, as the bench of the SDRAM port varies the alignment).
//   import { buildBoardMachine } from '../fpga/sim/board/machine_build.mjs';   const { exe } = await buildBoardMachine({ ram: 'sdram' });
"use strict";
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { ROOT, buildBench } from '../t80/lib.mjs';
import { jt49Files } from '../jt49.mjs';
import { buildBoardBench, BOARD_OUT } from './build.mjs';

const list = (dir) => readdirSync(ROOT + dir).filter((f) => f.endsWith('.v')).sort().map((f) => dir + f);
const HELPER = `
static int prevclk = 0, machEdge = 0;
static void ev() {
  if (top->clk && !prevclk) { top->clk_sd = 1; top->eval(); for (int i = 0; i < 3; i++) { top->clk_sd = 0; top->eval(); top->clk_sd = 1; top->eval(); } top->clk_sd = 0; top->eval(); }
  else top->eval();
  prevclk = top->clk;
}
`;

export function boardMachineSource(video = false, bootRun = false, scld2 = false) {
  let s = readFileSync(ROOT + 'fpga/sim/machine/machine_bench.cpp', 'utf8');
  s = s.replace(/top->eval\(\)/g, 'ev()');
  const helper = video ? '#include "' + ROOT + 'fpga/sim/board/video_bench.cpp"\n' : HELPER;
  s = s.replace('static void tick_eval()', () => helper + 'static void tick_eval()');
  if (!s.includes('static void ev()') && !video) throw new Error('machine_bench.cpp: tick_eval not found');
  const unknown = '    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }';
  s = s.replace(unknown, () => (video ? '    else if (video_option(a, i, argc, argv)) { note(a); }\n' : '    else if (a == "--mach-edge" && i + 1 < argc) { machEdge = atoi(argv[++i]); }\n') + unknown);
  if (!s.includes('--mach-edge') && !s.includes('video_option')) throw new Error('machine_bench.cpp: the unknown-option line was not found');
  const start = video ? '  video_start();\n' : '  top->clk_sd = 0; top->clk = 0; for (int i = 0; i < machEdge; i++) { top->clk_sd = 1; top->eval(); top->clk_sd = 0; top->eval(); }\n';
  s = s.replace('  top = new Vmachine;\n', () => '  top = new Vmachine;\n' + start);
  // F7: --map N (bit 0 HOME from bank 2, bit 1 EXROM from bank 2) and --bank2 FILE (its bytes into bank 2 at offset 0, through the backdoor, before the run)
  s = s.replace('    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }', () => '    else if (a == "--map" && i + 1 < argc) { bsMap = atoi(argv[++i]); note(a + " " + std::to_string(bsMap)); }\n    else if (a == "--bank2" && i + 1 < argc) { bank2File = argv[++i]; note(a); }\n    else if (a == "--speed" && i + 1 < argc) { int sp = atoi(argv[++i]); bsCeil = sp == 2 ? 1 : sp == 4 ? 2 : sp == 8 ? 3 : 0; note(a + " " + std::to_string(sp)); }\n    else if (a == "--dma" && i + 1 < argc) { bsDma = atoi(argv[++i]); note(a + " " + std::to_string(bsDma)); }\n    else if (a == "--mem" && i + 1 < argc) { bsMem = atoi(argv[++i]); note(a + " " + std::to_string(bsMem)); }\n    else if (a == "--banks" && i + 1 < argc) { bsBanks = atoi(argv[++i]); note(a + " " + std::to_string(bsBanks)); }\n    else if (a == "--mouse" && i + 1 < argc) { bsMouse = (int)strtoul(argv[++i], nullptr, 16); note(a + " " + std::to_string(bsMouse)); }\n    else if (a == "--cart" && i + 2 < argc) { bsCartOn = (int)strtoul(argv[++i], nullptr, 0); bsCartWr = (int)strtoul(argv[++i], nullptr, 0); note(a + " " + std::to_string(bsCartOn) + " " + std::to_string(bsCartWr)); }\n    else if (a == "--store-dump" && i + 1 < argc) { storeDump = argv[++i]; note(a); }\n    else if (a == "--bank2-at" && i + 1 < argc) { bank2At = (u32)strtoul(argv[++i], nullptr, 0); note(a + " " + std::to_string(bank2At)); }\n' + '    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }');
  s = s.replace('int main(int argc, char** argv) {', () => 'static int bsCartOn = 0, bsCartWr = 0, bsCeil = 0, bsMap = 0, bsBanks = 0, bsMem = 0, bsDma = 0, bsMouse = 0x3FFFF; static u32 bank2At = 0; static std::string bank2File, storeDump;\nint main(int argc, char** argv) {');
  s = s.replace('  top->mbd_we = 0;\n  top->pl_en = 1; top->pl_f4', () => '  top->mbd_we = 0;\n  top->bs_home_sd = bsMap & 1; top->bs_ex_sd = (bsMap >> 1) & 1; top->bs_banks = bsBanks; top->bs_ceil = bsCeil; top->bs_mem = bsMem; top->bs_dma = bsDma; top->bs_cart_on = bsCartOn; top->bs_cart_wr = bsCartWr; top->bs_ms_n = bsMouse ^ 0x3FFFF;\n  if (!bank2File.empty()) { std::vector<u8> b2 = slurp(bank2File); for (size_t a = 0; a < b2.size(); a++) { top->b2_we = 1; top->b2_addr = (u32)a + bank2At; top->b2_din = b2[a]; tick_eval(); } top->b2_we = 0; }\n  top->pl_en = 1; top->pl_f4');
  if (!s.includes('bank2File.empty()')) throw new Error('machine_bench.cpp: the end of the RAM preload was not found');
  // F8: --store-dump FILE writes the command store (256 bytes: byte 0 = s0, then the block RAM's 1-255) and the pair's registers (sel, index, scratch) at the end of the run, through the bench-only ports of board_machine_top
  s = s.replace('  std::vector<u8> ramend(49152);\n', () => '  if (!storeDump.empty()) { std::vector<u8> sd(260); for (int a = 0; a < 256; a++) { top->st_addr = a; top->eval(); sd[a] = top->st_q; } sd[256] = top->st_sel; sd[257] = top->st_index; sd[258] = top->st_scratch; sd[259] = top->st_hit; FILE* sf = fopen(storeDump.c_str(), "wb"); if (!sf) return 2; fwrite(sd.data(), 1, sd.size(), sf); fclose(sf); }\n  std::vector<u8> ramend(49152);\n');
  // F9 part 4b: the movers' flags at the end of the run (a line the tests read: both 0)
  s = s.replace('  std::vector<u8> ramend(49152);\n', () => '  printf("MVFLAGS late %d bad %d\\n", (int)top->mvf_late, (int)top->mvf_bad); printf("REFRESH gap_max %d late_cnt %d nref %u\\n", (int)top->gap_max, (int)top->late_cnt, (unsigned)top->nref); printf("PATFQ hits %u fq %u\\n", (unsigned)top->pat_hits, (unsigned)top->pat_fq); printf("PATTAG %u\\n", (unsigned)top->pat_tag); printf("DCAP %u\\n", (unsigned)top->dcap);\n  std::vector<u8> ramend(49152);\n');
  if (!s.includes('MVFLAGS')) throw new Error('machine_bench.cpp: the RAM end dump was not found');
  s = waitPatch(s);
  s = storePatch(s);
  if (bootRun) s = bootRunPatch(s);
  if (scld2) s = scld2Patch(s);
  if (!s.includes(start)) throw new Error('machine_bench.cpp: new Vmachine not found');
  if (video) { s = s.replace('  delete top;\n  if (ovBad)', () => '  { int vr = video_finish(outP); if (vr) return vr; }\n  delete top;\n  if (ovBad)'); if (!s.includes('video_finish')) throw new Error('machine_bench.cpp: the end of main was not found'); }
  if (process.env.BOARD_DEBUG) s = s.replace('  top->mbd_we = 0;\n  ', () => '  top->mbd_we = 0; { int bad = 0, nz = 0; for (int a = 0; a < 32768; a++) { top->mbd_addr = a; top->eval(); if (top->mbd_q != jram[hm + 16384 + a]) bad++; if (jram[hm + 16384 + a]) nz++; } fprintf(stderr, "preload readback: %d bad, %d nonzero\\n", bad, nz); }\n  ');
  return s;
}

// tests/fpga-store-load.mjs: the SD card model of fpga/sim/spi on the SPI pins for the whole run (--card FILE), one step a machine clock
function cardPatch(s) {
  const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('machine_bench.cpp (card): ' + a.slice(0, 60) + ' not found once'); s = s.replace(a, () => b); };
  rep('static void ev() {', '#include "' + ROOT + 'fpga/sim/spi/sd_card_model.h"\nstatic SdCard sdc; static uint64_t sdn = 0; static std::string sdOut;\nstatic void ev() {');
  rep('  prevclk = top->clk;\n', '  if (top->clk && !prevclk) top->sd_miso = sdc.step(sdn++, top->sd_sck, top->sd_mosi, top->sd_cs_n);\n  prevclk = top->clk;\n');
  rep('    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }', '    else if (a == "--card" && i + 1 < argc) { FILE* cf = fopen(argv[++i], "rb"); if (!cf) return 2; int c; while ((c = fgetc(cf)) != EOF) sdc.image.push_back((uint8_t)c); fclose(cf); note(a); }\n    else if (a == "--card-busy" && i + 1 < argc) { sdc.write_busy = atol(argv[++i]); note(a + " " + std::to_string(sdc.write_busy)); }\n    else if (a == "--card-out" && i + 1 < argc) { sdOut = argv[++i]; note(a); }\n    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }');
  rep('  std::vector<u8> ramend(49152);\n', '  if (!sdOut.empty()) { FILE* of = fopen(sdOut.c_str(), "wb"); if (!of) return 2; for (auto& w : sdc.written) { uint32_t n = w.first; fwrite(&n, 4, 1, of); fwrite(w.second.data(), 1, 512, of); } fclose(of); }\n  printf("CARD reads %d writes %d\\n", sdc.block_reads, sdc.writes);\n  std::vector<u8> ramend(49152);\n');
  return s;
}

// tests/fpga-store-load.mjs: --bank0-out FILE writes SDRAM bank 0 from byte $FC000 to $10FFFF (m:'s chain map, directory and first 64K of data) at the end of the run
function bank0Patch(s) {
  const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('machine_bench.cpp (bank 0): ' + a.slice(0, 60) + ' not found once'); s = s.replace(a, () => b); };
  rep('    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }', '    else if (a == "--bank0-out" && i + 1 < argc) { b0Out = argv[++i]; note(a); }\n    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }');
  rep('int main(int argc, char** argv) {', 'static std::string b0Out;\nint main(int argc, char** argv) {');
  rep('  std::vector<u8> ramend(49152);\n', '  if (!b0Out.empty()) { FILE* of = fopen(b0Out.c_str(), "wb"); if (!of) return 2; for (u32 a = 0xFC000; a < 0x110000; a++) { top->b0_addr = a; top->eval(); fputc(top->b0_q, of); } fclose(of); }\n  std::vector<u8> ramend(49152);\n');
  return s;
}

const NET_CPP = ['net_helper.cpp', 'web_rules.cpp', 'pretend.cpp'].map((f) => 'fpga/pico/net_helper/' + f);
// Network E3: --net-helper puts the pretend network on the machine's serial line (net_scene.h); a line NETWIRE bytes-in bytes-out at the end.
function netPatch(s) {
  const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('machine_bench.cpp (net): ' + a.slice(0, 60) + ' not found once'); s = s.replace(a, () => b); };
  rep('static void ev() {', '#include "' + ROOT + 'fpga/sim/board/net_scene.h"\nstatic void ev() {');
  rep('  prevclk = top->clk;\n', '  if (top->clk && !prevclk) net_wire(top);\n  prevclk = top->clk;\n');
  rep('    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }', '    else if (a == "--net-helper") { netPeer = new nethelper::Pretend(netToMachine, 20); note(a); }\n    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }');
  rep('  std::vector<u8> ramend(49152);\n', '  printf("NETWIRE %ld %ld\\n", netBytesIn, netBytesOut);\n  std::vector<u8> ramend(49152);\n');
  return s;
}

export async function buildBoardMachine({ card = false, ram = 'sdram', video = false, hdmi = false, bootRun = false, plant = '', top = 3, scld2 = false, loaderSerial = true, scTop = 3, romCard = false, net = false, log = () => {} } = {}) {   // net: the helper board's logic on ts_net's pins (--net-helper)  // romCard: ROM_BRAM 0, the card build (no block ROM)   // scld2: connected stage C4, the SCLD 2 joined (define SCLD2_SIM; needs node fpga/ucasm.mjs first)   // plant: one Verilog define of F8's planted faults (PLANT_GW_*), bench only; several as 'A,B' (W1: a planted fault with BENCH_JAM, which is not a fault: the CPU's memory jobs held back a random while); scTop: ts_machine's SC_TOP (W1)
  if (hdmi) video = true;                      // the HDMI bench is the video bench with ts_doubler's HDMI = 1 and a bench sample source (F6 part 2)
  const { verilog } = await buildBench({ log });
  const name = 'machine-' + (bootRun ? 'bootrun' : hdmi ? 'hdmi' : video ? 'video' : ram) + (plant ? '-' + plant.toLowerCase().replaceAll(',', '-') : '') + (scTop !== 3 ? '-sc' + scTop : '') + (top !== 2 ? '-top' + top : '') + (scld2 ? '-scld2' : '') + (loaderSerial ? '' : '-rel') + (card ? '-card' : '') + (romCard ? '-romcard' : '') + (net ? '-net' : ''), dir = BOARD_OUT + name + '/';
  mkdirSync(dir, { recursive: true });
  const cpp = dir + 'bench.cpp', plain = card ? bank0Patch(cardPatch(boardMachineSource(video, bootRun, scld2))) : boardMachineSource(video, bootRun, scld2), src = net ? netPatch(plain) : plain;
  let have = ''; try { have = readFileSync(cpp, 'utf8'); } catch {}
  if (have !== src) writeFileSync(cpp, src);
  const files = [verilog, ...list('fpga/rtl/stock/'), ...jt49Files().files, 'fpga/rtl/board/ts_rom24k.v', 'fpga/rtl/board/ts_bootrom.v', 'fpga/rtl/board/ts_board_mem.v', 'fpga/rtl/board/ts_gw.v', 'fpga/rtl/board/ts_dma.v', 'fpga/rtl/board/ts_dma_mv.v', 'fpga/rtl/board/ts_doors.v', 'fpga/rtl/board/ts_gateway.v', 'fpga/rtl/board/ts_ay2.v', 'fpga/rtl/board/ts_visit.v', 'fpga/rtl/board/ts_store.v', 'fpga/rtl/board/ts_uart_rx.v', 'fpga/rtl/board/ts_net.v', 'fpga/rtl/board/ts_mouseport.v', ...(bootRun || card ? ['fpga/rtl/board/ts_romctl.v', 'fpga/rtl/board/ts_spi.v'] : []), ...(video ? ['fpga/rtl/ts_tmds.v', 'fpga/rtl/board/ts_doubler.v', 'fpga/rtl/board/ts_framecrc.v', 'fpga/rtl/ts_hdmi.v', ...(hdmi ? ['fpga/rtl/ts_hdmi_xs.v'] : [])] : []), 'fpga/rtl/board/ts_sdram_port.v', 'fpga/rtl/board/ts_sdram.v', 'fpga/sim/sd_model.v', 'fpga/sim/board/board_machine_top.v', ...(scld2 ? list('fpga/rtl/scld2/') : []), ...(net ? NET_CPP : [])];
  const extra = [...jt49Files().inputs, ...list('fpga/rtl/stock/').map((f) => ROOT + f), ROOT + 'fpga/sim/machine/machine_bench.cpp', ...(video ? [ROOT + 'fpga/sim/board/video_bench.cpp'] : []), ...(bootRun ? [ROOT + 'fpga/sim/spi/sd_card_model.h', ROOT + 'out/fpga/boot/boot0.hex'] : []), ...(card ? [ROOT + 'fpga/sim/spi/sd_card_model.h'] : []), ...(net ? ['fpga/sim/board/net_scene.h', 'fpga/pico/net_helper/net_helper.hpp', 'fpga/pico/net_helper/pretend.hpp'].map((f) => ROOT + f) : [])];
  return buildBoardBench({ name, top: 'board_machine_top', prefix: 'Vmachine', files, cpp, defines: [...(plant ? plant.split(',') : []), ...(bootRun ? ['BOOT_RUN'] : []), ...(card ? ['CARD_SCENE'] : []), 'TRACE_BENCH', 'BOARD_BENCH', ...(ram === 'bram' || video ? ['RAM_BRAM'] : []), ...(video ? ['BOARD_VIDEO'] : []), ...(hdmi ? ['BOARD_HDMI'] : []), ...(scld2 ? ['SCLD2_SIM'] : [])], args: ['-Wno-WIDTH', ...(loaderSerial ? [] : ['-GLOADER_SERIAL=0']), ...(romCard ? ['-GROM_BRAM=0'] : []), ...(top !== 3 ? ['-GTOP=' + top] : []), ...(scTop !== 3 ? ['-GSC_TOP=' + scTop] : []), ...(bootRun ? [0, 1, 2, 3, 4, 5].map((k) => '-GBOOT_F' + k + '="out/fpga/boot/boot' + k + '.hex"') : [])], extra }, { log });
}

// W1 (fpga/MEMORY_WAIT_DESIGN.md 5): the wait ticks of the memory waits, as measured: in a version 2 trace every run of ticks with mw_o is a line "row ticks" of <hdl prefix>.waits (the row of its first STOP tick: the tick after
// the T-state that the wait follows), and one line WAITS <number> max <longest> total <ticks> goes out. --ceil-flip N: the speed ceiling goes between the run's and the one below it (4x and 2x, 8x and 4x) every N ticks (a change of speed while a read is pending; no JS trace follows that).
function waitPatch(s) {
  const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('machine_bench.cpp (waits): ' + a.slice(0, 60) + ' not found once'); s = s.replace(a, () => b); };
  rep('static void tick_eval()', 'static long dxRun = 0, dxMax = 0, dxTotal = 0; static int ceilHi = -1; static long ceilFlip = 0, mwFrom = -1, mwN = 0, mwCount = 0, mwMax = 0, mwTotal = 0; static std::string mwLog;\nstatic void mw_end() { if (mwFrom < 0) return; mwLog += std::to_string(mwFrom) + " " + std::to_string(mwN) + "\\n"; mwCount++; mwTotal += mwN; if (mwN > mwMax) mwMax = mwN; mwFrom = -1; mwN = 0; }\nstatic void tick_eval()');
  rep('    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }', '    else if (a == "--ceil-flip" && i + 1 < argc) { ceilFlip = atol(argv[++i]); note(a + " " + std::to_string(ceilFlip)); }\n    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }');
  rep('      int flags = top->dbg_pins, addr = top->dbg_a,', '      if (top->dx_o) { dxTotal++; if (++dxRun > dxMax) dxMax = dxRun; } else dxRun = 0;\n      if (top->mw_o) { if (mwFrom < 0) mwFrom = (long)t; mwN++; } else mw_end();\n      if (ceilFlip && t % ceilFlip == (size_t)ceilFlip - 1) { if (ceilHi < 0) ceilHi = top->bs_ceil; top->bs_ceil = top->bs_ceil == ceilHi ? ceilHi - 1 : ceilHi; }\n      int flags = top->dbg_pins, addr = top->dbg_a,');
  rep('  std::vector<u8> ramend(49152);\n', '  top->dbg_hold = 1; top->dbg_cen_in = 1; top->dbg_wait_n = 0; for (int k = 0; k < 64; k++) tick_eval(); top->dbg_hold = 0; top->dbg_cen_in = 0; top->dbg_wait_n = 1;      // W1: a write posted in the last ticks reaches the SDRAM before the dump (the machine held)\n  if (tickMode) { printf("BUF hits %u stale %u\\n", (unsigned)top->wk_hit, (unsigned)top->wk_stale); printf("WCHK %u reads %u held %u writes %u bad yield %u early %u free %u\\n", (unsigned)top->wk_reads, (unsigned)top->wk_held, (unsigned)top->wk_writes, (unsigned)top->wk_bad, (unsigned)top->wk_yield, (unsigned)top->wk_early, (unsigned)top->wk_free); mw_end(); printf("DEXT max %ld total %ld\\n", dxMax, dxTotal); printf("WAITS %ld max %ld total %ld\\n", mwCount, mwMax, mwTotal); FILE* wf = fopen((outP + ".waits").c_str(), "w"); if (wf) { fputs(mwLog.c_str(), wf); fclose(wf); } }\n  std::vector<u8> ramend(49152);\n');
  return s;
}

// Storage S2 (fpga/STORAGE_BRIEF.md 13.2): forced visits of the storage program. --stor: the program is loaded. --visit-every P --visit-seed S: about one instruction start in P is given a visit (deterministic: by the
// count of instruction starts); --visit-at HEX,..: every start at these addresses too (not the one that ends a visit: it would be forced for ever); --visit-req: the first start of each frame request. No visit is forced in the last
// 8,192 ticks. VISCHECK: visits after which the stub's counter is not one more, contention stops in the hidden map, and the --visit-at addresses a visit was forced at. In a version 2 trace a visit's ticks are written as stop rows (the row before, held, as js-trace.mjs draws a stall; CE on the last),
// no record is made in them, and each visit is a line "row ticks" of <hdl prefix>.visits (at 1x the extra ticks of the entry into 1x that follow it count as its own). The INT flag of every row is the request as
// ts_irq holds it (the line itself is held off in and just after a visit). One line VISITS <number> max <longest> total <ticks> goes out.
function storePatch(s) {
  const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('machine_bench.cpp (store): ' + a.slice(0, 60) + ' not found once'); s = s.replace(a, () => b); };
  rep('static void tick_eval()', 'static int vsStor = 0, vsOn = 0; static long vsEvery = 0, vsStarts = 0, vsFrom = -1, vsN = 0, vsCount = 0, vsMax = 0, vsTotal = 0, vsAl = 0; static bool vsT1 = false, vsNewT1 = false, vsDone = false; static unsigned vsSeed = 1; static std::vector<int> vsAt; static std::string vsLog, vsHit;\nstatic int vsReq = 0, vsReqDone = 0, vsW = -1, vsLast = -1; static long vsBad = 0, vsCont = 0;\nstatic bool vs_pick() { vsStarts++; bool at = false; for (int x : vsAt) if (x == (int)top->dbg_a) at = true; vsSeed = vsSeed * 1103515245u + 12345u; bool req = vsReq && top->vreq_o && !vsReqDone; bool p = vsFrom < 0 && (at || req || (vsEvery && (vsSeed >> 8) % (unsigned)vsEvery == 0)); if (p && top->vreq_o) vsReqDone = 1; if (p && at) { char h[8]; snprintf(h, sizeof h, "%04X", (int)top->dbg_a); if (vsHit.find(h) == std::string::npos) vsHit += std::string(vsHit.empty() ? "" : ",") + h; } return p; }\nstatic void vs_end(std::vector<u8>& rows) { if (vsFrom < 0) return; vsLog += std::to_string(vsFrom) + " " + std::to_string(vsN) + "\\n"; vsCount++; vsTotal += vsN; if (vsW < 0 || (vsLast >= 0 && vsW != ((vsLast + 1) & 255))) vsBad++; vsLast = vsW; vsW = -1; if (vsN > vsMax) vsMax = vsN; rows[(vsFrom + vsN - 1) * 8 + 5] |= 2048 >> 8; vsFrom = -1; vsN = 0; }\nstatic void tick_eval()');
  rep('    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }', '    else if (a == "--stor") { vsStor = 1; note(a); }\n    else if (a == "--visit-every" && i + 1 < argc) { vsEvery = atol(argv[++i]); vsOn = 1; note(a + " " + std::to_string(vsEvery)); }\n    else if (a == "--visit-req") { vsReq = 1; vsOn = 1; note(a); }\n    else if (a == "--visit-seed" && i + 1 < argc) { vsSeed = (unsigned)atol(argv[++i]); note(a + " " + std::to_string(vsSeed)); }\n    else if (a == "--visit-at" && i + 1 < argc) { std::string v = std::string(argv[++i]) + ","; vsOn = 1; note(a + " " + v); size_t p = 0; while (p < v.size()) { size_t e = v.find(\',\', p); if (e > p) vsAt.push_back((int)strtol(v.substr(p, e - p).c_str(), nullptr, 16)); p = e + 1; } }\n    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }');
  rep('  top->pl_en = 1; top->pl_f4', '  top->bs_stor = vsStor; top->bs_vforce = 0;\n  top->pl_en = 1; top->pl_f4');
  rep('      top->dbg_wait_n = wantWait ? 0 : 1;\n      ev();\n      int pdin = top->dbg_di, pint = top->dbg_int_n ? 0 : 1, pcen = top->dbg_cen, due = top->dbg_due;',
      '      top->dbg_wait_n = wantWait ? 0 : 1;\n      top->bs_vforce = 0; ev();\n      vsNewT1 = top->dbg_t1 && !vsT1; vsT1 = top->dbg_t1;\n      if (!top->vreq_o) vsReqDone = 0;\n      if (vsOn && t > 0 && t + 8192 < N && vsNewT1 && top->vst_o && !top->vx_o && vs_pick()) { top->bs_vforce = 1; ev(); }\n      int pdin = top->dbg_di, pint = vsOn ? (int)top->vreq_o : (top->dbg_int_n ? 0 : 1), pcen = top->dbg_cen, due = top->dbg_due;\n      bool inv = vsOn && top->vx_o;\n      if (vsOn && top->vh_o && !top->dbg_row_new && !top->mw_o) vsCont++;      // no contention stop in the hidden map (an ordinary memory wait stops a tick too and is not one)\n      if (inv && (top->dbg_pins & WR) && (top->dbg_pins & MREQ) && top->dbg_a == 0x8004) vsW = top->dbg_do;      // the count of visits the stub keeps, written once a visit\n      if (inv) vsDone = false;\n      if (vsOn && !inv && vsFrom >= 0 && !vsDone) { if (vsNewT1) vsDone = true; else inv = true; }      // the rest of the memory cycle that read the return address is the visit\'s\n      if (vsOn && !inv && vsFrom >= 0) { if (vsAl == 0 && top->va_o && vsN >= 0) vsAl = 1 + ((8 - (int)top->dbg_phase) & 7); if (vsAl > 1) { vsAl--; inv = true; } else { vsAl = 0; vs_end(outRows); tstate = true; holding = false; } }');
  rep('      put16(o, addr); o[2] = dout; o[3] = pdin; put16(o + 4, flags | (pint ? INT : 0) | (holding ? STOP : 0) | (pcen ? 2048 : 0)); o[6] = 0; o[7] = 0;\n      if (tstate && !holding) {',
      '      put16(o, addr); o[2] = dout; o[3] = pdin; put16(o + 4, flags | (pint ? INT : 0) | (holding ? STOP : 0) | (pcen ? 2048 : 0)); o[6] = 0; o[7] = 0;\n      if (inv) { if (vsFrom < 0) { vsFrom = (long)t; vsN = 0; } vsN++; const u8* p = o - ROW_BYTES; int pf = (p[4] | (p[5] << 8)); o[0] = p[0]; o[1] = p[1]; o[2] = p[2]; o[3] = p[3]; put16(o + 4, (pf & ~(INT | 2048)) | STOP | (pint ? INT : 0)); }\n      if (!inv && tstate && !holding) {');
  rep('      if (top->mw_o) {', '      if (top->mw_o && !(vsOn && top->vx_o)) {');
  rep('      if (pcen) lastCeDin = pdin;', '      if (inv) { OV_CHECK(); top->clk = 1; ev(); grab(); if (pcen) { holding = false; tstate = true; } else tstate = false; continue; }\n      if (pcen) lastCeDin = pdin;');
  rep('  std::vector<u8> ramend(49152);\n', '  if (vsOn) { vs_end(outRows); printf("VISITS %ld max %ld total %ld starts %ld\\n", vsCount, vsMax, vsTotal, vsStarts); printf("VISCHECK bad %ld cont %ld at %s\\n", vsBad, vsCont, vsHit.empty() ? "-" : vsHit.c_str()); FILE* vf = fopen((outP + ".visits").c_str(), "w"); if (vf) { fputs(vsLog.c_str(), vf); fclose(vf); } }\n  std::vector<u8> ramend(49152);\n');
  return s;
}

// Connected stage C4: with the SCLD 2 joined, the bench prints at the end of a run every span of the engine running (SCRUN start-tick ticks), the late lines, and with --sc-dump FILE writes video memory (512K) and the palette
// (256 x 3, red green blue); with --sc-frame FILE the last complete frame of the display's stream (640 x 240 bytes: the stock colour 0-15 or the palette index, then 640 x 240 bytes: 1 = palette); with --sc-frames FILE every complete frame that differs from the one before (each after its 4-byte number); with --sc-tall each frame is followed by two more planes of the same size, the lower monitor line of every machine line (modes 5 and 6; elsewhere the same as the upper).
function scld2Patch(s) {
  const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('machine_bench.cpp (scld2): ' + a.slice(0, 60) + ' not found once'); s = s.replace(a, () => b); };
  rep('  prevclk = top->clk;\n', '  if (top->clk && !prevclk) sc_watch();\n  prevclk = top->clk;\n');
  rep('static void ev() {', `static std::string scDump, scFrame; static FILE* scAll = nullptr; static std::vector<u8> scSaved; static uint32_t scFrameNo = 0; struct ScRun { long at, len; int mode, eff; }; static std::vector<ScRun> scRuns; static long scDstop = 0, scWstop = 0, scDext = 0; static int scMode0 = 0, scEff0 = 0, scLate = 0, scEffMax = 0; static std::vector<u8> scCur(2 * 640 * 240, 0), scLast(2 * 640 * 240, 0); static long scClk = 0, scFrom = -1; static int scPrevLine = -1; static bool scFill = false, scTall = false;
static void sc_watch() {
  scClk++;
  if (top->sc_run_o) { if (scFrom < 0) { scFrom = scClk; scMode0 = top->sc_mode_o; scEff0 = top->sc_eff_o; } } else if (scFrom >= 0) { scRuns.push_back({scFrom, scClk - scFrom, scMode0, scEff0}); scFrom = -1; }
  if (top->sc_late_o != scLate) { scLate = top->sc_late_o; printf("SCLATE %ld line %d\\n", scClk, scPrevLine); }
  if (top->sc_eff_o > scEffMax) scEffMax = top->sc_eff_o;
  scDstop += (top->sc_hold_o >> 2) & 1; scWstop += (top->sc_hold_o >> 1) & 1; scDext += top->sc_hold_o & 1;
  if (top->so_valid) {
    int l = top->so_line, c = top->so_col;
    if (l == 16 && scPrevLine != 16) { scLast = scCur; scFrameNo++; if (scAll && scCur != scSaved) { fwrite(&scFrameNo, 4, 1, scAll); fwrite(scCur.data(), 1, scCur.size(), scAll); scSaved = scCur; } }
    scPrevLine = l;
    if (l >= 16 && l < 256 && c >= 64 && c < 704) { size_t o = (size_t)(l - 16) * 640 + (c - 64); if (!scTall) scCur[o] = top->so_idx; if (!scTall) scCur[640 * 240 + o] = !top->so_stock; else { size_t P = 640 * 240; if (!top->so_two || !top->so_sub) { scCur[o] = top->so_idx; scCur[P + o] = !top->so_stock; } if (!top->so_two || top->so_sub) { scCur[2 * P + o] = top->so_idx; scCur[3 * P + o] = !top->so_stock; } } }
  }
}
static void ev() {`);
  rep('    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }', `    else if (a == "--sc-dump" && i + 1 < argc) { scDump = argv[++i]; note(a); }
    else if (a == "--sc-fill") { scFill = true; note(a); }
    else if (a == "--sc-tall") { scTall = true; scCur.assign(4 * 640 * 240, 0); scLast = scCur; note(a); }
    else if (a == "--sc-frame" && i + 1 < argc) { scFrame = argv[++i]; note(a); }
    else if (a == "--sc-frames" && i + 1 < argc) { scAll = fopen(argv[++i], "wb"); if (!scAll) return 2; note(a); }
    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }`);
  rep('  top->pl_en = 1; top->pl_f4', '  top->sc_fill_we = 0; if (scFill) { for (int a = 0; a < 524288; a++) { top->sc_va = a; top->sc_fill_d = (u8)(a * 7 + (a >> 9) + 0x5A); top->sc_fill_we = 1; tick_eval(); } top->sc_fill_we = 0; }\n  top->pl_en = 1; top->pl_f4');
  rep('  std::vector<u8> ramend(49152);\n', `  for (auto& r : scRuns) printf("SCRUN %ld %ld mode %d eff %d\\n", r.at, r.len, r.mode, r.eff);
  printf("SCHOLD dma %ld wait %ld ext %ld\\n", scDstop, scWstop, scDext);
  printf("SCEFF %d\\n", scEffMax);
  printf("SCLD late %d mode %d\\n", (int)top->sc_late_o, (int)top->sc_mode_o);
  printf("SCSPR unfinished %d\\n", (int)top->sc_unfin_o);
  printf("SCHIT held %u\\n", (unsigned)top->sc_held_o);
  printf("VHOLD %u %u %u %u %u\\n", (unsigned)top->vw_n_o, (unsigned)top->vw_max_o, (unsigned)top->vw_1x_o, (unsigned)top->vw_4x_o, (unsigned)top->vw_8x_o);
  if (!scDump.empty()) { FILE* f = fopen(scDump.c_str(), "wb"); if (!f) return 2; for (int a = 0; a < 524288; a++) { top->sc_va = a; top->eval(); fputc(top->sc_vq, f); } for (int i = 0; i < 256; i++) { top->sc_pa = i; top->eval(); uint32_t v = top->sc_pq; fputc((v >> 16) & 255, f); fputc((v >> 8) & 255, f); fputc(v & 255, f); } fclose(f); }
  if (scAll) fclose(scAll);
  if (!scFrame.empty()) { FILE* f = fopen(scFrame.c_str(), "wb"); if (!f) return 2; fwrite(scLast.data(), 1, scLast.size(), f); fclose(f); }
  std::vector<u8> ramend(49152);\n`);
  return s;
}

// F7 part 5: the BOOT_RUN form of the machine bench (unit fpga-board-boot, fpga-rom-leap). Before the trace starts the bench free-runs the real boot program from the reset (ts_romctl with the boot ROM; the C++ SD card model
// of fpga/sim/spi on the SPI pins, or no card; --boot-key N holds key bit N low until the hand-over, --boot-step N:from:to for a time, in T-states), until the first opcode fetch after the hand-over's reset. Brief 2.1's hand-over rule: at that fetch BC, DE, HL, IX, IY and
// the alternates are 0, F4, FF and the border 0, PC 0; the figures go out as one BOOTRUN line (T-states are machine clocks / 8). The trace run then goes on as in every bench (the bench's own reset, the RAM backdoor, the first-record registers).
// ts_romctl's registers are not reset by mrst, so the map, the banks and the latch stay as the boot program left them.
function bootRunPatch(s) {
  const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('machine_bench.cpp (boot run): ' + a.slice(0, 60) + ' not found once'); s = s.replace(a, () => b); };
  rep('static Vmachine* top;', 'static Vmachine* top;\n#include "' + ROOT + 'fpga/sim/spi/sd_card_model.h"\nstatic bool bootRun = true; static std::string bootCard, b2Out; static int bootKey = -1; static long bootMax = 400000000;\nstruct BootStep { int bit; long from, to; }; static std::vector<BootStep> bootSteps;');
  rep('    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }', '    else if (a == "--boot-card" && i + 1 < argc) { bootCard = argv[++i]; note(a); }\n    else if (a == "--boot-key" && i + 1 < argc) { bootKey = atoi(argv[++i]); note(a); }\n    else if (a == "--boot-step" && i + 1 < argc) { BootStep s; if (sscanf(argv[++i], "%d:%ld:%ld", &s.bit, &s.from, &s.to) != 3) return 2; bootSteps.push_back(s); note(a); }\n    else if (a == "--boot-max" && i + 1 < argc) { bootMax = atol(argv[++i]); }\n    else if (a == "--b2-out" && i + 1 < argc) { b2Out = argv[++i]; }\n    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }');
  const marker = '  idle_inputs(); top->dbg_hold = 1; top->clk = 0; top->rst = 1; ev();';
  rep(marker, `  { // the boot program, free-running
    SdCard card; if (!bootCard.empty()) card.image = slurp(bootCard); else card.nocard = true;
    idle_inputs(); top->rst = 1; top->clk = 0; ev(); for (int i = 0; i < 8; i++) { top->clk = 0; ev(); top->clk = 1; ev(); } top->rst = 0;
    top->sd_miso = 1; top->menu_ev = 0; long hand = -1, ffetch = -1, n = 0; u32 regs_bad = 0; std::string bad_names; bool in_first = false;
    int ff_f4 = -1, ff_ff = -1, ff_border = -1, ff_pc = -1; long writes_hi = 0, st_hand = -1; (void)writes_hi;
    for (; n < bootMax; n++) {
      unsigned long long kn = (hand < 0 && bootKey >= 0) ? (0xFFFFFFFFFFULL & ~(1ULL << bootKey)) : 0xFFFFFFFFFFULL;
      if (hand < 0) for (auto& s : bootSteps) if (n / 8 >= s.from && n / 8 < s.to) kn &= ~(1ULL << s.bit);      // --boot-step bit:from:to (T-states from the reset): a key typed in the menu
      top->keys_n = kn;
      top->clk = 0; ev(); top->clk = 1; ev();
      top->sd_miso = card.step((uint64_t)n, top->sd_sck, top->sd_mosi, top->sd_cs_n);
      if (hand < 0 && top->rc_pulse) { hand = n; st_hand = top->rc_st; }
      bool m1 = (top->dbg_pins >> 4) & 1, mreq = (top->dbg_pins >> 2) & 1, rd = top->dbg_pins & 1;
      if (in_first && !(m1 && mreq && rd)) { in_first = false; if (ffetch >= 0) break; }
      if (hand >= 0 && !top->rc_pulse && m1 && mreq && rd && top->dbg_a == 0 && top->dbg_cen && ffetch < 0) {
        in_first = true; ffetch = n; ff_pc = top->dbg_a; ff_f4 = top->dbg_f4; ff_ff = top->dbg_ff; ff_border = top->border_q;
        const u32* w = &top->dbg_reg[0];
        struct { const char* nm; int lo; } R[] = { {"BC", 80}, {"DE", 96}, {"HL", 112}, {"IX", 128}, {"BC'", 144}, {"DE'", 160}, {"HL'", 176}, {"IY", 192} };
        for (auto& r : R) if (getbits(w, r.lo, 16) != 0) { regs_bad++; bad_names += std::string(r.nm) + " "; }
      }
    }
    printf("BOOTRUN hand=%ld first_fetch=%ld hand_T=%ld first_T=%ld st_hand=%d fetch_pc=%d f4=%d ff=%d border=%d regs_bad=%u names=%s state=%d src=%d banks=%d home_sd=%d ex_sd=%d blocks=%d\\n", hand, ffetch, hand < 0 ? -1 : hand / 8, ffetch < 0 ? -1 : ffetch / 8, st_hand, ff_pc, ff_f4, ff_ff, ff_border, regs_bad, bad_names.empty() ? "-" : bad_names.c_str(),
      (int)top->rc_st, (int)top->rc_src, (int)top->rc_banks, (int)top->rc_home_sd, (int)top->rc_ex_sd, card.block_reads);
    fflush(stdout);
    if (!b2Out.empty()) { FILE* f = fopen(b2Out.c_str(), "wb"); if (f) { for (int a = 0; a < 0x1A000; a++) { top->b2_addr = a; top->eval(); fputc(top->b2_q, f); } fclose(f); } }
    if (ffetch < 0) { fprintf(stderr, "boot run: no hand-over within %ld clocks\\n", bootMax); return 3; }
    top->keys_n = 0xFFFFFFFFFFULL;
  }
` + marker);
  return s;
}
