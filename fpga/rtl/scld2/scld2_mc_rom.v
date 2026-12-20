// Ours (Engine 2, fpga/ENGINE2_BRIEF.md 3 and 8 M1), MIT. The microprogram store of scld2_mc: 512 words of 36 bits, read synchronously (the word of `addr` is in `q` in the next clock).
// Written as ts_bootrom is, so Gowin maps it to block RAM. The contents come from fpga/ucasm.mjs (`$readmemh`, 512 lines of 9 hex digits); a build gives the absolute path.
// FPGA: exactly 1 block RAM (512 x 36 = 18 Kbit); no cells but the address and output registers inside the block.
module scld2_mc_rom #(parameter UCODE = "out/fpga/engine2/ucode.hex") (input clk, input [8:0] addr, output reg [35:0] q);
  reg [35:0] mem [0:511];
  initial $readmemh(UCODE, mem);
  always @(posedge clk) q <= mem[addr];
endmodule
