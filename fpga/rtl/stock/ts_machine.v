// ts_machine: the stock TS2068 around T80s (F4_BRIEF.md 4). One clock domain: `clk` with the clock enable `tick` (one master tick of 28.224 MHz, 8 a
// T-state); only rising edges. The CPU's clock enable is phase 7 of a T-state unless the SCLD stops it (ts_contend). Memory and ports as the JS machine has them.
// Outside memory (ROM images, RAM $8000-$FFFF) is the port of F4_BRIEF.md 4.3 / F-30: a read starts at phase 0 of the RD row and must arrive by phase 6, a
// write is posted at phase 6. Under TRACE_BENCH (simulation only) the bench port group of section 7.2 is added; in a build it is absent.
module ts_machine #(parameter TOP = 2, SCLD2 = 0, SC_TOP = 3) (
  input  clk, input tick, input rst,
  output [22:0] ext_addr, output ext_rd, output ext_wr, output [7:0] ext_wdata, input [7:0] ext_rdata, input [23:0] ext_fq, input ext_fsel,
  // picture: one pixel every 2 ticks, all 896 columns x 262 lines (blanking is F5's); pix_c: bit 3 BRIGHT, 2 G, 1 R, 0 B. Column = 4 x T in the line + phase / 2.
  output pix_valid, output [8:0] pix_line, output [9:0] pix_col, output [3:0] pix_c,
  output frame_start,                      // high in the tick at video T 0, phase 0
  input  [39:0] keys_n,                    // row r (address line A8 + r) in bits 5r..5r+4 = KB0..KB4; 0 = key down
  input  ear,                              // tape in; 1 with nothing plugged in
  input  [7:0] joy0_n, input [7:0] joy1_n, // AY port A inputs for the two sticks, 0 = active
  output speaker, output mic,              // $FE bits 4 and 3 as last written
  output [9:0] ay_mix,                     // JT49's summed output
  // F5 part 6: the screen dump (through the display RAM's port B in phases 4 and 5, ts_mem), the address of the last M1 fetch (the report's PC), and the phase, $FF and the border for the report
  input  dump_req, input [13:0] dump_addr, output [7:0] dump_q, output dump_ack, output reg [15:0] m1_addr, output [2:0] ph_o, output [7:0] ff_o, output [2:0] border_o,
  // F7 (F-60) the outside ports: io_wr (one tick, a port write), io_addr (the low address byte) and io_wdata; while xio_sel is 1 an IORQ read takes xio_q instead of the stock port byte. Tie xio_sel 0: the machine is exactly F4's.
  output io_wr, output [7:0] io_addr, output [7:0] io_wdata, input xio_sel, input [7:0] xio_q,
  // F8 (F-74 to F-76, F8_BRIEF.md 4.1): the gateway's hooks. Inputs: gw_on (the pair and the doors exist), ov_on/ov_open (the command bank over slot 1, effective for this row), pat_on/pat_at/pat_tgt (the three bytes "JP target" over
  // pat_at); outputs: the events the doors use (one tick each, at phase 0 or 6 of a non-stop row), the byte the CPU takes, ext_ov, io_t1 and the I/O read strobes. Tie every input 0 and ignore the outputs: the machine is exactly F7's.
  // the cartridge (F-223, ts_mem): which pages are there and writable (ts_romctl); cart_sel: this address is a cartridge page's, cart_ix = {exrom, chunk}. Tie the inputs 0: stock
  input [15:0] cart_on, input [15:0] cart_wr, output cart_sel, output [3:0] cart_ix,
  input gw_on, input ov_on, input ov_open, input pat_on, input [15:0] pat_at, input [15:0] pat_tgt,
  output fetch_go, output read_go, output read_take, output intack, output ext_ov, output [7:0] di_take, output io_t1, output io_rd_start, output io_rd_take, output [15:0] a_o, output [7:0] f4_o,
  // F9 (F-82, F9_BRIEF.md 2.2): the memory part. mem_on: it exists (the F8 benches tie 0: every slot stays stock, the machine is F8's); mem_sel: the pair's register number; mem_clr: the start-up door (the machine's reset clears it too).
  // Outputs: the register read (mem_hit: sel is a mapper register), st0/st1 (slots 0 and 1 are stock: the doors' homeIn).
  input  mem_on, input [7:0] mem_sel, input mem_clr, output [7:0] mem_q, output mem_hit, output st0, output st1,
  // F9 part 2 (F-83): dma_on: the DMA exists; dma_go: one tick at phase 0 of R2 of the OUT that writes $01 to $F1 (decoded here from the pins; the JS device tick). Tie dma_on 0: no go is seen.
  input  dma_on, output dma_go, input dma_ghv, input [12:0] dma_gn,
  input  dp_use, input dp_we, input [13:0] dp_addr, input [7:0] dp_din, output [7:0] dp_q,       // F9 part 4b: the DMA's use of port A of the display RAM (ts_mem). Tie dp_use 0: no DMA. (dma_ghv, dma_gn: F10, the go's piece as ts_dma latches it at the go's tick: the hold (ts_contend) and the request's pause (ts_irq) are made here; tie 0: no hold, no pause)
  // F10 (F-95, F-101, F10_BRIEF.md 2.2): the speed. ceil: the ceiling code 0-2 (ts_romctl; tie 0: the machine is F9's exactly); spd_setw/spd_setv: developer frame 8C (the setting becomes s); tape: the tape player plays (1x).
  // Outputs: base ($08 reads it), eff (the speed in effect), the slow door's flag and its 1x-entry strobe, rslot_ev (a refresh slot at speed), hold_run (a DMA hold runs), stop_left (ticks left in a contention stop).
  input  [1:0] ceil, input spd_setw, input [1:0] spd_setv, input tape, output [1:0] spd_base, output [1:0] spd_eff, output spd_slow, output spd_ent, output rslot_ev, output hold_run, output [5:0] stop_left, output sc_hold,   // F-166: the SCLD 2 wait (ts_contend)
  // W1 (fpga/MEMORY_WAIT_DESIGN.md, F-181): the SDRAM port's rd_wait and wr_wait (ts_contend). Tie 0: the memory is never waited for
  input mw_rd, input mw_wr,
  // Connected stage C4 (fpga/SCLD2_CONNECT_BRIEF.md, F-153 to F-155): sc_wait holds the CPU at R2's end while an SCLD 2 access is pending; sc_on says the mode is not 0 (ts_speed, SC_TOP); mv_hold extends the DMA hold
  // for the movers (mode 4); io_wr_start_o is the write twin of io_rd_start (the SCLD 2 register write is performed in R2); line_o is the video counter's line ($66); vwb is register $48 (the video window's bank). Tie all 0: stock.
  input sc_wait, input sc_on, input mv_hold, output io_wr_start_o, output [8:0] line_o, input [5:0] vwb,
  output latch_o, output flash_o,  // R1: one tick at line 39, T 0, phase 0 (the shown picture and view offset latch); the FLASH phase
  // F-231, the screen watch (ts_mem): the display RAM's write hook and port B. Tie w_req 0: stock
  output scr_we, output [13:0] scr_a, input w_req, input [12:0] w_addr, output w_take, output [7:0] w_q,
  // Storage S2 (fpga/STORAGE_BRIEF.md section 3): the hidden entry (ts_visit). vis: the hidden map; vsub/vbyte: the byte the CPU takes in place of memory's; vwin: the doors, the slow door's tag and the frame request's
  // count are off; vint: the interrupt line is held off. Outputs: v_start (T1 of a fetch that starts an instruction), v_take (a memory read's byte is taken). Tie the inputs 0: stock.
  input vis, input [7:0] wpage, input vsub, input [7:0] vbyte, input vwin, input vint, output v_start, output v_take`ifdef TRACE_BENCH
  , // T80 observation
  output [15:0] dbg_a, output [7:0] dbg_do, output [6:0] dbg_pins, output dbg_intack_n, output [7:0] dbg_di, output dbg_int_n, output dbg_cen, output [2:0] dbg_phase,
  output dbg_row_new, output [7:0] dbg_f4, output [7:0] dbg_ff, output dbg_t1, output [1:0] dbg_cyc1, output dbg_due,
  // register readout and load (F3 section 4.4)
  input  dbg_wait_n, input dbg_hold, input dbg_cen_in,
  output [211:0] dbg_reg, output [15:0] dbg_bwz, output dbg_bq, output dbg_bsetei,
  input  dbg_dirset, input [211:0] dbg_dir, input [15:0] dbg_dirwz, input dbg_dirq,
  // overrides, each with an enable
  input  ov_stop_en, input ov_stop, input ov_int_en, input ov_int, input ov_di_en, input [7:0] ov_di,
  // preload (rst low, dbg_hold high)
  input  pl_en, input [7:0] pl_f4, input [7:0] pl_ff, input [2:0] pl_ph, input [7:0] pl_lt, input [8:0] pl_line,
  input  [2:0] pl_border, input pl_mic, input pl_spk, input [7:0] pl_frames, input pl_req,
  input  pl_ayw_en, input pl_ayw_sel, input [7:0] pl_ayw_val,       // a write to the AY's select ($F5) or data ($F6) port from the bench, for the registers of a snapshot
  // display RAM backdoor
  input  bd_we, input [13:0] bd_addr, input [7:0] bd_din, output [7:0] bd_q
`endif
);
  wire [15:0] a; wire [7:0] cpu_do;
  wire mreq_n, iorq_n, rd_n, wr_n, m1_n, rfsh_n, halt_n, intack_n;
  wire [2:0] ph; wire [7:0] lt; wire [8:0] line;
  wire row_new, prev_io, cen_sched, io_wr_start, fetch_clr, rd_ev, wr_ev;
  wire [7:0] f4, ff, port_byte, mem_byte, vid_q; wire ext_pick; wire [2:0] border; wire [13:0] vid_addr;
  wire exrom = ff[7];

  // F9: the memory part. The row's chunk is looked up at a[15:13] on every row but an IORQ row (there at the pair's register: the register read).
  wire map_r, map_nomem, map_prot, map_vid; wire [7:0] map_b8;
  // the machine does not move while the bench holds it for a register read
