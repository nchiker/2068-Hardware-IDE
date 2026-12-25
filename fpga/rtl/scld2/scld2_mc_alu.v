// Ours (Engine 2, fpga/ENGINE2_BRIEF.md 4.1 and 4.3), MIT. The register file and the one adder of scld2_mc: 16 x 20 bits with two asynchronous read ports (port A at d, port B at rb), the B operand
// (register, immediate, parameter or window byte, a constant of the mode, shifted register, or a function of a register), the 20-bit add/subtract, AND, OR, the result choice, the flags Z and N
// (set by ops 1..6 from the 20-bit result) and the program's flag bits FL0..FL7 (loaded from N by LDFL). Writes land only in a clock in which the microinstruction completes (`cmpl`).
// bm: 0 RF[rb], 1 IMM (K sign-extended), 2 BYTE (K[5] window byte else parameter; K[6] = high: sign-extended byte times 256; K[7] = the cover block's run times 8), 3 CONST[K[2:0]], 4 RF[rb] << c256, 5 RF[rb] >> 3, 6 RF[rb] << 3, 7 FUNC(RF[rb], K[3:0]).
// FPGA: the register file is 10 RAM16 (5 per read port); one 20-bit adder (20 ALU cells); the rest is multiplexers.
module scld2_mc_alu (
  input clk,
  input [2:0] op, input [3:0] d, input [3:0] rb, input [2:0] bm, input [9:0] k,
  input cmpl, input movc_ok, input ldfl, input rec_eq, input [7:0] fflags,
  input [7:0] p_q, input [7:0] w_q, input [5:0] run_cnt,
  input [2:0] mode, input [4:0] vl, input [4:0] vt, input bright,
  output [19:0] ra, output [15:0] rbv16, output [19:0] res, output z_q, output n_q, output [7:0] fl
);
  reg [19:0] rf [0:15];
  assign ra = rf[d];
  wire [19:0] rbv = rf[rb];
  assign rbv16 = rbv[15:0];
  // the mode's shape (modes 1..6: 256/256/512/512/512/512 wide, 192 or 384 high, 16 and 256 colours alternating)
  wire c256 = (mode == 3'd2) | (mode == 3'd4) | (mode == 3'd6);
  wire cols64 = mode >= 3'd3, tall = mode >= 3'd5;
  wire [1:0] lsh = (mode == 3'd1) ? 2'd0 : (mode == 3'd4 || mode == 3'd6) ? 2'd2 : 2'd1;   // line bytes 128, 256, 512 = 2^(7 + lsh)
  // CONST
  reg [19:0] cst;
  always @* begin
    case (k[2:0])
      3'd0: cst = cols64 ? 20'd512 : 20'd256;
      3'd1: cst = tall ? 20'd384 : 20'd192;
      3'd2: cst = cols64 ? 20'd64 : 20'd32;
      3'd3: cst = tall ? 20'd48 : 20'd24;
      3'd4: cst = 20'h60000;
      3'd5: cst = 20'd256 << lsh;
      3'd6: cst = {12'd0, vl, 3'd0};
      default: cst = {12'd0, vt, 3'd0};
    endcase
  end
  // BYTE
  wire [7:0] by = k[5] ? w_q : p_q;
  wire [19:0] byv = k[7] ? {11'd0, run_cnt, 3'd0} : k[6] ? {{4{by[7]}}, by, 8'd0} : {12'd0, by};     // K[7]: BYTE[RUN], the cover block's run in dots (F-211)
  // FUNC
  wire [19:0] v = rbv;
  wire [7:0] sh = (bright && v[7:3] == 5'd0) ? (v[7:0] | 8'd8) : v[7:0];
  reg [19:0] fn;
  always @* begin
    case (k[2:0])
      3'd0: fn = v << (4'd8 + {2'd0, lsh});
      3'd1: fn = cols64 ? {v[16:3], 6'd0} : {v[17:3], 5'd0};
      3'd2: fn = {2'd0, v[19:2]};
      3'd3: fn = {v[11:0], 8'd0};
      3'd4: fn = {12'd0, sh & (c256 ? 8'hFF : 8'h0F)};
      3'd5: fn = {16'd0, 4'd8 - {1'b0, v[2:0]}};
      3'd6: fn = {16'd0, {1'b0, v[2:0] - 3'd1} + 4'd1};
      default: fn = k[3] ? {12'd0, ~(8'hFF >> v[3:0])} : {12'd0, 8'hFF >> v[2:0]};      // 7: MASKL (K[3] = 0) the columns from v on, MASKR (K[3] = 1) the columns before v; bit 7 is the left one
    endcase
  end
  reg [19:0] b;
  always @* begin
    case (bm)
      3'd0: b = rbv;
      3'd1: b = {{10{k[9]}}, k};
      3'd2: b = byv;
      3'd3: b = cst;
      3'd4: b = c256 ? {v[18:0], 1'b0} : v;
      3'd5: b = {3'd0, v[19:3]};
      3'd6: b = {v[16:0], 3'd0};
      default: b = fn;
    endcase
  end
  // the adder, add or subtract (SUB, CMP)
  wire sub = (op == 3'd3) | (op == 3'd4);
  wire [19:0] sum = sub ? ra - b : ra + b;
  reg [19:0] r;
  always @* begin
    case (op)
      3'd2, 3'd3, 3'd4: r = sum;
      3'd5: r = ra & b;
      3'd6: r = ra | b;
      default: r = b;
    endcase
  end
  assign res = r;
  wire wr = (op == 3'd1) | (op == 3'd2) | (op == 3'd3) | (op == 3'd5) | (op == 3'd6) | ((op == 3'd7) & movc_ok);
  wire fwe = (op >= 3'd1) & (op <= 3'd6);
  always @(posedge clk) if (cmpl & wr) rf[d] <= r;
  reg z, n; reg [7:0] flr;
  always @(posedge clk) begin
    if (cmpl & fwe) begin z <= (r == 20'd0); n <= r[19]; end
    if (ldfl & (d != 4'd15)) flr[d[2:0]] <= d[3] ? ((k[2:0] == 3'd0) ? rec_eq : fflags[k[2:0]]) : n;      // d[3]: the record compare; d = 15 is CNTOFF (scld2_mc_mem)
  end
  assign z_q = z; assign n_q = n; assign fl = flr;
endmodule
