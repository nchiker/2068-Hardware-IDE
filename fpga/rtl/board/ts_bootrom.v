// Ours (F7 part 3), MIT. The boot program's ROM (F7_BRIEF.md 2.1, F-59, F-73): 6,144 bytes in 3 block RAMs of the GW2A's 2K x 8, three arrays (the form F5 part 3b found Gowin keeps to the block count: one 6K array
// is rounded up), filled at build time by $readmemh from out/fpga/boot/boot0.hex, boot1.hex and boot2.hex (fpga/build/boot.mjs writes them with boot.hex).
// While the machine is in boot mode a HOME read takes the byte at offset ext_addr[12:0], mirrored every 8K: block ext_addr[12:11] (0, 1, 2) and block 2 again when that is 3
// ($1800-$1FFF read the bytes of $1000-$17FF), so every address gives a defined byte. Read like ts_rom24k: the address is taken at the edge that ends the tick of ext_rd, the byte holds from then on.
// FPGA: 3 block RAMs, a 2-bit select, about 10 cells.
module ts_bootrom #(parameter F0 = "out/fpga/boot/boot0.hex", F1 = "out/fpga/boot/boot1.hex", F2 = "out/fpga/boot/boot2.hex")(
  input clk, input en, input [12:0] addr, output [7:0] q);
  reg [7:0] b0 [0:2047];
  reg [7:0] b1 [0:2047];
  reg [7:0] b2 [0:2047];
  initial begin
    $readmemh(F0, b0);
    $readmemh(F1, b1);
    $readmemh(F2, b2);
  end
  reg [7:0] q0, q1, q2; reg [1:0] sel = 2'd0;
  always @(posedge clk) if (en) begin q0 <= b0[addr[10:0]]; q1 <= b1[addr[10:0]]; q2 <= b2[addr[10:0]]; sel <= addr[12:11]; end
  assign q = (sel == 2'd0) ? q0 : (sel == 2'd1) ? q1 : q2;
endmodule
