// Ours (connected stage C1, fpga/SCLD2_CONNECT_BRIEF.md 3.3, decisions F-143, F-154, F-155; R3b, SCLD2_REST_PLAN.md 11), MIT. The SCLD 2 display of modes 1-6 (192 or 384 lines, 256 or 512 across, 16 or 256 colours): it sits in the stock pixel stream
// (ts_video's pix_valid, pix_line, pix_col, pix_c) and replaces the pixels of the picture area (lines 40-231, columns 128-639) with a palette index from the video memory, tagged "not stock"; every other pixel
// goes on as {0000, pix_c} (mode 0: tagged "stock"). Outside the picture area, while the live mode is a picture mode, it is tagged "not stock": the border goes through the palette (entries 0-7, the stock border's colour number). The index is looked up in the palette on the doubler's output side (scld2_pal, ts_doubler: C4).
// NextNano's method (fpga/NEXTNANO_METHODS.md): the words of screen line y are fetched one line ahead into a line store, 2 halves x 2 lines x 128 words x 32 bits (one block RAM; half = y[0]), while the
// other half is read. The fetch for line y starts at the first pixel of machine line 39 + y (so half y[0] is free: its last reader, line y - 2, ended a line before), one word a request, any number outstanding,
// answers in order (d_rvalid with d_rdata); d_req is high while a word is wanted and the request is taken in the clock d_ack is high (the SDRAM slot, scld2_conn/ts_sdram_port: the caller says when). d_addr is the
// 17-bit word address v >> 2 of video byte v = y * lineBytes + 4 i (picture 0 at video byte 0); the word's byte k is data bits 8k+7:8k (the SDRAM word kinds of F9). The mode is read when the fetch is triggered and kept
// with the half (hmode), so a mode write in mid-line shows the old line once (difference SC9). A fetch that is still running when the next line's trigger comes starts that line when it ends (a line whose
// trigger is overwritten is not fetched). A line whose words have not all come back when its first picture pixel is due shows the old line's pixels and adds 1 to late_lines (a report counter; 8 bits,
// saturating). 16 colours: the high half-byte is the left pixel. A 256-wide pixel is two columns, a 512-wide one column.
// R3b (modes 5 and 6, 512 x 384): screen line y shows picture lines 2y and 2y + 1, one on each of the monitor's two lines. Both are fetched (2y first, then 2y + 1: the camera can wrap between them) into the
// half's two line places. Every column then makes two pixels, one a clock (o_sub 0 then 1, o_two high); the doubler keeps both. Border pixels of those lines are sent twice too.
// R1 (the second picture, the camera, FLASH): `shown` chooses the picture (picture 1 is $C000 words further on) and its record set; the lines above 176 (368 in modes 5 and 6) show picture line (y + yoff) less that if not below it,
// their pixels x (x + xoff) cut to the width; the lower screen does not move. FLASH: with `flash` (the stock flash phase) and the cell's record bit FLASH (rec_q[17]), a pixel equal to the record's paper shows
// its ink and any other its paper (the 8 bits of the record, in 16 colours too, as JS). The record of pixel (source row, x >> 3) is read beside the line store. Latency of the stream: 4 clocks
// (the address; the two RAMs; the byte or half-byte, the pixel before FLASH, which the sprites of R2 compare; FLASH).
// FPGA: line store 1 block RAM; address registers 17 + 17, word counters 9 + 9, line length 8, half and mode flags, two source-line adders, the unpack and FLASH stages and a 4-clock tag pipeline; the 4:1 byte pick
// and the 2:1 nibble pick on 32 bits are the largest logic. Not designed: the request's crossing to clk_sd (C4: J1, from clk_mach flops only).
module scld2_disp (
  input clk, input rst,
  input [2:0] mode,
  input s_valid, input [8:0] s_line, input [9:0] s_col, input [3:0] s_c,
  input shown, input [8:0] xoff, input [8:0] yoff, input flash,
  output [12:0] rec_a, input [17:0] rec_q,
  output reg o_valid, output reg [8:0] o_line, output reg [9:0] o_col, output reg [7:0] o_idx, output reg o_stock,
  output reg o_two, output reg o_sub,                           // R3b: this line has two different monitor lines; which of them this pixel is (0 the upper)
  output d_req, output [16:0] d_addr, input d_ack, input d_rvalid, input [31:0] d_rdata,
  output d_act,                                                 // W1: a line's fetch is wanted or running, to its last word's arrival (the DMA hold waits for the movers then, ts_top mvh)
  output reg [7:0] late_lines,
  // R2: the sprites' line buffers (scld2_spr): both read at {half, screen picture x} beside the line store, cleared after the last column; lb_q is the upper monitor line's (modes 1-4: the only one), lb_q2 the lower's
  // (modes 5 and 6). A drawn entry replaces the pixel after FLASH; bg_set: it covers a picture pixel (before FLASH) that is not $63 (bg_live; in 16 colours its low 4 bits)
  output lb_rd, output [9:0] lb_ra, output lb_clr, input [14:0] lb_q, input [14:0] lb_q2, input lb_hide, input [7:0] bg_live,
  output reg bg_set, output reg [5:0] bg_num
);
  localparam [8:0] FIRST = 9'd40, LAST = 9'd231;               // the picture's lines in the stock raster (ts_video: lines 40-231)
  localparam [9:0] XFIRST = 10'd128, XLAST = 10'd639;
  function is_pic(input [2:0] m); is_pic = (m >= 3'd1) && (m <= 3'd6); endfunction
  function is_two(input [2:0] m); is_two = (m == 3'd5) || (m == 3'd6); endfunction
  function [7:0] words_of(input [2:0] m); words_of = (m == 3'd1) ? 8'd32 : (m == 3'd4 || m == 3'd6) ? 8'd128 : 8'd64; endfunction   // lineBytes / 4
  function [16:0] base_of(input [2:0] m, input [8:0] y); base_of = (m == 3'd1) ? {3'd0, y, 5'd0} : (m == 3'd4 || m == 3'd6) ? {1'd0, y, 7'd0} : {2'd0, y, 6'd0}; endfunction   // y * words a line
  // ---- the line store: {half, which line of the pair, word}
  reg [31:0] ls [0:511];
  reg [31:0] rq;
  reg [8:0] ra; reg [8:0] wa; reg wen; reg [31:0] wd;
  always @(posedge clk) begin
    if (wen) ls[wa] <= wd;
    rq <= ls[ra];
  end
  // the picture line that picture line p shows (the lines below the area are not moved; yoff is 0 to area - 1)
`ifdef PLANT_WRAP192
  localparam [9:0] AREA = 10'd192;                             // planted fault (bench only): the y wrap at the picture's height
`else
  localparam [9:0] AREA = 10'd176;
`endif
`ifdef PLANT_AREA176
  localparam [9:0] AREA2 = 10'd176;                            // planted fault (bench only): modes 5 and 6 wrap at the modes 1-4 area
`else
  localparam [9:0] AREA2 = 10'd368;
`endif
  function [8:0] src_of(input [8:0] y, input [8:0] off, input two);
    reg [9:0] sum, area;
    begin area = two ? AREA2 : AREA; sum = {1'd0, y} + {1'b0, off}; src_of = ({1'b0, y} >= area) ? y : (sum >= area) ? sum - area : sum[8:0]; end
  endfunction
  // ---- the fetch
  reg [2:0] hmode0, hmode1; reg [1:0] ready;
  reg fbusy, fhalf, want, wrdy, want_half, ftwo; reg [2:0] want_mode; reg [7:0] want_y; reg [7:0] flw; reg [8:0] req_cnt, rcv_cnt; reg [16:0] addr, addr2;
  wire [8:0] total = ftwo ? {flw, 1'b0} : {1'b0, flw};           // the words of this fetch
  assign d_req = fbusy & (req_cnt != total);
  // where the arriving word goes: the first line's place, then (two lines) the second's
  wire rcv_sub = ftwo && rcv_cnt >= {1'b0, flw};
  wire [6:0] rcv_w = flw[7] ? rcv_cnt[6:0] : {1'b0, rcv_cnt[5:0]};
  assign d_addr = addr;
  assign d_act = fbusy | want;
  wire [8:0] y9 = s_line - FIRST;                               // picture line of the displayed line
`ifdef PLANT_LATE
  wire trig = s_valid && s_col == 10'd0 && s_line >= FIRST && s_line <= LAST;             // bench-only fault: the fetch starts when the line is shown, one line late
  wire [8:0] ty = s_line - FIRST;
`else
  wire trig = s_valid && s_col == 10'd0 && s_line >= FIRST - 9'd1 && s_line <= LAST - 9'd1;   // machine line 39 + y fetches picture line y
  wire [8:0] ty = s_line - (FIRST - 9'd1);
`endif
  wire thalf = ty[0];
  reg [8:0] wsrc, wsrc2;                                       // the source lines of the wanted fetch, a clock after the trigger
  wire wtwo = is_two(want_mode);
  wire [2:0] hm = y9[0] ? hmode1 : hmode0;                       // the mode of the line being shown
  always @(posedge clk) begin
    wen <= 1'b0;
    wsrc <= src_of(wtwo ? {want_y, 1'b0} : {1'b0, want_y}, yoff, wtwo);
`ifdef PLANT_ODDEVEN
    wsrc2 <= src_of({want_y, 1'b0}, yoff, wtwo);                  // planted fault (bench only): the lower line is the upper one again
`else
    wsrc2 <= src_of({want_y, 1'b1}, yoff, wtwo);
`endif
    wrdy <= want;
    if (rst) begin
      fbusy <= 1'b0; want <= 1'b0; ready <= 2'b00; hmode0 <= 3'd0; hmode1 <= 3'd0; req_cnt <= 9'd0; rcv_cnt <= 9'd0; flw <= 8'd0; fhalf <= 1'b0; ftwo <= 1'b0; late_lines <= 8'd0;
      want_half <= 1'b0; want_mode <= 3'd0; want_y <= 8'd0; addr <= 17'd0; addr2 <= 17'd0;
    end else begin
      // start the wanted fetch when none is running
      if (want && wrdy && !fbusy) begin
        want <= 1'b0; wrdy <= 1'b0;
        fbusy <= 1'b1; fhalf <= want_half; req_cnt <= 9'd0; rcv_cnt <= 9'd0; flw <= words_of(want_mode); ftwo <= wtwo;
        addr <= base_of(want_mode, wsrc) + {shown, shown, 14'd0}; addr2 <= base_of(want_mode, wsrc2) + {shown, shown, 14'd0};
      end
      // the trigger: remember the line (a still-waiting older one is dropped), forget the half's old line
      if (trig) begin
        if (thalf) hmode1 <= is_pic(mode) ? mode : 3'd0; else hmode0 <= is_pic(mode) ? mode : 3'd0;
        ready[thalf] <= 1'b0;
        want <= is_pic(mode); wrdy <= 1'b0; want_half <= thalf; want_mode <= mode; want_y <= ty[7:0];
      end
      if (fbusy) begin
        if (d_req && d_ack) begin req_cnt <= req_cnt + 9'd1; addr <= (ftwo && req_cnt + 9'd1 == {1'b0, flw}) ? addr2 : addr + 17'd1; end
        if (d_rvalid) begin
          wen <= 1'b1; wa <= {fhalf, rcv_sub, rcv_w}; wd <= d_rdata; rcv_cnt <= rcv_cnt + 9'd1;
          if (rcv_cnt + 9'd1 == total) begin ready[fhalf] <= 1'b1; fbusy <= 1'b0; end
        end
      end
      // the late check: the first picture pixel of a line whose half is not complete
      if (s_valid && s_line >= FIRST && s_line <= LAST && s_col == XFIRST && is_pic(hm) && !ready[y9[0]] && late_lines != 8'd255) late_lines <= late_lines + 8'd1;
    end
  end
  // ---- the pixel stream: stage 1 the addresses, stage 2 the two RAMs, stage 3 the byte or half-byte, stage 4 FLASH. In modes 5 and 6 each column goes through twice, on two clocks in a row (s_valid comes
  // every second clock): the upper line, then the lower one, with its own line store place, record and sprite buffer.
  wire inpic = s_valid && s_line >= FIRST && s_line <= LAST && s_col >= XFIRST && s_col <= XLAST;
  wire inlines = s_line >= FIRST && s_line <= LAST;
  wire c256 = (hm == 3'd2) || (hm == 3'd4) || (hm == 3'd6), narrow = (hm == 3'd1) || (hm == 3'd2);
  wire two = is_two(hm);
  wire [9:0] x10 = s_col - XFIRST;
  wire [8:0] xp = narrow ? {1'b0, x10[8:1]} : x10[8:0];      // the picture pixel across the screen
  wire above = two ? y9[7:0] < 8'd184 : y9[7:0] < 8'd176;     // above the lower screen: the camera moves it
  wire [8:0] xsum = xp + (above ? xoff : 9'd0);
  wire [8:0] xm = narrow ? {1'b0, xsum[7:0]} : xsum;          // ... and in the picture
  reg [8:0] srow, srow2;                                      // the picture lines of the line being shown (srow2: modes 5 and 6, the lower one)
  reg [8:0] sx1; reg nar1;                                     // R2: the picture pixel across the screen (before the camera), and whether it is two columns wide
  always @(posedge clk) begin
    srow <= src_of(two ? {y9[7:0], 1'b0} : {1'b0, y9[7:0]}, yoff, two);
`ifdef PLANT_ODDEVEN
    srow2 <= src_of({y9[7:0], 1'b0}, yoff, two);
`else
    srow2 <= src_of({y9[7:0], 1'b1}, yoff, two);
`endif
  end
  wire inarea = s_line >= FIRST && s_line <= LAST && s_col >= XFIRST && s_col <= XLAST;
  reg bord1, bord2, bord3;                                     // border of a picture mode (the live one: hm is stale above the picture)
  reg v1, pic1, c1, wide1, half1, two1, sub1; reg [8:0] l1, x1; reg [9:0] col1; reg [3:0] sc1;
  wire again = v1 && two1 && !sub1;                            // the second pass of this column
  wire [8:0] row1 = sub1 ? srow2 : srow;
  always @* ra = {half1, sub1, c1 ? x1[8:2] : {1'b0, x1[8:3]}};
  assign lb_rd = v1 && pic1 && !sub1, lb_ra = {half1, sx1}, lb_clr = !nar1 || col1[0];
  assign rec_a = {shown, wide1 ? {row1[8:3], x1[8:3]} : {2'd0, row1[7:3], x1[7:3]}};      // cell = row * 64 or 32 + column (48 rows: 6 bits)
  reg v2, pic2, c2, two2, sub2; reg [8:0] l2; reg [9:0] col2; reg [3:0] sc2; reg [1:0] lane2; reg nib2;
  reg v3, pic3, c3, fl3, two3, sub3; reg [8:0] l3; reg [9:0] col3; reg [3:0] sc3; reg [7:0] idx3, ink3, paper3;
  reg spr3; reg [7:0] scol3; reg [5:0] snum3;
  wire [14:0] lbq = sub2 ? lb_q2 : lb_q;                        // both buffers were read at the first pass and hold
  always @(posedge clk) begin
    v1 <= s_valid || again;
    sub1 <= again;
    if (s_valid) begin
      sx1 <= xp; nar1 <= narrow;
      l1 <= s_line; col1 <= s_col; sc1 <= s_c; pic1 <= inpic && is_pic(hm); bord1 <= !inarea && is_pic(mode); c1 <= c256; wide1 <= hm >= 3'd3; half1 <= y9[0]; x1 <= xm; two1 <= inlines && two;
    end
    v2 <= v1; l2 <= l1; col2 <= col1; sc2 <= sc1; pic2 <= pic1; bord2 <= bord1; c2 <= c1; lane2 <= c1 ? x1[1:0] : x1[2:1]; nib2 <= x1[0]; two2 <= two1; sub2 <= sub1;
    v3 <= v2; l3 <= l2; col3 <= col2; sc3 <= sc2; pic3 <= pic2; bord3 <= bord2; two3 <= two2; sub3 <= sub2;
    spr3 <= pic2 && lbq[14] && !lb_hide; scol3 <= lbq[7:0]; snum3 <= lbq[13:8]; c3 <= c2;
    bg_set <= v3 && spr3 && (idx3 != (c3 ? bg_live : {4'd0, bg_live[3:0]})); bg_num <= snum3;
    if (c2) idx3 <= rq[8*lane2 +: 8];
`ifdef PLANT_NIBBLE
    else idx3 <= {4'd0, nib2 ? rq[8*lane2 + 4 +: 4] : rq[8*lane2 +: 4]};      // bench-only fault: the low half-byte is the left pixel
`else
    else idx3 <= {4'd0, nib2 ? rq[8*lane2 +: 4] : rq[8*lane2 + 4 +: 4]};
`endif
    ink3 <= rec_q[7:0]; paper3 <= rec_q[15:8]; fl3 <= flash && rec_q[17];
    o_valid <= v3; o_line <= l3; o_col <= col3; o_stock <= ~pic3 & ~bord3; o_two <= two3; o_sub <= sub3;
    if (!pic3) o_idx <= {4'd0, sc3};
    else if (spr3) o_idx <= scol3;                              // R2: a sprite pixel, after FLASH
`ifdef PLANT_FLASHINV
    else if (fl3) o_idx <= (idx3 != paper3) ? ink3 : paper3;     // planted fault (bench only): ink and paper the wrong way round
`else
    else if (fl3) o_idx <= (idx3 == paper3) ? ink3 : paper3;
`endif
    else o_idx <= idx3;
  end
endmodule
