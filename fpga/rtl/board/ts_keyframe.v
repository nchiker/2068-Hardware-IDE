// Ours (F5 part 4), MIT. The frame parser of one serial pin (F5_BRIEF.md F-47): the bytes of ts_uart_rx in, the frames out.
// A frame is 57 AB, a type byte, then: 01 keyboard (8 bytes: modifiers, reserved, six usages: the CH9350 state-2 boot report of F-42): kb_pulse with kb_frame (modifiers in [7:0], reserved [15:8], usage k in
// [16 + 8k +: 8]), held until the next keyboard frame; 03 mouse (3 bytes: buttons, x, y): ms_we with each byte as it arrives (ms_i 0, 1, 2; the byte is in_data), kb_frame and busy untouched; 81 machine reset, 83 clear the tape, 84 play, 85 stop, 86 screen dump: one clock pulse each (ev_*); 82 n d1..dn s (n 1 to 255, s = the sum of d1..dn mod 256):
// the bytes are held in a block RAM until the sum is checked; a good sum delivers them in order at the tape port (tape_valid with tape_byte, one byte taken when tape_ready is high), a bad sum drops them and
// pulses tape_err. Any other byte between frames is ignored. A gap of more than GAP clocks (2 ms: 56,448) between two bytes of a frame, a framing error, an unknown type or n = 0 drops the frame: err pulses and
// the parser waits for 57 again. F7 (2.6, 4.2) adds 87 t (image select: ev_sel with sel_t, t 1-3, else a frame-level fault), 88 n d1..dn s and 89 n d1..dn s (the same buffered, summed form as 82: delivered on the byte port with dst 1 or 2; a bad sum or an 89 whose n is not 10
// pulses ibad, not tape_err) and 8B (ev_menu). F10 (F-101) adds 8C s (s 0 to 3; any other s drops the frame as a fault: err): ev_spd with spd_v, the developer's speed (ceiling and setting). dfirst marks the first byte of a delivery. Each pin has its own parser and buffer, so a frame is never mixed across pins. FPGA: a state machine, a 256 x 8 block RAM, a gap counter. Guess 90 cells, 1 block RAM.
module ts_keyframe #(parameter GAP = 56448)(
  input clk, input in_valid, input [7:0] in_data, input in_ferr,
  output reg kb_pulse, output reg [63:0] kb_frame, output reg busy,      // busy: kb_frame is not whole (a cut-off frame leaves it set until a later one is complete)
  output reg ev_rst, output reg ev_clr, output reg ev_play, output reg ev_stop, output reg ev_dump, output reg ev_menu, output reg ev_sel, output reg [2:0] sel_t, output reg ev_spd, output reg [1:0] spd_v,
  output reg tape_valid, output [7:0] tape_byte, input tape_ready, output reg [1:0] dst, output dfirst, output reg ibad,
  output reg err, output reg tape_err,
  output ms_we, output [1:0] ms_i);
  localparam [3:0] S57 = 4'd0, SAB = 4'd1, STY = 4'd2, SKB = 4'd3, SN = 4'd4, SD = 4'd5, SSUM = 4'd6, SDEL = 4'd7, S87 = 4'd8, S8C = 4'd9;
  reg [3:0] st = S57; reg [1:0] ty = 2'd0; reg [3:0] k = 4'd0; reg [7:0] n = 8'd0, i = 8'd0, sum = 8'd0; reg [16:0] gap = 17'd0; reg [8:0] di = 9'd0; reg dph = 1'b0;
  reg ms = 1'b0;                                                        // the frame in SKB is a mouse frame
  assign ms_we = in_valid && !in_ferr && gap != GAP && st == SKB && ms; assign ms_i = k[1:0];
  (* syn_ramstyle = "block_ram" *) reg [7:0] tb [0:255]; reg [7:0] rdq = 8'd0;
  assign tape_byte = rdq; assign dfirst = (di[7:0] == 8'd0);
  initial begin busy = 1'b0; kb_pulse = 1'b0; kb_frame = 64'd0; ev_rst = 1'b0; ev_clr = 1'b0; ev_play = 1'b0; ev_stop = 1'b0; ev_dump = 1'b0; ev_menu = 1'b0; ev_sel = 1'b0; sel_t = 3'd0; ev_spd = 1'b0; spd_v = 2'd0; dst = 2'd0; ibad = 1'b0; tape_valid = 1'b0; err = 1'b0; tape_err = 1'b0; end
  always @(posedge clk) begin
    rdq <= tb[di[7:0]];
    kb_pulse <= 1'b0; ev_rst <= 1'b0; ev_clr <= 1'b0; ev_play <= 1'b0; ev_stop <= 1'b0; ev_dump <= 1'b0; ev_menu <= 1'b0; ev_sel <= 1'b0; ev_spd <= 1'b0; ibad <= 1'b0; err <= 1'b0; tape_err <= 1'b0;
    if (in_valid || in_ferr || st == S57 || st == SDEL) gap <= 17'd0; else if (gap != GAP) gap <= gap + 17'd1;
    if (st != S57 && st != SDEL && gap == GAP) begin st <= S57; err <= 1'b1; end
    else if (in_ferr) begin err <= 1'b1; st <= S57; end
    else if (st == SDEL) begin
      // delivery: wait one clock for the block RAM, then present the byte until it is taken
      if (!dph) dph <= 1'b1;
      else begin
        tape_valid <= 1'b1;
        if (tape_valid && tape_ready) begin
          tape_valid <= 1'b0; dph <= 1'b0;
          if (di[7:0] + 8'd1 == n) st <= S57; else di <= di + 9'd1;
        end
      end
    end else if (in_valid) begin
      case (st)
        S57: if (in_data == 8'h57) st <= SAB;
        SAB: if (in_data == 8'hAB) st <= STY; else if (in_data != 8'h57) st <= S57;
        STY: case (in_data)
          8'h01: begin st <= SKB; k <= 4'd0; busy <= 1'b1; ms <= 1'b0; end
`ifdef PLANT_MS_BUSY
          8'h03: begin st <= SKB; k <= 4'd0; busy <= 1'b1; ms <= 1'b1; end      // planted fault (bench only)
`else
          8'h03: begin st <= SKB; k <= 4'd0; ms <= 1'b1; end
`endif
          8'h81: begin ev_rst <= 1'b1; st <= S57; end
          8'h83: begin ev_clr <= 1'b1; st <= S57; end
          8'h84: begin ev_play <= 1'b1; st <= S57; end
          8'h85: begin ev_stop <= 1'b1; st <= S57; end
          8'h86: begin ev_dump <= 1'b1; st <= S57; end
          8'h82: begin ty <= 2'd0; st <= SN; end
          8'h88: begin ty <= 2'd1; st <= SN; end
          8'h89: begin ty <= 2'd2; st <= SN; end
          8'h87: st <= S87;
          8'h8C: st <= S8C;
          8'h8B: begin ev_menu <= 1'b1; st <= S57; end
          default: begin err <= 1'b1; st <= S57; end
        endcase
        SKB: begin
          k <= k + 4'd1;
          if (ms) begin if (k == 4'd2) st <= S57; end
          else begin
            kb_frame[8 * k +: 8] <= in_data;
            if (k == 4'd7) begin kb_pulse <= 1'b1; st <= S57; busy <= 1'b0; end
          end
        end
        S87: begin if (in_data >= 8'd1 && in_data <= 8'd4) begin ev_sel <= 1'b1; sel_t <= in_data[2:0]; end else err <= 1'b1; st <= S57; end
        S8C: begin if (in_data <= 8'd3) begin ev_spd <= 1'b1; spd_v <= in_data[1:0]; end else err <= 1'b1; st <= S57; end
        SN: if (in_data == 8'd0) begin err <= 1'b1; st <= S57; end else begin n <= in_data; i <= 8'd0; sum <= 8'd0; st <= SD; end
        SD: begin tb[i] <= in_data; i <= i + 8'd1; sum <= sum + in_data; if (i + 8'd1 == n) st <= SSUM; end
        SSUM: begin
          if (in_data == sum && !(ty == 2'd2 && n != 8'd10)) begin st <= SDEL; di <= 9'd0; dph <= 1'b0; dst <= ty; end
          else begin if (ty == 2'd0) tape_err <= 1'b1; else ibad <= 1'b1; st <= S57; end
        end
        default: st <= S57;
      endcase
    end
  end
endmodule
