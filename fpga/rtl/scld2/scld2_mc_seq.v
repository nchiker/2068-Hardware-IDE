// Ours (Engine 2, fpga/ENGINE2_BRIEF.md 4.2), MIT. The sequencer of scld2_mc: the program counter, the 3-deep return stack and the next-address choice. The ROM is read synchronously, so the address
// given to it is the NEXT pc, combinational from the microinstruction in the ROM's output register `q`, the stall and the branch condition; `pc` is the address of the word now in q.
// seq codes (F-87, from M3a): 0 NEXT, 1 JMP and 4 CALL to {cond[0], K[9:0]} (11 bits: cond[0] = 1 reaches the ROM's array B, 1,024-2,047), 2 BT and 3 BF inside their own
// 512-word page ({pc[10:9], K[8:0]}, pages 0 to 3; K[9] is condition bit 4), 5 RET, 6 JMPD (the dispatch: {0, K[9:5], cmd}, always in 0-1,023; cmd is 5 bits since G1), 7 DONE (the next word is IDLE, 1,023). M4-2 (F-121): 11-bit PC and stack.
// A one-clock `valid` after reset makes the first word a NOP (the ROM's output is not yet the word of the reset address): the fields that act (seq, op, act) are gated by it.
// FPGA: PC and PC + 1 (11 bits), the return stack (3 x 11 flops), an 11-bit 6-way choice; no RAM.
module scld2_mc_seq (
  input clk, input rst, input go, input stall, input cond_t, input [4:0] cmd,
  input [35:0] q, output [10:0] addr, output [35:0] ui
);
  localparam [10:0] IDLE = 11'd1023;
  reg [10:0] pc, s0, s1, s2; reg valid;
  assign ui = {valid ? q[35:33] : 3'd0, q[32:29], valid ? q[28:26] : 3'd0, q[25:15], valid ? q[14:10] : 5'd0, q[9:0]};
  wire [2:0] sq = ui[35:33];
  wire [9:0] k = ui[9:0]; wire [10:0] pc1 = pc + 11'd1, kk = {ui[29], k};
  reg [10:0] nxt;
  always @* begin
    case (sq)
      3'd1: nxt = kk;
      3'd2: nxt = cond_t ? {pc[10:9], k[8:0]} : pc1;
      3'd3: nxt = cond_t ? pc1 : {pc[10:9], k[8:0]};
      3'd4: nxt = kk;
      3'd5: nxt = s0;
      3'd6: nxt = {1'b0, k[9:5], cmd};
      3'd7: nxt = IDLE;
      default: nxt = pc1;
    endcase
  end
  assign addr = (rst | ~valid) ? IDLE : go ? 11'd0 : stall ? pc : nxt;
  always @(posedge clk) begin
    valid <= ~rst;
    pc <= addr;
    if (!stall && !go) begin
      if (sq == 3'd4) begin s0 <= pc1; s1 <= s0; s2 <= s1; end
      else if (sq == 3'd5) begin s0 <= s1; s1 <= s2; end
    end
  end
endmodule
