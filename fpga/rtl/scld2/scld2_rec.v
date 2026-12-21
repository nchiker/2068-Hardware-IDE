// Ours (connected stage C2, fpga/SCLD2_CONNECT_BRIEF.md 3.4, decision F-145), MIT. The record RAM of the connected SCLD 2: 3,072 x 18 (cell = row * columns + column, picture 0 only; r_addr bit 12, the
// picture, is ignored), the engine's r_* port (r_q is valid the clock after r_re, as the engine reads it) and the clear. After the reset and on every mode write (mode_wr, one clock, from the front) a counter writes
// every cell with the cleared record (ink 0, paper 7, flags 0: 18'h00700) one a clock, 3,072 clocks (109 microseconds at 28 MHz); r_hold is high meanwhile and the front holds commands and $55 (JS clears at
// once: difference SC5). The clear and the engine never write in the same clock (the engine is held while r_hold is high, and a mode write waits for a running command).
// FPGA: 3 block RAM (1K x 18 each; one 3,072-word array), a 12-bit counter, a busy flag and the 2:1 address and data choice on the write port: about 13 flops (brief 4). Not designed: the second
// picture's records (drawn = 1 programs use the engine's own bit-12 half in the machine, ignored here by the brief).
module scld2_rec (
  input clk, input rst, input mode_wr,
  input [12:0] r_addr, input r_re, input r_we, input [17:0] r_d, output [17:0] r_q,
  output r_hold, output reg busy_o
);
  // three 1,024 x 18 arrays (bank = address bits 11:10), each written by its own plain always block so Gowin makes one block RAM of each (a single 3,072-word array came out as 5)
  reg [17:0] ram0 [0:1023]; reg [17:0] ram1 [0:1023]; reg [17:0] ram2 [0:1023];
  reg [17:0] q0, q1, q2; reg [1:0] bk_q;
  reg [11:0] cnt; reg busy;
  wire we = busy | r_we;
  wire [11:0] a = busy ? cnt : r_addr[11:0];
  wire [17:0] d = busy ? 18'h00700 : r_d;
  always @(posedge clk) begin if (we && a[11:10] == 2'd0) ram0[a[9:0]] <= d; if (r_re) q0 <= ram0[a[9:0]]; end
  always @(posedge clk) begin if (we && a[11:10] == 2'd1) ram1[a[9:0]] <= d; if (r_re) q1 <= ram1[a[9:0]]; end
  always @(posedge clk) begin if (we && a[11:10] == 2'd2) ram2[a[9:0]] <= d; if (r_re) q2 <= ram2[a[9:0]]; end
  always @(posedge clk) if (r_re) bk_q <= a[11:10];
  assign r_q = (bk_q == 2'd0) ? q0 : (bk_q == 2'd1) ? q1 : q2;
  assign r_hold = busy;
  always @(posedge clk) begin
    busy_o <= busy;
    if (rst) begin busy <= 1'b1; cnt <= 12'd0; end
`ifdef PLANT_RECCLR
    // bench-only fault: a mode write does not clear the records
`else
    else if (mode_wr) begin busy <= 1'b1; cnt <= 12'd0; end
`endif
    else if (busy) begin
      if (cnt == 12'd3071) busy <= 1'b0;
      cnt <= cnt + 12'd1;
    end
  end
endmodule
