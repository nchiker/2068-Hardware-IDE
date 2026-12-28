// Ours (F5 part 1), MIT.
// The port between the machine (clk_mach, 28.224 MHz) and the SDRAM controller (clk_sd, 112.896 MHz, exactly 4 x clk_mach from the same rPLL) of F5_BRIEF.md F-46.
// F4's outside-memory contract for RAM (ts_mem.v): ext_rd is high for the one tick at phase 0 of the RD row, ext_addr holds to phase 7, the byte must be in ram_q from phase 6 to phase 7;
// ext_wr is high for one tick at phase 6 of the write row (posted). F7 (F-62): the port takes a read when rd_sd is high with ext_rd: RAM $8000-$FFFF (ext_addr[16] = 1, bank 0) or, with rd_b2, a ROM region from
// bank 2 (a CPU read of the byte {6'b0, ext_addr[14:0]} of bank 2); a ROM read with rd_sd low is ignored. A write comes from ext_wr (RAM, always bank 0) or from w2_wr (bank 2, byte address w2_addr[20:0], data w2_data: the boot
// ports' $CF writes and the serial image bytes of ts_romctl). The job's fields are machine-domain registers set at the request edge (addr_m[20:0] with bank_m), copied to the SDRAM side with the request.
// RAM offset o = ext_addr[14:0] is bank 0, row o[14:10], column o[9:2], byte lane o[1:0] (F-45); a byte address of bank 2 is row [20:10], column [9:2], lane [1:0] in the same way. The second user (the tape, F-50) has bank 1: t_addr[20:0] is row [20:10], column [9:2], lane [1:0].
// Every signal between the two clocks starts and ends in a register (F-37 (5), F-46): the machine side registers ext_rd, ext_wr, the address and the data at the machine edge that ends the tick
// they are valid in; the SDRAM side takes a request on the first SDRAM clock that sees the register change; the byte of a CPU read comes back in rd_q (SDRAM domain, changes only when a CPU read
// completes) and ram_q (machine domain) loads it at the edge that starts phase 6 and holds it. No synchroniser: the clocks are related and Gowin times each such path at one SDRAM clock.
// Timeline of a CPU read, in SDRAM clocks counted from the edge that starts its tick 0 (phase 0): request register set at 4, taken (c_pend) at 5, job taken (go) at 6, ACTIVE at the pins after 7,
// READ after 10, byte in rd_q at 16, in ram_q at 24 (loaded at the edge that starts phase 6). A CPU write: ext_wr is valid in tick 6 (clocks 24-28), registered at 28, taken at 29, go at 30, the job runs to 41.
// Slot rule (F-46): a non-CPU job (a refresh, the second user's access) is started only at a slot, one per T-state: the machine register slot_m is high for tick 2 (set at clock 8), the SDRAM side
// sees it at clock 9 and can go at clock 10, if the engine is idle then (otherwise the slot is lost); refresh comes first, then the second user. A CPU job waits for nothing at 1x: a read job
// (go at 6) is over at 18, a write job (go at 30) at 42 = clock 10 of the next T-state, which is just free for the next slot (go at 10); reads are at least 3 T-states apart.
// While mrst is high (the machine is held in reset) there are no CPU requests and every SDRAM clock is a slot, so a machine reset (a 1 ms pulse, F-43) does not stop the refresh.
// Second user: set t_req for one machine clock with t_we, t_addr and t_wdata stable (not again until t_done has toggled); t_done toggles when the access has been taken; for a read t_q holds the byte then.
// Reset: rst_sd_n (a machine-domain register, F-43) holds the SDRAM side in reset, through one register of the SDRAM clock (F-233).
// Counters for the report (part 6): cnt_rd, cnt_wr (CPU reads and writes of RAM), cnt_ref (refresh jobs), gap_max (longest gap between two refresh commands, in SDRAM clocks, since gap_clr),
// late_cnt (CPU reads whose byte was not in rd_q when ram_q loaded it). (The longest run of lost slots is a bench figure, from dbg_slot and dbg_slot_lost; there is no output for it.)
// FPGA: the controller's registers and a few dozen more for the port. Guess 350 to 600 cells with the controller.
module ts_sdram_port #(parameter INIT_WAIT=22500, REFI=640, TOP=2)(      // F-160: TOP 1 (the board's 2x top) leaves the 4x fast path (f4_m, fast4, fgo) out of the netlist
  input clk_mach, input clk_sd, input rst_sd_n, input mrst,
  // Connected stage C4 (fpga/SCLD2_CONNECT_BRIEF.md 3.2, F-154): two more users of the non-CPU slot, after the refresh and the tape: the SCLD 2 display (word reads) and the engine (word reads and masked writes), in bank 1 at byte
  // $100000 + {addr, 00} (512K). Display: sc_d_req is high while a word is wanted, taken in the clock sc_d_ack is high, answered on sc_d_rvalid / sc_d_rdata in order; the words come in aligned groups of 4, each a burst (R3a). Engine (scld2_ebuf, step EB): a job is there while ej_t != ej_tk
  // (ej_we, ej_h, ej_line = word address / 4 stand until then); it is a 4-word burst: a write names its words on sd_wa = {half, word} and takes them and their byte enables from sd_wq, sd_wm a clock later; a read's words go out on sd_rwe, sd_ra,
  // sd_rd, and er_t toggles when the fourth is in. ext_vid: the CPU's access is to video memory (bank 1, byte {2'b10, ext_addr[18:0]}). Tie all 0: the port is as before.
  input ext_vid,
  // W1 (fpga/MEMORY_WAIT_DESIGN.md 3.1, 3.2; F-181): rd_wait: a CPU read of the SDRAM is under way and its byte is not yet where the CPU reads it; wr_wait: a CPU write waits for the one before it to go. ts_contend holds the CPU on both.
  output reg rd_wait, output wr_wait,
  input sc_d_req, input [16:0] sc_d_addr, output sc_d_ack, output reg sc_d_rvalid, output reg [31:0] sc_d_rdata,
  input ej_t, input ej_we, input ej_h, input [14:0] ej_line, output reg ej_tk, output reg er_t,
  output [2:0] sd_wa, input [31:0] sd_wq, input [3:0] sd_wm, output sd_rwe, output [2:0] sd_ra, output [31:0] sd_rd,
  // R2: the sprites' job (scld2_spr), after the tape and before the display: there while sp_t != the port's copy; 4 words from word address {sp_line, 00} of video memory, written into the sprites' buffer
  // (sp_rwe, at sp_wa = {sp_b of the job, word}, data sd_rd); sp_rt toggles with the fourth. Tie sp_t 0: the port is as before.
  input sp_t, input sp_b, input [14:0] sp_line, output reg sp_rt, output sp_rwe, output [2:0] sp_wa,
  // W2 (MEMORY_WAIT_DESIGN.md 3.5): go_dma (a DMA's go: the read buffer is emptied) and mv_busy (the DMA's movers are busy: the buffer is off). Tie 0: no DMA
  input go_dma, input mv_busy,
  input [2:0] ph, input [1:0] eff, input rslot_ev, input hold_run, input sc_hold,      // F-166: sc_hold: the CPU is held by the SCLD 2's wait, so every clock is a slot, at 1x too; F10 (F-97): above 1x a read starts in T1 (ext_rd), refresh slots come from rslot_ev, a DMA hold takes every slot; at 4x the SDRAM side takes the CPU read one clock after its request (the fast go) and T80 takes rd_q directly
  input [22:0] ext_addr, input ext_m3, input ext_rd, input ext_wr, input [7:0] ext_wdata, output [7:0] ram_q, output [23:0] fast_q, output fast4,
  input ext_ov, input [20:0] ov_addr,                                                    // F8 (4.3): the command bank over slot 1 (a bank-2 read at ov_addr, page 8 + cmd)
  input rd_sd, input rd_b2, input w2_wr, input [20:0] w2_addr, input [7:0] w2_data, input w2_tape,      // RS: w2_tape: the write is the card's tape, bank 1      // F7 (F-62): this read goes to the SDRAM (RAM, or a ROM region from bank 2: rd_b2), and a bank-2 write
  // F9 part 3 (F-83): the DMA's word jobs, in the CPU's two slots: d_rd for one tick at phase 0 (a word read), d_wr for one tick at phase 6 (a word write of d_wword under d_wmask); d_bank 0 (RAM) or 3 (added memory), d_addr the byte address (the lane bits are ignored: a word).
  // d_q holds the word of the last read from phase 5 on; d_ok says it arrived (cleared by d_rd). The movers need d_q unchanged until the next d_rd (their next word waits in it, F-235). slot_want: a refresh or the second user is waiting for the slot: the DMA leaves out its read this T-state. Tie the d_* inputs 0: F8's port.
  input d_rd, input d_wr, input [1:0] d_bank, input [20:0] d_addr, input [31:0] d_wword, input [3:0] d_wmask, output reg [31:0] d_q, output reg d_ok, output reg slot_want, input [1:0] d_mode, output reg d_busy,   // F10 (F-98) d_mode[0]: the go runs above 1x (d_q and d_ok follow the SDRAM side every tick, jobs go on any tick); d_mode[1]: a small piece, the refresh waits for it; d_busy: a DMA job is pending or in the engine

  input t_req, input t_we, input [20:0] t_addr, input [7:0] t_wdata, output reg t_done, output reg [7:0] t_q,
  output reg ready_m, output reg [31:0] cnt_rd, output reg [31:0] cnt_wr, output reg [31:0] cnt_ref, output reg [15:0] gap_max, output reg [15:0] late_cnt, input gap_clr,
  output dbg_rd_load, output dbg_slot, output dbg_slot_lost,
  output cs_n, output ras_n, output cas_n, output we_n, output [10:0] a, output [1:0] ba, output [3:0] dqm, output [31:0] dq_o, output [31:0] dq_oen, input [31:0] dq_i);
  // ---------------------------------------------------------------- machine side
  // W1 (review 3): rq_fg is rq_rd for the fast go: low when a DMA job is posted on the same edge. Made on the machine side, so the DMA's request adds nothing to the one SDRAM clock the fast go has
  reg rq_fg;
  reg rq_rd, rq_wr, slot_m, free_m, gapclr_m, treq_tog = 1'b0, infl = 1'b0;
  reg [20:0] addr_m; reg [1:0] bank_m; reg [7:0] wd_m;                // the job's fields as ready-made machine-domain registers (F-62): bank, then row [20:10], column [9:2], lane [1:0]
  reg [20:0] ta_m; reg [7:0] tw_m; reg tw_we;
  // SDRAM-domain registers read by the machine side (each is read by exactly one register here)
  reg drq_rd, drq_wr; reg [20:0] da_m; reg [1:0] db_m; reg [31:0] dww_m; reg [3:0] dwm_m; reg [31:0] drd_q; reg drd_ok = 1'b0, drd_tog = 1'b0; reg dwant_sd;
  reg [7:0] ram_r; reg fast_m = 1'b0, f4_m = 1'b0, f8_m = 1'b0;                                       // F10: ram_r the registered byte (1x and 2x); fast_m: above 1x, f4_m: 4x or 8x, f8_m: 8x (machine-domain registers of eff)
  reg [7:0] rd_q /* synthesis syn_preserve=1 */; reg rd_ok = 1'b0; reg done_tog = 1'b0; reg tw_gone = 1'b0; reg [7:0] tq_sd;
  wire sd_ready; wire [31:0] ref_sd; wire [15:0] gap_sd;
  reg done_d = 1'b0;
  // W1: rf_fast, rf_f4: the speed of the read under way, held for the whole read, so that the byte the CPU takes (fast4: rd_q or ram_r) and the end of the wait always follow the same choice.
  reg rf_fast = 1'b0, rf_f4 = 1'b0, soon_m = 1'b0, wbusy = 1'b0, wdef = 1'b0, wgo_m = 1'b0;
  reg soon_tog = 1'b0, wgo_tog = 1'b0;                  // SDRAM side: 6 clocks after the go of a CPU read; at the go of a write
  initial rd_wait = 1'b0;
  wire ext_ram = ext_addr[22:21] == 2'b01;                                  // m:: bank 0 by the whole 21-bit address (bank 0 is lb's last case below)
  wire sdw = ext_wr && (ext_addr[16] || ext_m3 || ext_vid || ext_ov || ext_ram);      // a CPU write to the SDRAM (ext_ov: a writable cartridge page, F-223)
