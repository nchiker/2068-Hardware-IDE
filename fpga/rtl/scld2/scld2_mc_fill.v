// Ours (Engine 2, G3: FILL; docs/SCLD2_DRAWING_BRIEF.md 5), MIT. What FILL needs that the microprogram cannot do on a 32-bit word. The maps lie in video memory as in core/scld2.js: one bit a
// dot, the left dot in bit 7 of a byte. Here a word is turned into "dot order" D (bit 31 = the left dot), which is wiring only.
// Acts: ANSB with K[8] set, operation K[3:0]: 0 GROW (G := W & (P | the carried dot), then grown sideways inside W a dot a clock until it stands still; the microinstruction waits; SW0 = P word, SW1 = W
// word), 1 SETDIR (K[4]: right to left; the carry is cleared), 2 CARRY (the carried dot for the next word: the reached dot at this word's far end), 3 GSEED (G := the one dot RF[d] & 31), 4 MCLR, 5 MACC (the
// mask byte of RF[d]'s lane in SW1 into "any" and "all"; K[4]: a byte of zeros instead), 6 FSET (K[4]: the word unit compares with PAT instead of the record's paper; K[5]: the look's bits are inverted),
// 7 WSEL (K[5:4]: what WRL writes: 0 the letter's word, 1 W & ~G, 2 P | W & G, 3 zeros), 8 RGET, 9 RSET, 10 RCLR (read, set, clear the waiting bit of row RF[d]; F-195). Flags for LDFL: G's end dots, G not zero,
// "W & G has a dot not in P", the mask's any and all, and the waiting bit RGET read. The bits hold anything at power-on and a stopped FILL leaves some set: the program clears a row's bit when it looks at the row.
// FPGA: about 70 flops, a 32-bit sideways-grow and compare, two 32-bit choices, 512 x 1 bits of LUT RAM (384 used); no adder.
module scld2_mc_fill (
  input clk, input go,
  input fop, input [9:0] k, input [19:0] ra, input wait_,          // wait_: the read this act needs has not come yet
  input [31:0] sw0, input [31:0] sw1,
  output stall, output [1:0] wsel, output [31:0] fword, output cmpsel, output finv,
  output [7:0] flags
);
  function [31:0] dot(input [31:0] w); dot = {w[7:0], w[15:8], w[23:16], w[31:24]}; endfunction
  reg [31:0] g; reg ph, dir, carry, cs, fi; reg [1:0] ws; reg [7:0] any, all;
  reg rowb [0:511] /* synthesis syn_ramstyle="distributed_ram" */; reg rowq;
  wire [31:0] p = dot(sw0), o = dot(sw1);
  wire [31:0] start = o & (p | (dir ? {31'd0, carry} : {carry, 31'd0}));
`ifdef PLANT_FILLGROW
  wire [31:0] nxt = (g | {g[30:0], 1'b0}) & o;              // planted fault (bench only): a fill grows to the left only
`else
  wire [31:0] nxt = (g | {g[30:0], 1'b0} | {1'b0, g[31:1]}) & o;
`endif
  wire isop = fop & ~wait_;
  wire rset = isop & (k[3:0] == 4'd9), rclr = isop & (k[3:0] == 4'd10);
  always @(posedge clk) if (~go & (rset | rclr)) rowb[ra[8:0]] <= rset;
  wire grow = fop & (k[3:0] == 4'd0);
  assign stall = grow & ~(ph & (nxt == g));
  wire [31:0] far = p | g;
  wire [31:0] sbw = sw1 >> {ra[2:1], 3'd0};
  wire [7:0] mb = k[4] ? 8'd0 : sbw[7:0];
  always @(posedge clk) begin
    if (go) begin ph <= 1'b0; ws <= 2'd0; cs <= 1'b0; fi <= 1'b0; end
    else if (isop) begin
      case (k[3:0])
        4'd0: if (~ph) begin g <= start; ph <= 1'b1; end else if (nxt != g) g <= nxt; else ph <= 1'b0;
        4'd1: begin dir <= k[4]; carry <= 1'b0; end
        4'd2: carry <= dir ? far[31] : far[0];
        4'd3: g <= 32'h80000000 >> ra[4:0];
        4'd4: begin any <= 8'd0; all <= 8'hFF; end
        4'd5: begin any <= any | mb; all <= all & mb; end
        4'd6: begin cs <= k[4]; fi <= k[5]; end
        4'd7: ws <= k[5:4];
        4'd8: rowq <= rowb[ra[8:0]];
        default: ;
      endcase
    end
  end
  assign wsel = ws, cmpsel = cs, finv = fi;
  assign fword = (ws == 2'd1) ? (sw1 & ~dot(g)) : (ws == 2'd2) ? (sw0 | (sw1 & dot(g))) : 32'd0;
  assign flags = {rowq, all == 8'hFF, any != 8'd0, |(o & g & ~p), g != 32'd0, g[0], g[31], 1'b0};      // LDFL source K[2:0]: 1 EDGEL .. 6 ALL, 7 ROW (0 is the record compare)
endmodule
