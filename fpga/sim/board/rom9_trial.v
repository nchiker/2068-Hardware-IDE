// Ours (F8 part 0), MIT. Part 0's 9-bit trial (F8_BRIEF.md 2.6): ts_rom24k with a 9-bit data path (the 9th bit = a door tag), synthesised alone, never in a build.
// Pass = Gowin keeps 12 block RAMs (2K x 9 mode) and adds no LUT RAM. The init files are made by fpga/figures/src/scripts/f8_trial.mjs rom9.
module rom9_trial #(parameter HOME_FILE = "home9.bin", EXROM_FILE = "exrom9.bin")(
  input clk, input en, input [14:0] addr, output [8:0] q);
  reg [8:0] home [0:16383];
  reg [8:0] exrom [0:8191];
  initial begin
    $readmemb(HOME_FILE, home);
    $readmemb(EXROM_FILE, exrom);
  end
  reg [8:0] qh, qe; reg sel = 1'b0;
  always @(posedge clk) if (en) begin qh <= home[addr[13:0]]; qe <= exrom[addr[12:0]]; sel <= addr[14]; end
  assign q = sel ? qe : qh;
endmodule