`ifdef TRACE_BENCH
  wire tick_m = tick && !dbg_hold;
`else
  wire tick_m = tick;
`endif

  ts_vclock u_vclock (.clk(clk), .tick(tick_m), .rst(rst), .ph(ph), .lt(lt), .line(line), .frame_start(frame_start)
`ifdef TRACE_BENCH
    , .pl_en(pl_en), .pl_ph(pl_ph), .pl_lt(pl_lt), .pl_line(pl_line)
`endif
  );
  wire elig; wire nodelay, nodelay1; wire fast_c;
  // F10 (F-95): the CPU's T-state strobes replace the video phase for every CPU-side event (ts_speed); the video side keeps ph. With the ceiling at 1x: c_first = phase 0, c_take = phase 6, c_last = phase 7 of every non-stop row.
  wire c_first, c_take, c_last, spd_al, tag, t1o, dma_pause; wire [1:0] eff, cyc1, spd_set;
  wire spd_wr = gw_on && io_wr_start && a[7:0] == 8'h2F && mem_sel == 8'h08;             // a write of $08 through the pair: acts from R2 (JS: portCycle pass(1), then the write)
  wire tag_s;                                         // the slow door's tag (below, after pat_hit)
  ts_speed #(.TOP(TOP), .SC_TOP(SC_TOP)) u_speed (.clk(clk), .tick(tick_m), .rst(rst), .startup(mem_clr), .ceil(ceil), .wr08(spd_wr), .wv(cpu_do), .setw(spd_setw), .setv(spd_setv), .tape(tape), .sc_on(sc_on), .visit(vis), .t1(t1o), .cyc1(cyc1), .tag(tag_s), .ph(ph), .ce(cen_sched),
    .c_first(c_first), .c_take(c_take), .c_last(c_last), .eff(eff), .base(spd_base), .setting(spd_set), .al(spd_al), .slow_entry(spd_ent), .slow_q(spd_slow)
`ifdef TRACE_BENCH
    , .pl_en(pl_en), .pl_ph(pl_ph)
