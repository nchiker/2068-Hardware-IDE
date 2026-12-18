// Measurement wrapper (ours, MIT): jt49 x2. Inputs come from one shift register and outputs are
// registered and XOR-reduced to one pin, so the core keeps all its logic and fits the pins. The wrapper itself
// costs 42 + 122 registers and about 41 LUTs; cores.md says whether it was subtracted (it was not).
module w_jt49_2 (input clk, input si, output so);
  localparam NI = 42, NO = 122;
  reg [NI-1:0] sr; always @(posedge clk) sr <= {sr[NI-2:0], si};
  wire [NO-1:0] o;
  jt49 u0 (.rst_n(sr[0]), .clk(clk), .clk_en(sr[1]), .addr(sr[5:2]), .cs_n(sr[6]), .wr_n(sr[7]), .din(sr[15:8]), .sel(sr[16]),
    .dout(o[7:0]), .sound(o[17:8]), .A(o[25:18]), .B(o[33:26]), .C(o[41:34]), .sample(o[42]),
    .IOA_in(sr[20:13]), .IOA_out(o[50:43]), .IOA_oe(o[51]), .IOB_in(sr[20:13]^sr[8:1]), .IOB_out(o[59:52]), .IOB_oe(o[60]));
  jt49 u1 (.rst_n(sr[21]), .clk(clk), .clk_en(sr[22]), .addr(sr[26:23]), .cs_n(sr[27]), .wr_n(sr[28]), .din(sr[36:29]), .sel(sr[37]),
    .dout(o[68:61]), .sound(o[78:69]), .A(o[86:79]), .B(o[94:87]), .C(o[102:95]), .sample(o[103]),
    .IOA_in(sr[41:34]), .IOA_out(o[111:104]), .IOA_oe(o[112]), .IOB_in(sr[41:34]^sr[29:22]), .IOB_out(o[120:113]), .IOB_oe(o[121]));
  reg [NO-1:0] oc; always @(posedge clk) oc <= o;
  reg r; always @(posedge clk) r <= ^oc; assign so = r;
endmodule
