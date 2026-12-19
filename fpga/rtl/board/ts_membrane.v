// Ours (F5 part 4), MIT. The membrane scanner (F5_BRIEF.md F-47 (3)): the eight row lines (A8-A15) are driven low one at a time (row_oe[r] = 1 drives row r low; the top leaves the others floating), each row held
// HOLD = 1,024 machine clocks (36.3 us) and the five columns (on the FPGA's pull-ups) read, through two registers, at the end of it; a whole scan is 8,192 clocks (290 us). A column that reads low is a key down in
// that row: keys_n bit 5 x row + column (0 = down). No debounce (the stock keyboard has none; the ROM's key scan handles bounce, I). row_oe is a register (it lands in the pin's I/O cell).
// FPGA: a 13-bit counter, a 2-register synchroniser, 40 key registers. Outside: the 13 wires of the membrane (F-41). Guess 100 cells.
module ts_membrane #(parameter HOLD = 1024)(input clk, input [4:0] col, output reg [7:0] row_oe, output reg [39:0] keys_n);
  reg [12:0] cnt = 13'd0; reg [4:0] c1 = 5'h1F, c2 = 5'h1F; wire [2:0] row = cnt[12:10];
  initial begin row_oe = 8'd1; keys_n = {40{1'b1}}; end
  always @(posedge clk) begin
    cnt <= (cnt == 8 * HOLD - 1) ? 13'd0 : cnt + 13'd1; c1 <= col; c2 <= c1;
    row_oe <= 8'd1 << row;
    if (cnt[9:0] == HOLD[9:0] - 10'd1) keys_n[5 * row +: 5] <= c2;
  end
endmodule