`ifdef PLANT_WAIT_WDROP
  wire post = sdw && !wbusy;                            // planted fault (bench only): a write that finds the one before still pending is dropped
`else
  wire post = (sdw || wdef) && !wbusy;                  // a write is posted when the one before it has gone; until then it is deferred (the CPU is held, its address and data stand)
`endif
  // W3 (8x): the write's take tick is also the T-state's last, so the CPU is held in that tick ("the write before has not gone"), not by the registered wdef a tick later, when the address and data are gone
`ifdef PLANT_8X_WDEF
  assign wr_wait = wdef;                                // planted fault (bench only): a deferred write holds the CPU one tick late
`else
  assign wr_wait = wdef || (TOP >= 3 && eff == 2'd3 && ext_wr && wbusy);
`endif
  // W2: the address of the CPU's access, as the job registers take it (without the boot ports' writes, which empty the buffer instead)
  wire [20:0] la = ext_ov ? ov_addr : (ext_m3 || ext_ram) ? ext_addr[20:0] : ext_vid ? {2'b10, ext_addr[18:0]} : {6'd0, ext_addr[14:0]};
  wire [1:0] lb = (ext_ov || (ext_rd && rd_b2)) ? 2'd2 : ext_m3 ? 2'd3 :
`ifdef PLANT_RAM_BANK
    ext_ram ? 2'd3 :                                          // planted fault (bench only): m: goes to bank 3
`endif
    ext_vid ? 2'd1 : 2'd0;      // a write from ext_wr is bank 0, bank 3 for added memory (F9) or bank 2 for a cartridge page; a ROM read from bank 2 is bank 2
  wire hit; wire [7:0] hit_q;                           // a CPU read above 1x whose byte is in the read buffer: no SDRAM job, the byte goes to ram_r at this edge
  reg [31:0] fill_w; reg fill_tog = 1'b0;               // SDRAM side: the word of the last CPU read, for the buffer's line
  // busy: of its terms only mv_busy can be shown to work (tests/fpga-buf.mjs, PLANT_BUF_BUSYON): hold_run, d_busy, d_rd and d_wr are spare guards, as mv_busy covers the DMA and a read never passes a pending
  // DMA job; taken out alone no bench finds a wrong byte (fpga/W2_CODE_REVIEW.md 3). Cheap and safe: kept. infl <= 0 at a hit (below) is spare too: nothing is in flight at a hit.
  ts_rdbuf rbuf(.clk(clk_mach), .mrst(mrst), .dma_go(go_dma), .w2_wr(w2_wr), .busy(hold_run || mv_busy || d_busy || d_rd || d_wr), .rd(ext_rd && rd_sd), .fast(eff != 2'd0), .post(post),
    .bank(lb), .addr(la), .wd(ext_wdata), .fill_tog(fill_tog), .fill_w(fill_w), .hit(hit), .q(hit_q));
  wire ram_load = rf_fast ? (infl && rd_ok) : (ph == 3'd5);
`ifdef PLANT_WAIT_SOON2X
  wire rd_there = (soon_tog != soon_m);                 // planted fault (bench only): 2x ends the wait at soon_tog too, before ram_r holds the byte
`else
  wire rd_there = rf_f4 ? (soon_tog != soon_m) : ram_load;   // 4x: the CPU takes rd_q itself, 10 clocks after the go; below: it takes ram_r
`endif
  // the display (R3a, fpga/R3A_BRIEF.md): it asks word by word in aligned groups of 4; the first word of a group posts one burst job (sda, sdn: the buffer it goes to), the other three are taken in the next ticks.
  // sdt says a job is there, dtk (SDRAM side) that it has been taken. The 4 words land in one of 4 buffers (dcap), dc_t toggles when the fourth is in, and they go back one a tick. Jobs are posted 4 ticks or more
  // apart and a buffer is emptied in 4 ticks, so the buffers cannot overflow. The engine's job registers are scld2_ebuf's.
  reg sdt = 1'b0; reg [16:0] sda; reg [1:0] sdn; reg dtk_m = 1'b0;
  reg dtk = 1'b0, dc_t = 1'b0, dc_m = 1'b0;
  reg [1:0] diss = 2'd0; reg [2:0] darr = 3'd0, ddrn = 3'd0; reg [1:0] dwd = 2'd0;          // lines posted, arrived, given back; the word of the line being given back
  reg [31:0] dcap [0:15] /* synthesis syn_ramstyle="distributed_ram" */;
  wire [31:0] dcq = dcap[{ddrn[1:0], dwd}];
  wire d_w0 = sc_d_addr[1:0] == 2'd0;
  assign sc_d_ack = sc_d_req && (!d_w0 || sdt == dtk_m);
`ifdef PLANT_DMAWANT
  wire sc_want = 1'b0;                                              // planted fault (bench only): the display does not raise slot_want
`else
  wire sc_want = sc_d_req;                                          // F-154: a display word wanted, from its first request to the last one taken (sdt != dtk below covers the taken one until it has its slot)
`endif
  initial begin sc_d_rvalid = 1'b0; sc_d_rdata = 32'd0; ej_tk = 1'b0; er_t = 1'b0; sp_rt = 1'b0; end
  always @(posedge clk_mach) begin
    if (sc_d_ack && d_w0) begin sda <= sc_d_addr; sdn <= diss; diss <= diss + 2'd1; sdt <= ~sdt; end
    dtk_m <= dtk;
    dc_m <= dc_t; if (dc_t != dc_m) darr <= darr + 3'd1;
    sc_d_rvalid <= darr != ddrn;
    if (darr != ddrn) begin sc_d_rdata <= dcq; dwd <= dwd + 2'd1; if (dwd == 2'd3) ddrn <= ddrn + 3'd1; end
    // a machine reset is long (1 ms, F-43): a job under way has ended before it does. The start-up door resets the SCLD 2 alone, not the port: up to a few words of a fetch come back after it, and scld2_disp
    // ignores them (fbusy 0, mode 0); a new fetch needs a mode write and a line start, long after
    if (mrst || !rst_sd_n) begin diss <= 2'd0; darr <= 3'd0; ddrn <= 3'd0; dwd <= 2'd0; sc_d_rvalid <= 1'b0; end
  end
  always @(posedge clk_mach) begin
    rq_rd <= ext_rd && rd_sd && !hit; rq_wr <= post || w2_wr;
// (The DMA terms of rq_fg are a guard for a case the CPU's hold already rules out, a CPU read and a mover job in one tick. The planted fault takes them out together with !d_want and dfirst below, and is found by
// those two: it does not show that this term alone would be caught.)
`ifdef PLANT_WAIT_DMAOVER
    rq_fg <= ext_rd && rd_sd && !hit;                             // planted fault (bench only): a read overtakes a DMA write
`else
    rq_fg <= ext_rd && rd_sd && !hit && !d_rd && !d_wr;
`endif
    wgo_m <= wgo_tog; soon_m <= soon_tog;
    if (!rst_sd_n) begin wbusy <= 1'b0; wdef <= 1'b0; end
    else begin
      if (post) wbusy <= 1'b1; else if (wgo_tog != wgo_m) wbusy <= 1'b0;
      if (mrst) wdef <= 1'b0; else if (sdw && wbusy) wdef <= 1'b1; else if (!wbusy) wdef <= 1'b0;
    end
    if (mrst || !rst_sd_n) rd_wait <= 1'b0; else if (ext_rd) rd_wait <= rd_sd && eff != 2'd0 && !hit; else if (rd_there) rd_wait <= 1'b0;
    if (ext_rd && rd_sd) begin rf_fast <= eff != 2'd0; rf_f4 <= (TOP >= 2) && eff[1] && !hit; end      // a buffer hit: the CPU takes ram_r at 4x too
    addr_m <= w2_wr ? w2_addr : la; wd_m <= w2_wr ? w2_data : ext_wdata;
    bank_m <= w2_wr ? (w2_tape ? 2'd1 : 2'd2) : lb;
    drq_rd <= d_rd; drq_wr <= d_wr; da_m <= d_addr; db_m <= d_bank; dww_m <= d_wword; dwm_m <= d_wmask; slot_want <= dwant_sd || sc_want;
    if (ph == 3'd5 || d_mode[0]) begin d_q <= drd_q; d_ok <= d_mode[0] ? drd_tog : drd_ok; end    fast_m <= eff != 2'd0; f4_m <= (TOP >= 2) && eff[1]; f8_m <= (TOP >= 3) && eff == 2'd3;
    `ifdef PLANT_SPD_SLOT1X
    slot_m <= (ph == 3'd1);                                                // planted fault (bench only): refresh on the 1x slot at speed
`else
    slot_m <= fast_m ? rslot_ev : (ph == 3'd1);
`endif
    free_m <= mrst || (hold_run && fast_m) || sc_hold; gapclr_m <= gap_clr;      // F-166: sc_hold, not hold_run, at 1x: the DMA's hold keeps its timing there
    if (t_req) begin treq_tog <= ~treq_tog; ta_m <= t_addr; tw_m <= t_wdata; tw_we <= t_we; end
    if (rq_rd) cnt_rd <= cnt_rd + 32'd1;
    if (rq_wr) cnt_wr <= cnt_wr + 32'd1;
    if (rq_rd) infl <= 1'b1;
    if (ram_load) begin       // a read posted at 1x: the edge that starts phase 6; above 1x: on arrival (rd_ok), 2x takes ram_r at T80's edge, 4x takes rd_q itself
      ram_r <= rd_q;
      if (infl && !rd_ok) late_cnt <= late_cnt + 16'd1;
      infl <= 1'b0;
    end
    if (hit) begin ram_r <= hit_q; infl <= 1'b0; end      // W2: after the load above: the byte of a buffer hit (no job: nothing is in flight)
    ready_m <= sd_ready; cnt_ref <= ref_sd; gap_max <= gap_sd;
    done_d <= done_tog; t_done <= done_tog; if (done_tog != done_d) t_q <= tq_sd;
  end
  initial begin cnt_rd = 0; cnt_wr = 0; late_cnt = 0; ready_m = 0; t_done = 0; t_q = 0; ram_r = 0; end
  // ---------------------------------------------------------------- SDRAM side
  reg rst /* synthesis syn_preserve=1 */ = 1'b1; always @(posedge clk_sd) rst <= !rst_sd_n;      // F-233: a register of this clock: the machine clock's own one stands far off and had one SDRAM clock to reach everything here
  reg rd_d = 1'b0, wr_d = 1'b0, slot_d = 1'b0;
  // W1 (3.2): c_want: a CPU job (a write, or a read) is in c_*; c_pend: it may go (c_want and no blocker). A read that arrives while a write is there waits in r_* and follows it: a pending write always goes first.
  reg c_pend = 1'b0, c_want = 1'b0, c_wr; reg [20:0] c_addr; reg [1:0] c_bank; reg [7:0] c_wd;
  reg r_pend = 1'b0; reg [20:0] r_addr; reg [1:0] r_bank;
  // W1 (3.3), above 1x only: ovd: the refresh is overdue (it goes on any free clock, before the CPU and the DMA); yld: the last job was the CPU's and a display word waits (the display takes the next job). last_c: that last job (the CPU's or the DMA's).
  reg fast_s = 1'b0, ovd = 1'b0, yld = 1'b0, last_c = 1'b0, rsel = 1'b0;
  reg d_want = 1'b0;
  reg d_pend = 1'b0, d_isw, drd_d = 1'b0, dwr_d = 1'b0; reg [20:0] d_a; reg [1:0] d_b; reg [31:0] d_ww; reg [3:0] d_wm;
  reg s_pend = 1'b0; reg t_seen = 1'b0;           // t_seen: the second user's request toggle, as last taken
  reg [3:0] own = 4'd0;                          // the job in the engine: 0 CPU read, 1 CPU write, 2 refresh, 3 second user read, 4 second user write, 5 DMA read, 6 DMA write, 7 display read, 8 engine read, 9 engine write, 10 sprite read
  // the non-CPU slot's users after the refresh, chosen and held one clock before the slot: 1 the tape, 2 the display, 3 the engine, 4 the sprites (0 none). Registers, so the job fields see one choice on every clock of the slot.
  // The order: tape, sprites, display, engine (a sprite row must still be composed after it arrives; R2).
  reg sp_tk = 1'b0;
  wire d_wait = (sdt != dtk), e_wait = (ej_t != ej_tk), p_wait = (sp_t != sp_tk);
  reg [2:0] u_sel = 3'd0; reg u_any /* synthesis syn_preserve=1 */ = 1'b0; reg u_we; reg [10:0] u_row; reg [7:0] u_col; reg [1:0] u_lane; reg [7:0] u_wb; reg u_bl = 1'b0; reg [1:0] u_bn;      // u_bl: the slot's user is the display or the engine, whose jobs are bursts; u_bn: the display's buffer
  wire idle, ref_due, ref_due_nx, ref_over, at6, rvalid; wire [31:0] rdata; wire [7:0] rbyte = rdata[8 * c_addr[1:0] +: 8];
  always @(posedge clk_mach) d_busy <= d_want;      // F10 (F-98): the machine side's copy (a registered path, as every one between the clocks)
  wire t_pending = (treq_tog != t_seen);
  wire t_first = t_pending && !yld;                       // W1: under yield the next job is the display's
`ifdef BENCH_JAM
  // bench only (not a fault): the CPU's job is held back a pseudo-random while (0 to 47 SDRAM clocks a read or write), so that the CPU really waits at every speed; the fast go is off
  reg [15:0] lf = 16'hACE1; reg [5:0] jc = 6'd0; wire [5:0] jv = (lf[5:0] < 6'd48) ? lf[5:0] : {1'b0, lf[4:0]};
  always @(posedge clk_sd) if ((rq_rd && !rd_d) || (rq_wr && !wr_d)) begin lf <= {lf[14:0], lf[15] ^ lf[13] ^ lf[12] ^ lf[10]}; jc <= fast_s ? jv : 6'd0; end else if (jc != 6'd0) jc <= jc - 6'd1;
  wire jam = ((rq_rd && !rd_d) || (rq_wr && !wr_d)) ? (fast_s && jv != 6'd0) : (jc != 6'd0);
`else
  wire jam = 1'b0;
`endif
  wire blk = ovd || yld;
  wire slot_ev = free_m || (slot_m && !slot_d);
  wire arr_w = rq_wr && !wr_d, arr_r = rq_rd && !rd_d;
  wire d_new = (drq_rd && !drd_d) || (drq_wr && !dwr_d);
`ifdef BENCH_DJAM
  // bench only (not a fault): a DMA word job is held back a pseudo-random while (0 to 47 SDRAM clocks), so that the hold's end finds the DMA's last word pending
  reg [15:0] dlf = 16'h1D2B; reg [5:0] djc = 6'd0; wire [5:0] djv = (dlf[5:0] < 6'd48) ? dlf[5:0] : {1'b0, dlf[4:0]};
  always @(posedge clk_sd) if (d_new) begin dlf <= {dlf[14:0], dlf[15] ^ dlf[13] ^ dlf[12] ^ dlf[10]}; djc <= fast_s ? djv : 6'd0; end else if (djc != 6'd0) djc <= djc - 6'd1;
  wire djam = d_new ? (fast_s && djv != 6'd0) : (djc != 6'd0);
`else
  wire djam = 1'b0;
`endif

  reg f4_s = 1'b0, f8_s = 1'b0;                             // 4x or 8x, and 8x, seen by the SDRAM side
  // W3 (8x): a CPU write that arrives while a DMA job waits must go after it (a write posted before the DMA's job still goes first): at 8x the hold ends about as near the DMA's last word as that word can be late
  reg wafter = 1'b0;
  wire wblk = arr_w ? (d_want || d_new) : wafter;
  // the fast go (4x only): the read is taken in the clock after it is registered, straight from the machine-domain fields addr_m and bank_m.
  // 4X-2: rq_rd (a machine-domain register) has one SDRAM clock to reach the engine's job latches, so it joins at the last level: every signal below is first made as if there were no fast go
  // (the ...0 wires, SDRAM-domain only, kept) and as if there were one (the ...1 wires), and fgo chooses. Same values as before on every clock.
  wire fge /* synthesis syn_keep=1 */ = (TOP >= 2) && f4_s && !rd_d && !c_want && !blk
`ifndef PLANT_WAIT_DMAOVER
    && !d_want
`endif
`ifdef BENCH_JAM
    && 1'b0
`endif
    ;
  wire fgo = fge && rq_fg;
  wire cpu0 /* synthesis syn_keep=1 */ = c_pend && idle;
  wire dma0 /* synthesis syn_keep=1 */ = !c_pend && d_pend && idle;
  reg dmode_s = 1'b0; always @(posedge clk_sd) dmode_s <= d_mode[1];                       // F10 (F-98): a small piece above 1x defers the refresh until it ends (under 40 ticks, far inside F-46's margin)
  // F-233: a slot job is there, whatever the CPU and the DMA do (want1: registers of this clock only; the engine being idle is not in it). want0 adds that neither of them goes first. go_e needs only want1:
  // with c_pend or d_pend it is high anyway (d_pend through want0 to the engine's job counter was the release build's worst path, 0.081 ns). The same functions.
  wire want2 = s_pend && (rsel || u_any);
