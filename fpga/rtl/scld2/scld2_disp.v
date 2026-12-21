// Ours (connected stage C1, fpga/SCLD2_CONNECT_BRIEF.md 3.3, decisions F-143, F-154, F-155), MIT. The SCLD 2 display of modes 1-4 (192 lines, 256 or 512 across, 16 or 256 colours): it sits in the stock pixel stream
// (ts_video's pix_valid, pix_line, pix_col, pix_c) and replaces the pixels of the picture area (lines 40-231, columns 128-639) with a palette index from the video memory, tagged "not stock"; every other pixel
// goes on as {0000, pix_c} tagged "stock" (mode 0, modes 5 and 6, the border). The index is looked up in the palette on the doubler's output side (scld2_pal, ts_doubler: C4).
// NextNano's method (fpga/NEXTNANO_METHODS.md): the words of picture line y are fetched one line ahead into a line store, 2 halves x 128 words x 32 bits (one block RAM, 256 of its 512 words used; half = y[0]), while the
// other half is read. The fetch for line y starts at the first pixel of machine line 39 + y (so half y[0] is free: its last reader, line y - 2, ended a line before), one word a request, any number outstanding,
// answers in order (d_rvalid with d_rdata); d_req is high while a word is wanted and the request is taken in the clock d_ack is high (the SDRAM slot, scld2_conn/ts_sdram_port: the caller says when). d_addr is the
// 17-bit word address v >> 2 of video byte v = y * lineBytes + 4 i (picture 0 at video byte 0); the word's byte k is data bits 8k+7:8k (the SDRAM word kinds of F9). The mode is read when the fetch is triggered and kept
// with the half (hmode), so a mode write in mid-line shows the old line once (difference SC9). A fetch that is still running when the next line's trigger comes starts that line when it ends (a line whose
// trigger is overwritten is not fetched). A line whose words have not all come back when its first picture pixel is due shows the old line's pixels and adds 1 to late_lines (a report counter; 8 bits,
// saturating). 16 colours: the high half-byte is the left pixel. A 256-wide pixel is two columns, a 512-wide one column. Latency of the stream: 2 clocks.
// FPGA: line store 1 block RAM; address register 17, word counters 8 + 8, line length 8, half and mode flags, the unpack stage and a 2-clock tag pipeline; about 73 flops (the brief's list); the 4:1 byte pick
// and the 2:1 nibble pick on 32 bits are the largest logic. Not designed: the request's crossing to clk_sd (C4: J1, from clk_mach flops only).
module scld2_disp (
  input clk, input rst,
  input [2:0] mode,
  input s_valid, input [8:0] s_line, input [9:0] s_col, input [3:0] s_c,
  output reg o_valid, output reg [8:0] o_line, output reg [9:0] o_col, output reg [7:0] o_idx, output reg o_stock,
  output d_req, output [16:0] d_addr, input d_ack, input d_rvalid, input [31:0] d_rdata,
  output reg [7:0] late_lines
);
  localparam [8:0] FIRST = 9'd40, LAST = 9'd231;               // the picture's lines in the stock raster (ts_video: lines 40-231)
  localparam [9:0] XFIRST = 10'd128, XLAST = 10'd639;
  function is_pic(input [2:0] m); is_pic = (m >= 3'd1) && (m <= 3'd4); endfunction
  function [7:0] words_of(input [2:0] m); words_of = (m == 3'd1) ? 8'd32 : (m == 3'd4) ? 8'd128 : 8'd64; endfunction   // lineBytes / 4
  function [16:0] base_of(input [2:0] m, input [7:0] y); base_of = (m == 3'd1) ? {4'd0, y, 5'd0} : (m == 3'd4) ? {2'd0, y, 7'd0} : {3'd0, y, 6'd0}; endfunction   // y * words a line
  // ---- the line store
  reg [31:0] ls [0:255];
  reg [31:0] rq;
  reg [7:0] ra; reg [7:0] wa; reg wen; reg [31:0] wd;
  always @(posedge clk) begin
    if (wen) ls[wa] <= wd;
    rq <= ls[ra];
  end
  // ---- the fetch
  reg [2:0] hmode0, hmode1; reg [1:0] ready;
  reg fbusy, fhalf, want, want_half; reg [2:0] want_mode; reg [7:0] want_y; reg [7:0] flw, req_cnt, rcv_cnt; reg [16:0] addr;
  assign d_req = fbusy & (req_cnt != flw);
  assign d_addr = addr;
  wire [8:0] y9 = s_line - FIRST;                               // picture line of the displayed line
`ifdef PLANT_LATE
  wire trig = s_valid && s_col == 10'd0 && s_line >= FIRST && s_line <= LAST;             // bench-only fault: the fetch starts when the line is shown, one line late
  wire [8:0] ty = s_line - FIRST;
`else
  wire trig = s_valid && s_col == 10'd0 && s_line >= FIRST - 9'd1 && s_line <= LAST - 9'd1;   // machine line 39 + y fetches picture line y
  wire [8:0] ty = s_line - (FIRST - 9'd1);
`endif
  wire thalf = ty[0];
  wire [2:0] hm = y9[0] ? hmode1 : hmode0;                       // the mode of the line being shown
  always @(posedge clk) begin
    wen <= 1'b0;
    if (rst) begin
      fbusy <= 1'b0; want <= 1'b0; ready <= 2'b00; hmode0 <= 3'd0; hmode1 <= 3'd0; req_cnt <= 8'd0; rcv_cnt <= 8'd0; flw <= 8'd0; fhalf <= 1'b0; late_lines <= 8'd0;
      want_half <= 1'b0; want_mode <= 3'd0; want_y <= 8'd0; addr <= 17'd0;
    end else begin
      // start the wanted fetch when none is running
      if (want && !fbusy) begin
        want <= 1'b0;
        fbusy <= 1'b1; fhalf <= want_half; req_cnt <= 8'd0; rcv_cnt <= 8'd0; flw <= words_of(want_mode); addr <= base_of(want_mode, want_y);
      end
      // the trigger: remember the line (a still-waiting older one is dropped), forget the half's old line
      if (trig) begin
        if (thalf) hmode1 <= is_pic(mode) ? mode : 3'd0; else hmode0 <= is_pic(mode) ? mode : 3'd0;
        ready[thalf] <= 1'b0;
        want <= is_pic(mode); want_half <= thalf; want_mode <= mode; want_y <= ty[7:0];
      end
      if (fbusy) begin
        if (d_req && d_ack) begin req_cnt <= req_cnt + 8'd1; addr <= addr + 17'd1; end
        if (d_rvalid) begin
          wen <= 1'b1; wa <= {fhalf, rcv_cnt[6:0]}; wd <= d_rdata; rcv_cnt <= rcv_cnt + 8'd1;
          if (rcv_cnt + 8'd1 == flw) begin ready[fhalf] <= 1'b1; fbusy <= 1'b0; end
        end
      end
      // the late check: the first picture pixel of a line whose half is not complete
      if (s_valid && s_line >= FIRST && s_line <= LAST && s_col == XFIRST && is_pic(hm) && !ready[y9[0]] && late_lines != 8'd255) late_lines <= late_lines + 8'd1;
    end
  end
  // ---- the pixel stream: stage 1 reads the line store, stage 2 picks the byte or nibble
  wire inpic = s_valid && s_line >= FIRST && s_line <= LAST && s_col >= XFIRST && s_col <= XLAST;
  wire half = y9[0];
  wire c256 = (hm == 3'd2) || (hm == 3'd4), narrow = (hm == 3'd1) || (hm == 3'd2);
  wire [9:0] x10 = s_col - XFIRST;
  wire [8:0] xp = narrow ? {1'b0, x10[8:1]} : x10[8:0];      // the picture pixel
  wire [8:0] bi = c256 ? xp : {1'b0, xp[8:1]};                // its byte in the line
  reg v1, pic1, c1, nib1; reg [8:0] l1; reg [9:0] col1; reg [3:0] sc1; reg [1:0] lane1;
  always @* ra = {half, bi[8:2]};
  always @(posedge clk) begin
    v1 <= s_valid; l1 <= s_line; col1 <= s_col; sc1 <= s_c; pic1 <= inpic && is_pic(hm); c1 <= c256; lane1 <= bi[1:0]; nib1 <= xp[0];
    o_valid <= v1; o_line <= l1; o_col <= col1; o_stock <= ~pic1;
    if (pic1) begin
      if (c1) o_idx <= rq[8*lane1 +: 8];
`ifdef PLANT_NIBBLE
      else o_idx <= {4'd0, nib1 ? rq[8*lane1 + 4 +: 4] : rq[8*lane1 +: 4]};      // bench-only fault: the low half-byte is the left pixel
`else
      else o_idx <= {4'd0, nib1 ? rq[8*lane1 +: 4] : rq[8*lane1 + 4 +: 4]};
`endif
    end else o_idx <= {4'd0, sc1};
  end
endmodule
