// Ours (engine core measurement, fpga/ENGINE_BRIEF.md 4.4), MIT. The line machine (JS line, 737-758): long = max(|dx|, |dy|), short the other, sum starts at long >> 1; each of the long steps adds short,
// and if sum >= long subtracts long and steps both axes, else steps the long axis. The first point is not drawn; the last is. With stock's rule (parameter 14 bit 0) a step to x outside [0, width) stops
// with the previous point (stopped 1), a step to y outside [0, area height) stops at that point, and the answers are written; without it a step outside the area is skipped. 17-bit sides and sum.
module scld2_line (
  input clk, input rst,
  input go, input stock,
  input signed [15:0] x0, input signed [15:0] y0, input signed [15:0] x1, input signed [15:0] y1,
  input [9:0] bw, input [9:0] ah,
  output reg pt_go, output reg signed [15:0] pt_x, output reg signed [15:0] pt_y, input pt_done,
  output reg done, output reg ans_we, output [39:0] ans
);
  localparam [2:0] L_IDLE = 0, L_INIT = 1, L_STEP = 2, L_PT = 3, L_END = 4;
  reg [2:0] st;
  reg signed [16:0] cx, cy; reg [16:0] sum, lng, sht, cnt; reg [1:0] sxs, sys_; reg flat, stopped;
  wire signed [16:0] dx = {x1[15], x1} - {x0[15], x0}, dy = {y1[15], y1} - {y0[15], y0};
  wire [16:0] across = dx[16] ? -dx : dx, down = dy[16] ? -dy : dy;
  wire flat_n = across >= down;
  wire [16:0] long_n = flat_n ? across : down, short_n = flat_n ? down : across;
  wire signed [16:0] sxv = (sxs == 2'd1) ? 17'sd1 : (sxs == 2'd2) ? -17'sd1 : 17'sd0, syv = (sys_ == 2'd1) ? 17'sd1 : (sys_ == 2'd2) ? -17'sd1 : 17'sd0;
  wire [17:0] sum2 = {1'b0, sum} + {1'b0, sht};
  wire wrap = sum2 >= {1'b0, lng};
  wire [16:0] nsum = wrap ? (sum2[16:0] - lng) : sum2[16:0];
  wire signed [16:0] nx = cx + ((wrap | flat) ? sxv : 17'sd0), ny = cy + ((wrap | ~flat) ? syv : 17'sd0);
  wire out_x = (nx < 0) || (nx >= $signed({7'd0, bw})), out_y = (ny < 0) || (ny >= $signed({7'd0, ah}));
  assign ans = {cy[15:8], cy[7:0], cx[15:8], cx[7:0], 7'd0, stopped};
  always @(posedge clk) begin
    done <= 1'b0; pt_go <= 1'b0; ans_we <= 1'b0;
    if (rst) st <= L_IDLE;
    else case (st)
      L_IDLE: if (go) st <= L_INIT;
      L_INIT: begin
        cx <= {x0[15], x0}; cy <= {y0[15], y0}; flat <= flat_n; lng <= long_n; sht <= short_n; sum <= {1'b0, long_n[16:1]};
`ifdef PLANT_LINE
        sum <= long_n;
`endif
        cnt <= long_n; stopped <= 1'b0;
        sxs <= dx == 0 ? 2'd0 : dx[16] ? 2'd2 : 2'd1; sys_ <= dy == 0 ? 2'd0 : dy[16] ? 2'd2 : 2'd1;
        st <= (long_n == 0) ? L_END : L_STEP;
      end
      L_STEP: begin
        cnt <= cnt - 17'd1;
        if (stock && out_x) begin stopped <= 1'b1; st <= L_END; end
        else if (stock && out_y) begin
`ifndef PLANT_STOCK
          cx <= nx; cy <= ny;
`endif
          stopped <= 1'b1; st <= L_END; end
        else begin
          cx <= nx; cy <= ny; sum <= nsum;
          if (out_x | out_y) st <= (cnt == 17'd1) ? L_END : L_STEP;
          else begin pt_go <= 1'b1; pt_x <= nx[15:0]; pt_y <= ny[15:0]; st <= L_PT; end
        end
      end
      L_PT: if (pt_done) st <= (cnt == 17'd0) ? L_END : L_STEP;
      L_END: begin ans_we <= stock; done <= 1'b1; st <= L_IDLE; end
      default: st <= L_IDLE;
    endcase
  end
endmodule