`endif
  );
  assign spd_eff = eff;
  wire row_end;
  ts_contend u_contend (.clk(clk), .tick(tick_m), .rst(rst), .mw_rd(mw_rd), .mw_wr(mw_wr), .rd_n(rd_n), .row_end(row_end), .ph(ph), .lt(lt), .line(line), .c_first(c_first), .c_last(c_last), .al(spd_al), .eff(eff), .a_hi(a[15:14]), .mreq_n(mreq_n), .iorq_n(iorq_n), .rfsh_n(rfsh_n), .m1_n(m1_n), .intack_n(intack_n),
    .nodelay(nodelay), .nodelay1(nodelay1), .fast_c(fast_c), .dma_go(dma_go), .ghv(dma_ghv), .gn(dma_gn), .sw_wait(sc_wait), .mv_hold(mv_hold), .elig(elig),
    .row_new(row_new), .prev_io(prev_io), .cen(cen_sched), .pause(dma_pause), .hold_run(hold_run), .wl_o(stop_left), .sc_hold(sc_hold)
`ifdef TRACE_BENCH
    , .stop_ov_en(ov_stop_en), .stop_ov(ov_stop), .pl_en(pl_en), .pl_lt(pl_lt), .pl_line(pl_line)
`endif
  );
  wire [7:0] ay_rd; wire ay_wr_sel, ay_wr_dat;
`ifdef TRACE_BENCH
  wire ay_tick = tick_m || pl_ayw_en;
  wire ay_w_sel = ay_wr_sel || (pl_ayw_en && pl_ayw_sel), ay_w_dat = ay_wr_dat || (pl_ayw_en && !pl_ayw_sel);
  wire [7:0] ay_dout = pl_ayw_en ? pl_ayw_val : cpu_do;
