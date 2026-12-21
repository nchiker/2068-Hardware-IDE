// Measurement wrapper (ours, MIT): the SCLD 2 drawing engine core, scld2_front + scld2_engine (with `define ENGINE2: scld2_mc, Engine 2) as engine_top.v joins them, without the bench's debug outputs. Every input comes from one shift register
// (rst, the CPU port, bank_in, m_ack, m_rvalid, m_rdata, r_q, c_q, any_cov); every output (the CPU port, the memory port, the record and covered-map ports, busy, run) is registered and XOR-reduced to one pin,
// so the engine keeps all its logic and fits the pins. slot_v is left unconnected here: it feeds scld2_pace inside the engine. The wrapper costs NI + NO registers and a few LUTs (subtracted in engine-core.md).
module w_engine (input clk, input si, output so);
  localparam NI = 1 + 1 + 1 + 6 + 8 + 1 + 1 + 1 + 32 + 18 + 1 + 1, NO = 2 + 1 + 1 + 8 + 1 + 1 + 17 + 4 + 32 + 13 + 1 + 1 + 18 + 12 + 1 + 1;
  reg [NI-1:0] sr; always @(posedge clk) sr <= {sr[NI-2:0], si};
  wire rst = sr[0], cpu_req = sr[1], cpu_we = sr[2], bank_in = sr[3], m_ack = sr[4], m_rvalid = sr[5], c_q = sr[6], any_cov = sr[7];
  wire [5:0] cpu_reg = sr[13:8]; wire [7:0] cpu_wdata = sr[21:14]; wire [31:0] m_rdata = sr[53:22]; wire [17:0] r_q = sr[71:54];
  wire cpu_ack, cpu_wait; wire [7:0] cpu_rdata;
  wire m_req, m_we; wire [16:0] m_addr; wire [3:0] m_be; wire [31:0] m_wdata;
  wire [12:0] r_addr; wire r_re, r_we; wire [17:0] r_d; wire [11:0] c_addr;
  wire start, go, romset, busy, run, clr_pace;
  wire [3:0] cmd; wire [2:0] mode, eng_win; wire drawn; wire [7:0] vl, vt;
  wire [4:0] p_idx; wire [7:0] p_q; wire [3:0] w_idx; wire [7:0] w_q, w_wd; wire w_we;
  wire ans_clr, ans_we; wire [39:0] ans;
`ifdef ENGINE2
  wire mode_wr, cpu_hit, e2start; wire [2:0] e2mode; wire e2drawn;
  scld2_e2_top u_e2 (.clk(clk), .rst(rst), .cpu_req(cpu_req), .cpu_we(cpu_we), .cpu_reg(cpu_reg), .cpu_wdata(cpu_wdata), .bank_in(bank_in), .cpu_ack(cpu_ack), .cpu_wait(cpu_wait), .cpu_rdata(cpu_rdata), .cpu_hit(cpu_hit),
    .mode(e2mode), .drawn(e2drawn), .mode_wr(mode_wr), .r_addr(r_addr), .r_re(r_re), .r_we(r_we), .r_d(r_d), .r_q(r_q), .r_hold(1'b0), .c_addr(c_addr), .c_q(c_q), .any_cov(any_cov),
    .m_req(m_req), .m_we(m_we), .m_addr(m_addr), .m_be(m_be), .m_wdata(m_wdata), .m_ack(m_ack), .m_rvalid(m_rvalid), .m_rdata(m_rdata), .busy(busy), .run(run), .start(e2start), .slot_v());
`else
  scld2_front u_front (.clk(clk), .rst(rst), .cpu_req(cpu_req), .cpu_we(cpu_we), .cpu_reg(cpu_reg), .cpu_wdata(cpu_wdata), .cpu_ack(cpu_ack), .cpu_wait(cpu_wait), .cpu_rdata(cpu_rdata),
    .bank_in(bank_in), .start(start), .go(go), .cmd(cmd), .mode_o(mode), .drawn_o(drawn), .romset(romset), .eng_win(eng_win), .view_left(vl), .view_top(vt),
    .p_idx(p_idx), .p_q(p_q), .w_idx(w_idx), .w_q(w_q), .w_we(w_we), .w_wd(w_wd), .ans_clr(ans_clr), .ans_we(ans_we), .ans(ans), .ans_bwe(1'b0), .ans_bidx(4'd0), .ans_bd(8'd0), .st_full(1'b0), .st_refused(1'b0), .busy(busy), .run(run), .clr_pace(clr_pace),
    .r_hold(1'b0), .mode_wr(), .cpu_hit());
  scld2_engine u_engine (.clk(clk), .rst(rst), .start(start), .go(go), .cmd(cmd), .mode(mode), .drawn(drawn), .romset(romset), .win(eng_win), .view_left(vl), .view_top(vt),
    .p_idx(p_idx), .p_q(p_q), .w_idx(w_idx), .w_q(w_q), .w_we(w_we), .w_wd(w_wd), .ans_clr(ans_clr), .ans_we(ans_we), .ans(ans), .clr_pace(clr_pace),
    .busy(busy), .run(run), .slot_v(),
    .m_req(m_req), .m_we(m_we), .m_addr(m_addr), .m_be(m_be), .m_wdata(m_wdata), .m_ack(m_ack), .m_rvalid(m_rvalid), .m_rdata(m_rdata),
    .r_addr(r_addr), .r_re(r_re), .r_we(r_we), .r_d(r_d), .r_q(r_q), .c_addr(c_addr), .c_q(c_q), .any_cov(any_cov));
`endif
`ifdef ENGINE2
  wire cpu_hit_o = cpu_hit, mode_wr_o = mode_wr;
`else
  wire cpu_hit_o = 1'b0, mode_wr_o = 1'b0;
`endif
  wire [NO-1:0] o = {cpu_hit_o, mode_wr_o, cpu_ack, cpu_wait, cpu_rdata, m_req, m_we, m_addr, m_be, m_wdata, r_addr, r_re, r_we, r_d, c_addr, busy, run};
  reg [NO-1:0] oc; always @(posedge clk) oc <= o;
  `ifndef W_STAMP
`define W_STAMP 32'h0
`endif
  reg r; always @(posedge clk) r <= ^oc ^ (^(sr[31:0] & `W_STAMP)); assign so = r;      // the stamp term folds away when it is 0 (M4-3: the stamps are three netlists for place-and-route)
endmodule
