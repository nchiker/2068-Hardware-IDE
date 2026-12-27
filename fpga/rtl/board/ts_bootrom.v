// Ours (F7 part 3), MIT. The boot program's ROM (F7_BRIEF.md 2.1, F-59; 8K since RS, F-171; 12K since 2026-12-26, for the menu's lowercase letters and what is to come): 12,288 bytes in 6 block RAMs of the GW2A's 2K x 8,
// six arrays (the form F5 part 3b found Gowin keeps to the block count: one big array is rounded up), filled at build time by $readmemh from out/fpga/boot/boot0.hex to boot5.hex (fpga/build/boot.mjs writes them with boot.hex).
// While the machine is in boot mode a HOME read takes the byte at offset ext_addr[13:0]: the program is $0000-$2FFF and $3000-$3FFF mirrors $2000-$2FFF. It pages the EXROM into chunk 1 ($2000-$3FFF) to check it, so what runs
// or is read then lies below $2000.
// Read like ts_rom24k: the address is taken at the edge that ends the tick of ext_rd, the byte holds from then on.
// FPGA: 6 block RAMs, a 3-bit select, about 20 cells.
module ts_bootrom #(parameter F0 = "out/fpga/boot/boot0.hex", F1 = "out/fpga/boot/boot1.hex", F2 = "out/fpga/boot/boot2.hex", F3 = "out/fpga/boot/boot3.hex",
                    F4 = "out/fpga/boot/boot4.hex", F5 = "out/fpga/boot/boot5.hex")(
  input clk, input en, input [13:0] addr, output [7:0] q);
  reg [7:0] b0 [0:2047];
  reg [7:0] b1 [0:2047];
  reg [7:0] b2 [0:2047];
  reg [7:0] b3 [0:2047];
  reg [7:0] b4 [0:2047];
  reg [7:0] b5 [0:2047];
  initial begin
    $readmemh(F0, b0);
    $readmemh(F1, b1);
    $readmemh(F2, b2);
    $readmemh(F3, b3);
    $readmemh(F4, b4);
    $readmemh(F5, b5);
  end
  reg [7:0] q0, q1, q2, q3, q4, q5; reg [2:0] sel = 3'd0;
  always @(posedge clk) if (en) begin q0 <= b0[addr[10:0]]; q1 <= b1[addr[10:0]]; q2 <= b2[addr[10:0]]; q3 <= b3[addr[10:0]]; q4 <= b4[addr[10:0]]; q5 <= b5[addr[10:0]];
    sel <= addr[13] ? {2'b10, addr[11]} : {1'b0, addr[12:11]}; end
  assign q = sel[2] ? (sel[0] ? q5 : q4) : (sel[1:0] == 2'd0) ? q0 : (sel[1:0] == 2'd1) ? q1 : (sel[1:0] == 2'd2) ? q2 : q3;
endmodule
