// Ours (F8 part 1), MIT. The gateway as the tops see it: ts_gw (the pair, the registers, the store, the bank switch) and ts_doors (the door table) joined, so ts_top and the benches wire the same thing once.
// No logic of its own. gw_on, banks and ex_sd come from ts_romctl (RUN with banks loaded; the loaded banks; the EXROM from bank 2); the machine's events and pins from ts_machine; its hooks go back (ov_*, pat_*).
module ts_gateway #(parameter SCLD2 = 0) (
  // connected stage C4: the SCLD 2 register path (ts_gw) and the movers' busy flag (F-154)
  input  io_wr_start, output sc_req, output sc_we, output [5:0] sc_reg, output [7:0] sc_wd, input sc_ack, input [7:0] sc_rdata, output sc_wait, output mv_busy, output mv_left, output mv_vid, input sc_on, input sc_busy,          // R3b: the drawing engine is busy (a DMA to or from video memory waits for it)
  
  input  clk, input rst, input gw_on, input [7:0] banks, input ex_sd,
  // storage S2: passed to ts_gw ($04 bit 7 and the store's block RAM)
  input  stor, input st_rsel, input [10:0] st_ra, input st_we_x, input [10:0] st_wa, input [7:0] st_wd, output [7:0] st_q, output st_busy,
  // from ts_machine
  input  [15:0] a, input [7:0] f4, input ff7, input fetch_go, input read_go, input read_take, input intack, input [7:0] di_take,
  input  io_wr, input [7:0] io_addr, input [7:0] io_wdata, input io_rd_start, input io_rd_take,
  input  mem_on, input dma_on, input [7:0] mem_q, input mem_hit, input st0, input st1, input dma_go, input [2:0] ph, input tick, input [1:0] spd_base, input [1:0] ceil,       // F9: the memory part (the machine's ts_mapper: register read, flags) and whether the DMA is built ($04)
  // to ts_machine and the memory
  output forget, output [7:0] sel_o, output gw_sel, output [7:0] gw_q, output menu_go, output ov_on, output ov_open, output [7:0] ov_page, output pat_on, output [15:0] pat_at, output [15:0] pat_tgt,
  // the report's fields: the value of $32, the door, the entries
  output [7:0] r_bank, output [3:0] r_door, output [15:0] r_ent,
  // the second AY's sound, the new keys held (ts_keys) and $24 bit 0 to it
  input  [27:0] newkeys, output keys_quiet, output [9:0] ay2_mix,
  output [15:0] r_dma_n, output [23:0] r_dma_left, output [7:0] r_dma_err, output dma_busy, output dma_ghv, output [12:0] dma_gn,
  // F9 part 4b: the movers' SDRAM word jobs (to ts_board_mem), port A of the display RAM (to ts_machine), the flags the bench reads
  output d_rd, output d_wr, output [1:0] d_bank, output [20:0] d_addr, output [31:0] d_wword, output [3:0] d_wmask, input [31:0] d_q, input d_ok, input slot_want, input [1:0] eff, input d_busy, output [1:0] d_mode,      // F10 (F-98): eff the CPU's speed at the go, d_busy and d_mode the movers' part of the SDRAM port's handshake above 1x
  output dp_use, output dp_we, output [13:0] dp_addr, output [7:0] dp_din, input [7:0] dp_q, output mv_late, output mv_bad
);
  wire report; wire [7:0] ay2_q;
  wire enter_ev, enter_b3, leave_err, stale_ev, hide_eff, cmd_on, in_door, s0_nz, s0_is1; wire [3:0] enter_which; wire [7:0] cmd_eff, cmd_o;
  wire [7:0] dma_q; wire dma_hit;
  ts_gw #(.SCLD2(SCLD2)) u_gw (.stor(stor), .st_rsel(st_rsel), .st_ra(st_ra), .st_we_x(st_we_x), .st_wa(st_wa), .st_wd(st_wd), .st_q(st_q), .st_busy(st_busy), .io_wr_start(io_wr_start), .sc_req(sc_req), .sc_we(sc_we), .sc_reg(sc_reg), .sc_wd(sc_wd), .sc_ack(sc_ack), .sc_rdata(sc_rdata), .sc_wait(sc_wait), .fast8(eff == 2'd3), .clk(clk), .rst(rst), .gw_on(gw_on), .banks(banks), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take), .spd_base(spd_base), .ceil(ceil), .mem_on(mem_on), .dma_on(dma_on), .mem_q(mem_q), .mem_hit(mem_hit), .dma_q(dma_q), .dma_hit(dma_hit), .gw_sel(gw_sel), .gw_q(gw_q), .menu_go(menu_go),
    .enter_ev(enter_ev), .enter_which(enter_which), .enter_b3(enter_b3), .leave_err(leave_err), .forget(forget), .stale_ev(stale_ev), .hide_eff(hide_eff),
    .ov_on(ov_on), .ov_open(ov_open), .cmd_eff(cmd_eff), .cmd_on(cmd_on), .in_door(in_door), .s0_nz(s0_nz), .s0_is1(s0_is1), .cmd_o(cmd_o), .door_o(r_door), .sel_o(sel_o), .report(report), .newkeys(newkeys), .ay2_q(ay2_q), .keys_quiet(keys_quiet));
  ts_ay2 u_ay2 (.clk(clk), .rst(rst), .wr(gw_on && io_wr && io_addr == 8'h2F && sel_o[7:4] == 4'h8), .r(sel_o[3:0]), .wd(io_wdata), .report(report), .hush(forget), .q(ay2_q), .sound(ay2_mix));
  // F9 part 2: the DMA's front
  ts_dma u_dma (.vid_on(SCLD2 != 0), .eng_busy(sc_busy), .sc_on(sc_on), .clk(clk), .clr(rst || forget), .ph(ph), .tick(tick), .on(dma_on && gw_on), .sel(sel_o), .w(io_wr && io_addr == 8'h2F), .wd(io_wdata), .go(dma_go), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take), .is2F(io_addr == 8'h2F),
    .q(dma_q), .hit(dma_hit), .n_go(r_dma_n), .left_o(r_dma_left), .err_o(r_dma_err), .busy(dma_busy), .ghv(dma_ghv), .gn(dma_gn), .mv_busy_o(mv_busy), .mv_left_o(mv_left), .mv_vid_o(mv_vid),
    .d_rd(d_rd), .d_wr(d_wr), .d_bank(d_bank), .d_addr(d_addr), .d_wword(d_wword), .d_wmask(d_wmask), .d_q(d_q), .d_ok(d_ok), .slot_want(slot_want), .fast(eff != 2'd0), .fast8(eff == 2'd3), .d_busy(d_busy), .d_mode(d_mode), .dp_use(dp_use), .dp_we(dp_we), .dp_addr(dp_addr), .dp_din(dp_din), .dp_q(dp_q), .mv_late(mv_late), .mv_bad(mv_bad));
  ts_doors u_doors (.clk(clk), .rst(rst), .gw_on(gw_on), .banks(banks), .ex_sd(ex_sd), .a(a), .f4(f4), .exrom(ff7),
    .fetch_go(fetch_go), .read_go(read_go), .read_take(read_take), .intack(intack), .di_take(di_take), .cmd_on(cmd_on), .in_door(in_door), .s0_nz(s0_nz), .s0_is1(s0_is1), .st0(st0), .st1(st1),
    .enter_ev(enter_ev), .enter_which(enter_which), .enter_b3(enter_b3), .leave_err(leave_err), .forget(forget), .stale_ev(stale_ev), .hide_eff(hide_eff), .report(report),
    .pat_on(pat_on), .pat_at(pat_at), .pat_tgt(pat_tgt), .ent(r_ent));
  assign ov_page = cmd_eff + 8'd8;                         // the bank-2 page of command bank n (F-62); cmd_eff < 248 when the bank exists, else ov_open and the page is not used
  assign r_bank = cmd_on ? cmd_o : 8'hFF;
endmodule
