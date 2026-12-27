// Ours (network E3), MIT. ts_net alone with its 2K block RAM, for the serial bench (net_bench.cpp; tests/fpga-net-rtl.mjs).
module net_top(
  input clk, input rst, input forget, input on, input loaded, input vis, input boot, input [7:0] reg_sel,
  input io_wr, input [7:0] io_addr, input [7:0] io_wdata, input io_rd_start, input io_rd_take,
  output sel, output [7:0] q, input fetch_go, input [15:0] a, input home0, input read_take, input [7:0] di_take,
  output trap, input rx, output tx
);
  wire bsel, b_we; wire [10:0] b_ra, b_wa; wire [7:0] b_wd; reg [7:0] b_q = 8'd0;
  reg [7:0] m [0:2047];
  always @(posedge clk) begin if (b_we) m[b_wa] <= b_wd; b_q <= m[b_ra]; end
  ts_net u_net(.clk(clk), .rst(rst), .forget(forget), .on(on), .loaded(loaded), .vis(vis), .boot(boot), .reg_sel(reg_sel), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take), .sel(sel), .q(q),
    .fetch_go(fetch_go), .a(a), .home0(home0), .read_take(read_take), .di_take(di_take), .bsel(bsel), .b_ra(b_ra), .b_q(b_q), .b_we(b_we), .b_wa(b_wa), .b_wd(b_wd), .b_busy(1'b0), .trap(trap), .rx(rx), .tx(tx));
endmodule
