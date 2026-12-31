// Ours (F8 part 1), MIT. The gateway (F8_BRIEF.md 2.2, 2.3; F-74, F-75): the register pair $27/$2F with the register part $00-$0F, the command hardware $30-$37 with its 256-byte store, the bank switch $32,
// the effective command bank for the memory decoder. clk_mach only. Everything is gated by gw_on (ts_romctl in RUN with banks loaded): off, the pair does not answer and nothing here changes.
// Ports by the low address byte (JS hwregs.js, command-hw.js). Writes come on io_wr (one tick, phase 6 of R3). A read answers through gw_sel / gw_q (combinational on io_addr; the $34 byte is the one captured at the start
// of the I/O read, q34, because T80 takes the byte at the edge that ends R3 and the index steps at phase 6: the review's B1).
// The store: byte 0 is the register s0 (the doors read and change it), bytes 1-255 are one block RAM (ts_gw_store). Cleared at machine reset and at the start-up door: s0 and the registers at once, the block RAM by a
// counter writing 0 to addresses 1-255 (255 clocks: 32 T-states at 1x, 255 at 8x, where a $34 write in that time is lost; stock's code after $0D31 makes no $2F access in that time: the bench asserts it at 1x).
// From the doors: enter_ev (combinational, in the row of the fetch that opens a door: the same-fetch rule, 2.4), enter_which, enter_b3 (bank 3, else 0), leave_err (ERROR_READ with a door open), forget (start-up), stale_ev.
// To the memory decoder: ov_on, ov_open, cmd_eff (page 8 + cmd_eff is the bank-2 page; ts_top adds 8), all effective for the current row.
// FPGA: about 70 flops, two 8-bit incrementers, the read multiplexer, one block RAM of 256 x 8 (a 2K x 8 block, 1 of the 30 tonight). NOT designed or measured beyond F8's trial (docs: fpga/figures/f8-gateway.md).
module ts_gw #(parameter SCLD2 = 0) (
  input  clk, input rst, input gw_on, input [7:0] banks,
  // Connected stage C4 (F-153): with SCLD2 = 1 an access to $2F while sel is in $40-$7F goes to the SCLD 2 side (scld2_conn): sc_req is presented from R2's first tick (the JS device tick) until sc_ack; a read's byte
  // (sc_rdata, valid the clock after sc_ack) is captured and answered through gw_q; sc_wait (the request still pending) holds the CPU at R2's end (ts_contend).
  input  io_wr_start, output sc_req, output sc_we, output [5:0] sc_reg, output [7:0] sc_wd, input sc_ack, input [7:0] sc_rdata, output sc_wait,
  // W3: the CPU runs at 8x, so R2 is one tick: the access is presented in it and the wait cannot be a register
  input  fast8,
  input  io_wr, input [7:0] io_addr, input [7:0] io_wdata, input io_rd_start, input io_rd_take,
  input  [1:0] spd_base, input [1:0] ceil,                                                              // F10 (F-101): $08 reads the speed in effect outside the slow door (0 while the tape plays), $09 the ceiling; a write to $08 acts in ts_speed, one to $09 does nothing
  input  mem_on, input dma_on, input [7:0] mem_q, input mem_hit, input [7:0] dma_q, input dma_hit,    // F9: $04's bits 0 and 4; the memory part's register read
  output gw_sel, output [7:0] gw_q,
  output menu_go,                                                   // $0A (core/hwregs.js): $42 then $BD, no other write to the pair between: one tick, ts_romctl's menu event
  input  enter_ev, input [3:0] enter_which, input enter_b3, input leave_err, input forget, input stale_ev, input hide_eff,
  output ov_on, output ov_open, output [7:0] cmd_eff,
  // the second AY ($80-$8F, ts_ay2 beside this module) and the new keys ($20-$2F, core/keyboard.js)
  input  report, input [27:0] newkeys, input [7:0] ay2_q, output reg keys_quiet,
  output reg cmd_on, output reg in_door, output s0_nz, output s0_is1, output [7:0] cmd_o, output [3:0] door_o, output [7:0] sel_o,
  // storage S2: $04 bit 7 (the storage program is loaded); the store's block RAM is 2K x 8 and ts_store uses the 1,792 bytes above the command store through this port (st_rsel: the read address is ts_store's this clock)
  input  stor, input st_rsel, input [10:0] st_ra, input st_we_x, input [10:0] st_wa, input [7:0] st_wd, output [7:0] st_q, output st_busy
);
  reg [7:0] sel, scratch, cmd, index, s0, saved, q34, clr; reg [3:0] door; reg clearing;
  wire [7:0] bram_q;
  initial begin sel = 0; scratch = 0; cmd = 0; index = 0; s0 = 0; saved = 0; q34 = 0; clr = 0; door = 0; clearing = 1'b0; cmd_on = 1'b0; in_door = 1'b0; end
  assign cmd_o = cmd; assign door_o = door; assign sel_o = sel;
  assign s0_nz = s0 != 8'd0; assign s0_is1 = s0 == 8'd1;

  // ---- the pair and the registers: the read side
  wire is27 = io_addr == 8'h27, is2F = io_addr == 8'h2F;
  assign gw_sel = gw_on && (is27 || is2F);
  reg [7:0] rq;
  always @* begin
    case (sel)
      8'h00: rq = 8'h4C;                         // signature
      8'h01: rq = 8'h01;                         // interface version
      8'h02: rq = scratch;
