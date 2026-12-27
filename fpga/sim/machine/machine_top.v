// The simulation top of the stock machine bench: ts_machine and the outside-memory model joined (F4_BRIEF.md 4.1). Only the bench's port group is brought out.
module machine_top (
  input  clk, input tick, input rst,
  input  [39:0] keys_n, input ear, input tape, input [7:0] joy0_n, input [7:0] joy1_n, output [9:0] ay_mix,
  // the picture and the speaker
  output pix_valid, output [8:0] pix_line, output [9:0] pix_col, output [3:0] pix_c, output frame_start, output speaker, output mic,
  // model controls
  input  [2:0] lat, input plant_en, input [16:0] plant_addr,
  input  mbd_we, input [14:0] mbd_addr, input [7:0] mbd_din, output [7:0] mbd_q,
  // ts_machine's bench ports
  output [15:0] dbg_a, output [7:0] dbg_do, output [6:0] dbg_pins, output dbg_intack_n, output [7:0] dbg_di, output dbg_int_n, output dbg_cen, output [2:0] dbg_phase,
  output dbg_row_new, output [7:0] dbg_f4, output [7:0] dbg_ff, output dbg_t1, output [1:0] dbg_cyc1, output dbg_due,
  input  dbg_wait_n, input dbg_hold, input dbg_cen_in,
  output [211:0] dbg_reg, output [15:0] dbg_bwz, output dbg_bq, output dbg_bsetei,
  input  dbg_dirset, input [211:0] dbg_dir, input [15:0] dbg_dirwz, input dbg_dirq,
  input  ov_stop_en, input ov_stop, input ov_int_en, input ov_int, input ov_di_en, input [7:0] ov_di,
  input  pl_en, input [7:0] pl_f4, input [7:0] pl_ff, input [2:0] pl_ph, input [7:0] pl_lt, input [8:0] pl_line,
  input  [2:0] pl_border, input pl_mic, input pl_spk, input [7:0] pl_frames, input pl_req,
  input  pl_ayw_en, input pl_ayw_sel, input [7:0] pl_ayw_val,
  input  bd_we, input [13:0] bd_addr, input [7:0] bd_din, output [7:0] bd_q
);
  wire [22:0] ext_addr; wire ext_rd, ext_wr; wire [7:0] ext_wdata, ext_rdata;
  ts_machine u_m (.w_req(1'b0), .w_addr(13'd0), .w_take(), .w_q(), .scr_we(), .scr_a(), .mw_rd(1'b0), .mw_wr(1'b0), .clk(clk), .tick(tick), .rst(rst), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata), .ext_fq(24'd0), .ext_fsel(1'b0),
    .keys_n(keys_n), .ear(ear), .joy0_n(joy0_n), .joy1_n(joy1_n), .ay_mix(ay_mix), .dump_req(1'b0), .dump_addr(14'd0), .dump_q(), .dump_ack(), .m1_addr(), .ph_o(), .ff_o(), .border_o(), .io_wr(), .io_addr(), .io_wdata(), .xio_sel(1'b0), .xio_q(8'd0), .cart_on(16'd0), .cart_wr(16'd0), .cart_sel(), .cart_ix(), .gw_on(1'b0), .ov_on(1'b0), .ov_open(1'b0), .pat_on(1'b0), .pat_at(16'd0), .pat_tgt(16'd0), .fetch_go(), .read_go(), .read_take(), .intack(), .ext_ov(), .di_take(), .io_t1(), .io_rd_start(), .io_rd_take(), .a_o(), .f4_o(), .dp_use(1'b0), .dp_we(1'b0), .dp_addr(14'd0), .dp_din(8'd0), .dp_q(), .mem_on(1'b0), .mem_sel(8'd0), .mem_clr(1'b0), .mem_q(), .mem_hit(), .st0(), .st1(), .dma_on(1'b0), .dma_go(), .dma_ghv(1'b0), .dma_gn(13'd0), .ceil(2'd0), .spd_setw(1'b0), .spd_setv(2'd0), .tape(tape), .spd_base(), .spd_eff(), .spd_slow(), .spd_ent(), .rslot_ev(), .hold_run(), .sc_hold(), .latch_o(), .flash_o(), .stop_left(),
    .vis(1'b0), .wpage(8'd0), .vsub(1'b0), .vbyte(8'd0), .vwin(1'b0), .vint(1'b0), .v_start(), .v_take(),
    .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .frame_start(frame_start), .speaker(speaker), .mic(mic),
    .dbg_a(dbg_a), .dbg_do(dbg_do), .dbg_pins(dbg_pins), .dbg_intack_n(dbg_intack_n), .dbg_di(dbg_di), .dbg_int_n(dbg_int_n), .dbg_cen(dbg_cen), .dbg_phase(dbg_phase), .dbg_row_new(dbg_row_new), .dbg_t1(dbg_t1), .dbg_due(dbg_due), .dbg_cyc1(dbg_cyc1), .dbg_f4(dbg_f4), .dbg_ff(dbg_ff),
    .dbg_wait_n(dbg_wait_n), .dbg_hold(dbg_hold), .dbg_cen_in(dbg_cen_in), .dbg_reg(dbg_reg), .dbg_bwz(dbg_bwz), .dbg_bq(dbg_bq), .dbg_bsetei(dbg_bsetei),
    .dbg_dirset(dbg_dirset), .dbg_dir(dbg_dir), .dbg_dirwz(dbg_dirwz), .dbg_dirq(dbg_dirq),
    .ov_stop_en(ov_stop_en), .ov_stop(ov_stop), .ov_int_en(ov_int_en), .ov_int(ov_int), .ov_di_en(ov_di_en), .ov_di(ov_di),
    .pl_en(pl_en), .pl_f4(pl_f4), .pl_ff(pl_ff), .pl_ph(pl_ph), .pl_lt(pl_lt), .pl_line(pl_line), .pl_border(pl_border), .pl_mic(pl_mic), .pl_spk(pl_spk), .pl_frames(pl_frames), .pl_req(pl_req), .pl_ayw_en(pl_ayw_en), .pl_ayw_sel(pl_ayw_sel), .pl_ayw_val(pl_ayw_val),
    .bd_we(bd_we), .bd_addr(bd_addr), .bd_din(bd_din), .bd_q(bd_q));
  ext_mem_model u_x (.clk(clk), .tick(tick), .ext_addr(ext_addr[16:0]), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata),
    .lat(lat), .plant_en(plant_en), .plant_addr(plant_addr), .bd_we(mbd_we), .bd_addr(mbd_addr), .bd_din(mbd_din), .bd_q(mbd_q));
endmodule
