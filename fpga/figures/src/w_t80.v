// Measurement wrapper (ours, MIT): T80s. Inputs come from one shift register and outputs are
// registered and XOR-reduced to one pin, so the core keeps all its logic and fits the pins. The wrapper itself
// costs 15 + 37 registers and about 12 LUTs; cores.md says whether it was subtracted (it was not).
module w_t80 (input clk, input si, output so);
  localparam NI = 15, NO = 37;
  reg [NI-1:0] sr; always @(posedge clk) sr <= {sr[NI-2:0], si};
  wire [NO-1:0] o;
  T80s u ( // defaults: Mode 0 (Z80), T2Write 1, IOWait 1
    .RESET_n(sr[0]), .CLK(clk), .CEN(sr[1]), .WAIT_n(sr[2]), .INT_n(sr[3]), .NMI_n(sr[4]), .BUSRQ_n(sr[5]),
    .M1_n(o[0]), .MREQ_n(o[1]), .IORQ_n(o[2]), .RD_n(o[3]), .WR_n(o[4]), .RFSH_n(o[5]), .HALT_n(o[6]), .BUSAK_n(o[7]),
    .OUT0(sr[14]), .A(o[23:8]), .DI(sr[13:6]), .DO(o[31:24]));
  assign o[36:32] = 5'b0;
  reg [NO-1:0] oc; always @(posedge clk) oc <= o;
  reg r; always @(posedge clk) r <= ^oc; assign so = r;
endmodule
