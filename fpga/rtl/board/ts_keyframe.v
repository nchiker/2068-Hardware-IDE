// Ours (F5 part 4), MIT. The frame parser of one serial pin (F5_BRIEF.md F-47): the bytes of ts_uart_rx in, the frames out.
// A frame is 57 AB, a type byte, then: 01 keyboard (8 bytes: modifiers, reserved, six usages: the CH9350 state-2 boot report of F-42): kb_pulse with kb_frame (modifiers in [7:0], reserved [15:8], usage k in
// [16 + 8k +: 8]), held until the next keyboard frame; 81 machine reset, 83 clear the tape, 84 play, 85 stop, 86 screen dump: one clock pulse each (ev_*); 82 n d1..dn s (n 1 to 255, s = the sum of d1..dn mod 256):
// the bytes are held in a block RAM until the sum is checked; a good sum delivers them in order at the tape port (tape_valid with tape_byte, one byte taken when tape_ready is high), a bad sum drops them and
// pulses tape_err. Any other byte between frames is ignored. A gap of more than GAP clocks (2 ms: 56,448) between two bytes of a frame, a framing error, an unknown type or n = 0 drops the frame: err pulses and
// the parser waits for 57 again. Each pin has its own parser and buffer, so a frame is never mixed across pins. FPGA: a state machine, a 256 x 8 block RAM, a gap counter. Guess 90 cells, 1 block RAM.
module ts_keyframe #(parameter GAP = 56448)(
  input clk, input in_valid, input [7:0] in_data, input in_ferr,
  output reg kb_pulse, output reg [63:0] kb_frame,
  output reg ev_rst, output reg ev_clr, output reg ev_play, output reg ev_stop, output reg ev_dump,
  output reg tape_valid, output [7:0] tape_byte, input tape_ready,
  output reg err, output reg tape_err);
  localparam [2:0] S57 = 3'd0, SAB = 3'd1, STY = 3'd2, SKB = 3'd3, SN = 3'd4, SD = 3'd5, SSUM = 3'd6, SDEL = 3'd7;
  reg [2:0] st = S57; reg [3:0] k = 4'd0; reg [7:0] n = 8'd0, i = 8'd0, sum = 8'd0; reg [16:0] gap = 17'd0; reg [8:0] di = 9'd0; reg dph = 1'b0;
  (* syn_ramstyle = "block_ram" *) reg [7:0] tb [0:255]; reg [7:0] rdq = 8'd0;
  assign tape_byte = rdq;
  initial begin kb_pulse = 1'b0; kb_frame = 64'd0; ev_rst = 1'b0; ev_clr = 1'b0; ev_play = 1'b0; ev_stop = 1'b0; ev_dump = 1'b0; tape_valid = 1'b0; err = 1'b0; tape_err = 1'b0; end
  always @(posedge clk) begin
    rdq <= tb[di[7:0]];
    kb_pulse <= 1'b0; ev_rst <= 1'b0; ev_clr <= 1'b0; ev_play <= 1'b0; ev_stop <= 1'b0; ev_dump <= 1'b0; err <= 1'b0; tape_err <= 1'b0;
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
          8'h01: begin st <= SKB; k <= 4'd0; end
          8'h81: begin ev_rst <= 1'b1; st <= S57; end
          8'h83: begin ev_clr <= 1'b1; st <= S57; end
          8'h84: begin ev_play <= 1'b1; st <= S57; end
          8'h85: begin ev_stop <= 1'b1; st <= S57; end
          8'h86: begin ev_dump <= 1'b1; st <= S57; end
          8'h82: st <= SN;
          default: begin err <= 1'b1; st <= S57; end
        endcase
        SKB: begin
          kb_frame[8 * k +: 8] <= in_data; k <= k + 4'd1;
          if (k == 4'd7) begin kb_pulse <= 1'b1; st <= S57; end
        end
        SN: if (in_data == 8'd0) begin err <= 1'b1; st <= S57; end else begin n <= in_data; i <= 8'd0; sum <= 8'd0; st <= SD; end
        SD: begin tb[i] <= in_data; i <= i + 8'd1; sum <= sum + in_data; if (i + 8'd1 == n) st <= SSUM; end
        SSUM: begin
          if (in_data == sum) begin st <= SDEL; di <= 9'd0; dph <= 1'b0; end
          else begin tape_err <= 1'b1; st <= S57; end
        end
        default: st <= S57;
      endcase
    end
  end
endmodule