`else
  wire ay_tick = tick_m, ay_w_sel = ay_wr_sel, ay_w_dat = ay_wr_dat;
  wire [7:0] ay_dout = cpu_do;
`endif
  ts_ay u_ay (.clk(clk), .tick(ay_tick), .rst(rst), .wr_sel(ay_w_sel), .wr_dat(ay_w_dat), .dout(ay_dout), .a(a), .joy0_n(joy0_n), .joy1_n(joy1_n), .hush(mem_clr), .rd_data(ay_rd), .sound(ay_mix));
  wire irq_int_n;
  wire vpause_u;                                             // storage S2: the request's count stands still in a visit, to its last tick (assigned after fetch1_t)
  ts_irq u_irq (.clk(clk), .tick(tick_m), .rst(rst), .ph(ph), .lt(lt), .line(line), .ff6(ff[6]), .intack_n(intack_n), .ack_take(c_take), .pause(dma_pause), .straddle_clr(fetch_clr && !vwin), .vpause(vpause_u), .int_n(irq_int_n)
`ifdef TRACE_BENCH
    , .pl_en(pl_en), .pl_req(pl_req)
`endif
  );
  ts_ports u_ports (.clk(clk), .tick(tick_m), .rst(rst), .c_first(c_first), .c_take(c_take), .row_new(row_new), .prev_io(prev_io), .keys_n(keys_n), .ear(ear), .ay_rd(ay_rd), .ay_wr_sel(ay_wr_sel), .ay_wr_dat(ay_wr_dat),
    .a(a), .dout(cpu_do), .iorq_n(iorq_n), .rd_n(rd_n), .wr_n(wr_n), .m1_n(m1_n),   .f4(f4), .ff(ff), .border(border), .mic(mic), .spk(speaker), .rd_data(port_byte), .wr_strobe_o(io_wr), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take), .io_wr_start(io_wr_start)
`ifdef TRACE_BENCH
    , .pl_en(pl_en), .pl_f4(pl_f4), .pl_ff(pl_ff), .pl_border(pl_border), .pl_mic(pl_mic), .pl_spk(pl_spk)
`endif
  );
  ts_mem u_mem (.clk(clk), .tick(tick_m), .ph(ph), .rd_ev(rd_ev), .wr_ev(wr_ev), .tag(tag), .a(a), .dout(cpu_do), .mreq_n(mreq_n), .rd_n(rd_n), .wr_n(wr_n),
    .f4(f4), .vis(vis), .wpage(wpage), .exrom(exrom), .ov_on(ov_on), .ov_open(ov_open), .cart_on(cart_on), .cart_wr(cart_wr), .cart_sel(cart_sel), .cart_ix(cart_ix), .map_on(map_r), .map_nomem(map_nomem), .map_prot(map_prot), .map_b8(map_b8), .map_vid(map_vid), .mem_byte(mem_byte), .ext_pick(ext_pick), .ext_ov(ext_ov), .dp_use(dp_use), .dp_we(dp_we), .dp_addr(dp_addr), .dp_din(dp_din), .dp_q(dp_q),
    .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata),
    .vid_addr(vid_addr), .vid_q(vid_q), .dump_req(dump_req), .dump_addr(dump_addr), .dump_q(dump_q), .dump_ack(dump_ack),
    .scr_we(scr_we), .scr_a(scr_a), .w_req(w_req), .w_addr(w_addr), .w_take(w_take)
`ifdef TRACE_BENCH
    , .bd_we(bd_we), .bd_addr(bd_addr), .bd_din(bd_din), .bd_q(bd_q)
`endif
  );

  assign w_q = vid_q;
  ts_video u_video (.flash(flash_o), .clk(clk), .tick(tick_m), .rst(rst), .ph(ph), .lt(lt), .line(line), .ff(ff), .border(border), .vid_addr(vid_addr), .vid_q(vid_q),
    .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c)
