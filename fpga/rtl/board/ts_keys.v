// Ours (F5 part 4), MIT. The keys of the board (F5_BRIEF.md F-47): two serial pins (70 from the PC through the BL616, 71 from the Pico later), each with its own receiver and frame parser, one shared table lookup, the
// membrane scanner; keys_n = membrane AND stream 70 AND stream 71, bit for bit (0 = down). The developer frames of either pin are or-ed: dev_rst is a 1 ms level (28,224 clocks, the machine's reset pulse), dev_clr,
// dev_play, dev_stop, dev_dump are one-clock pulses; the tape bytes of whichever pin has them come out at tape_valid / tape_byte / tape_ready (pin 70 first). Counters for the report: hid_cnt (keyboard frames taken, both
// pins), err_cnt (frames dropped, 8 bits, saturating), tape_err_cnt (tape frames with a bad sum, 8 bits). A wrapper of the part 4 blocks, so the unit tests the whole path from the pins to keys_n. FPGA: the sum of its parts.
module ts_keys #(parameter DIV = 245, GAP = 56448, HOLD = 1024, RST_CLKS = 28224, SECOND = 1, RELEASE = 0, KEYS_FILE = "out/fpga/keys.hex", CS = 0, SS = 36)(
  input clk, input rx_dev, input rx_pico, input [4:0] kb_col, output [7:0] kb_row_oe, output [39:0] keys_n,
  output dev_rst, output dev_clr, output dev_play, output dev_stop, output dev_dump,
  output tape_valid, output [7:0] tape_byte, input tape_ready,
  // F7 (2.6): frames 8B (menu), 87 (image select), and the bytes of 88 and 89 (img_*; the tape port carries destination 0 only), the bad sums of those frames (img_bad), and the counters of pin 71 alone (the P71 line)
  output dev_menu, output dev_sel, output [2:0] sel_t, output dev_spd, output [1:0] dev_spdv, output img_valid, output [7:0] img_byte, output [1:0] img_dst, output img_first, input img_ready, output img_bad,
  output reg [15:0] hid_cnt, output reg [7:0] err_cnt, output reg [7:0] tape_err_cnt, output reg [15:0] hid1_cnt, output reg [7:0] err1_cnt,
  // the new keys (ts_hidkeys): $24 bit 0 from the gateway, the keys held to it
  input quiet, output [27:0] newkeys,
  // the mouse (frame 03, either pin): the bytes its ports give, all 1 at power-up (no mouse) and kept over a machine reset
  output reg [1:0] ms_btn, output reg [7:0] ms_x, output reg [7:0] ms_y);
  wire mw0, mw1; wire [1:0] mi0, mi1;
  wire busy0, busy1; wire [27:0] n0, n1; assign newkeys = n0 | n1;
  wire v0, v1, fe0, fe1; wire [7:0] d0, d1;
  wire sp0, sp1; wire [1:0] sv0, sv1; wire kp0, kp1, r0, r1, c0, c1, pl0, pl1, st0, st1, du0, du1, tv0, tv1, e0, e1, te0, te1, m0, m1, s0, s1, ib0, ib1, df0, df1; wire [63:0] kf0, kf1; wire [7:0] tb0, tb1; wire [2:0] t0, t1; wire [1:0] d0t, d1t;
  wire rdy0 = (d0t == 2'd0) ? tape_ready : img_ready;
  // RELEASE = 1 (the release build): pin 70 is not read and there are no developer or tape frames; pin 71 has its receiver and the keyboard-only reader
  generate if (RELEASE != 0) begin : g_release
  ts_uart_rx #(DIV) rx1(.clk(clk), .rx(rx_pico), .valid(v1), .data(d1), .ferr(fe1));
  ts_kbframe #(GAP) kb1(.clk(clk), .in_valid(v1), .in_data(d1), .in_ferr(fe1), .kb_pulse(kp1), .kb_frame(kf1), .busy(busy1), .ms_we(mw1), .ms_i(mi1));
  assign mw0 = 1'b0; assign mi0 = 2'd0;
  assign busy0 = 1'b0;
  assign v0 = 1'b0; assign d0 = 8'd0; assign fe0 = 1'b0; assign kp0 = 1'b0; assign kf0 = 64'd0;
  assign r0 = 1'b0; assign r1 = 1'b0; assign c0 = 1'b0; assign c1 = 1'b0; assign pl0 = 1'b0; assign pl1 = 1'b0; assign st0 = 1'b0; assign st1 = 1'b0; assign du0 = 1'b0; assign du1 = 1'b0; assign tv0 = 1'b0; assign tv1 = 1'b0; assign tb0 = 8'd0; assign tb1 = 8'd0;
  assign e0 = 1'b0; assign e1 = 1'b0; assign te0 = 1'b0; assign te1 = 1'b0; assign m0 = 1'b0; assign m1 = 1'b0; assign s0 = 1'b0; assign s1 = 1'b0; assign sp0 = 1'b0; assign sp1 = 1'b0; assign sv0 = 2'd0; assign sv1 = 2'd0; assign t0 = 3'd0; assign t1 = 3'd0; assign d0t = 2'd0; assign d1t = 2'd0; assign df0 = 1'b0; assign df1 = 1'b0; assign ib0 = 1'b0; assign ib1 = 1'b0;
  end else begin : g_debug
  ts_uart_rx #(DIV) rx0(.clk(clk), .rx(rx_dev), .valid(v0), .data(d0), .ferr(fe0));
  ts_keyframe #(GAP) fr0(.clk(clk), .in_valid(v0), .in_data(d0), .in_ferr(fe0), .kb_pulse(kp0), .kb_frame(kf0), .busy(busy0), .ev_rst(r0), .ev_clr(c0), .ev_play(pl0), .ev_stop(st0), .ev_dump(du0), .ev_menu(m0), .ev_sel(s0), .sel_t(t0), .ev_spd(sp0), .spd_v(sv0),
    .tape_valid(tv0), .tape_byte(tb0), .tape_ready(rdy0), .dst(d0t), .dfirst(df0), .ibad(ib0), .err(e0), .tape_err(te0), .ms_we(mw0), .ms_i(mi0));
  // SECOND = 0 (the lean build): the Pico's serial pin is not read; its receiver and frame parser are not built and the table lookup sees an idle second frame
  if (SECOND != 0) begin : g_second
  ts_uart_rx #(DIV) rx1(.clk(clk), .rx(rx_pico), .valid(v1), .data(d1), .ferr(fe1));
  ts_keyframe #(GAP) fr1(.clk(clk), .in_valid(v1), .in_data(d1), .in_ferr(fe1), .kb_pulse(kp1), .kb_frame(kf1), .busy(busy1), .ev_rst(r1), .ev_clr(c1), .ev_play(pl1), .ev_stop(st1), .ev_dump(du1), .ev_menu(m1), .ev_sel(s1), .sel_t(t1), .ev_spd(sp1), .spd_v(sv1),
  .tape_valid(tv1), .tape_byte(tb1), .tape_ready(((d1t == 2'd0) ? tape_ready : img_ready) && !tv0), .dst(d1t), .dfirst(df1), .ibad(ib1), .err(e1), .tape_err(te1), .ms_we(mw1), .ms_i(mi1));
  end else begin : g_one
    assign v1 = 1'b0; assign busy1 = 1'b0; assign d1 = 8'd0; assign fe1 = 1'b0; assign kp1 = 1'b0; assign kf1 = 64'd0; assign r1 = 1'b0; assign c1 = 1'b0; assign pl1 = 1'b0; assign st1 = 1'b0; assign du1 = 1'b0;
    assign mw1 = 1'b0; assign mi1 = 2'd0; assign tv1 = 1'b0; assign tb1 = 8'd0; assign e1 = 1'b0; assign te1 = 1'b0; assign m1 = 1'b0; assign s1 = 1'b0; assign sp1 = 1'b0; assign sv1 = 2'd0; assign t1 = 2'd0; assign d1t = 2'd0; assign df1 = 1'b0; assign ib1 = 1'b0;
  end
  end endgenerate
  wire [39:0] k0, k1, km;
  ts_hidkeys #(KEYS_FILE, CS, SS) hid(.clk(clk), .p0(kp0), .f0(kf0), .p1(kp1), .f1(kf1), .k0_n(k0), .k1_n(k1), .quiet(quiet), .busy0(busy0), .busy1(busy1), .n0(n0), .n1(n1));
  ts_membrane #(HOLD) mem(.clk(clk), .col(kb_col), .row_oe(kb_row_oe), .keys_n(km));
  assign keys_n = km & k0 & k1;
  assign dev_clr = c0 | c1; assign dev_play = pl0 | pl1; assign dev_stop = st0 | st1; assign dev_dump = du0 | du1;
  wire [1:0] dsel = tv0 ? d0t : d1t;
  assign tape_valid = (tv0 | tv1) && dsel == 2'd0; assign tape_byte = tv0 ? tb0 : tb1;
  assign img_valid = (tv0 | tv1) && dsel != 2'd0; assign img_byte = tv0 ? tb0 : tb1; assign img_dst = dsel; assign img_first = tv0 ? df0 : df1;
  assign dev_spd = sp0 | sp1; assign dev_spdv = sp0 ? sv0 : sv1; assign dev_menu = m0 | m1; assign dev_sel = s0 | s1; assign sel_t = s0 ? t0 : t1; assign img_bad = ib0 | ib1;
  reg [14:0] rc = 15'd0; assign dev_rst = rc != 15'd0;
  initial begin ms_btn = 2'b11; ms_x = 8'hFF; ms_y = 8'hFF; end
  always @(posedge clk) begin
    if (mw1) case (mi1) 2'd0: ms_btn <= d1[1:0]; 2'd1: ms_x <= d1; default: ms_y <= d1; endcase
    if (mw0) case (mi0) 2'd0: ms_btn <= d0[1:0]; 2'd1: ms_x <= d0; default: ms_y <= d0; endcase
  end
  initial begin hid_cnt = 16'd0; err_cnt = 8'd0; tape_err_cnt = 8'd0; hid1_cnt = 16'd0; err1_cnt = 8'd0; end
  always @(posedge clk) begin
    if (r0 | r1) rc <= RST_CLKS - 1; else if (rc != 15'd0) rc <= rc - 15'd1;
    hid_cnt <= hid_cnt + {15'd0, kp0} + {15'd0, kp1};
    hid1_cnt <= hid1_cnt + {15'd0, kp1};
    if (e1 && err1_cnt != 8'hFF) err1_cnt <= err1_cnt + 8'd1;
    if ((e0 | e1) && err_cnt != 8'hFF) err_cnt <= err_cnt + 8'd1;
    if ((te0 | te1) && tape_err_cnt != 8'hFF) tape_err_cnt <= tape_err_cnt + 8'd1;
  end
endmodule
