// Ours (F9 part 1), MIT. The memory part (F9_BRIEF.md 2.2, F-82), from core/mapper.js: 8 slots of 16 bits (what each 8K slot shows, reset $00FF = the stock machine) and the 8 waiting high bytes, both in LUT RAM
// (one write port each; the slot table has two read addresses, chosen by the row: an IORQ row reads the pair's register n = sel[2:0], any other row the chunk a[15:13]), protect, and the two flags the doors read.
// Registers (through the pair, sel and a data write w): $10+n slot n low byte, $38+n its high byte (read: the high byte the slot shows; write: the waiting high byte), $18 224, $19 protect, $1A 1, $1B $E1, $1D $E0, others 0.
// A low-byte write sets slot[n] to {waiting high byte, value} (value $FF: the stock $00FF) and clears the waiting byte (the high byte is used once). What a slot shows (viewOf with banks 224 and 1 system bank):
// slot[15:8] = 0 and slot[7:0] < $E0: new RAM bank slot[7:0] (SDRAM bank 3, byte {bank, a[12:0]}); slot $FF00: system RAM (bank 3 byte $1C0000 + a[12:0]); slot $00FF: stock; everything else: no memory (reads $FF, writes dropped).
// Reset (machine reset or the start-up door, `clr`): slots $00FF, waiting bytes 0, protect 0; a LUT RAM has no reset, so 8 clocks of a sequencer write the table, and the slot read shows stock while it runs.
// With `on` = 0 (no memory part: the F8 benches) nothing is written, every slot is stock and the registers read as the F8 fit says (the pair does that).
// Connected stage (SCLD2 = 1): slot values $E0-$E5 show video bank vwb + k (register $48; bank 1 of the SDRAM, byte $100000 + (vwb + k) * $2000 + a[12:0]); $E6-$FE stay "no memory".
// FPGA: 12 flip-flops, 6 LUT RAMs of 16 x 4, an 8-bit compare. NOT measured beyond F9's trial (fpga/figures/f9-memory-dma.md).
module ts_mapper #(parameter SCLD2 = 0) (
  input  clk, input clr, input on,
  input  [7:0] sel, input w, input [7:0] wd,                 // the pair's register number; w: one tick, a data write ($2F) with that register
  input  [5:0] vwb, output r_vid,
  input  [2:0] ra, input row_io,                             // the row: its chunk a[15:13] and whether it is an IORQ row (then the table is read at sel[2:0])
  output [7:0] q, output hit,                                // register read value; sel is a mapper register (on)
  output r_map, output r_nomem, output r_prot, output [7:0] r_b8,   // the row's chunk: not stock; no memory; protected; bank-3 byte bits 20:13
  output reg st0, output reg st1                             // slots 0 and 1 are stock (the doors' homeIn)
);
  reg [15:0] slot [0:7];
  reg [7:0] hi [0:7];
  reg [7:0] prot; reg clr_on = 1'b1; reg [2:0] clr_i = 3'd0;
  initial begin st0 = 1'b1; st1 = 1'b1; prot = 8'd0; end
  wire [2:0] sn = sel[2:0];
  wire [2:0] rda = row_io ? sn : ra;
  wire [15:0] slot_t = slot[rda];                             // asynchronous read (LUT RAM)
  wire [15:0] slot_r = clr_on ? 16'h00FF : slot_t;
  wire [7:0] hi_w = hi[sn];
  wire is_lo = sel[7:3] == 5'b00010, is_hi = sel[7:3] == 5'b00111;
  wire wlo = on && w && is_lo, whi = on && w && is_hi, wprot = on && w && sel == 8'h19;
  wire [2:0] wa = clr_on ? clr_i : sn;
  wire [15:0] wslot = clr_on ? 16'h00FF : (wd == 8'hFF) ? 16'h00FF : {hi_w, wd};
  always @(posedge clk) begin
`ifdef PLANT_MEM_HIKEEP
    if (clr_on || wlo) begin slot[wa] <= wslot; end                       // planted fault (bench only): the waiting high byte is not cleared by a low write
    if (clr_on || whi) hi[wa] <= clr_on ? 8'd0 : wd;
`else
    if (clr_on || wlo) begin slot[wa] <= wslot; hi[wa] <= 8'd0; end
    else if (whi) hi[wa] <= wd;
`endif
    if (clr) begin clr_on <= 1'b1; clr_i <= 3'd0; prot <= 8'd0; st0 <= 1'b1; st1 <= 1'b1; end
    else begin
      if (clr_on) begin clr_i <= clr_i + 3'd1; if (clr_i == 3'd7) clr_on <= 1'b0; end
      if (wprot) prot <= wd;
      if (wlo && sn == 3'd0) st0 <= wd == 8'hFF;
      if (wlo && sn == 3'd1) st1 <= wd == 8'hFF;
    end
  end
  wire hi0 = slot_r[15:8] == 8'd0;
  wire st = slot_r == 16'h00FF, is_ram = hi0 && slot_r[7:0] < 8'hE0, is_sys = slot_r == 16'hFF00;
  assign r_map = on && !st;
  wire is_vid = (SCLD2 != 0) && hi0 && slot_r[7:3] == 5'b11100 && slot_r[2:0] <= 3'd5;          // $E0-$E5
  assign r_vid = is_vid;
  assign r_nomem = !is_ram && !is_sys && !is_vid;
`ifdef PLANT_MEM_PROT
  assign r_prot = 1'b0;                                                   // planted fault (bench only): protect is ignored
`else
  assign r_prot = prot[ra];
`endif
  assign r_b8 = is_sys ? 8'hE0 : is_vid ? {2'd0, vwb + {3'd0, slot_r[2:0]}} : slot_r[7:0];
  assign hit = on && (is_lo || is_hi || (sel[7:3] == 5'b00011));         // $10-$1F, $38-$3F
  reg [7:0] rq;
  always @* begin
    if (is_lo) rq = slot_r[7:0];
    else if (is_hi) rq = slot_r[15:8];
    else case (sel[2:0])
      3'd0: rq = 8'hE0;                                                    // $18: banks, 224
      3'd1: rq = prot;                                                     // $19
      3'd2: rq = 8'h01;                                                    // $1A: version
      3'd3: rq = 8'hE1;                                                    // $1B: a command ROM is fitted
      3'd5: rq = 8'hE0;                                                    // $1D: 224 & $FF
      default: rq = 8'h00;                                                 // $1C, $1E, $1F
    endcase
  end
  assign q = rq;
endmodule