`ifdef TRACE_BENCH
    , .pl_en(pl_en), .pl_frames(pl_frames)
`endif
  );

  // the data bus (F-28): the selected memory byte while MREQ and RD are active, the selected port byte while IORQ and RD are, else $FF
  wire mem_rd = !mreq_n && !rd_n, io_rd = !iorq_n && !rd_n;
  always @(posedge clk) if (!m1_n && !mreq_n) m1_addr <= a;       // the report's PC: the address of the last opcode fetch
  initial m1_addr = 16'd0;
  assign ph_o = ph; assign ff_o = ff; assign border_o = border;
  assign io_addr = a[7:0]; assign io_wdata = cpu_do;
  wire [7:0] port_eff = xio_sel ? xio_q : port_byte;
  // Storage S2: the doors' patch is off in the hidden map (the replaced fetch's bytes are vsub's anyway, which wins)
`ifdef PLANT_ST_DOORPAT
  wire pat_off = 1'b0;                                      // planted fault (bench only): the doors' patch is left on in a visit
`else
  wire pat_off = vis;
`endif
  // F8: the patch (a memory read in pat_at .. pat_at + 2 gets $C3, the target's low byte, its high byte, whatever is paged there; none of the places crosses a 256-byte page)
  wire [7:0] pd = a[7:0] - pat_at[7:0];
  wire pat_hit = pat_on && mem_rd && !pat_off && a[15:8] == pat_at[15:8] && pd[7:2] == 6'd0 && pd[1:0] != 2'd3;
`ifdef PLANT_SPD_TAGPAT
  assign tag_s = tag && !pat_hit;                     // planted fault (bench only): the tag cleared where the door's patch shows
