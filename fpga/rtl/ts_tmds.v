// Ours (F1b), MIT. Written for this project from the DVI 1.0 TMDS algorithm; no part of NextNano or any other encoder.
// DVI TMDS 8b/10b encoder for one channel (DVI 1.0, 3.2.3). Registered: q is valid one clock after the inputs.
// de = 1: d is sent as a data token; de = 0: {c1,c0} is sent as a control token.
module ts_tmds(input clk, input [7:0] d, input c0, input c1, input de, output reg [9:0] q);
  function [3:0] ones8(input [7:0] v); ones8 = v[0]+v[1]+v[2]+v[3]+v[4]+v[5]+v[6]+v[7]; endfunction
  wire [3:0] n1d = ones8(d);
  wire use_xnor = (n1d > 4'd4) || (n1d == 4'd4 && !d[0]);
  wire [8:0] qm;
  assign qm[0] = d[0];
  genvar i;
  generate for (i = 1; i < 8; i = i + 1) begin : g
    assign qm[i] = use_xnor ? ~(qm[i-1] ^ d[i]) : (qm[i-1] ^ d[i]);
  end endgenerate
  assign qm[8] = ~use_xnor;
  wire [3:0] n1 = ones8(qm[7:0]);
  wire [3:0] n0 = 4'd8 - n1;
  reg signed [5:0] cnt = 0;                       // running disparity, kept small by the rules below
  wire signed [5:0] sn1 = {2'b00, n1}, sn0 = {2'b00, n0};
  wire cnt_zero = (cnt == 0) || (n1 == n0);
  wire flip = (cnt > 0 && n1 > n0) || (cnt < 0 && n0 > n1);
  reg [9:0] qd; reg signed [5:0] cn;
  always @* begin
    if (cnt_zero) begin
      qd = {~qm[8], qm[8], qm[8] ? qm[7:0] : ~qm[7:0]};
      cn = qm[8] ? cnt + (sn1 - sn0) : cnt + (sn0 - sn1);
    end else if (flip) begin
      qd = {1'b1, qm[8], ~qm[7:0]};
      cn = cnt + (qm[8] ? 6'sd2 : 6'sd0) + (sn0 - sn1);
    end else begin
      qd = {1'b0, qm[8], qm[7:0]};
      cn = cnt - (qm[8] ? 6'sd0 : 6'sd2) + (sn1 - sn0);
    end
  end
  always @(posedge clk) begin
    if (de) begin q <= qd; cnt <= cn; end
    else begin
      cnt <= 0;
      case ({c1, c0})
        2'b00: q <= 10'b1101010100;
        2'b01: q <= 10'b0010101011;
        2'b10: q <= 10'b0101010100;
        2'b11: q <= 10'b1010101011;
      endcase
    end
  end
endmodule
