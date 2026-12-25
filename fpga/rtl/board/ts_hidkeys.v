// Ours (F5 part 4), MIT. The key table lookup (F5_BRIEF.md F-47 (2)): on each keyboard frame of either source, the modifiers and the six usages are looked up in the table of fpga/gen-keys.mjs (1,024 x 16 bits in one
// block RAM, the new keys' half included, out/fpga/keys.hex, address {ctrl, shift, usage[6:0]}, one usage at a time) and the 40 key bits of that source are rebuilt from the frame alone and swapped in at once (a frame of zeros releases all keys).
// The rules are gen-keys.mjs keysFrom's: the entries' two keys (valid bit 6 and bit 14); SYMBOL SHIFT if either Ctrl; CAPS SHIFT if either Shift and no usage of the frame has the character bit (bit 7); both
// shifts (EXTEND) if Alt is held and no usage is non-zero. The key code is { valid, row (3 bits), bit (3 bits) }, the bit of keys_n is 5 x row + bit; CS and SS are the indices of CAPS SHIFT and SYMBOL SHIFT
// (checked against the simulator's MATRIX_KEY by the unit). k0_n and k1_n are the two sources' keys_n (0 = down). A frame takes 3 clocks a usage and 3 more (21); a frame that arrives while the other is looked up waits.
// FPGA: a small state machine, the table (1 block RAM), two 40-bit registers. Guess 100 cells, 1 block RAM.
// The new keys (core/keyboard.js, fpga/REMAINING_PLAN.md part B2): the table's second half (address 512 + usage: { valid (bit 5), new-key number (4:0) }) says which usage is a key the 2068 does not have; Alt, right
// Ctrl and the Windows keys come from the modifier byte (their numbers below are app/pc-keyboard.js's NEW_KEY_CODES, checked by tests/fpga-newkeys.mjs). n0 and n1 are each source's keys held, one bit a key.
// quiet ($24 bit 0): a new key presses no stock key (and its character bit and right Ctrl, Alt and Windows count for nothing); when quiet changes, both sources' last frames are looked up again (about
// 2 microseconds; a source whose frame is being received waits for it). The Windows key presses GRAPH (CAPS SHIFT + 9).
module ts_hidkeys #(parameter KEYS_FILE = "out/fpga/keys.hex", CS = 0, SS = 36, K9 = 21)(
  input clk, input p0, input [63:0] f0, input p1, input [63:0] f1, output reg [39:0] k0_n, output reg [39:0] k1_n,
  input quiet, input busy0, input busy1, output reg [27:0] n0, output reg [27:0] n1);
  reg [15:0] tab [0:1023]; initial $readmemh(KEYS_FILE, tab);
  initial begin k0_n = {40{1'b1}}; k1_n = {40{1'b1}}; n0 = 28'd0; n1 = 28'd0; end
  localparam [2:0] IDLE = 3'd0, LOOK = 3'd1, APPLY = 3'd2, DONE = 3'd3, SWAP = 3'd4, LOOKN = 3'd5;
  reg [2:0] st = IDLE; reg pend0 = 1'b0, pend1 = 1'b0, src = 1'b0, qd = 1'b0; reg [63:0] f = 64'd0; reg [39:0] down = 40'd0; reg [27:0] nk = 28'd0; reg ch = 1'b0, anyu = 1'b0; reg [2:0] u = 3'd0;
  reg [15:0] e = 16'd0; reg [5:0] nv = 6'd0;
  wire ctrl = f[0] | f[4], shift = f[1] | f[5], alt = f[2] | f[6], gui = f[3] | f[7];
  wire go0 = pend0 && !busy0, go1 = pend1 && !busy1;
  reg [7:0] usage; always @* usage = f[16 + 8 * u +: 8];
  function [5:0] idx(input [5:0] code); idx = {1'b0, code[5:3], 2'b00} + {3'b000, code[5:3]} + {3'b000, code[2:0]}; endfunction   // 5 x row + bit
  // one read port for both halves (one block RAM): the new-key half in LOOKN, the key half in LOOK
  wire [9:0] taddr = (st == LOOKN) ? {3'b100, usage[6:0]} : {1'b0, ctrl, shift, usage[6:0]};
  always @(posedge clk) if (st == LOOKN || st == LOOK) e <= tab[taddr];
  wire [15:0] ent = usage[7] ? 16'd0 : e;                                          // usages 128 and above are ignored (they would alias onto 0 to 127)
`ifdef PLANT_KEYS_NOQUIET
  wire hush = 1'b0;                                                                 // planted fault (bench only): $24 does not stop a new key's stock press
`else
  wire hush = quiet && nv[5];
`endif
  always @(posedge clk) begin
    if (p0) pend0 <= 1'b1; if (p1) pend1 <= 1'b1;
    case (st)
      IDLE: if (go0 || go1) begin
        src <= !go0; f <= go0 ? f0 : f1; if (go0) pend0 <= 1'b0; else pend1 <= 1'b0;
        down <= 40'd0; nk <= 28'd0; ch <= 1'b0; anyu <= 1'b0; u <= 3'd0; st <= LOOKN;
      end
      LOOKN: st <= LOOK;
      LOOK: begin nv <= usage[7] ? 6'd0 : e[5:0]; st <= APPLY; end
      APPLY: begin
        if (usage != 8'd0) anyu <= 1'b1;
        if (nv[5]) nk[nv[4:0]] <= 1'b1;
        if (ent[6] && !hush) down[idx(ent[5:0])] <= 1'b1;
        if (ent[14] && !hush) down[idx(ent[13:8])] <= 1'b1;
        if (ent[7] && !hush) ch <= 1'b1;
        if (u == 3'd5) st <= DONE; else begin u <= u + 3'd1; st <= LOOKN; end
      end
      DONE: begin
        if (quiet ? f[0] : ctrl) down[SS] <= 1'b1;                                 // right Ctrl is a new key
        if (shift && !ch) down[CS] <= 1'b1;
        if (alt && !anyu && !gui && !quiet) begin down[CS] <= 1'b1; down[SS] <= 1'b1; end
        if (gui && !quiet) begin down[CS] <= 1'b1; down[K9] <= 1'b1; end            // GRAPH
        if (gui) nk[14] <= 1'b1; if (f[2]) nk[15] <= 1'b1; if (f[6]) nk[16] <= 1'b1; if (f[4]) nk[17] <= 1'b1;
        st <= SWAP;
      end
      default: begin if (src) begin k1_n <= ~down; n1 <= nk; end else begin k0_n <= ~down; n0 <= nk; end st <= IDLE; end
    endcase
    qd <= quiet; if (quiet != qd) begin pend0 <= 1'b1; pend1 <= 1'b1; end
  end
endmodule
