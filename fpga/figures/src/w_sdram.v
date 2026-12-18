// Measurement wrapper (ours, MIT): NextNano ram. Inputs come from one shift register and outputs are
// registered and XOR-reduced to one pin, so the core keeps all its logic and fits the pins. The wrapper itself
// costs 57 + 47 registers and about 16 LUTs; cores.md says whether the figures subtract that.
// The ten SDRAM ports MUST keep these exact names: on the GW2AR-18 QN88 (SDRAM inside the package) Gowin ties them
// to the in-package SDRAM only if the top-level ports are named so (see stuck/F1-1.md).
module w_sdram (input clk, input clk_sdram, input clk_ram, input si, output so,
  output O_sdram_clk, output O_sdram_cke, output O_sdram_cs_n, output O_sdram_cas_n, output O_sdram_ras_n, output O_sdram_wen_n,
  output [10:0] O_sdram_addr, output [1:0] O_sdram_ba, output [3:0] O_sdram_dqm, inout [31:0] IO_sdram_dq);
  localparam NI = 57, NO = 47;
  reg [NI-1:0] sr; always @(posedge clk_ram) sr <= {sr[NI-2:0], si};
  wire [NO-1:0] o;
  ram u (.clk(clk), .clk_sdram(clk_sdram), .init(sr[0]), .port_reset(sr[1]), .clk_ram(clk_ram),
    .RAM_A_ADDR(sr[22:2]), .RAM_A_REQ(sr[23]), .RAM_A_REQ_LEVEL(sr[24]), .RAM_A_CYCLE(sr[25]), .RAM_A_RD_n(sr[26]), .RAM_A_DI(sr[34:27]),
    .RAM_A_DO(o[7:0]), .RAM_A_WAIT(o[8]), .RAM_B_ADDR(sr[55:35]), .RAM_B_REQ(sr[56]), .RAM_B_DO(o[16:9]),
    .sdram_ready(o[17]), .DEBUG_FLAGS(o[23:18]),
    .O_sdram_clk(O_sdram_clk), .O_sdram_cke(O_sdram_cke), .O_sdram_cs_n(O_sdram_cs_n), .O_sdram_cas_n(O_sdram_cas_n), .O_sdram_ras_n(O_sdram_ras_n), .O_sdram_wen_n(O_sdram_wen_n),
    .IO_sdram_dq(IO_sdram_dq), .O_sdram_addr(O_sdram_addr), .O_sdram_ba(O_sdram_ba), .O_sdram_dqm(O_sdram_dqm));
  assign o[46:24] = 23'd0;
  reg [NO-1:0] oc; always @(posedge clk_ram) oc <= o;
  reg r; always @(posedge clk_ram) r <= ^oc; assign so = r;
endmodule
