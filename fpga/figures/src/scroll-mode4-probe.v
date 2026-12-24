// Ours, MIT. The counters behind the second half of fpga/figures/scroll-mode4.md. Not part of any build: to measure again, paste it into a COPY of the tree, in fpga/sim/board/board_machine_top.v before
// "assign sc_pq = u_sc.u_pal.pa[sc_pa];" (inside `ifdef SCLD2_SIM), and run node fpga/figures/src/scroll-mode4.mjs there with the lines of the bench's output that start with PROB printed (the script does not print them).
// Since step EB the engine's client is scld2_ebuf: the signals this reads (set_t, etk, sewe, u_wm, u_sc.jf) are gone, so it is for the tree before EB only.
// PROBE: clk_sd clocks by state (0 to 11, the list below), then the jobs. PROBW: of each state the part that belongs to write jobs, then clocks in the join register and clocks of the core's request before it.
  // ---- scratch probe (not in the repository): where the engine's memory time goes, in clk_sd clocks (4 a tick), while the engine runs
  wire pj_go = mem.port.do_t && mem.port.u_sel == 2'd3;
  reg p_run = 1'b0, p_rdfl = 1'b0, p_rdv = 1'b0;
  integer p_c[0:15]; integer p_w[0:15]; integer p_n[0:15]; integer p_acc, p_jfc, p_mrq; integer p_i; reg [10:0] p_lrow, p_rrow; reg p_have = 1'b0, p_haver = 1'b0; reg p_go_d = 1'b0;
  always @(posedge clk_sd) begin
    if (sc_run_o && !p_run) begin for (p_i = 0; p_i < 16; p_i = p_i + 1) begin p_c[p_i] = 0; p_w[p_i] = 0; p_n[p_i] = 0; end p_acc = 0; p_jfc = 0; p_mrq = 0; p_have = 1'b0; p_haver = 1'b0; end
    p_run <= sc_run_o;
    if (pj_go && !mem.port.u_we) begin p_rdfl <= 1'b1; p_rdv <= 1'b0; end
    if (mem.port.rvalid && mem.port.own == 4'd8) p_rdv <= 1'b1;
    if (u_sc.m_rvalid) p_rdfl <= 1'b0;
    if (sc_run_o) begin
      // 0 core, 1 request on the way to the port, 2 slot wait (1x), 3 port registering, 4 refresh, 5 display, 6 CPU, 7 other, 8 the engine's previous command still running, 9 read command, 10 way back, 11 go clock
      if (mem.port.set_t != mem.port.etk) begin
        if (pj_go) begin p_c[11] = p_c[11] + 1; if (mem.port.sewe) p_w[11] = p_w[11] + 1; end
        else if (!mem.port.idle) case (mem.port.own)
          4'd0, 4'd1: begin p_c[6] = p_c[6] + 1; if (mem.port.sewe) p_w[6] = p_w[6] + 1; end
          4'd2: begin p_c[4] = p_c[4] + 1; if (mem.port.sewe) p_w[4] = p_w[4] + 1; end
          4'd7: begin p_c[5] = p_c[5] + 1; if (mem.port.sewe) p_w[5] = p_w[5] + 1; end
          4'd8, 4'd9: begin p_c[8] = p_c[8] + 1; if (mem.port.sewe) p_w[8] = p_w[8] + 1; end
          default: begin p_c[7] = p_c[7] + 1; if (mem.port.sewe) p_w[7] = p_w[7] + 1; end
        endcase
        else if (mem.port.c_pend || mem.port.fgo) begin p_c[6] = p_c[6] + 1; if (mem.port.sewe) p_w[6] = p_w[6] + 1; end
        else if (mem.port.d_pend) begin p_c[7] = p_c[7] + 1; if (mem.port.sewe) p_w[7] = p_w[7] + 1; end
        else if (mem.port.s_pend && mem.port.rsel) begin p_c[4] = p_c[4] + 1; if (mem.port.sewe) p_w[4] = p_w[4] + 1; end
        else if (mem.port.s_pend && mem.port.u_sel == 2'd2) begin p_c[5] = p_c[5] + 1; if (mem.port.sewe) p_w[5] = p_w[5] + 1; end
        else if (!mem.port.s_pend && !mem.port.fast_s) begin p_c[2] = p_c[2] + 1; if (mem.port.sewe) p_w[2] = p_w[2] + 1; end
        else begin p_c[3] = p_c[3] + 1; if (mem.port.sewe) p_w[3] = p_w[3] + 1; end
      end else if (p_rdfl) begin
        if (!p_rdv) p_c[9] = p_c[9] + 1; else p_c[10] = p_c[10] + 1;
      end else if (u_sc.jf || u_sc.m_req) begin p_c[1] = p_c[1] + 1; if (u_sc.jf) p_jfc = p_jfc + 1; else p_mrq = p_mrq + 1; if (u_sc.jf ? u_sc.jwe : u_sc.m_we) begin p_w[1] = p_w[1] + 1; p_w[0] = p_w[0] + p_acc; end p_acc = 0; end
      else begin p_c[0] = p_c[0] + 1; p_acc = p_acc + 1; end
      // jobs: 0 reads, 1 writes, 2 full words, 3 CPU jobs, 4 refreshes, 5 display jobs, 6 other jobs, 7 engine job in the same row as the engine job before, 8 write in the same row as the last read, 9 write in another row, 10 write with all four bytes
      if (mem.port.go && mem.port.idle) begin
        if (pj_go) begin
          if (mem.port.u_we) p_n[1] = p_n[1] + 1; else p_n[0] = p_n[0] + 1;
          if (!mem.port.u_we || mem.port.u_wm == 4'hF) p_n[2] = p_n[2] + 1;
          if (mem.port.u_we && mem.port.u_wm == 4'hF) p_n[10] = p_n[10] + 1;
          if (p_have && mem.port.u_row == p_lrow) p_n[7] = p_n[7] + 1;
          if (mem.port.u_we && p_haver) begin if (mem.port.u_row == p_rrow) p_n[8] = p_n[8] + 1; else p_n[9] = p_n[9] + 1; end
          p_lrow = mem.port.u_row; p_have = 1'b1;
          if (!mem.port.u_we) begin p_rrow = mem.port.u_row; p_haver = 1'b1; end
        end
        else if (mem.port.cpu_go) p_n[3] = p_n[3] + 1;
        else if (mem.port.dma_go) p_n[6] = p_n[6] + 1;
        else if (mem.port.rsel) p_n[4] = p_n[4] + 1;
        else if (mem.port.u_sel == 2'd2) p_n[5] = p_n[5] + 1;
        else p_n[6] = p_n[6] + 1;
      end
    end
    if (!sc_run_o && p_run) $display("PROBE %0d %0d %0d %0d %0d %0d %0d %0d %0d %0d %0d %0d | %0d %0d %0d %0d %0d %0d %0d %0d %0d %0d %0d", p_c[0], p_c[1], p_c[2], p_c[3], p_c[4], p_c[5], p_c[6], p_c[7], p_c[8], p_c[9], p_c[10], p_c[11], p_n[0], p_n[1], p_n[2], p_n[3], p_n[4], p_n[5], p_n[6], p_n[7], p_n[8], p_n[9], p_n[10]);
    if (!sc_run_o && p_run) $display("PROBW %0d %0d %0d %0d %0d %0d %0d %0d %0d %0d %0d %0d | %0d %0d", p_w[0], p_w[1], p_w[2], p_w[3], p_w[4], p_w[5], p_w[6], p_w[7], p_w[8], p_w[9], p_w[10], p_w[11], p_jfc, p_mrq);
  end
