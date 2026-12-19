// Ours (F5 part 2, split in part 3b), MIT.
// The stock ROM in block RAM (F5_BRIEF.md F-45): HOME (16,384 bytes, $0000-$3FFF) and EXROM (8,192 bytes, $4000-$5FFF) of F4's outside-memory port, as two arrays (HOME 16K, EXROM 8K: 8 + 4 = 12 block RAMs of the
// GW2A-18's 2K x 8; one 24K array was rounded up to 16 block RAMs by Gowin, part 3b), filled at build time by $readmemh from out/fpga/roms/home.hex and exrom.hex (fpga/build/roms.mjs: sizes checked, SHA-256
// printed, or --home and --exrom files). The images and any bitstream that holds them are build products, never committed or published (F-45, owner task 4).
// Read on clk: the address is taken at the edge that ends the tick of ext_rd (phase 0), the byte holds from then on (both arrays are read, the registered select picks one).
// FPGA: 12 block RAMs, no logic. Guess 30 to 60 cells with the multiplexer in ts_board_mem.
module ts_rom24k #(parameter HOME_FILE = "out/fpga/roms/home.hex", EXROM_FILE = "out/fpga/roms/exrom.hex")(
  input clk, input en, input [14:0] addr,          // addr: bit 14 = EXROM ($4000 + a[12:0]), else HOME a[13:0]
  output [7:0] q);
  reg [7:0] home [0:16383];
  reg [7:0] exrom [0:8191];
  initial begin
    $readmemh(HOME_FILE, home);
    $readmemh(EXROM_FILE, exrom);
  end
  reg [7:0] qh, qe; reg sel = 1'b0;
  always @(posedge clk) if (en) begin qh <= home[addr[13:0]]; qe <= exrom[addr[12:0]]; sel <= addr[14]; end
  assign q = sel ? qe : qh;
endmodule
