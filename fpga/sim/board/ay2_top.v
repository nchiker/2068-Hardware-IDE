// Ours (fpga/REMAINING_PLAN.md part B), MIT. The simulation top of the second AY's bench (tests/fpga-ay2.mjs): the gateway as the boards wire it (ts_gateway: the pair, the doors, ts_ay2), the first chip
// (ts_ay, its hush from the gateway's start-up door) and ts_audio on the two added. The bench drives a port write (io_wr with io_addr, io_wdata: $27, $2F, $F5, $F6), an instruction fetch (fetch_go with a)
// reads gw_q (io_addr $2F) and ay_q ($F6), and holds new keys (newkeys, as ts_keys gives them). Everything else of the gateway is tied off. HOME is in chunk 0 unless f4 says otherwise.
module ay2_top (
  input clk, input rst,
  input [15:0] a, input [7:0] f4, input fetch_go,
  input io_wr, input [7:0] io_addr, input [7:0] io_wdata,
  input [27:0] newkeys,
  output [7:0] gw_q, output [7:0] ay_q, output quiet, input report_clr,
  output [9:0] ay1, output [9:0] ay2, output [15:0] smp, output frame_tick, output [15:0] peak
);
  wire forget;
  ts_gateway u_gw (.clk(clk), .rst(rst), .gw_on(1'b1), .banks(8'd5), .ex_sd(1'b0), .a(a), .f4(f4), .ff7(1'b0), .fetch_go(fetch_go), .read_go(1'b0), .read_take(1'b0), .intack(1'b0), .di_take(8'd0),
    .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(1'b0), .io_rd_take(1'b0), .io_wr_start(1'b0), .sc_ack(1'b0), .sc_rdata(8'd0), .sc_on(1'b0),
    .mem_on(1'b0), .dma_on(1'b0), .mem_q(8'd0), .mem_hit(1'b0), .st0(1'b1), .st1(1'b1), .dma_go(1'b0), .ph(3'd0), .tick(1'b1), .spd_base(2'd0), .ceil(2'd0), .d_q(32'd0), .d_ok(1'b0), .slot_want(1'b0), .eff(2'd0),
    .d_busy(1'b0), .dp_q(8'd0), .newkeys(newkeys), .keys_quiet(quiet), .ay2_mix(ay2), .forget(forget), .gw_q(gw_q));
  ts_ay u_ay (.clk(clk), .tick(1'b1), .rst(rst), .wr_sel(io_wr && io_addr == 8'hF5), .wr_dat(io_wr && io_addr == 8'hF6), .dout(io_wdata), .a(a), .joy0_n(8'hFF), .joy1_n(8'hFF), .hush(forget), .rd_data(ay_q), .sound(ay1));
  reg [10:0] sum = 11'd0; always @(posedge clk) sum <= {1'b0, ay1} + {1'b0, ay2};                      // as ts_top
  ts_audio u_aud (.clk(clk), .run(!rst), .spk(1'b0), .mic(1'b0), .tape_on(1'b0), .ay_mix(sum), .pa_en(), .bclk(), .lrck(), .din(), .frame_tick(frame_tick), .peak(peak), .peak_clr(report_clr), .smp_o(smp));
endmodule
