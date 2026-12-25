// Ours (F7 part 3), MIT. The boot program's ROM (F7_BRIEF.md 2.1, F-59; 8K since RS, F-171): 8,192 bytes in 4 block RAMs of the GW2A's 2K x 8, four arrays (the form F5 part 3b found Gowin keeps to the block count: one
// big array is rounded up), filled at build time by $readmemh from out/fpga/boot/boot0.hex to boot3.hex (fpga/build/boot.mjs writes them with boot.hex).
// While the machine is in boot mode a HOME read takes the byte at offset ext_addr[12:0]: the program is chunk 0 ($0000-$1FFF) and mirrors into the rest of HOME, so it can page the EXROM into chunk 1 to check it.
// Read like ts_rom24k: the address is taken at the edge that ends the tick of ext_rd, the byte holds from then on.
// FPGA: 4 block RAMs, a 2-bit select, about 10 cells.
module ts_bootrom #(parameter F0 = "out/fpga/boot/boot0.hex", F1 = "out/fpga/boot/boot1.hex", F2 = "out/fpga/boot/boot2.hex", F3 = "out/fpga/boot/boot3.hex")(
  input clk, input en, input [12:0] addr, output [7:0] q);
  reg [7:0] b0 [0:2047];
  reg [7:0] b1 [0:2047];
  reg [7:0] b2 [0:2047];
  reg [7:0] b3 [0:2047];
  initial begin
    $readmemh(F0, b0);
    $readmemh(F1, b1);
    $readmemh(F2, b2);
    $readmemh(F3, b3);
  end
  reg [7:0] q0, q1, q2, q3; reg [1:0] sel = 2'd0;
  always @(posedge clk) if (en) begin q0 <= b0[addr[10:0]]; q1 <= b1[addr[10:0]]; q2 <= b2[addr[10:0]]; q3 <= b3[addr[10:0]]; sel <= addr[12:11]; end
  assign q = (sel == 2'd0) ? q0 : (sel == 2'd1) ? q1 : (sel == 2'd2) ? q2 : q3;
endmodule
