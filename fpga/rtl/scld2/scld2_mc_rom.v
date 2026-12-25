// Ours (Engine 2, fpga/ENGINE2_BRIEF.md 3 and 8 M1; M4-2, fpga/ENGINE2_M4_BRIEF.md 3.1, F-121; G1: 2,048 words), MIT. The microprogram store of scld2_mc: 2,048 words of 36 bits, read synchronously (the word of `addr` is in `q` in the next clock).
// Array A holds words 0-1,023 and array B words 1,024-2,047 (1,024 x 36 each, 2 block RAMs each).
// The output is chosen by a REGISTERED copy of address bit 10, so the select lines up with the word in each array's output register. Written as ts_bootrom is, so Gowin maps both to block RAM.
// The contents come from fpga/ucasm.mjs (`$readmemh`: ucode.hex 1,024 lines, ucode_b.hex 512 lines of 9 hex digits); a build gives the absolute paths.
// FPGA: 4 block RAMs and the 36-bit two-way output choice.
module scld2_mc_rom #(parameter UCODE = "out/fpga/engine2/ucode.hex", parameter UCODE_B = "out/fpga/engine2/ucode_b.hex") (input clk, input [10:0] addr, output [35:0] q);
  reg [35:0] mem_a [0:1023];
  reg [35:0] mem_b [0:1023];
  reg [35:0] qa, qb; reg sel;
`ifdef PLANT_ROMPAGE
  reg sel_d;
`endif
  initial begin $readmemh(UCODE, mem_a); $readmemh(UCODE_B, mem_b); end
  always @(posedge clk) begin
    qa <= mem_a[addr[9:0]];
    qb <= mem_b[addr[9:0]];
`ifdef PLANT_ROMPAGE
    sel <= sel_d; sel_d <= addr[10];      // the select is one clock late (registered twice)
`else
    sel <= addr[10];
`endif
  end
  assign q = sel ? qb : qa;
endmodule
