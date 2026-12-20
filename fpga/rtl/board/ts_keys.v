// Ours (F5 part 4), MIT. The keys of the board (F5_BRIEF.md F-47): two serial pins (70 from the PC through the BL616, 71 from the Pico later), each with its own receiver and frame parser, one shared table lookup, the
// membrane scanner; keys_n = membrane AND stream 70 AND stream 71, bit for bit (0 = down). The developer frames of either pin are or-ed: dev_rst is a 1 ms level (28,224 clocks, the machine's reset pulse), dev_clr,
// dev_play, dev_stop, dev_dump are one-clock pulses; the tape bytes of whichever pin has them come out at tape_valid / tape_byte / tape_ready (pin 70 first). Counters for the report: hid_cnt (keyboard frames taken, both
// pins), err_cnt (frames dropped, 8 bits, saturating), tape_err_cnt (tape frames with a bad sum, 8 bits). A wrapper of the part 4 blocks, so the unit tests the whole path from the pins to keys_n. FPGA: the sum of its parts.
module ts_keys #(parameter DIV = 245, GAP = 56448, HOLD = 1024, RST_CLKS = 28224, SECOND = 1, KEYS_FILE = "out/fpga/keys.hex", CS = 0, SS = 36)(
  input clk, input rx_dev, input rx_pico, input [4:0] kb_col, output [7:0] kb_row_oe, output [39:0] keys_n,
  output dev_rst, output dev_clr, output dev_play, output dev_stop, output dev_dump,
  output tape_valid, output [7:0] tape_byte, input tape_ready,
  output reg [15:0] hid_cnt, output reg [7:0] err_cnt, output reg [7:0] tape_err_cnt);
  wire v0, v1, fe0, fe1; wire [7:0] d0, d1;
  ts_uart_rx #(DIV) rx0(.clk(clk), .rx(rx_dev), .valid(v0), .data(d0), .ferr(fe0));
  wire kp0, kp1, r0, r1, c0, c1, pl0, pl1, st0, st1, du0, du1, tv0, tv1, e0, e1, te0, te1; wire [63:0] kf0, kf1; wire [7:0] tb0, tb1;
  ts_keyframe #(GAP) fr0(.clk(clk), .in_valid(v0), .in_data(d0), .in_ferr(fe0), .kb_pulse(kp0), .kb_frame(kf0), .ev_rst(r0), .ev_clr(c0), .ev_play(pl0), .ev_stop(st0), .ev_dump(du0),
    .tape_valid(tv0), .tape_byte(tb0), .tape_ready(tape_ready), .err(e0), .tape_err(te0));
  // SECOND = 0 (the lean build): the Pico's serial pin is not read; its receiver and frame parser are not built and the table lookup sees an idle second frame
  generate if (SECOND != 0) begin : g_second
  ts_uart_rx #(DIV) rx1(.clk(clk), .rx(rx_pico), .valid(v1), .data(d1), .ferr(fe1));
  ts_keyframe #(GAP) fr1(.clk(clk), .in_valid(v1), .in_data(d1), .in_ferr(fe1), .kb_pulse(kp1), .kb_frame(kf1), .ev_rst(r1), .ev_clr(c1), .ev_play(pl1), .ev_stop(st1), .ev_dump(du1),
  .tape_valid(tv1), .tape_byte(tb1), .tape_ready(tape_ready && !tv0), .err(e1), .tape_err(te1));
  end else begin : g_one
    assign v1 = 1'b0; assign d1 = 8'd0; assign fe1 = 1'b0; assign kp1 = 1'b0; assign kf1 = 64'd0; assign r1 = 1'b0; assign c1 = 1'b0; assign pl1 = 1'b0; assign st1 = 1'b0; assign du1 = 1'b0;
    assign tv1 = 1'b0; assign tb1 = 8'd0; assign e1 = 1'b0; assign te1 = 1'b0;
  end endgenerate
  wire [39:0] k0, k1, km;
  ts_hidkeys #(KEYS_FILE, CS, SS) hid(.clk(clk), .p0(kp0), .f0(kf0), .p1(kp1), .f1(kf1), .k0_n(k0), .k1_n(k1));
  ts_membrane #(HOLD) mem(.clk(clk), .col(kb_col), .row_oe(kb_row_oe), .keys_n(km));
  assign keys_n = km & k0 & k1;
  assign dev_clr = c0 | c1; assign dev_play = pl0 | pl1; assign dev_stop = st0 | st1; assign dev_dump = du0 | du1;
  assign tape_valid = tv0 | tv1; assign tape_byte = tv0 ? tb0 : tb1;
  reg [14:0] rc = 15'd0; assign dev_rst = rc != 15'd0;
  initial begin hid_cnt = 16'd0; err_cnt = 8'd0; tape_err_cnt = 8'd0; end
  always @(posedge clk) begin
    if (r0 | r1) rc <= RST_CLKS - 1; else if (rc != 15'd0) rc <= rc - 15'd1;
    hid_cnt <= hid_cnt + {15'd0, kp0} + {15'd0, kp1};
    if ((e0 | e1) && err_cnt != 8'hFF) err_cnt <= err_cnt + 8'd1;
    if ((te0 | te1) && tape_err_cnt != 8'hFF) tape_err_cnt <= tape_err_cnt + 8'd1;
  end
endmodule
