// Ours (F1b), MIT. Written for this project from the DVI 1.0 TMDS algorithm; no part of NextNano or any other encoder.
// Text box, 32 columns of 16 x 16 pixel cells (a 5 x 7 glyph drawn at twice the size), ROWS rows, top left at (X0,Y0).
// The characters come from a RAM read one clock after rd_addr (ASCII 32..95, anything else is blank).
// box and ink are valid 4 clocks after the x, y that they belong to.
module ts_text #(parameter X0=64, Y0=40, ROWS=10)(
  input clk, input [11:0] x, input [11:0] y, output [8:0] rd_addr, input [7:0] rd_data, output reg box, output reg ink);
  reg [11:0] tx1, ty1; reg in1;
  always @(posedge clk) begin
    tx1 <= x - X0; ty1 <= y - Y0;
    in1 <= (x >= X0) && (x < X0 + 512) && (y >= Y0) && (y < Y0 + ROWS*16);
  end
  assign rd_addr = {ty1[7:4], tx1[8:4]};
  reg [3:0] tx2, ty2; reg in2;
  always @(posedge clk) begin tx2 <= tx1[3:0]; ty2 <= ty1[3:0]; in2 <= in1; end
  wire [5:0] cc = (rd_data >= 8'd32 && rd_data < 8'd96) ? rd_data[5:0] - 6'd32 : 6'd0;
  wire [3:0] yy = ty2 - 4'd1;
  wire [4:0] fbits;
  ts_font font(.c(cc), .r(yy[3:1]), .bits(fbits));
  reg [4:0] fb3; reg [3:0] tx3; reg in3, oky3;
  always @(posedge clk) begin fb3 <= fbits; tx3 <= tx2; in3 <= in2; oky3 <= (ty2 >= 4'd1) && (ty2 <= 4'd14); end
  wire [3:0] xx = tx3 - 4'd3;
  wire [2:0] gx = xx[3:1];
  wire bit4 = (gx <= 3'd4) ? fb3[3'd4 - gx] : 1'b0;
  always @(posedge clk) begin
    box <= in3;
    ink <= in3 & oky3 & (tx3 >= 4'd3) & (tx3 <= 4'd12) & bit4;
  end
endmodule
