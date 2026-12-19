// Ours (F-37 clock tests), MIT.
// Sends the screen's text lines on a UART (ts_uart_tx.v): at each start pulse, ROWS lines of 32 characters, each ended by a newline, then one empty line. lines is the same 32-line
// vector the screen takes (row 0 first, the leftmost character is the top byte); it must hold still during the report (tp_meas gives it a snapshot). A start pulse during a report is ignored.
// The byte is picked in register stages and sent a few clocks later (as in ts_uart_report), so no path is longer than a small multiplexer.
module ts_uart_text #(parameter DIV=234, ROWS=10)(input clk, input start, input [8191:0] lines, output tx, output active);
  wire [255:0] rowsa [0:ROWS-1]; wire [7:0] cb [0:31];
  genvar g; generate
    for (g = 0; g < ROWS; g = g + 1) begin : rr assign rowsa[g] = lines[8191 - 256*g -: 256]; end
  endgenerate
  reg [255:0] rowbuf; reg [7:0] ch, bsel; reg sec = 1'b0; reg [5:0] col = 6'd0; reg [4:0] row = 5'd0; reg [3:0] wt = 4'd0; reg run = 1'b0; reg send = 1'b0; wire busy;
  assign active = run;
  generate for (g = 0; g < 32; g = g + 1) begin : cc assign cb[g] = rowbuf[255 - 8*g -: 8]; end endgenerate
  always @(posedge clk) begin
    rowbuf <= rowsa[row < ROWS ? row : 5'd0];
    ch <= cb[col[4:0]];
    bsel <= (!sec && col != 6'd32) ? ch : 8'h0A;
  end
  ts_uart_tx #(DIV) u_tx(.clk(clk), .rst(1'b0), .data(bsel), .send(send), .busy(busy), .tx(tx));
  always @(posedge clk) begin
    send <= 1'b0;
    if (!run) begin
      if (start) begin run <= 1'b1; sec <= 1'b0; col <= 6'd0; row <= 5'd0; wt <= 4'd8; end
    end else begin
      if (wt != 4'd0) wt <= wt - 4'd1;
      else if (!busy && !send) begin
        send <= 1'b1; wt <= 4'd8;
        if (sec) run <= 1'b0;                                  // the empty line ends the report
        else if (col == 6'd32) begin col <= 6'd0; if (row == ROWS - 1) sec <= 1'b1; else row <= row + 5'd1; end
        else col <= col + 6'd1;
      end
    end
  end
endmodule
