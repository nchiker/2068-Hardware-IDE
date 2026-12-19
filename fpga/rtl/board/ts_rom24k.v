// Ours (F5 part 2), MIT.
// The stock ROM in block RAM (F5_BRIEF.md F-45): HOME (16,384 bytes, $0000-$3FFF) and EXROM (8,192 bytes, $4000-$5FFF) of F4's outside-memory port, one array of 24K bytes (12 block RAMs of the GW2A-18's
// 2K x 9; Gowin infers them), filled at build time by $readmemh from out/fpga/roms/home.hex and exrom.hex (fpga/build/roms.mjs: sizes checked, SHA-256 printed, or --home and --exrom files). The images and any bitstream that
// holds them are build products, never committed or published (F-45, owner task 4). Read on clk_mach: the address is taken at the edge that ends the tick of ext_rd (phase 0), the byte holds from then on.
// FPGA: 12 block RAMs, no logic. Guess 30 to 60 cells with the multiplexer in ts_board_mem.
module ts_rom24k #(parameter HOME_FILE = "out/fpga/roms/home.hex", EXROM_FILE = "out/fpga/roms/exrom.hex")(
  input clk, input en, input [14:0] addr,          // addr: bit 14 = EXROM ($4000 + a[12:0]), else HOME a[13:0]
  output reg [7:0] q);
  reg [7:0] rom [0:24575];
  initial begin
    $readmemh(HOME_FILE, rom, 0, 16383);
    $readmemh(EXROM_FILE, rom, 16384, 24575);
  end
  always @(posedge clk) if (en) q <= rom[addr[14] ? {2'b10, addr[12:0]} : {1'b0, addr[13:0]}];
endmodule