`ifdef PLANT_GW_SCRATCH
      8'h03: rq = scratch;                       // planted fault (bench only): the inverse reads the scratch itself
`else
      8'h03: rq = scratch ^ 8'hFF;
`endif
      8'h04: rq = {stor, 1'b1, 1'b0, dma_on, 2'b11, SCLD2 != 0, mem_on};      // parts: bit 6 the * commands, bit 4 the DMA, bit 3 the new keys, bit 2 the second AY, bit 1 the SCLD 2, bit 0 the memory part
      8'h20: rq = newkeys[7:0];
      8'h21: rq = newkeys[15:8];
      8'h22: rq = newkeys[23:16];
      8'h23: rq = {4'd0, newkeys[27:24]};
      8'h24: rq = {7'd0, keys_quiet};
      8'h25: rq = 8'h01;                         // new keys version ($26-$2F read 0)
      8'h08: rq = {6'd0, spd_base};
      8'h09: rq = {6'd0, ceil};
      8'h0A: rq = 8'h01;                         // back to the board's menu: version
      8'h10, 8'h11, 8'h12, 8'h13, 8'h14, 8'h15, 8'h16, 8'h17: rq = mem_hit ? mem_q : 8'hFF;      // memory slots (mem_hit is 0 without the memory part: they read "stock")
      8'hF0, 8'hF1, 8'hF2, 8'hF3: rq = dma_hit ? dma_q : 8'h00;   // F9: the DMA's registers ($F4-$FF read 0)
      8'h30: rq = {4'd0, door};
      8'h32: rq = cmd_on ? cmd : 8'hFF;
      8'h33: rq = index;
`ifdef PLANT_GW_Q34
      8'h34: rq = (index == 8'd0) ? s0 : bram_q;   // planted fault (bench only): the live multiplexer instead of the byte captured at the start of the read
`else
      8'h34: rq = q34;
`endif
      8'h35: rq = banks;
      8'h36: rq = 8'h03;                         // command hardware version
      default: rq = mem_hit ? mem_q : 8'h00;     // the memory part's $18-$1F and $38-$3F; $05-$07 and $0B-$0F, $31, $37, everything unowned
    endcase
  end
  // ---- the SCLD 2 side (registers $40-$7F)
`ifdef PLANT_GWSEL
  wire sc_sel = (SCLD2 != 0) && sel[7:6] == 2'b01 && sel != 8'h7F;          // planted fault (bench only): $7F is not forwarded (it reads $FF in place of 0)
  wire sc_miss = (SCLD2 != 0) && sel == 8'h7F;
`else
  wire sc_sel = (SCLD2 != 0) && sel[7:6] == 2'b01;
  wire sc_miss = 1'b0;
`endif
  wire sc_start = sc_sel && gw_on && is2F && (io_rd_start || io_wr_start);
  reg sc_pend = 1'b0, sc_we_r = 1'b0, sc_got = 1'b0; reg [7:0] sc_wd_r = 8'd0, sc_q = 8'd0;
  assign sc_req = sc_start || sc_pend; assign sc_we = sc_start ? io_wr_start : sc_we_r; assign sc_reg = sel[5:0]; assign sc_wd = sc_start ? io_wdata : sc_wd_r;
`ifdef PLANT_8X_SCWAIT
  assign sc_wait = sc_pend;                                              // planted fault (bench only): at 8x the wait is the registered one only: R2 is over before it is seen