`ifdef PLANT_SPD_REFDEF
  wire want1 /* synthesis syn_keep=1 */ = want2;                              // planted fault (bench only): the refresh is not deferred for a short piece
`else
`ifdef PLANT_WAIT_SHORTBLK
  wire want1 /* synthesis syn_keep=1 */ = want2 && !dmode_s;                  // planted fault (bench only): a short piece holds back an overdue refresh and a yielded display job
`else
  wire want1 /* synthesis syn_keep=1 */ = want2 && (!dmode_s || blk);         // blk: a short DMA piece does not hold back a job the piece itself waits behind
`endif
`endif
  wire want0 /* synthesis syn_keep=1 */ = !c_pend && !d_pend && want1;
  // C6 (F-165): the job's address is chosen by c_pend and d_pend alone. The latches are used only after a go, and at a go without fgo the job is the CPU's if c_pend, else the DMA's if d_pend,
  // else the slot's (a refresh uses no address). The slot's conditions (dmode_s, s_pend, u_any, idle) belong to go and dot0 only: never put them back in these selects.
  // W1: rsel, "the slot's job is a refresh", takes ref_due's place: due and in its slot (the fetch's first refresh row, a hold, a stop), or overdue; a register, as ref_due was. A blocked CPU or DMA job has c_pend, d_pend 0, so the selects know nothing of ovd and yld.
  // R1 (F-180): kind0 and own0 are chosen the same way (k_l and own load only at a go): CPU if c_pend, else DMA if d_pend, else a refresh if ref_due, else the slot's user. u_any = (u_sel != 0), a register, so slot0 has one wire for "someone waits".
  wire slot0 /* synthesis syn_keep=1 */ = want0 && idle;
  wire go0 /* synthesis syn_keep=1 */ = cpu0 || dma0 || slot0;
  // R2 timing: the engine takes a job only while it is idle (go && idle_r in ts_sdram), so its go need not ask: idle stays out of the arbitration in front of idle_r (that loop was the worst path, 0.003 ns)
  wire go_e /* synthesis syn_keep=1 */ = c_pend || d_pend || want1;
  wire dot0 /* synthesis syn_keep=1 */ = slot0 && !rsel;
  wire [1:0] ukind = (u_sel == 3'd1) ? {1'b0, u_we} : (u_sel == 3'd3 && u_we) ? 2'd3 : 2'd0;
  wire [1:0] kind0 /* synthesis syn_keep=1 */ = c_pend ? {1'b0, c_wr} : d_pend ? (d_isw ? 2'd3 : 2'd0) : rsel ? 2'd2 : ukind;
  wire [1:0] kind1 /* synthesis syn_keep=1 */ = idle ? {1'b0, c_pend && c_wr} : ukind;
  wire [1:0] bank0 /* synthesis syn_keep=1 */ = c_pend ? c_bank : d_pend ? d_b : 2'd1;
  wire [1:0] bank1 /* synthesis syn_keep=1 */ = c_pend ? c_bank : bank_m;
  wire [10:0] row0 /* synthesis syn_keep=1 */ = c_pend ? c_addr[20:10] : d_pend ? d_a[20:10] : u_row;
  wire [10:0] row1 /* synthesis syn_keep=1 */ = c_pend ? c_addr[20:10] : addr_m[20:10];
  wire [7:0] col0 /* synthesis syn_keep=1 */ = c_pend ? c_addr[9:2] : d_pend ? d_a[9:2] : u_col;
  wire [7:0] col1 /* synthesis syn_keep=1 */ = c_pend ? c_addr[9:2] : addr_m[9:2];
  wire [1:0] lane0 /* synthesis syn_keep=1 */ = c_pend ? c_addr[1:0] : u_lane;
  wire [1:0] lane1 /* synthesis syn_keep=1 */ = c_pend ? c_addr[1:0] : addr_m[1:0];
  wire [7:0] wbyte0 /* synthesis syn_keep=1 */ = c_pend ? c_wd : u_wb;
  wire [3:0] uown = (u_sel == 3'd1) ? (u_we ? 4'd4 : 4'd3) : (u_sel == 3'd2) ? 4'd7 : (u_sel == 3'd4) ? 4'd10 : u_we ? 4'd9 : 4'd8;
  wire [3:0] own0 /* synthesis syn_keep=1 */ = c_pend ? (c_wr ? 4'd1 : 4'd0) : d_pend ? (d_isw ? 4'd6 : 4'd5) : rsel ? 4'd2 : uown;
  wire [3:0] own1 /* synthesis syn_keep=1 */ = (c_pend && c_wr) ? 4'd1 : 4'd0;
  // the display's and the engine's jobs are 4-word bursts (never in row0, col0, idle or go: F-165, F-180); not with the fast go, which is the CPU's
  wire burst0 /* synthesis syn_keep=1 */ = !c_pend && !d_pend && !rsel && u_bl;
  wire burst = !fgo && burst0;
  reg eh = 1'b0, rb_h = 1'b0;                                           // the half of the engine's buffer of the job under way; rb_h: of the words now coming back
  reg sh = 1'b0, rb_sh = 1'b0;                                          // the same for the sprites' row buffer
  // timing (R3b): eh, like bo, is written a clock after the engine's go (the slot's choice to its clock enable had 0.007 ns). ej_h still stands in that clock. ts_sdram takes a
  // write's first word from the buffer in the clock after that (bword 0 stands with the new eh), and a read's words come later still, so no word sees the half a clock late
  reg eh_go = 1'b0;
  wire [1:0] bword, rb_k; wire rb_v;
  // whose words are coming back (bo, set at the go of a slot job: 0 the engine, 1 the display, 2 the sprites; rb_o follows it a clock behind, as rb_h does), and for the display the buffer
  reg [1:0] bo = 2'd0, rb_o = 2'd0; reg [1:0] dbn, rb_bn; reg [2:0] bo_go = 3'd0;
`ifdef R3A_OWNER
  wire [1:0] rb_own = bo_go[0] ? 2'd1 : bo_go[1] ? 2'd0 : bo_go[2] ? 2'd2 : bo;      // planted fault (bench only): the owner of the job now under way, not of the words coming back
`else
  wire [1:0] rb_own = rb_o;
`endif
  wire rb_disp = rb_own == 2'd1, rb_spr = rb_own == 2'd2;
  assign sp_rwe = rb_v && rb_spr;
  assign sp_wa = {rb_sh, rb_k};
  assign sd_wa = {eh, bword};
`ifdef R3A_EWE
  assign sd_rwe = rb_v;                                                  // planted fault (bench only): the display's words go into the engine's buffer too
`else
  assign sd_rwe = rb_v && !rb_disp && !rb_spr;
`endif
  always @(posedge clk_sd) if (rb_v && rb_disp) dcap[{rb_bn, rb_k}] <= rdata;
`ifdef EB_HALF
  assign sd_ra = {eh_go ? ej_h : eh, rb_k};                             // planted fault (bench only): the half of the job now under way (undelayed), not of the words coming back
`else
  assign sd_ra = {rb_h, rb_k};
`endif
  assign sd_rd = rdata;
  wire cpu_go = fgo ? idle : cpu0;
  wire dma_go = !fgo && dma0;
  wire slot_go = !fgo && slot0;
  wire go = fgo ? idle : go0;
  wire do_t = !fgo && dot0;
  wire [1:0] kind = fgo ? kind1 : kind0;
  wire [1:0] bank = fgo ? bank1 : bank0;
  wire [10:0] row = fgo ? row1 : row0;
  wire [7:0] col = fgo ? col1 : col0;
  wire [1:0] lane = fgo ? lane1 : lane0;
  wire [7:0] wbyte = fgo ? c_wd : wbyte0;
  assign dbg_slot = s_pend; assign dbg_slot_lost = s_pend && !idle;             // bench figures: a slot, and a slot that found the engine busy
  assign dbg_rd_load = rvalid && own == 4'd0;
  // the CPU's job (3.2): a write goes straight into c_*; a read too if c_* is free, else it waits in r_* and is loaded when c_* is free again
  wire load_r = !c_want && r_pend && !arr_w;
  wire c_load = arr_w || (arr_r && !c_want) || load_r;
  wire want_n = (c_want || c_load) && !cpu_go;
  wire dwant_n = (d_want || d_new) && !dma_go;
  // review 3 (above 1x): a DMA job pending or arriving goes before a CPU read; an older posted write still goes before the DMA
`ifdef PLANT_WAIT_DMAOVER
  wire dfirst = 1'b0;                                                   // planted fault (bench only): a read overtakes a DMA write
`else
  wire dfirst = fast_s && dwant_n;
`endif
  wire rdjob = c_load ? !arr_w : !c_wr;                                 // the job in c_* after this edge is a read
`ifdef PLANT_WAIT_EARLY
  reg [3:0] go_cnt = 4'd0; always @(posedge clk_sd) go_cnt <= (go && idle) ? 4'd1 : (go_cnt == 4'd0) ? 4'd0 : go_cnt + 4'd1;
`endif
`ifdef PLANT_WAIT_OVERTAKE
  reg pl_w = 1'b0; reg [20:0] pl_a; reg [1:0] pl_b;
`endif
  always @(posedge clk_sd) begin
    rd_d <= rq_rd; wr_d <= rq_wr; slot_d <= slot_m; f4_s <= f4_m; f8_s <= f8_m;
`ifdef PLANT_8X_WPASS
    wafter <= 1'b0;                                                // planted fault (bench only): a write passes a DMA's last word
`else
    wafter <= f8_s && wblk && (want_n || arr_w);
`endif
    fast_s <= fast_m;
    drd_d <= drq_rd; dwr_d <= drq_wr;
`ifdef PLANT_DMAWANT
    dwant_sd <= ref_due || t_pending;                             // planted fault (bench only): the display does not raise slot_want
`else
    dwant_sd <= ref_due || t_pending || p_wait || d_wait;         // F-154: refresh, tape, sprites, display; the engine never
`endif
    u_sel <= t_first ? 3'd1 : p_wait ? 3'd4 : d_wait ? 3'd2 : e_wait ? 3'd3 : 3'd0; u_any <= t_pending || p_wait || d_wait || e_wait;
    u_we <= t_first ? tw_we : (p_wait || d_wait) ? 1'b0 : ej_we;
    u_bl <= !t_first && (p_wait || d_wait || e_wait);
`ifdef R3A_BUFNO
    u_bn <= 2'd0;                                            // planted fault (bench only): every job into buffer 0
`else
    u_bn <= sdn;
`endif
    u_row <= t_first ? ta_m[20:10] : p_wait ? {2'b10, sp_line[14:6]} : d_wait ? {2'b10, sda[16:8]} : {2'b10, ej_line[14:6]};
    u_col <= t_first ? ta_m[9:2] : p_wait ? {sp_line[5:0], 2'b00} : d_wait ? sda[7:0] : {ej_line[5:0], 2'b00};
    u_lane <= t_first ? ta_m[1:0] : 2'd0; u_wb <= tw_m;
    rb_h <= eh;                                              // every clock, beside rdata: the last word lands after the next job's go
    rb_o <= bo; rb_bn <= dbn; rb_sh <= sh;
    if (rb_v && rb_k == 2'd3) begin if (rb_disp) dc_t <= ~dc_t; else if (rb_spr) sp_rt <= ~sp_rt; else er_t <= ~er_t; end      // the edge that writes the fourth word into the buffer
    // W1 (3.3): above 1x the tape, the display and the engine take any free clock; the refresh keeps its slot (at 1x everything does), unless overdue
    s_pend <= slot_ev || ovd || (fast_s && (t_pending || p_wait || d_wait || e_wait));
`ifdef PLANT_WAIT_NOOVD
    ovd <= 1'b0;                                                  // planted fault (bench only): the overdue refresh off
`else
    ovd <= fast_s && ref_over;
`endif
`ifdef PLANT_WAIT_NOYIELD
    yld <= 1'b0;                                                  // planted fault (bench only): yield stuck at 0
`else
    yld <= fast_s && last_c && (d_wait || p_wait);
`endif
    rsel <= ovd || (!yld && ref_due_nx && slot_ev);
    if (rst) begin c_pend <= 1'b0; c_want <= 1'b0; r_pend <= 1'b0; d_pend <= 1'b0; d_want <= 1'b0; last_c <= 1'b0; end
    else begin
      if (drq_rd && !drd_d) begin d_isw <= 1'b0; d_a <= da_m; d_b <= db_m; drd_ok <= 1'b0; end
      if (drq_wr && !dwr_d) begin d_isw <= 1'b1; d_a <= da_m; d_b <= db_m; d_ww <= dww_m; d_wm <= dwm_m; end
      d_want <= dwant_n; d_pend <= dwant_n && !blk && !djam && !(jam && want_n && !rdjob);      // (jam: bench only) a held write stays before the DMA
      if (c_load) begin c_wr <= arr_w; c_addr <= load_r ? r_addr : addr_m; c_bank <= load_r ? r_bank : bank_m; end
      if (arr_w) c_wd <= wd_m;
      c_want <= want_n; c_pend <= want_n && !blk && !jam && !((rdjob || (wblk && f8_s)) && dfirst);
      if (load_r) r_pend <= 1'b0;
      if (arr_r && c_want) begin r_pend <= 1'b1; r_addr <= addr_m; r_bank <= bank_m; end
      if (arr_r) rd_ok <= 1'b0;
`ifdef PLANT_WAIT_OVERTAKE
      // planted fault (bench only): a read that finds a write pending goes first; the write follows it
      if (arr_r && c_want && c_wr && !cpu_go) begin r_pend <= 1'b0; pl_w <= 1'b1; pl_a <= c_addr; pl_b <= c_bank; c_wr <= 1'b0; c_addr <= addr_m; c_bank <= bank_m; end
      if (pl_w && !c_want) begin pl_w <= 1'b0; c_want <= 1'b1; c_pend <= !blk; c_wr <= 1'b1; c_addr <= pl_a; c_bank <= pl_b; end
`endif
      if (go) begin
        own <= fgo ? own1 : own0;
        last_c <= cpu_go || dma_go;          // review 5: yield counts the DMA's jobs as it counts the CPU's
      end
      if (cpu_go && !fgo && c_wr) wgo_tog <= ~wgo_tog;          // the write has gone (W1 3.2)
`ifdef PLANT_WAIT_EARLY
      if (go_cnt == 4'd5 && own == 4'd0) soon_tog <= ~soon_tog;  // planted fault (bench only): soon_tog one clock early
`else
      if (at6 && own == 4'd0) soon_tog <= ~soon_tog;            // W1 (3.1): the byte is in rd_q 4 clocks after this
`endif
      if (do_t && u_sel == 3'd1) t_seen <= treq_tog;                  // 4X-2: cpu_go and do_t are only ever high with go
      tw_gone <= do_t && u_sel == 3'd1 && tw_we;                    // timing: a write of this port's user says it is done a clock after its go (the slot's choice was on the worst path to done_tog)
      if (tw_gone) done_tog <= ~done_tog;                           // no read of this user's can come back in that clock: the job under way is the write
      if (do_t && u_sel == 3'd2) begin dtk <= sdt; dbn <= u_bn; end
      if (do_t && u_sel == 3'd3) ej_tk <= ej_t;
      eh_go <= do_t && u_sel == 3'd3;
      if (eh_go) eh <= ej_h;
      if (do_t && u_sel == 3'd4) sp_tk <= sp_t;
      // timing: sh, like eh, a clock after the go (the slot's choice to its clock enable had 0.148 ns). sp_b stands until the job's fourth word (sp_rt), and no word comes that soon
      if (bo_go[2]) sh <= sp_b;
      // timing (G): the words' owner is written a clock after the go (the slot's choice to its clock enable was the worst path). rb_o, a clock behind it, changes one clock later than
      // it did: the last word of the job before, which may land after this go, still finds its owner, and the new job's first word comes several clocks after that
      bo_go <= {do_t && u_sel == 3'd4, do_t && u_sel == 3'd3, do_t && u_sel == 3'd2};
      if (bo_go[0]) bo <= 2'd1;
      if (bo_go[1]) bo <= 2'd0;
      if (bo_go[2]) bo <= 2'd2;
      if (rvalid) begin
        if (own == 4'd0) begin rd_q <= rbyte; rd_ok <= 1'b1; fill_w <= rdata; fill_tog <= ~fill_tog; end
        if (own == 4'd5) begin drd_q <= rdata; drd_ok <= 1'b1; drd_tog <= ~drd_tog; end
        if (own == 4'd3) begin tq_sd <= rdata[8 * ta_m[1:0] +: 8]; done_tog <= ~done_tog; end
      end
    end
    if (rst) begin dtk <= sdt; ej_tk <= ej_t; sp_tk <= sp_t; u_sel <= 3'd0; u_any <= 1'b0; u_bl <= 1'b0; end
  end
  assign ram_q = ram_r;                                    // 1x and 2x (F-119: the 4x byte is no longer multiplexed here: fast_q goes to the last multiplexer of the CPU's data bus, ts_machine di_hdl)
  // 4X-2: at 4x each reader of the late byte (T80, the snoop, the doors) has its own copy of rd_q, loaded together and always equal, so each can be placed by its reader: the byte travels there in the
  // SDRAM clock that loads it (from rdata), not in the one clock T80 has to take it. Kept apart by syn_preserve; not built below 4x.
  generate if (TOP >= 2) begin : g_rq
    reg [7:0] qs /* synthesis syn_preserve=1 */; reg [7:0] qd /* synthesis syn_preserve=1 */;
    always @(posedge clk_sd) if (!rst && rvalid && own == 4'd0) begin qs <= rbyte; qd <= rbyte; end
    assign fast_q = {qd, qs, rd_q};
  end else begin : g_norq
    assign fast_q = {3{rd_q}};
  end endgenerate
  assign fast4 = (TOP >= 2) && rf_f4;               // 4x: the SDRAM-domain register itself, taken by T80's data input in one SDRAM period (F-97, F-119); chosen per read (W1)
  ts_sdram #(INIT_WAIT, REFI) eng(.clk(clk_sd), .rst(rst), .go(fgo || go_e), .kind(kind), .bank(bank), .row(row), .col(col), .lane(lane), .wbyte(wbyte), .wword(d_ww), .wmask(d_wm), .burst(burst), .sd_wq(sd_wq), .sd_wm(sd_wm), .bword(bword), .rb_v(rb_v), .rb_k(rb_k),
    .idle(idle), .ready(sd_ready), .rvalid(rvalid), .rdata(rdata), .ref_due(ref_due), .ref_due_nx(ref_due_nx), .ref_over(ref_over), .at6(at6), .ref_cnt(ref_sd), .gap_max(gap_sd), .gap_clr(gapclr_m),
    .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(dq_i));
endmodule

// ts_rdbuf (W2, fpga/MEMORY_WAIT_DESIGN.md 3.5; F-181): 32 lines of 4 bytes (one SDRAM word), direct-mapped, in LUT RAM, in front of the CPU's reads of SDRAM banks 0, 2 and 3. Never bank 1 (video memory: the
// engine and the DMA write there). Index: byte address bits 6:2; tag: the bank and address bits 20:7, so bank switching needs nothing. Machine clock only.
//   read   (rd: the one tick of a CPU read of the SDRAM) above 1x: hit and q in the same tick. A miss above 1x notes the line; its word is written when it arrives (fill_tog, fill_w from the SDRAM side),
//          if the buffer was on at the read and nothing has emptied it and no write has been posted since. At 1x: no hit, no fill.
//   write  (post: the tick the port takes a CPU write, at any speed): a present line's byte is updated, one tick later.
//   flush  a 32-tick sweep writes the empty tag (bank 1 with address bit 20 = 0: the CPU never reads it) at every machine reset, power-on included (LUT RAM starts at 0, which is a valid tag), at every DMA go
//          and at a boot port's write to bank 2 (w2_wr). Off until the sweep has ended and, one tick before the read, no DMA hold ran, the movers were idle and no DMA job was pending (busy).
// FPGA: 24 RAM16 (8 for the tags, 16 for the bytes), a 16-bit compare, a 6-bit sweep counter, about 50 flip-flops; no block RAM.
module ts_rdbuf (
  input clk, input mrst, input dma_go, input w2_wr, input busy,
  input rd, input fast, input post, input [1:0] bank, input [20:0] addr, input [7:0] wd,
  input fill_tog, input [31:0] fill_w,
  output hit, output [7:0] q
);
  localparam [15:0] EMPTY = {2'b01, 14'd0};
  reg [15:0] tag [0:31] /* synthesis syn_ramstyle="distributed_ram" */;
  reg [7:0] d0 [0:31] /* synthesis syn_ramstyle="distributed_ram" */;
  reg [7:0] d1 [0:31] /* synthesis syn_ramstyle="distributed_ram" */;
  reg [7:0] d2 [0:31] /* synthesis syn_ramstyle="distributed_ram" */;
  reg [7:0] d3 [0:31] /* synthesis syn_ramstyle="distributed_ram" */;
  integer i;
  initial for (i = 0; i < 32; i = i + 1) begin tag[i] = 16'd0; d0[i] = 8'd0; d1[i] = 8'd0; d2[i] = 8'd0; d3[i] = 8'd0; end      // as the chip's LUT RAM starts
  wire [4:0] idx = addr[6:2];
  wire [15:0] want = {bank, addr[20:7]};
  wire [15:0] have = tag[idx];
`ifdef PLANT_BUF_NOBANK
  wire same = have[13:0] == want[13:0];                          // planted fault (bench only): the tag without its bank bits
`else
  wire same = have == want;
`endif
`ifdef PLANT_BUF_VIDEO
  wire may = 1'b1;                                               // planted fault (bench only): video memory buffered
`else
  wire may = bank != 2'd1;
`endif
`ifdef PLANT_BUF_NOSWEEP
  reg [5:0] sw = 6'd32;                                          // planted fault (bench only): no sweep at power-on or at a reset
  wire flush = dma_go || w2_wr;
`else
  reg [5:0] sw = 6'd0;
`ifdef PLANT_BUF_NOFLUSH
  wire flush = mrst || w2_wr;                                    // planted fault (bench only): no flush at a DMA
`else
  wire flush = mrst || dma_go || w2_wr;
`endif
`endif
  wire sweeping = !sw[5];
  reg on = 1'b0;
`ifdef PLANT_BUF_BUSYON
  always @(posedge clk) on <= 1'b1;                              // planted fault (bench only): the buffer on while the movers are busy
`else
  always @(posedge clk) on <= !busy;
`endif
  wire open = on && !sweeping && fast && may;
  assign hit = rd && open && same;
  assign q = addr[1] ? (addr[0] ? d3[idx] : d2[idx]) : (addr[0] ? d1[idx] : d0[idx]);
  // the line being filled
  // Spare guards (W2_CODE_REVIEW.md 3; kept, each cheap and safe). Three keep a fill that meets a flush out, and any one is enough, so none can be shown alone: fp cleared by the flush, !flush && !sweeping in
  // fill, and the sweep going before a fill at the tag write. PLANT_BUF_LATEFILL takes out all three, and the bench finds it. "A post cancels a fill" never happens in any run (the fill lands before the CPU's
  // next access), so no planted fault shows it.
  reg fp = 1'b0; reg [4:0] fidx; reg [15:0] ftag; reg fm1 = 1'b0, fm2 = 1'b0;
`ifdef PLANT_BUF_LATEFILL
  wire fill = fp && (fm1 != fm2) && !post;                       // planted fault (bench only): a fill after a flush: three guards out (no cancel at the flush, fill not held off by flush or sweep, the fill goes before the sweep)
`else
  wire fill = fp && (fm1 != fm2) && !post && !flush && !sweeping;
`endif
  // a write's update, one tick after its post
  reg upd = 1'b0; reg [4:0] uidx; reg [1:0] ul; reg [7:0] ub;
  always @(posedge clk) begin
    if (flush) sw <= 6'd0; else if (sweeping) sw <= sw + 6'd1;
    fm1 <= fill_tog; fm2 <= fm1;
    if (rd) begin fp <= open && !same; fidx <= idx; ftag <= want; end
    else if (fm1 != fm2) fp <= 1'b0;
`ifdef PLANT_BUF_LATEFILL
    if (post) fp <= 1'b0;
`else
    if (post || flush) fp <= 1'b0;
`endif
`ifdef PLANT_BUF_NOUPD
    upd <= 1'b0;                                                 // planted fault (bench only): a write does not update a present line
`else
    upd <= post && same;
`endif
    uidx <= idx; ul <= addr[1:0]; ub <= wd;
  end
  wire tw = sweeping || fill;
`ifdef PLANT_BUF_LATEFILL
  wire ts = !fill;
`else
  wire ts = sweeping;                                            // the sweep goes before a fill
`endif
  wire [4:0] ta = ts ? sw[4:0] : fidx;
  always @(posedge clk) if (tw) tag[ta] <= ts ? EMPTY : ftag;
  wire [4:0] da = upd ? uidx : fidx;
  wire [31:0] din = upd ? {4{ub}} : fill_w;
  wire [3:0] dwe = upd ? (4'd1 << ul) : {4{fill}};
  always @(posedge clk) begin
    if (dwe[0]) d0[da] <= din[7:0];
    if (dwe[1]) d1[da] <= din[15:8];
    if (dwe[2]) d2[da] <= din[23:16];
    if (dwe[3]) d3[da] <= din[31:24];
  end
endmodule
