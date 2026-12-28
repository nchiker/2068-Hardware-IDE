// Ours (connected stage C2, SCLD 2 rest plan R1, decisions F-145, F-174), MIT. The record RAM of the connected SCLD 2: two sets of 3,072 x 18 (cell = row * columns + column; bit 12 of an address is the
// picture), ink [7:0], paper [15:8], BRIGHT [16], FLASH [17]. Port A is the engine's r_* port (or, while the engine is stopped, scld2_motion's: $5C) and the clear; port B is the display's, one read a
// clock of the shown picture's cell. r_q and b_q are valid the clock after their address. After the reset and on every mode write (mode_wr) a counter writes every cell of both sets with the cleared record
// (ink 0, paper 7, flags 0: 18'h00700) one a clock, 3,072 clocks (109 microseconds at 28 MHz); r_hold is high meanwhile and the front holds commands and $55, scld2_motion $5C (JS clears at once: difference SC5).
// A change of the stock view (view_clr, F-236) clears the records of the drawn picture only, with the same counter and hold; the picture's number is latched, as $47 is not held while it runs.
// FPGA: 6 block RAM (1K x 18 each, true dual port), a 12-bit counter, a busy flag, a one-picture flag and its picture and the 2:1 address and data choice on port A.
module scld2_rec (
  input clk, input rst, input mode_wr, input view_clr, input drawn,
  input [12:0] r_addr, input r_re, input r_we, input [17:0] r_d, output [17:0] r_q,
  input [12:0] b_addr, output [17:0] b_q,
  output r_hold, output reg busy_o
);
  reg [11:0] cnt; reg busy, one, onep;       // one: only picture onep is being cleared
  wire [11:0] a = busy ? cnt : r_addr[11:0];
  wire [17:0] d = busy ? 18'h00700 : r_d;
`ifdef PLANT_REC0
  wire pa = 1'b0, pb = 1'b0;                              // planted fault (bench only): the picture bit is ignored, both pictures use set 0
`else
  wire pa = r_addr[12], pb = b_addr[12];
`endif
  wire clr0 = busy & ~(one & onep), clr1 = busy & ~(one & ~onep);
  wire we0 = clr0 | (~busy & r_we & ~pa), we1 = clr1 | (~busy & r_we & pa);
  // one 1,024 x 18 array a bank (address bits 11:10) and picture, each written by its own plain always block so Gowin makes one block RAM of each (a single 3,072-word array came out as 5); port A reads on every clock that does not write it (a read enable or read-before-write makes Gowin ask for a write mode its true dual port does not have), so r_q is taken the clock after r_re
  reg [17:0] ram00 [0:1023]; reg [17:0] ram01 [0:1023]; reg [17:0] ram02 [0:1023];
  reg [17:0] ram10 [0:1023]; reg [17:0] ram11 [0:1023]; reg [17:0] ram12 [0:1023];
  reg [17:0] qa00, qa01, qa02, qa10, qa11, qa12, qb00, qb01, qb02, qb10, qb11, qb12;
  always @(posedge clk) if (we0 && a[11:10] == 2'd0) ram00[a[9:0]] <= d;
  always @(posedge clk) if (!(we0 && a[11:10] == 2'd0)) qa00 <= ram00[a[9:0]];
  always @(posedge clk) if (we0 && a[11:10] == 2'd1) ram01[a[9:0]] <= d;
  always @(posedge clk) if (!(we0 && a[11:10] == 2'd1)) qa01 <= ram01[a[9:0]];
  always @(posedge clk) if (we0 && a[11:10] == 2'd2) ram02[a[9:0]] <= d;
  always @(posedge clk) if (!(we0 && a[11:10] == 2'd2)) qa02 <= ram02[a[9:0]];
  always @(posedge clk) if (we1 && a[11:10] == 2'd0) ram10[a[9:0]] <= d;
  always @(posedge clk) if (!(we1 && a[11:10] == 2'd0)) qa10 <= ram10[a[9:0]];
  always @(posedge clk) if (we1 && a[11:10] == 2'd1) ram11[a[9:0]] <= d;
  always @(posedge clk) if (!(we1 && a[11:10] == 2'd1)) qa11 <= ram11[a[9:0]];
  always @(posedge clk) if (we1 && a[11:10] == 2'd2) ram12[a[9:0]] <= d;
  always @(posedge clk) if (!(we1 && a[11:10] == 2'd2)) qa12 <= ram12[a[9:0]];
  always @(posedge clk) qb00 <= ram00[b_addr[9:0]];
  always @(posedge clk) qb01 <= ram01[b_addr[9:0]];
  always @(posedge clk) qb02 <= ram02[b_addr[9:0]];
  always @(posedge clk) qb10 <= ram10[b_addr[9:0]];
  always @(posedge clk) qb11 <= ram11[b_addr[9:0]];
  always @(posedge clk) qb12 <= ram12[b_addr[9:0]];
  reg [1:0] bk_q, bk_b; reg pa_q, pb_q;
  always @(posedge clk) if (r_re) begin bk_q <= a[11:10]; pa_q <= pa; end
  always @(posedge clk) begin bk_b <= b_addr[11:10]; pb_q <= pb; end
  wire [17:0] q0 = (bk_q == 2'd0) ? qa00 : (bk_q == 2'd1) ? qa01 : qa02, q1 = (bk_q == 2'd0) ? qa10 : (bk_q == 2'd1) ? qa11 : qa12;
  wire [17:0] p0 = (bk_b == 2'd0) ? qb00 : (bk_b == 2'd1) ? qb01 : qb02, p1 = (bk_b == 2'd0) ? qb10 : (bk_b == 2'd1) ? qb11 : qb12;
  assign r_q = pa_q ? q1 : q0;
  assign b_q = pb_q ? p1 : p0;
  assign r_hold = busy;
  always @(posedge clk) begin
    busy_o <= busy;
    if (rst) begin busy <= 1'b1; cnt <= 12'd0; one <= 1'b0; end
`ifdef PLANT_RECCLR
    // bench-only fault: a mode write does not clear the records
`else
    else if (mode_wr) begin busy <= 1'b1; cnt <= 12'd0; one <= 1'b0; end
`endif
`ifndef PLANT_VIEWNOCLR
    else if (view_clr) begin
      busy <= 1'b1; cnt <= 12'd0; onep <= drawn;
`ifndef PLANT_CLRBOTH
      one <= 1'b1;                                       // planted fault (bench only, without this): both pictures' records are cleared
`endif
    end
`endif
    else if (busy) begin
      if (cnt == 12'd3071) busy <= 1'b0;
      cnt <= cnt + 12'd1;
    end
  end
endmodule
