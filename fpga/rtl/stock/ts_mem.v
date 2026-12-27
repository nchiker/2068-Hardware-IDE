// ts_mem: the memory map, the outside-memory port, the display RAM's CPU port and the data the CPU reads.
// 8 chunks of 8K (address bits 15-13). $F4 bit c set: chunk c shows the EXROM (when $FF bit 7 is 1) or the DOCK (empty: reads $FF); clear: chunks 0-1
// are HOME ROM, chunks 2-3 the display RAM (inside, ts_dpram16k) and chunks 4-7 outside RAM. Writes to ROM, EXROM and the empty DOCK go nowhere.
// A cartridge (F-223): a paged chunk whose page {exrom, chunk} is "there" comes from outside (cart_sel; the board reads and writes bank 2 page 236 + cart_ix); a page not there is as above (DOCK: $FF, EXROM
// bank: the stock EXROM). Writes go to a page only when it is writable. Its bytes are not ROM bytes: no slow-door tag. Tie cart_on and cart_wr 0: stock.
// The EXROM (8K) shows in every chunk it is paged into (offset = address bits 12-0). The outside port is F4_BRIEF.md 4.3: ext_rd for one tick at phase 0 of
// the RD row, ext_wr for one tick at phase 6 of the MREQ+WR row (F-27), only on non-stop rows.
// Sources: TM 1099-1103 (the paging), core/memory.js (the EXROM in every chunk, the empty DOCK reads $FF).
// FPGA: the map is a few gates on f4, exrom and address bits 15-13; the display RAM is 8 block RAMs of 2K x 8; about 100 cells plus 8 block RAMs (guess).
module ts_mem (
  input  clk, input tick,
  input  [2:0] ph, input rd_ev, input wr_ev,                  // F10: the CPU's read start (the RD row's first tick at 1x, T1's first tick above 1x) and write (the take tick) strobes, already qualified by the machine's row, cycle and pins
  input  [15:0] a, input [7:0] dout, input mreq_n, input rd_n, input wr_n,
  input  [7:0] f4, input exrom,
  input  ov_on, input ov_open,                            // F8 (F-75): a command bank is shown over slot 1 ($2000-$3FFF) and there is no such bank (reads $FF). Tie 0: stock
  input  vis,                                             // storage S2: the hidden map: $0000-$7FFF bank 2 pages 252-255 (the overlay's read path; never written), $8000-$FFFF bank 3 pages $FC-$FF. Tie 0: stock
  input  [7:0] wpage,                                     // m:: in the hidden map, pages 8-255 show that 8K page of SDRAM bank 0 at $E000-$FFFF (ext_addr[22:21] = 01); 0-7: off, so the 2068's RAM cannot be reached. Tie 0: stock
  input  [15:0] cart_on, input [15:0] cart_wr, output cart_sel, output [3:0] cart_ix,
  input  map_on, input map_nomem, input map_prot, input [7:0] map_b8, input map_vid,   // map_vid (connected stage): the chunk shows video memory (bank 1): ext_addr[22:21] = 10, byte {map_b8[5:0], a[12:0]} of the 512K
  // F9 (F-82): this chunk shows added memory (bank 3 byte {map_b8, a[12:0]}), a slot with no memory (reads $FF, writes dropped), protected (writes dropped). Tie map_on 0: stock
  input  dp_use, input dp_we, input [13:0] dp_addr, input [7:0] dp_din, output [7:0] dp_q,       // F9 part 4b: the DMA uses port A of the display RAM in a clock where dp_use is 1 (a write when dp_we; the byte read is on dp_q the next clock). Tie dp_use 0: stock
  output [7:0] mem_byte, output ext_pick,                  // F-119: 1 when mem_byte is the outside read's byte (not the display RAM, the DOCK, a missing bank or a missing slot)
  output tag,                                             // F10 (F-95): the address is in a slow-door range of the HOME ROM or the EXROM shown here (core/slow-door.js; by address, whatever the patch mux says)
  output ext_ov,                                          // F8: this outside read is the overlay's (the board makes it a bank-2 read of page 8 + cmd)
  output [22:0] ext_addr, output ext_rd, output ext_wr, output [7:0] ext_wdata, input [7:0] ext_rdata,
  input  [13:0] vid_addr, output [7:0] vid_q,
  input  dump_req, input [13:0] dump_addr, output reg [7:0] dump_q, output reg dump_ack,           // F5 part 6: the screen dump through port B (phase 4 address, phase 5 byte)
  // F-231, the screen watch (scld2_watch): every write of the display RAM, one clock later; and port B in the phases the picture and the dump leave free (2, 3, 5, 6, 7): the byte is on vid_q the clock after w_take. Tie w_req 0
  output reg scr_we, output reg [13:0] scr_a, input w_req, input [12:0] w_addr, output w_take
`ifdef TRACE_BENCH
  , input bd_we, input [13:0] bd_addr, input [7:0] bd_din, output [7:0] bd_q
`endif
);
  wire [2:0] c = a[15:13];
  wire paged = f4[c];
  wire is_ov   = vis ? !a[15] : (c == 3'd1) && ov_on;                // F8: the command bank over slot 1 wins over $F4, the DOCK and the EXROM (JS mapMemory puts it last)
  wire is_map  = vis ? a[15] : map_on && !is_ov;                    // F9: added memory in this chunk wins over $F4, the DOCK, the EXROM, HOME and the display RAM (JS mapMemory: the mapper first, then the command bank)
  wire is_home = !paged && !c[2] && !c[1] && !is_ov && !is_map;  // chunks 0 and 1
  wire is_disp = !paged && (c == 3'd2 || c == 3'd3) && !is_map && !is_ov;  // chunks 2 and 3
  wire is_ram  = !paged && c[2] && !is_map && !is_ov;        // chunks 4 to 7
  assign cart_ix = {exrom, c};
  wire is_cart = paged && cart_on[cart_ix] && !is_ov && !is_map;
  assign cart_sel = is_cart;
  wire is_ex   = paged && exrom && !is_ov && !is_map && !is_cart;
  wire is_dock = paged && !exrom && !is_ov && !is_map && !is_cart;
  wire [16:0] ext_old = is_ov ? {4'b0100, a[12:0]} : is_ram ? {1'b1, a} : is_home ? {3'b000, a[13:0]} : {4'b0010, a[12:0]};
  // the slow door's ranges (V core/slow-door.js: HOME_RANGES, EX_RANGES): constant compares on the address, with the shown-image flags
  wire [13:0] ah = a[13:0]; wire [12:0] ax = a[12:0];
`ifdef PLANT_SPD_TAG435
  wire [13:0] tag_end = 14'h0434;                             // planted fault (bench only): the tagged RET at $0435 is left out of the range
`else
  wire [13:0] tag_end = 14'h0435;
`endif
  assign tag = (is_home && ((ah >= 14'h03F3 && ah <= tag_end) || (ah >= 14'h0354 && ah <= 14'h0358) || (ah >= 14'h09ED && ah <= 14'h09F1)))
            || (is_ex && ((ax >= 13'h0068 && ax <= 13'h01AA) || (ax >= 13'h08B0 && ax <= 13'h08B4)));
  wire [7:0] b8 = vis ? {6'b111111, a[14:13]} : map_b8;          // in the hidden map the upper half is pages $FC-$FF of bank 3 ($E000: the window, page $FF until S9)
  wire vid = map_vid && !vis, nomem = map_nomem && !vis, prot = map_prot && !vis, ovo = ov_open && !vis;
`ifdef PLANT_RAM_NOGUARD
  wire ramw = vis && c == 3'd7 && wpage != 8'd0;             // planted fault (bench only): the page guard off: the 2068's RAM (pages 1-7) can be reached
`else
  wire ramw = vis && c == 3'd7 && wpage[7:3] != 5'd0;
`endif
  assign ext_addr = ramw ? {2'b01, wpage, a[12:0]} : is_map ? (vid ? {2'b10, 2'b00, map_b8[5:0], a[12:0]} : {2'b11, b8, a[12:0]}) : {6'b000000, ext_old};
  assign ext_ov = (is_ov && !ovo) || is_cart;                 // a bank-2 byte at the board's own page (the command bank's or the cartridge's)
`ifdef PLANT_CART_ROMWR
  wire cart_we = is_cart;                                     // planted fault (bench only): a ROM page of the cartridge takes writes
`else
  wire cart_we = is_cart && cart_wr[cart_ix];
`endif
  wire map_rw = is_map && !nomem;
  wire outside = is_home || is_ex || is_ram || ext_ov || map_rw;
  assign ext_rd = rd_ev && outside;
`ifdef PLANT_ROMWR
  assign ext_wr = wr_ev && (is_ram || is_home);      // planted fault (bench only): a ROM write reaches the port
`elsif PLANT_GW_GUARD
  assign ext_wr = wr_ev && (is_ram || is_ov);      // planted fault (bench only): a slot-1 write reaches bank 2 (the board takes it for a bank-2 write)
`else
`ifdef PLANT_ST_WRLOW
  assign ext_wr = wr_ev && (is_ram || (map_rw && !prot) || (vis && is_ov));     // planted fault (bench only): a write in the hidden map's lower half reaches the port
`else
  assign ext_wr = wr_ev && (is_ram || (map_rw && !prot) || cart_we);
`endif
`endif
  assign ext_wdata = dout;
  wire [7:0] disp_q;
  wire dump_take = dump_req && ph == 3'd4;
  assign w_take = w_req && tick && (ph == 3'd2 || ph == 3'd3 || ph[2] && ph != 3'd4);
  initial begin scr_we = 1'b0; scr_a = 14'd0; end
  always @(posedge clk) begin
    scr_we <= tick && (dp_use ? dp_we : (wr_ev && is_disp));
    scr_a <= dp_use ? dp_addr : a[13:0];
  end
  ts_dpram16k u_disp (.clk(clk), .tick(tick),
    .a_addr(dp_use ? dp_addr : a[13:0]), .a_we(dp_use ? dp_we : (wr_ev && is_disp)), .a_din(dp_use ? dp_din : dout), .a_q(disp_q),
    .b_addr(dump_take ? dump_addr : w_take ? {1'b0, w_addr} : vid_addr), .b_q(vid_q)
`ifdef TRACE_BENCH
    , .bd_we(bd_we), .bd_addr(bd_addr), .bd_din(bd_din), .bd_q(bd_q)
`endif
  );
  // The dump (F5 part 6): in phase 4 of a T-state, when dump_req is high, port B reads dump_addr instead of the picture's address (the picture reads in phases 0 and 1 only, F-27: no phase 4 byte is used by it);
  // the byte is on vid_q in phase 5 and is kept in dump_q, dump_ack is one tick high at phase 5 (the request is held until it). With dump_req low the port is exactly as before.
  reg dump_took = 1'b0;
  always @(posedge clk) begin
    dump_ack <= 1'b0;
    if (tick) begin
      dump_took <= dump_take;
      if (dump_took && ph == 3'd5) begin dump_q <= vid_q; dump_ack <= 1'b1; end
    end
  end
  initial begin dump_q = 8'd0; dump_ack = 1'b0; end
  assign dp_q = disp_q;
  assign ext_pick = !is_disp && !(is_dock || (is_ov && ovo) || (is_map && nomem));
  assign mem_byte = is_disp ? disp_q : (is_dock || (is_ov && ovo) || (is_map && nomem)) ? 8'hFF : ext_rdata;
endmodule
