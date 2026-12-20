// Ours (F5 part 6), MIT. The report on pin 69 (F-49, F5_BRIEF.md 4.4), in the crystal's domain: the block of 32-character lines made from a text template (out/fpga/report.hex, one block RAM) and a table of fields
// (out/fpga/report_fields.hex), both written by fpga/gen-board.mjs; then, if a dump was asked for, the screen dump.
// The template: a byte below 0x80 is a character sent as it is, a byte 0x80 + n is the next character of field n (a field is a run of equal bytes: the character number k counts the run). The table gives, per field, its
// source (ids as gen-board.mjs SOURCES), the number of the lowest digit (the frequencies are 8 digits of Hz: MACH shows digits 7-6, MACHF 5-0), its width and its kind (decimal, hex, word). The block ends with the empty
// line (a 0x0A right after a 0x0A); with CLOCK BAD (chk_ok low) the SET line is sent before it.
// Sources 0-12 are read directly (crystal domain); 13-34 (30 the dump header, 31-34 the HDMI figures, F6 part 4) through ts_xfer_m by the toggle handshake (x_req, x_sel, x_ack, x_data): the sequencer sets x_sel, toggles x_req, waits for x_ack (two registers) to equal it, takes x_data.
// A decimal field is converted from binary by a double dabble engine (32 clocks) when its first character is wanted; hex characters are cut from the value. A value too large for its width shows its low digits.
// The dump (dump_ev toggles once per request, from clk_mach; skipped while the machine is held in reset, dump_ok low): "DUMP FF xx BORDER x", then 432 lines of 64 hex digits (the display file at $4000, 6,912 bytes,
// then the one at $6000, as 32-byte lines), "END", an empty line. One byte per handshake with sel 63 (the display RAM's address); the CPU is never held (ts_mem, F-27).
// Bytes go out through ts_uart_tx (DIV crystal clocks a bit, 234 = 115,200 baud from 27 MHz, 0.17% fast; V on the board in the clock tests' reports). One report takes about 430 characters (37 ms).
// FPGA: a template and field table in a block RAM and a few LUTs, a 72-bit shifter, about 24 registers of state, a few hundred cells and 1 block RAM (guess).
module ts_report #(parameter DIV=234, parameter [31:0] GIT=32'd0, parameter TEMPLATE="out/fpga/report.hex", parameter FIELDS="out/fpga/report_fields.hex")(
  input clk, input go, input chk_ok,
  input [29:0] hzm, input [29:0] hzi, input [29:0] hzp, input lka, input lkb, input [13:0] lost_a, input [13:0] lost_b, input run, input [15:0] resets, input [19:0] secs, input [7:0] slip,
  output reg x_req, output reg [5:0] x_sel, output reg [13:0] x_arg, input x_ack, input [39:0] x_data,
  input dump_ev, input dump_ok, output tx, output idle);
  reg [7:0] tmpl [0:1023]; initial $readmemh(TEMPLATE, tmpl);
  reg [15:0] ftab [0:63]; initial $readmemh(FIELDS, ftab);
  reg [9:0] pos = 10'd0; reg [7:0] tq = 8'd0; always @(posedge clk) tq <= tmpl[pos];
  localparam [255:0] SETS = "SET: clk set 0 0 28224k;clk save";
  localparam [4:0] IDLE=0, FETCH=1, FETCH2=2, DEC=3, DEC2=4, GETV=5, GETV2=6, WAITV=7, DD0=8, DD1=9, EMIT=10, SEND=11, SENDW=12, NEXT=13, SETL=14, ENDB=15,
                   DHDR=16, DH2=17, DH3=18, DHC=19, DB0=20, DBYTE=21, DB2=22, DB3=23, DBC=24, DBN=25, DEND=26;
  reg [4:0] st = IDLE, ret = IDLE; reg [7:0] out_b = 8'd0; reg send = 1'b0; wire busy; reg [3:0] wt = 4'd0;
  reg [7:0] prevb = 8'd0; reg [3:0] k = 4'd0; reg [15:0] fe = 16'd0; reg [39:0] val = 40'd0; reg [39:0] bcd = 40'd0; reg [71:0] dd = 72'd0; reg [5:0] ddn = 6'd0;
  reg want_rep = 1'b0, want_dump = 1'b0, set_done = 1'b0; reg [5:0] sidx = 6'd0; reg [4:0] hidx = 5'd0; reg [10:0] hdr = 11'd0;
  reg [12:0] doff = 13'd0; reg dfile = 1'b0; reg [4:0] dcnt = 5'd0; reg [1:0] dnib = 2'd0; reg [7:0] dbyte = 8'd0; reg [2:0] eidx = 3'd0;
  reg a1 = 1'b0, a2 = 1'b0, e1 = 1'b0, e2 = 1'b0, ep = 1'b0;
  assign idle = st == IDLE;
  ts_uart_tx #(DIV) u_tx(.clk(clk), .rst(1'b0), .data(out_b), .send(send), .busy(busy), .tx(tx));
  function [7:0] hx(input [3:0] n); hx = (n < 4'd10) ? 8'h30 + {4'd0, n} : 8'h37 + {4'd0, n}; endfunction
  wire [1:0] kind = fe[14:13]; wire [5:0] src = {fe[15], fe[12:8]}; wire [3:0] lsd = fe[7:4], chars = fe[3:0];
  wire [3:0] idx = chars - 4'd1 - k; wire [4:0] di = {1'b0, lsd} + {1'b0, idx};
  reg [39:0] cval;
  always @(*) case (src[4:0])
    5'd0: cval = {8'd0, GIT}; 5'd1: cval = {39'd0, chk_ok}; 5'd2: cval = {10'd0, hzm}; 5'd3: cval = {10'd0, hzi}; 5'd4: cval = {10'd0, hzp}; 5'd5: cval = {39'd0, lka}; 5'd6: cval = {39'd0, lkb};
    5'd7: cval = {26'd0, lost_a}; 5'd8: cval = {26'd0, lost_b}; 5'd9: cval = {39'd0, run}; 5'd10: cval = {24'd0, resets}; 5'd11: cval = {20'd0, secs}; 5'd12: cval = {32'd0, slip}; default: cval = 40'd0;
  endcase
  reg [7:0] ch;
  always @(*) begin
    if (kind == 2'd0) ch = (di < 5'd10) ? 8'h30 + {4'd0, bcd[4*di +: 4]} : 8'h30;
    else if (kind == 2'd1) ch = (idx < 4'd10) ? hx(val[4*idx +: 4]) : 8'h30;
    else if (kind == 2'd3) ch = val[8*idx +: 8];                                  // F7 kind s: character k is byte (chars - 1 - k) of the value, ASCII as it is
    else ch = val[0] ? ((k == 4'd0) ? "O" : (k == 4'd1) ? "K" : " ") : ((k == 4'd0) ? "B" : (k == 4'd1) ? "A" : "D");
  end
  wire [39:0] adj; genvar g; generate for (g = 0; g < 10; g = g + 1) begin : ad assign adj[4*g +: 4] = (dd[32 + 4*g +: 4] > 4'd4) ? dd[32 + 4*g +: 4] + 4'd3 : dd[32 + 4*g +: 4]; end endgenerate
  wire x_done = (a2 == x_req);
  // the dump header: "DUMP FF " + hex ff + " BORDER " + hex border + newline (20 characters); hdr = {ff, border}
  reg [7:0] hch;
  always @(*) case (hidx)
    5'd0: hch = "D"; 5'd1: hch = "U"; 5'd2: hch = "M"; 5'd3: hch = "P"; 5'd4: hch = " "; 5'd5: hch = "F"; 5'd6: hch = "F"; 5'd7: hch = " ";
    5'd8: hch = hx(hdr[10:7]); 5'd9: hch = hx(hdr[6:3]); 5'd10: hch = " "; 5'd11: hch = "B"; 5'd12: hch = "O"; 5'd13: hch = "R"; 5'd14: hch = "D"; 5'd15: hch = "E"; 5'd16: hch = "R"; 5'd17: hch = " ";
    5'd18: hch = hx({1'b0, hdr[2:0]}); default: hch = 8'h0A;
  endcase
  reg [7:0] ech;
  always @(*) case (eidx) 3'd0: ech = "E"; 3'd1: ech = "N"; 3'd2: ech = "D"; default: ech = 8'h0A; endcase
  initial begin x_req = 1'b0; x_sel = 6'd0; x_arg = 14'd0; end
  always @(posedge clk) begin
    a1 <= x_ack; a2 <= a1; e1 <= dump_ev; e2 <= e1; ep <= e2;
    if (e2 != ep) want_dump <= 1'b1;
    send <= 1'b0;
    case (st)
      IDLE: if (go || want_rep) begin want_rep <= 1'b0; pos <= 10'd0; prevb <= 8'd0; k <= 4'd0; set_done <= 1'b0; st <= FETCH; end
            else if (want_dump && dump_ok) begin want_dump <= 1'b0; hidx <= 5'd0; st <= DHDR; end
            else if (want_dump) want_dump <= 1'b0;
      FETCH: st <= FETCH2;
      FETCH2: st <= DEC;
      DEC: begin
        if (tq == 8'h0A && prevb == 8'h0A) begin
          if (!chk_ok && !set_done) begin set_done <= 1'b1; sidx <= 6'd0; st <= SETL; end
          else begin out_b <= 8'h0A; ret <= ENDB; st <= SEND; end
        end else if (tq[7]) begin fe <= ftab[tq[5:0]]; k <= (tq == prevb) ? k + 4'd1 : 4'd0; st <= DEC2; end
        else begin out_b <= tq; ret <= NEXT; st <= SEND; end
      end
      DEC2: st <= (k == 4'd0) ? GETV : EMIT;
      GETV: if (src < 6'd13) begin val <= cval; st <= (kind == 2'd0) ? DD0 : EMIT; end else begin x_sel <= src; st <= GETV2; end
      GETV2: begin x_req <= ~x_req; st <= WAITV; end
      WAITV: if (x_done) begin val <= x_data; st <= (kind == 2'd0) ? DD0 : EMIT; end
      DD0: begin dd <= {40'd0, val[31:0]}; ddn <= 6'd32; st <= DD1; end
      DD1: if (ddn == 6'd0) begin bcd <= dd[71:32]; st <= EMIT; end else begin dd <= {adj[38:0], dd[31:0], 1'b0}; ddn <= ddn - 6'd1; end
      EMIT: begin out_b <= ch; ret <= NEXT; st <= SEND; end
      SEND: if (!busy && !send) begin send <= 1'b1; wt <= 4'd2; st <= SENDW; end
      SENDW: if (wt == 4'd0) st <= ret; else wt <= wt - 4'd1;
      NEXT: begin prevb <= tq; pos <= pos + 10'd1; st <= FETCH; end
      SETL: begin out_b <= (sidx == 6'd32) ? 8'h0A : SETS[255 - 8*sidx -: 8]; sidx <= sidx + 6'd1; ret <= (sidx == 6'd32) ? DEC : SETL; st <= SEND; end
      ENDB: begin set_done <= 1'b0; st <= IDLE; end
      // the dump
      DHDR: begin x_sel <= 6'd30; st <= DH2; end
      DH2: begin x_req <= ~x_req; st <= DH3; end
      DH3: if (x_done) begin hdr <= x_data[10:0]; hidx <= 5'd0; st <= DHC; end
      DHC: begin out_b <= hch; hidx <= hidx + 5'd1; ret <= (hidx == 5'd19) ? DB0 : DHC; st <= SEND; end
      DB0: begin doff <= 13'd0; dfile <= 1'b0; dcnt <= 5'd0; st <= DBYTE; end
      DBYTE: begin x_sel <= 6'd63; x_arg <= dfile ? 14'h2000 + {1'b0, doff} : {1'b0, doff}; st <= DB2; end
      DB2: begin x_req <= ~x_req; st <= DB3; end
      DB3: if (x_done) begin dbyte <= x_data[7:0]; dnib <= 2'd0; st <= DBC; end
      DBC: begin
        case (dnib)
          2'd0: begin out_b <= hx(dbyte[7:4]); dnib <= 2'd1; ret <= DBC; end
          2'd1: begin out_b <= hx(dbyte[3:0]); dnib <= 2'd2; ret <= (dcnt == 5'd31) ? DBC : DBN; end
          default: begin out_b <= 8'h0A; ret <= DBN; end
        endcase
        st <= SEND;
      end
      DBN: begin
        dcnt <= dcnt + 5'd1;
        if (doff == 13'd6911) begin doff <= 13'd0; if (dfile) begin eidx <= 3'd0; st <= DEND; end else begin dfile <= 1'b1; st <= DBYTE; end end
        else begin doff <= doff + 13'd1; st <= DBYTE; end
      end
      DEND: begin out_b <= ech; eidx <= eidx + 3'd1; ret <= (eidx == 3'd4) ? IDLE : DEND; st <= SEND; end
      default: st <= IDLE;
    endcase
  end
endmodule
