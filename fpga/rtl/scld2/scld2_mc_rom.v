// Ours (Engine 2, fpga/ENGINE2_BRIEF.md 3 and 8 M1), MIT. The microprogram store of scld2_mc: 1,024 words of 36 bits (F-87), read synchronously (the word of `addr` is in `q` in the next clock).
// Written as ts_bootrom is, so Gowin maps it to block RAM. The contents come from fpga/ucasm.mjs (`$readmemh`, 1,024 lines of 9 hex digits); a build gives the absolute path.
// FPGA: exactly 2 block RAMs (1,024 x 36); no cells but the address and output registers inside the block.
module scld2_mc_rom #(parameter UCODE = "out/fpga/engine2/ucode.hex") (input clk, input [9:0] addr, output reg [35:0] q);
  reg [35:0] mem [0:1023];
  initial $readmemh(UCODE, mem);
  always @(posedge clk) q <= mem[addr];
endmodule
