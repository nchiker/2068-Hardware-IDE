// Measurement wrapper (ours, MIT): the whole stock machine, ts_machine without TRACE_BENCH (F4 step end). Inputs (reset, tick, keys, EAR, both sticks, the outside
// memory's read byte) come from one shift register; the outputs (outside address and strobes, write byte, picture, speaker, MIC, AY mix) are registered and XOR-reduced
// to one pin, so the machine keeps all its logic and fits the pins. The wrapper costs NI + NO registers and a few LUTs (not subtracted).
module w_stock (input clk, input si, output so);
  localparam NI = 2 + 40 + 1 + 16 + 8, NO = 17 + 1 + 1 + 8 + 1 + 9 + 10 + 4 + 1 + 1 + 1 + 10;
  reg [NI-1:0] sr; always @(posedge clk) sr <= {sr[NI-2:0], si};
  wire [16:0] ext_addr; wire [22:0] ea; assign ext_addr = ea[16:0]; wire ext_rd, ext_wr; wire [7:0] ext_wdata; wire pix_valid; wire [8:0] pix_line; wire [9:0] pix_col; wire [3:0] pix_c;
  wire frame_start, speaker, mic; wire [9:0] ay_mix;
  ts_machine u (.w_req(1'b0), .w_addr(13'd0), .w_take(), .w_q(), .scr_we(), .scr_a(), .cart_on(16'd0), .cart_wr(16'd0), .mw_rd(1'b0), .mw_wr(1'b0), .clk(clk), .tick(sr[1]), .rst(sr[0]), .ext_addr(ea), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(sr[NI-1:NI-8]), .ext_fq(24'd0), .ext_fsel(1'b0),
    .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .frame_start(frame_start),
    .keys_n(sr[41:2]), .ear(sr[42]), .joy0_n(sr[50:43]), .joy1_n(sr[58:51]), .speaker(speaker), .mic(mic), .ay_mix(ay_mix), .dump_req(1'b0), .dump_addr(14'd0), .dump_q(), .dump_ack(), .m1_addr(), .ph_o(), .ff_o(), .border_o(), .io_wr(), .io_addr(), .io_wdata(), .xio_sel(1'b0), .xio_q(8'd0), .gw_on(1'b0), .ov_on(1'b0), .ov_open(1'b0), .pat_on(1'b0), .pat_at(16'd0), .pat_tgt(16'd0), .fetch_go(), .read_go(), .read_take(), .intack(), .ext_ov(), .di_take(), .io_t1(), .io_rd_start(), .io_rd_take(), .a_o(), .f4_o(), .mem_on(1'b0), .mem_sel(8'd0), .mem_clr(1'b0), .mem_q(), .mem_hit(), .st0(), .st1(), .dma_on(1'b0), .dp_use(1'b0), .dp_we(1'b0), .dp_addr(14'd0), .dp_din(8'd0), .dp_q(), .dma_go(), .dma_ghv(1'b0), .dma_gn(13'd0), .ceil(2'd0), .spd_setw(1'b0), .spd_setv(2'd0), .tape(1'b0), .spd_base(), .spd_eff(), .spd_slow(), .spd_ent(), .rslot_ev(), .hold_run(), .stop_left());
  wire [NO-1:0] o = {ext_addr, ext_rd, ext_wr, ext_wdata, pix_valid, pix_line, pix_col, pix_c, frame_start, speaker, mic, ay_mix};
  reg [NO-1:0] oc; always @(posedge clk) oc <= o;
  reg r; always @(posedge clk) r <= ^oc; assign so = r;
endmodule
