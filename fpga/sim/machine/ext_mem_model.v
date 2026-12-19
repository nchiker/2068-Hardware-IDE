// The outside memory of the stock machine, for simulation (F4_BRIEF.md 4.3): the two ROM images (HOME at addr 0-3FFF, EXROM at 4000-5FFF) and the RAM
// $8000-$FFFF. A read: ext_rdata takes the byte `lat` ticks after ext_rd (1 to 6; the brief calls it the parameter LAT, here it is a port the bench sets with
// --ext-latency) and holds it. A write is taken at the tick ext_wr is high. plant: flips bit 0 of the byte returned for plant_addr the first time it is read
// (the bench's --plant-mem). Backdoor: the bench reads and writes the RAM with bd_* (for the preload and the end image).
module ext_mem_model (
  input clk, input tick,
  input [16:0] ext_addr, input ext_rd, input ext_wr, input [7:0] ext_wdata, output reg [7:0] ext_rdata,
  input [2:0] lat, input plant_en, input [16:0] plant_addr,
  input bd_we, input [14:0] bd_addr, input [7:0] bd_din, output [7:0] bd_q
);
  reg [7:0] home [0:16383];
  reg [7:0] exr  [0:8191];
  reg [7:0] ram  [0:32767];
  initial begin
    $readmemh("out/fpga/machine/rom0.hex", home);
    $readmemh("out/fpga/machine/rom1.hex", exr);
  end
  function [7:0] fetch(input [16:0] ad);
    fetch = ad[16] ? ram[ad[14:0]] : ad[14] ? exr[ad[12:0]] : home[ad[13:0]];
  endfunction
  reg [2:0] cnt; reg [16:0] pend; reg planted, pflip;
  initial begin planted = 1'b0; pflip = 1'b0; cnt = 3'd0; end
  wire hit = plant_en && !planted && ext_addr == plant_addr;
  always @(posedge clk) if (tick) begin
    if (ext_wr && ext_addr[16]) ram[ext_addr[14:0]] <= ext_wdata;
    if (ext_rd) begin
      if (hit) planted <= 1'b1;
      if (lat <= 3'd1) ext_rdata <= fetch(ext_addr) ^ {7'd0, hit};
      else begin cnt <= lat - 3'd1; pend <= ext_addr; pflip <= hit; end
    end else if (cnt != 3'd0) begin
      cnt <= cnt - 3'd1;
      if (cnt == 3'd1) begin ext_rdata <= fetch(pend) ^ {7'd0, pflip}; pflip <= 1'b0; end
    end
  end
  always @(posedge clk) if (bd_we) ram[bd_addr] <= bd_din;
  assign bd_q = ram[bd_addr];
endmodule
