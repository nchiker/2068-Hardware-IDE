// Ours (connected stage, the release build), MIT. The keyboard-only reader of pin 71: 57 AB 01 and 8 bytes (modifiers, reserved, six usages: ts_keyframe's type 01) gives one kb_pulse with kb_frame. Every other byte or type
// is ignored; a gap of more than GAP clocks (2 ms) inside a frame, or a framing error, drops it. No developer frames, no buffer. FPGA: a 3-state machine, a 64-bit register, the gap counter.
module ts_kbframe #(parameter GAP = 56448)(
  input clk, input in_valid, input [7:0] in_data, input in_ferr,
  output reg kb_pulse, output reg [63:0] kb_frame, output reg busy);      // busy: kb_frame is not whole (a cut-off frame leaves it set until a later one is complete)
  localparam [1:0] S57 = 2'd0, SAB = 2'd1, STY = 2'd2, SKB = 2'd3;
  reg [1:0] st = S57; reg [2:0] k = 3'd0; reg [16:0] gap = 17'd0;
  initial begin kb_pulse = 1'b0; kb_frame = 64'd0; busy = 1'b0; end
  always @(posedge clk) begin
    kb_pulse <= 1'b0;
    if (in_valid || in_ferr || st == S57) gap <= 17'd0; else if (gap != GAP) gap <= gap + 17'd1;
    if (in_ferr || (st != S57 && gap == GAP)) st <= S57;
    else if (in_valid) begin
      case (st)
        S57: if (in_data == 8'h57) st <= SAB;
        SAB: if (in_data == 8'hAB) st <= STY; else if (in_data != 8'h57) st <= S57;
        STY: begin st <= in_data == 8'h01 ? SKB : S57; k <= 3'd0; if (in_data == 8'h01) busy <= 1'b1; end
        default: begin
          kb_frame[8 * k +: 8] <= in_data; k <= k + 3'd1;
          if (k == 3'd7) begin kb_pulse <= 1'b1; st <= S57; busy <= 1'b0; end
        end
      endcase
    end
  end
endmodule
