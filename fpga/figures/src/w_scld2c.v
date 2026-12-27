// Measurement wrapper (ours, MIT; connected stage C3, fpga/SCLD2_CONNECT_BRIEF.md 7): scld2_conn with the engine, the registers, the palette RAM, the record RAM and the display, every port brought to one shift register in
// (rst, the CPU port, the frame counters, the pixel stream, the SDRAM answers, the palette's read address) and every output registered and XOR-reduced to one pin, so nothing is pruned and the part fits the pins. The wrapper costs
// NI + NO + 1 registers and a few LUTs (not part of any module's row: it is its own row). W_STAMP folds a 32-bit constant into the reduction so each stamp is a different netlist for place-and-route (medians of three).
module w_scld2c (input clk, input si, output so);
  localparam NI = 135, NO = 156;
  reg [NI-1:0] sr; always @(posedge clk) sr <= {sr[NI-2:0], si};
  wire rst, c_req, c_we, bank_in, frame_tick, s_valid, ej_tk, er_t, sd_rwe, d_ack, d_rvalid; wire [2:0] sd_wa, sd_ra; wire [5:0] c_reg; wire [7:0] c_wdata, pa_a; wire [8:0] line_in, s_line; wire [9:0] s_col; wire [3:0] s_c; wire [31:0] sd_rd, d_rdata;
  assign {rst, c_req, c_we, c_reg, c_wdata, bank_in, frame_tick, line_in, s_valid, s_line, s_col, s_c, ej_tk, er_t, sd_wa, sd_rwe, sd_ra, sd_rd, d_ack, d_rvalid, d_rdata, pa_a} = sr;
  wire c_ack, c_wait, o_valid, o_stock, ej_t, ej_we, ej_h, d_req, slot_want, busy, run, start; wire [7:0] c_rdata, o_idx, late_lines; wire [8:0] o_line; wire [9:0] o_col; wire [23:0] pa_q; wire [16:0] d_addr; wire [14:0] ej_line; wire [31:0] sd_wq; wire [3:0] sd_wm;
  wire [5:0] wbase; wire [2:0] mode; wire [9:0] slot_v;
  scld2_conn u_conn (.hk_we(1'b0), .hk_a(14'd0), .v_req(), .v_addr(), .v_take(1'b0), .v_q(8'd0), .mv_vid(1'b0), .vw_want(1'b0), .vw_hold(), .clk(clk), .rst(rst), .c_req(c_req), .c_we(c_we), .c_reg(c_reg), .c_wdata(c_wdata), .bank_in(bank_in), .c_ack(c_ack), .c_wait(c_wait), .c_rdata(c_rdata),
    .frame_tick(frame_tick), .line_in(line_in), .latch_tick(1'b0), .flash(1'b0), .s_valid(s_valid), .s_line(s_line), .s_col(s_col), .s_c(s_c), .o_valid(o_valid), .o_line(o_line), .o_col(o_col), .o_idx(o_idx), .o_stock(o_stock),
    .clk_p(clk), .pa_a(pa_a), .pa_q(pa_q), .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_tk), .er_t(er_t), .clk_sd(clk), .sd_wa(sd_wa), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(sd_rwe), .sd_ra(sd_ra), .sd_rd(sd_rd),
    .d_req(d_req), .d_addr(d_addr), .d_ack(d_ack), .d_rvalid(d_rvalid), .d_rdata(d_rdata), .slot_want(slot_want),
    .late_lines(late_lines), .wbase(wbase), .mode(mode), .busy(busy), .run(run), .start(start), .slot_v(slot_v));
  wire [NO-1:0] o = {c_ack, c_wait, c_rdata, o_valid, o_line, o_col, o_idx, o_stock, pa_q, ej_t, ej_we, ej_h, ej_line, sd_wq, sd_wm, d_req, d_addr, slot_want, late_lines, wbase, mode, busy, run, start};
  reg [NO-1:0] oc; always @(posedge clk) oc <= o;
`ifndef W_STAMP
`define W_STAMP 32'h0
`endif
  reg r; always @(posedge clk) r <= ^oc ^ (^(sr[31:0] & `W_STAMP) ^ (^slot_v)); assign so = r;
endmodule
