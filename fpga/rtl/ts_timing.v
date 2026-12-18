// Ours (F1b), MIT.
// Raster counters. hc counts 0..HT-1, vc 0..VT-1; de, hsp and vsp (1 while in the sync pulse, whatever its polarity) are
// combinational from the counters (vsp as said below). frame pulses when hc = 0 and vc = 0.
module ts_timing #(parameter HA=640, HF=16, HS=96, HB=48, VA=480, VF=10, VS=2, VB=33)(
  input clk, input rst, output reg [11:0] hc, output reg [11:0] vc, output de, output hsp, output vsp, output frame);
  localparam HT = HA+HF+HS+HB, VT = VA+VF+VS+VB;
  always @(posedge clk) begin
    if (rst) begin hc <= 0; vc <= 0; end
    else if (hc == HT-1) begin hc <= 0; vc <= (vc == VT-1) ? 12'd0 : vc + 12'd1; end
    else hc <= hc + 12'd1;
  end
  assign de  = (hc < HA) && (vc < VA);
  assign hsp = (hc >= HA+HF) && (hc < HA+HF+HS);
  // vsync changes at the start of a line's hsync (as CEA-861 draws it), not at hc = 0: the line's vsync level is used from HA+HF on, the previous line's before
  wire [11:0] vcp = (vc == 0) ? VT-1 : vc - 12'd1;
  wire vs_now = (vc >= VA+VF) && (vc < VA+VF+VS), vs_prv = (vcp >= VA+VF) && (vcp < VA+VF+VS);
  assign vsp = (hc >= HA+HF) ? vs_now : vs_prv;
  assign frame = (hc == 0) && (vc == 0);
endmodule
