// Ours (engine core measurement, fpga/ENGINE_BRIEF.md section 5), MIT. The bench top: the front and the engine with every port brought out to the C++ bench, and the debug outputs that must not be in the
// measured modules: dbg_tally (slots since the command write, accumulated here from the engine's slot_v), dbg_busy, dbg_run. PLANT_* defines are bench-only faults, each compiled for one run.
module engine_top (
  input clk, input rst,
  input cpu_req, input cpu_we, input [5:0] cpu_reg, input [7:0] cpu_wdata,
  output cpu_ack, output cpu_wait, output [7:0] cpu_rdata,
  input bank_in,
  output m_req, output m_we, output [16:0] m_addr, output [3:0] m_be, output [31:0] m_wdata, input m_ack, input m_rvalid, input [31:0] m_rdata,
  output [12:0] r_addr, output r_re, output r_we, output [17:0] r_d, input [17:0] r_q,
  output [19:0] dbg_tally, output dbg_busy, output dbg_run, output dbg_start, output [2:0] dbg_mode, output dbg_drawn
);
  wire start, busy, run, mode_wr, cpu_hit; wire [9:0] slot_v; wire [2:0] mode; wire drawn;
`ifndef UCODE_HEX
`define UCODE_HEX "out/fpga/engine2/ucode.hex"
`endif
`ifndef UCODE_HEX_B
`define UCODE_HEX_B "out/fpga/engine2/ucode_b.hex"
`endif
  // the covered cells come from the machine's scld2_cover
  wire wm_we; wire [6:0] wm_a; wire [7:0] wm_d; wire [11:0] c_addr; wire c_row, c_run, c_desc, c_busy, cq, anyc; wire [5:0] c_cnt;
  scld2_cover u_cover (.clk(clk), .mode(mode), .we(wm_we), .wa(wm_a), .wd(wm_d), .c_addr(c_addr), .q_row(c_row), .q_run(c_run), .q_desc(c_desc), .c_q(cq), .any_cov(anyc), .run_busy(c_busy), .run_cnt(c_cnt));
  scld2_engine #(.UCODE(`UCODE_HEX), .UCODE_B(`UCODE_HEX_B)) u_e2 (.int_start(1'b0), .sw_act(1'b0), .flush_wait(1'b0), .wp_q(8'd0), .sweep_o(), .p_idx_o(), .view_left_o(), .view_top_o(), .view_scale_o(), .view_wr(), .fill_o(), .q_req(), .q_done(1'b1), .q_we(1'b0), .q_idx(4'd0), .q_d(8'd0), .q_n(), .q_m(), .flip_pending(1'b0), .clk(clk), .rst(rst), .cpu_req(cpu_req), .cpu_we(cpu_we), .cpu_reg(cpu_reg), .cpu_wdata(cpu_wdata), .bank_in(bank_in),
    .cpu_ack(cpu_ack), .cpu_wait(cpu_wait), .cpu_rdata(cpu_rdata), .cpu_hit(cpu_hit), .mode(mode), .drawn(drawn), .set_o(), .mode_wr(mode_wr),
    .r_addr(r_addr), .r_re(r_re), .r_we(r_we), .r_d(r_d), .r_q(r_q), .r_hold(1'b0), .c_addr(c_addr), .c_row(c_row), .c_run(c_run), .c_desc(c_desc), .c_q(cq), .any_cov(anyc), .c_busy(c_busy), .c_cnt(c_cnt), .wm_we(wm_we), .wm_a(wm_a), .wm_d(wm_d),
    .m_req(m_req), .m_we(m_we), .m_addr(m_addr), .m_be(m_be), .m_wdata(m_wdata), .m_ack(m_ack), .m_idle(1'b1), .m_rvalid(m_rvalid), .m_rdata(m_rdata),
    .busy(busy), .run(run), .start(start), .slot_v(slot_v));
  reg [19:0] tally;
  always @(posedge clk) begin
    if (rst) tally <= 20'd0;
    else if (start) tally <= {10'd0, slot_v};         // slot_v is zero in clock c0
    else tally <= tally + {10'd0, slot_v};
  end
  assign dbg_tally = tally; assign dbg_busy = busy; assign dbg_run = run; assign dbg_start = start; assign dbg_mode = mode; assign dbg_drawn = drawn;
endmodule
