// Ours (connected stage C1, fpga/SCLD2_CONNECT_BRIEF.md 3.3, decision F-143, F-146), MIT. The palette RAM of the connected SCLD 2: 256 x 24 bits ({red, green, blue}), kept twice: copy A is read by the pixel side (clk_p,
// the doubler), copy B by the registers' $43 read (clk_m). One write port (clk_m, both copies written together), so a $43 write is a read-modify-write of the entry in the registers (scld2_regs).
// Each copy is one semi-dual-port block RAM (256 x 24: under 36 bits a port); two blocks in all (the brief's review: the true dual-port block is 18 bits a port, so one block with two 24-bit ports is not planned;
// a synthesis that gives one block with a working $43 read is recorded, not refused). Reads are synchronous (one clock). A read of the address written in the same clock returns the old word (the registers
// space their accesses at least 4 clocks apart: an I/O cycle is 11 T-states or more).
// FPGA: two block RAM, no logic.
module scld2_pal (
  input clk_m, input we, input [7:0] wa, input [23:0] wd, input [7:0] rb_a, output reg [23:0] rb_q,
  input clk_p, input [7:0] ra_a, output reg [23:0] ra_q
);
  reg [23:0] pa [0:255];
  reg [23:0] pb [0:255];
  always @(posedge clk_m) begin
    if (we) pb[wa] <= wd;
    rb_q <= pb[rb_a];
  end
  always @(posedge clk_m) if (we) pa[wa] <= wd;
  always @(posedge clk_p) ra_q <= pa[ra_a];
endmodule
