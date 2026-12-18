// Measurement wrapper (ours, MIT): NextNano ram. Inputs come from one shift register and outputs are
// registered and XOR-reduced to one pin, so the core keeps all its logic and fits the pins. The wrapper itself
// costs 57 + 47 registers and about 16 LUTs; the figures subtract that (see cores.md).
module w_sdram (input clk, input clk_sdram, input clk_ram, input si, output so, inout [31:0] dq);
  localparam NI = 57, NO = 47;
  reg [NI-1:0] sr; always @(posedge clk_ram) sr <= {sr[NI-2:0], si};
  wire [NO-1:0] o;
  ram u (.clk(clk), .clk_sdram(clk_sdram), .init(sr[0]), .port_reset(sr[1]), .clk_ram(clk_ram),
    .RAM_A_ADDR(sr[22:2]), .RAM_A_REQ(sr[23]), .RAM_A_REQ_LEVEL(sr[24]), .RAM_A_CYCLE(sr[25]), .RAM_A_RD_n(sr[26]), .RAM_A_DI(sr[34:27]),
    .RAM_A_DO(o[7:0]), .RAM_A_WAIT(o[8]), .RAM_B_ADDR(sr[55:35]), .RAM_B_REQ(sr[56]), .RAM_B_DO(o[16:9]),
    .sdram_ready(o[17]), .DEBUG_FLAGS(o[23:18]),
    .O_sdram_clk(o[24]), .O_sdram_cke(o[25]), .O_sdram_cs_n(o[26]), .O_sdram_cas_n(o[27]), .O_sdram_ras_n(o[28]), .O_sdram_wen_n(o[29]),
    .IO_sdram_dq(dq), .O_sdram_addr(o[40:30]), .O_sdram_ba(o[42:41]), .O_sdram_dqm(o[46:43]));
  reg [NO-1:0] oc; always @(posedge clk_ram) oc <= o;
  reg r; always @(posedge clk_ram) r <= ^oc; assign so = r;
endmodule
