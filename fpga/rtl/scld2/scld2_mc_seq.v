// Ours (Engine 2, fpga/ENGINE2_BRIEF.md 4.2), MIT. The sequencer of scld2_mc: the program counter, the 2-deep return stack and the next-address choice. The ROM is read synchronously, so the address
// given to it is the NEXT pc, combinational from the microinstruction in the ROM's output register `q`, the stall and the branch condition; `pc` is the address of the word now in q.
// seq codes: 0 NEXT, 1 JMP (K[9] = the dispatch: {K[8:4], cmd}), 2 BT, 3 BF, 4 CALL, 5 RET, 7 DONE (the next word is IDLE, 511), 6 reserved (taken as NEXT; the assembler refuses it).
// A one-clock `valid` after reset makes the first word a NOP (the ROM's output is not yet the word of the reset address): the fields that act (seq, op, act) are gated by it.
// FPGA: PC and PC + 1 (9 bits), the return stack (2 x 9 flops), a 9-bit 5-way choice; no RAM.
module scld2_mc_seq (
  input clk, input rst, input go, input stall, input cond_t, input [3:0] cmd,
  input [35:0] q, output [8:0] addr, output [35:0] ui
);
  localparam [8:0] IDLE = 9'd511;
  reg [8:0] pc, s0, s1; reg valid;
  assign ui = {valid ? q[35:33] : 3'd0, q[32:29], valid ? q[28:26] : 3'd0, q[25:15], valid ? q[14:10] : 5'd0, q[9:0]};
  wire [2:0] sq = ui[35:33];
  wire [8:0] k = ui[8:0], pc1 = pc + 9'd1;
  reg [8:0] nxt;
  always @* begin
    case (sq)
      3'd1: nxt = ui[9] ? {k[8:4], cmd} : k;
      3'd2: nxt = cond_t ? k : pc1;
      3'd3: nxt = cond_t ? pc1 : k;
      3'd4: nxt = k;
      3'd5: nxt = s0;
      3'd7: nxt = IDLE;
      default: nxt = pc1;
    endcase
  end
  assign addr = (rst | ~valid) ? IDLE : go ? 9'd0 : stall ? pc : nxt;
  always @(posedge clk) begin
    valid <= ~rst;
    pc <= addr;
    if (!stall && !go) begin
      if (sq == 3'd4) begin s0 <= pc1; s1 <= s0; end
      else if (sq == 3'd5) begin s0 <= s1; end
    end
  end
endmodule
