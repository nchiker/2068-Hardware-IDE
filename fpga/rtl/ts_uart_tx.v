// Ours, MIT.
// A UART transmitter (8 data bits, no parity, 1 stop bit, least significant bit first) and a reporter that sends the SDRAM tester's result as text.
// ts_uart_tx: one byte at a time; DIV is the clock ticks per bit (112,500,000 / 115,200 = 976.6, so 977, 0.04% fast).
module ts_uart_tx #(parameter DIV=977)(input clk, input rst, input [7:0] data, input send, output busy, output reg tx);
  reg [9:0] sh = 10'h3FF; reg [3:0] n = 4'd0; reg [15:0] t = 16'd0;
  assign busy = n != 4'd0;
  always @(posedge clk) begin
    if (rst) begin n <= 4'd0; tx <= 1'b1; t <= 16'd0; end
    else if (n == 4'd0) begin tx <= 1'b1; if (send) begin sh <= {1'b1, data, 1'b0}; n <= 4'd10; t <= DIV - 1; end end
    else begin
      tx <= sh[0];
      if (t == 16'd0) begin sh <= {1'b1, sh[9:1]}; n <= n - 4'd1; t <= DIV - 1; end else t <= t - 16'd1;
    end
  end
endmodule

// ts_uart_report: once `go` is true (the tester is done) and then every PERIOD clocks, sends
//   "RES " + 84 hex digits of the result bus (the 331 bits right-aligned, the first bit of the list, "done", first) + newline,
//   then the screen's ROWS text lines of 32 characters, each ended by a newline, then one empty line.
// The data are read live (they do not change once the tester is done). The byte is picked in three register stages and sent a few clocks later,
// so no path is longer than a small multiplexer.
`include "sd_res.vh"
module ts_uart_report #(parameter DIV=977, PERIOD=112500000, ROWS=27)(input clk, input rst, input go, input [`SD_RES_W-1:0] res, input [8191:0] lines, output tx);
  wire [335:0] rp = {{(336-`SD_RES_W){1'b0}}, res};
  wire [255:0] rowsa [0:ROWS-1]; wire [3:0] nibs [0:83]; wire [7:0] cb [0:31];
  genvar g; generate
    for (g = 0; g < ROWS; g = g + 1) begin : rr assign rowsa[g] = lines[8191 - 256*g -: 256]; end
    for (g = 0; g < 84; g = g + 1) begin : nn assign nibs[g] = rp[335 - 4*g -: 4]; end
  endgenerate
  reg [255:0] rowbuf; reg [7:0] ch; reg [3:0] nib; reg [7:0] bsel;
  reg [2:0] sec = 3'd0; reg [6:0] i = 7'd0; reg [5:0] col = 6'd0; reg [4:0] row = 5'd0;
  reg [31:0] tmr = 32'd0; reg [3:0] wt = 4'd0; reg run = 1'b0; reg send = 1'b0; wire busy;
  generate for (g = 0; g < 32; g = g + 1) begin : cc assign cb[g] = rowbuf[255 - 8*g -: 8]; end endgenerate
  function [7:0] hx(input [3:0] n); hx = (n < 4'd10) ? 8'h30 + {4'd0, n} : 8'h37 + {4'd0, n}; endfunction
  function [7:0] hdr(input [1:0] k); hdr = (k == 2'd0) ? "R" : (k == 2'd1) ? "E" : (k == 2'd2) ? "S" : " "; endfunction
  // stages: rowbuf, nib and the header character follow the counters; bsel follows them; send waits until both have settled
  always @(posedge clk) begin
    rowbuf <= rowsa[row < ROWS ? row : 5'd0];
    ch <= cb[col[4:0]];
    nib <= nibs[i < 7'd84 ? i : 7'd0];
    bsel <= (sec == 3'd0) ? hdr(i[1:0]) : (sec == 3'd1) ? hx(nib) : (sec == 3'd3 && col != 6'd32) ? ch : 8'h0A;
  end
  ts_uart_tx #(DIV) u_tx(.clk(clk), .rst(rst), .data(bsel), .send(send), .busy(busy), .tx(tx));
  always @(posedge clk) begin
    send <= 1'b0;
    if (rst) begin run <= 1'b0; sec <= 3'd0; i <= 7'd0; col <= 6'd0; row <= 5'd0; tmr <= 32'd0; wt <= 4'd0; end
    else if (!run) begin
      if (go && tmr == 32'd0) begin run <= 1'b1; tmr <= PERIOD - 1; sec <= 3'd0; i <= 7'd0; col <= 6'd0; row <= 5'd0; wt <= 4'd8; end
      else if (tmr != 32'd0) tmr <= tmr - 32'd1;
    end else begin
      if (tmr != 32'd0) tmr <= tmr - 32'd1;
      if (wt != 4'd0) wt <= wt - 4'd1;
      else if (!busy && !send) begin
        send <= 1'b1; wt <= 4'd8;
        case (sec)
          3'd0: if (i == 7'd3) begin sec <= 3'd1; i <= 7'd0; end else i <= i + 7'd1;
          3'd1: if (i == 7'd83) begin sec <= 3'd2; i <= 7'd0; end else i <= i + 7'd1;
          3'd2: begin sec <= 3'd3; col <= 6'd0; row <= 5'd0; end
          3'd3: if (col == 6'd32) begin col <= 6'd0; if (row == ROWS - 1) sec <= 3'd4; else row <= row + 5'd1; end else col <= col + 6'd1;
          default: begin run <= 1'b0; end        // the empty line ends the report
        endcase
      end
    end
  end
endmodule
