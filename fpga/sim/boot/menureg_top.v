// Ours, MIT. The top of the unit fpga-rom-menureg: ts_gw's register $0A wired to ts_romctl's menu event as ts_top wires it (less the S1 and developer-frame terms). menureg_bench.cpp drives the pair.
module menureg_top(input clk, input rst, input gw_on, input io_wr, input [7:0] io_addr, input [7:0] io_wdata, output [7:0] gw_q, output boot_open, output menu_asked, output rst_pulse);
  wire menu_go;
  ts_gw u_gw(.clk(clk), .rst(rst), .gw_on(gw_on), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .gw_q(gw_q), .menu_go(menu_go), .banks(8'd5), .forget(1'b0), .report(1'b0), .enter_ev(1'b0), .leave_err(1'b0), .stale_ev(1'b0), .hide_eff(1'b0));
  ts_romctl #(.BOOT0(0), .PULSE(8)) u_rc(.clk(clk), .mrst(1'b0), .io_wr(1'b0), .menu_ev(menu_go), .sel_ev(1'b0), .spd_ev(1'b0), .img_valid(1'b0), .ibad(1'b0), .vis(1'b0), .boot_open(boot_open), .menu_asked(menu_asked), .rst_pulse(rst_pulse));
endmodule