`else
  assign tag_s = tag && !vwin;
`endif
`ifdef PLANT_GW_PATCH3
  wire [7:0] mem_pat = pat_hit ? (pd[1] ? (pat_tgt[15:8] ^ 8'h01) : pd[0] ? pat_tgt[7:0] : 8'hC3) : mem_byte;       // planted fault (bench only): the patch's third byte is wrong
`else
  wire [7:0] mem_pat = pat_hit ? (pd[1] ? pat_tgt[15:8] : pd[0] ? pat_tgt[7:0] : 8'hC3) : mem_byte;
`endif
  // F-119 (F10-2): the 4x byte (ext_fq, the SDRAM port's rd_q) enters the CPU's data bus at the last multiplexer; every select is machine-domain and settled since T1. Same value as the old chain on every tick.
  wire [7:0] di_slow /* synthesis syn_keep=1 */ = mem_rd ? (vsub ? vbyte : mem_pat) : io_rd ? port_eff : 8'hFF;
  // 4X-2 (the 4x timing change the owner asked for, fpga/stuck/F10-4x.md): each reader of the late byte has an entry of its own, a copy of rd_q in the SDRAM port (ext_fq[7:0] T80's, [15:8] the
  // snoop's and the prefix decode's, [23:16] the doors') and its own multiplexer, so no register and no multiplexer is pulled between T80, the snoop and the doors, and each copy can be placed by its reader
  // (the byte travels to it in the SDRAM clock before). The three copies always hold the same byte, so every value is the same as F-119's di_hdl on every tick at every speed.
  wire [7:0] di_hdl, di_snp;
  generate if (TOP >= 2) begin : g_fq      // F-160: below 4x the late byte has no multiplexer (ext_fq, ext_fsel unused)
`ifdef PLANT_SPD_FQPAT
  wire fq_on /* synthesis syn_keep=1 */ = ext_fsel && mem_rd && !vsub && ext_pick;                        // planted fault (bench only): the late byte ignores the doors' patch
`else
  wire fq_on /* synthesis syn_keep=1 */ = ext_fsel && mem_rd && !pat_hit && !vsub && ext_pick;
`endif
  wire [7:0] m_cpu /* synthesis syn_keep=1 */ = fq_on ? ext_fq[7:0] : di_slow;
  wire [7:0] m_snp /* synthesis syn_keep=1 */ = fq_on ? ext_fq[15:8] : di_slow;
`ifdef PLANT_SPD_DCAP
  wire [7:0] m_drs = di_slow;                                            // planted fault (bench only): the doors take the stale SDRAM byte at 4x
`else
  wire [7:0] m_drs /* synthesis syn_keep=1 */ = fq_on ? ext_fq[23:16] : di_slow;
`endif
  assign di_hdl = m_cpu; assign di_snp = m_snp; assign di_take = m_drs;
  end else begin : g_nofq
    assign di_hdl = di_slow; assign di_snp = di_slow; assign di_take = di_slow;
  end endgenerate
  assign a_o = a; assign f4_o = f4;
  // F8: the events (the rows ts_mem already uses: phase 0 of the RD row, phase 6 where the CPU takes the byte)
  // F10 (F-97): at 1x a read starts in the first tick of the RD row (rd2, as F4); above 1x in the first tick of T1 (fast_t1: T80's cycle kind, patch 0003: 11 fetch, 01 read), any region; the doors' events start there too.
  // The take stays at the take tick of the RD row (c_take). A write is posted at its take tick.
  wire mem_wr = !mreq_n && !wr_n;
  wire rd2 = c_first && row_new && mem_rd && eff == 2'd0;
`ifdef PLANT_SPD_T2READ
  wire fast_t1 = c_first && row_new && !t1o && mem_rd && eff != 2'd0;      // planted fault (bench only): the fast read starts at T2's first tick (the byte arrives after the take: the stale byte)
`else
  wire fast_t1 = c_first && row_new && t1o && cyc1[0] && eff != 2'd0;
`endif
  assign rd_ev = rd2 || fast_t1;
  assign wr_ev = c_take && row_new && mem_wr;
  // the doors' events are the first tick of T1 at every speed (JS: the watchers are told before anything else of the cycle; F10 brief 2.2 'doors at T1'), and so do not depend on eff: the slow door's tag reads the mapping the door has just set, a loop otherwise
  wire door_t1 = c_first && row_new && t1o;
  wire fetch1_t = door_t1 && cyc1 == 2'b11;
  // Storage S2 (STORAGE_BRIEF.md 3.3, S2_REVIEW.md 2.1): vwin ends when the return's last byte is taken, but that read's last T-state is still the visit's, and so is the line-up of a 1x entry in the next T1.
  reg vtail = 1'b0, vt1 = 1'b0;                             // the visit's last T-state, and the line-up in the next T1
  wire vt_end = vtail && !vwin && (fetch1_t || vt1) && (eff != 2'd0 || ph == 3'd0);
  always @(posedge clk)
    if (rst) begin vtail <= 1'b0; vt1 <= 1'b0; end
    else if (vwin) begin vtail <= 1'b1; vt1 <= 1'b0; end
    else if (vt_end) begin vtail <= 1'b0; vt1 <= 1'b0; end
    else if (vtail && fetch1_t) vt1 <= 1'b1;
`ifdef PLANT_ST_IRQRUN
  assign vpause_u = 1'b0;                                    // planted fault (bench only): the frame request runs out in a visit
`elsif PLANT_ST_VTAIL
  assign vpause_u = vwin;                                    // planted fault (bench only): the pause ends with vwin, before the visit's last ticks
`else
  assign vpause_u = vwin || (vtail && !vt_end);
`endif
  assign fetch_go  = fetch1_t && !vwin;
  assign read_go   = door_t1 && cyc1 == 2'b01 && !vwin;
  // the byte the CPU takes is valid at the T-state's last tick (above 1x it arrives in the second half of the read's T-states: rd_q into T80), so a read's take is c_last, not c_take (phase 7, not 6, at 1x)
  // W1: the take is the T-state's end: with a memory wait, the last tick of the wait (the pins stand through it), not c_last
`ifdef PLANT_WAIT_TAKECL
  assign read_take = c_last && row_new && mem_rd && m1_n && !vwin;              // planted fault (bench only): the take strobes left at c_last
  wire fetch_take  = c_last && row_new && mem_rd && !m1_n;
  wire read_take_raw = c_last && row_new && mem_rd && m1_n;
`else
  assign read_take = row_end && mem_rd && m1_n && !vwin;
  wire fetch_take  = row_end && mem_rd && !m1_n;
  wire read_take_raw = row_end && mem_rd && m1_n;
`endif
  // refresh slots at speed (F-97): the first tick of an M1's first refresh row (T3), and every tick of a contention stop with at least 4 ticks left (the DMA hold and reset take every tick: hold_run, the port)
  reg prev_rf = 1'b0;
  always @(posedge clk) if (rst) prev_rf <= 1'b0; else if (c_last && row_new) prev_rf <= !rfsh_n;
  assign rslot_ev = (c_first && row_new && !rfsh_n && !prev_rf) || (stop_left >= 6'd4);
  reg ia_q = 1'b0;                                                                              // the first row with the interrupt acknowledge's IntAck_n low
  always @(posedge clk) if (rst) ia_q <= 1'b0; else if (c_first && row_new) ia_q <= !intack_n;
  assign intack = c_first && row_new && !intack_n && !ia_q;
  // F8 (2.2): the I/O-T1 snoop. T80 shows MREQ only in a read's T2 row, so the row after an operand read looks like a memory T1; the opcode stream names the I/O cycle's T1: need = how many eligible rows after
  // the opcode's take the I/O T1 is (D3/DB 2nd, ED 4x 1st, INI family 2nd, OUTI family 3rd); cnt counts them down at the end of each eligible row.
`ifdef PLANT_GW_NOXY
`define XYTERM 1'b1
`else
`define XYTERM !xy
`endif
  reg ed = 1'b0, cb = 1'b0, xy = 1'b0; reg [1:0] cnt = 2'd0; reg [1:0] need;
  always @* begin
    need = 2'd0;
    if (!ed && !cb && (di_snp == 8'hD3 || di_snp == 8'hDB)) need = 2'd2;
    else if (ed && (di_snp & 8'hC6) == 8'h40) need = 2'd1;
    else if (ed && (di_snp & 8'hE7) == 8'hA2) need = 2'd2;
    else if (ed && (di_snp & 8'hE7) == 8'hA3) need = 2'd3;
  end
  always @(posedge clk) begin
    if (rst || intack) begin ed <= 1'b0; cb <= 1'b0; xy <= 1'b0; cnt <= 2'd0; end
    else if (fetch_take) begin
      if (!halt_n) begin ed <= 1'b0; cb <= 1'b0; xy <= 1'b0; cnt <= 2'd0; end
      else begin cnt <= need; ed <= (di_snp == 8'hED) && !ed && !cb; cb <= (di_snp == 8'hCB) && !ed && !cb && `XYTERM;       // I1: the CB of DD CB d op / FD CB d op is followed by two reads without M1, so cb must not stay set
        xy <= (di_snp == 8'hDD || di_snp == 8'hFD) && !ed && !cb; end
    end else if (c_last && elig && cnt != 2'd0) cnt <= cnt - 2'd1;
  end
  assign io_t1 = elig && cnt == 2'd1;
`ifdef PLANT_ST_CONT
  wire vis_nc = 1'b0;                                        // planted fault (bench only): contention left on in a visit
`else
  wire vis_nc = vis;                                         // storage S2: no contention on memory or ports in the hidden map
`endif
  // F9: memory and idle rows in a mapped chunk are never delayed; the I/O cycle's T1 row is delayed by the port's address whatever is mapped there (JS: port cycles by address alone, bus.js portCycle)
`ifdef PLANT_MEM_FASTALL
  assign fast_c = map_r;                                                                      // planted fault (bench only): the mapped chunk masks the I/O T1's wait too
`elsif PLANT_MEM_FASTC
  assign fast_c = 1'b0;                                                                       // planted fault (bench only): fast_c ignored, a mapped chunk 2/3 is waited for as stock (F9 mid review: the plant was in ts_mapper and hid the mapping itself)
`else
  assign fast_c = (map_r && !io_t1) || vis_nc;
`endif
  // F9 (F-83): the first opcode fetch of an instruction clears the irq's straddle flag. pfx: 0 = the next fetch starts an instruction, 1 = after ED or CB (the operation byte), 2 = after DD or FD (a prefix chain or the opcode)
  reg [1:0] pfx = 2'd0;
  wire [7:0] fb = di_snp;
  wire is_edcb = fb == 8'hED || fb == 8'hCB, is_xy = fb == 8'hDD || fb == 8'hFD;
  assign fetch_clr = fetch_take && pfx == 2'd0;
  // Storage S2 (R8): cleared at the interrupt acknowledge and in HALT, as ed, cb and xy are: in HALT it followed the byte after the HALT, so a visit could have split the interrupt routine's first instruction
`ifdef PLANT_ST_PFXHALT
  wire pfx_clr = rst;                                        // planted fault (bench only): pfx not cleared in HALT
`else
  wire pfx_clr = rst || intack || (fetch_take && !halt_n);
`endif
  always @(posedge clk) if (pfx_clr) pfx <= 2'd0; else if (fetch_take) pfx <= (pfx == 2'd0) ? (is_edcb ? 2'd1 : is_xy ? 2'd2 : 2'd0) : (pfx == 2'd1) ? 2'd0 : (is_xy ? 2'd2 : (fb == 8'hED) ? 2'd1 : 2'd0);
  // Storage S2: an instruction starts here (no prefix pending, not in HALT); a memory read's byte is taken here (fetch or operand)
`ifdef PLANT_ST_PFX
  assign v_start = fetch1_t && halt_n;                       // planted fault (bench only): a visit can begin on a prefixed fetch
`elsif PLANT_ST_HALT
  assign v_start = fetch1_t && pfx == 2'd0;                  // planted fault (bench only): a visit can begin in HALT
`else
  assign v_start = fetch1_t && pfx == 2'd0 && halt_n;
`endif
  assign v_take = (read_take_raw || fetch_take);
  assign dma_go = dma_on && gw_on && io_wr_start && a[7:0] == 8'h2F && mem_sel == 8'hF1 && cpu_do == 8'h01;
  wire mp_w = mem_on && gw_on && io_wr && io_addr == 8'h2F;
  assign io_wr_start_o = io_wr_start; assign line_o = line;
  assign latch_o = tick_m && line == 9'd39 && lt == 8'd0 && ph == 3'd0;
  ts_mapper #(.SCLD2(SCLD2)) u_map (.clk(clk), .clr(rst || mem_clr), .on(mem_on), .vwb(vwb), .r_vid(map_vid), .sel(mem_sel), .w(mp_w), .wd(cpu_do), .ra(a[15:13]), .row_io(!iorq_n), .q(mem_q), .hit(mem_hit),
    .r_map(map_r), .r_nomem(map_nomem), .r_prot(map_prot), .r_b8(map_b8), .st0(st0), .st1(st1));
  wire pair = a[7:0] == 8'h27 || a[7:0] == 8'h2F;
`ifdef PLANT_GW_NODELAY
  assign nodelay = 1'b0;                                                                      // planted fault (bench only): the pair is delayed like a ULA port
`else
  assign nodelay = (gw_on && pair) || vis_nc;
`endif
`ifdef PLANT_GW_NOSNOOP
  assign nodelay1 = 1'b0;                                                                     // planted fault (bench only): the I/O-T1 snoop is off (the pair's first I/O T state is delayed like a ULA port's)
`else
  assign nodelay1 = (gw_on && io_t1 && pair) || vis_nc;
`endif
`ifdef PLANT_ST_NOINTMASK
  wire vint_u = 1'b0;                                        // planted fault (bench only): the interrupt is not held off in a visit
`else
  wire vint_u = vint;
`endif
`ifdef TRACE_BENCH
  wire [7:0] di = (ov_di_en && io_rd) ? ov_di : di_hdl;
  wire int_n = (ov_int_en ? !ov_int : irq_int_n) || vint_u;
  wire cen = dbg_hold ? dbg_cen_in : cen_sched;
  wire wait_n = dbg_wait_n;
`else
  wire [7:0] di = di_hdl;
  wire int_n = irq_int_n || vint_u;
  wire cen = cen_sched;
  wire wait_n = 1'b1;
`endif

  T80s u_cpu (.RESET_n(!rst), .CLK(clk), .CEN(cen), .WAIT_n(wait_n), .INT_n(int_n), .NMI_n(1'b1), .BUSRQ_n(1'b1),
    .M1_n(m1_n), .MREQ_n(mreq_n), .IORQ_n(iorq_n), .RD_n(rd_n), .WR_n(wr_n), .RFSH_n(rfsh_n), .HALT_n(halt_n), .IntAck_n_o(intack_n), .BUSAK_n(), .Cyc1_o(cyc1), .T1_o(t1o),
    .OUT0(1'b0), .A(a), .DI(di), .DO(cpu_do)
`ifdef TRACE_BENCH
    , .REG(dbg_reg), .DIRSet(dbg_dirset), .DIR(dbg_dir), .DIRWZ(dbg_dirwz), .DIRQ(dbg_dirq), .BWZ(dbg_bwz), .BQ(dbg_bq), .BSetEI(dbg_bsetei), .BMC(), .BTS()
`endif
  );
`ifdef TRACE_BENCH
`ifdef PLANT_CYC1_SWAP
  wire [1:0] cyc1_dbg = {cyc1[0], cyc1[1]};                                  // planted fault (bench only): the read and write codes swapped
`else
  wire [1:0] cyc1_dbg = cyc1;
`endif
  assign dbg_a = a; assign dbg_do = cpu_do; assign dbg_pins = {!halt_n, !rfsh_n, !m1_n, !iorq_n, !mreq_n, !wr_n, !rd_n};
  assign dbg_intack_n = intack_n; assign dbg_di = di; assign dbg_int_n = int_n; assign dbg_cen = cen; assign dbg_due = c_last; assign dbg_t1 = t1o; assign dbg_cyc1 = cyc1_dbg; assign dbg_phase = ph; assign dbg_row_new = row_new; assign dbg_f4 = f4; assign dbg_ff = ff;
`endif
endmodule
