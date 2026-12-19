// Ours (F5 part 4), MIT. The key table lookup (F5_BRIEF.md F-47 (2)): on each keyboard frame of either source, the modifiers and the six usages are looked up in the table of fpga/gen-keys.mjs (512 x 16 bits in one
// block RAM, out/fpga/keys.hex, address {ctrl, shift, usage[6:0]}, one usage at a time) and the 40 key bits of that source are rebuilt from the frame alone and swapped in at once (a frame of zeros releases all keys).
// The rules are gen-keys.mjs keysFrom's: the entries' two keys (valid bit 6 and bit 14); SYMBOL SHIFT if either Ctrl; CAPS SHIFT if either Shift and no usage of the frame has the character bit (bit 7); both
// shifts (EXTEND) if Alt is held and no usage is non-zero. The key code is { valid, row (3 bits), bit (3 bits) }, the bit of keys_n is 5 x row + bit; CS and SS are the indices of CAPS SHIFT and SYMBOL SHIFT
// (checked against the simulator's MATRIX_KEY by the unit). k0_n and k1_n are the two sources' keys_n (0 = down). A frame takes 8 + 6 x 3 clocks; a frame that arrives while the other is looked up waits.
// FPGA: a small state machine, the table (1 block RAM), two 40-bit registers. Guess 100 cells, 1 block RAM.
module ts_hidkeys #(parameter KEYS_FILE = "out/fpga/keys.hex", CS = 0, SS = 36)(
  input clk, input p0, input [63:0] f0, input p1, input [63:0] f1, output reg [39:0] k0_n, output reg [39:0] k1_n);
  reg [15:0] tab [0:511]; initial $readmemh(KEYS_FILE, tab);
  initial begin k0_n = {40{1'b1}}; k1_n = {40{1'b1}}; end
  localparam [2:0] IDLE = 3'd0, LOOK = 3'd1, APPLY = 3'd2, DONE = 3'd3;
  reg [2:0] st = IDLE; reg pend0 = 1'b0, pend1 = 1'b0, src = 1'b0; reg [63:0] f = 64'd0; reg [39:0] down = 40'd0; reg ch = 1'b0, anyu = 1'b0; reg [2:0] u = 3'd0; reg [15:0] e = 16'd0;
  wire ctrl = f[0] | f[4], shift = f[1] | f[5], alt = f[2] | f[6];
  reg [7:0] usage; always @* usage = f[16 + 8 * u +: 8];
  function [5:0] idx(input [5:0] code); idx = {1'b0, code[5:3], 2'b00} + {3'b000, code[5:3]} + {3'b000, code[2:0]}; endfunction   // 5 x row + bit
  always @(posedge clk) begin
    if (p0) pend0 <= 1'b1; if (p1) pend1 <= 1'b1;
    case (st)
      IDLE: if (pend0 || pend1) begin
        src <= !pend0; f <= pend0 ? f0 : f1; if (pend0) pend0 <= 1'b0; else pend1 <= 1'b0;
        down <= 40'd0; ch <= 1'b0; anyu <= 1'b0; u <= 3'd0; st <= LOOK;
      end
      LOOK: begin e <= usage[7] ? 16'd0 : tab[{ctrl, shift, usage[6:0]}]; st <= APPLY; end   // usages 128 and above are ignored (they would alias onto 0 to 127)
      APPLY: begin
        if (usage != 8'd0) anyu <= 1'b1;
        if (e[6]) down[idx(e[5:0])] <= 1'b1;
        if (e[14]) down[idx(e[13:8])] <= 1'b1;
        if (e[7]) ch <= 1'b1;
        if (u == 3'd5) st <= DONE; else begin u <= u + 3'd1; st <= LOOK; end
      end
      DONE: begin
        if (ctrl) down[SS] <= 1'b1;
        if (shift && !ch) down[CS] <= 1'b1;
        if (alt && !anyu) begin down[CS] <= 1'b1; down[SS] <= 1'b1; end
        st <= 3'd4;
      end
      default: begin if (src) k1_n <= ~down; else k0_n <= ~down; st <= IDLE; end
    endcase
  end
endmodule