`else
  // at 8x every access holds R2 (one tick more when it is answered at once): the answer itself is a long path to the CPU's clock enable
  assign sc_wait = sc_pend || (sc_start && fast8);
`endif
  always @(posedge clk) begin
    if (rst || forget) begin sc_pend <= 1'b0; sc_got <= 1'b0; end
    else begin
      sc_pend <= sc_req && !sc_ack;
      if (sc_start) begin sc_we_r <= io_wr_start; sc_wd_r <= io_wdata; end
      sc_got <= sc_req && sc_ack && !sc_we;
      if (sc_got) sc_q <= sc_rdata;
    end
  end
  assign gw_q = is27 ? sel : sc_sel ? sc_q : sc_miss ? 8'hFF : sel[7:4] == 4'h8 ? ay2_q : rq;      // $90-$9F read 0
  // ---- the effective bank for this row (the same-fetch rule: enter_ev is the combinational decision of the fetch being started)
  assign cmd_eff = enter_ev ? {6'd0, enter_b3, enter_b3} : cmd;
  assign ov_on = gw_on && (cmd_on || enter_ev) && !hide_eff;
`ifdef PLANT_GW_LIMIT
  assign ov_open = cmd_eff >= banks;                        // planted fault (bench only): no limit: a bank from 228 up shows the cartridge's pages
`else
  assign ov_open = cmd_eff >= banks || cmd_eff >= 8'd228;   // 228: pages 236-251 of bank 2 are the cartridge's, 252-255 the storage program's (F-223)
`endif

  // ---- the store (byte 0 = s0, bytes 1-255 in the block RAM)
  wire w = gw_on && io_wr && is2F, wsel = gw_on && io_wr && is27;
  wire w34 = w && sel == 8'h34;
  reg menu_arm = 1'b0;
  assign menu_go = w && sel == 8'h0A && io_wdata == 8'hBD && menu_arm;
  always @(posedge clk)
    if (rst || forget) menu_arm <= 1'b0;
    else if (w || wsel) menu_arm <= w && sel == 8'h0A && io_wdata == 8'h42;
  initial keys_quiet = 1'b0;
  always @(posedge clk)
    if (rst || forget || report) keys_quiet <= 1'b0;                        // $24 bit 0: cleared by NEW, reset and every report
`ifdef PLANT_GW_NOQUIETSET
    else if (w && sel == 8'h24) keys_quiet <= 1'b0;                          // planted fault (bench only): $24 cannot be set
`else
    else if (w && sel == 8'h24) keys_quiet <= io_wdata[0];
`endif
  wire rd34 = gw_on && io_rd_take && is2F && sel == 8'h34;
  wire st_we = clearing || (w34 && index != 8'd0);
  assign st_q = bram_q; assign st_busy = clearing;
  ts_gw_store u_store (.clk(clk), .we(st_we || st_we_x), .wa(st_we_x ? st_wa : {3'd0, clearing ? clr : index}), .wd(st_we_x ? st_wd : clearing ? 8'd0 : io_wdata), .ra(st_rsel ? st_ra : {3'd0, index}), .q(bram_q));

  always @(posedge clk) begin
    if (clearing) begin clr <= clr + 8'd1; 
`ifdef PLANT_GW_CLEAR254
      if (clr == 8'hFE) clearing <= 1'b0;                               // planted fault (bench only): the clear stops at 254
`else
      if (clr == 8'hFF) clearing <= 1'b0;
`endif
    end
    if (gw_on && io_rd_start) q34 <= (index == 8'd0) ? s0 : bram_q;
    if (rst || forget) begin
      sel <= 8'd0; scratch <= 8'd0; saved <= 8'd0; index <= 8'd0; s0 <= 8'd0; in_door <= 1'b0; door <= 4'd0; cmd_on <= 1'b0; clr <= 8'd1; clearing <= 1'b1;
    end else begin
      if (stale_ev && (s0 == 8'd1 || s0 == 8'd3)) s0 <= 8'd4;
`ifdef PLANT_GW_LEAVE
      if (leave_err) begin cmd_on <= 1'b0; in_door <= 1'b0; door <= 4'd0; end         // planted fault (bench only): the error's leave does not give sel back
`else
      if (leave_err) begin cmd_on <= 1'b0; sel <= saved; in_door <= 1'b0; door <= 4'd0; end
`endif
      if (enter_ev) begin door <= enter_which; saved <= sel; in_door <= 1'b1; cmd <= {6'd0, enter_b3, enter_b3}; cmd_on <= 1'b1; end
      if (wsel) sel <= io_wdata;
      if (w) case (sel)
        8'h02: scratch <= io_wdata;
        8'h31: begin cmd_on <= 1'b0; if (in_door) sel <= saved; in_door <= 1'b0; end      // leave: the door number is kept
        8'h32: if (io_wdata == 8'hFF) cmd_on <= 1'b0; else begin cmd <= io_wdata; cmd_on <= 1'b1; end
        8'h33: index <= io_wdata;
        8'h34: begin if (index == 8'd0) s0 <= io_wdata; index <= index + 8'd1; end
        default: ;
      endcase
      if (rd34) index <= index + 8'd1;
    end
  end
endmodule

// The store's block RAM: 2K x 8, one synchronous read port and one write port (a block of the GW2A-18; F8_BRIEF.md 2.3). Bytes 0-255: the command store; above: the storage part's buffers (ts_store).
module ts_gw_store (input clk, input we, input [10:0] wa, input [7:0] wd, input [10:0] ra, output reg [7:0] q);
  (* syn_ramstyle = "block_ram" *) reg [7:0] m [0:2047];
  always @(posedge clk) begin
    if (we) m[wa] <= wd;
    q <= m[ra];
  end
endmodule
