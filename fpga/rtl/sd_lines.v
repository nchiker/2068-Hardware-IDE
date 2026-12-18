// Ours (F1b), MIT.
`include "sd_res.vh"
`define PAD(n) {(n){8'h20}}
// The tester's report as 16 lines of 32 characters, from the results (already in the pixel clock's domain).
module sd_lines #(parameter RB=1)(input [`SD_RES_W-1:0] res, output [4095:0] lines, output [23:0] bg_rgb);
  wire done, pass, have_bad; wire [4:0] ph; wire [15:0] err_data, err_burst, kind_err, refs; wire [20:0] bad_addr; wire [31:0] bad_xor; wire [8:0] swa; wire [5:0] swb;
  wire [11:0] lat_hit, lat_empty, lat_miss, bl_hit, bl_empty, bl_miss, lat_max;
  assign {`SD_RES_LIST} = res;
  localparam [22:0] NW = 23'd1024 << RB;
  function [7:0] dg(input [3:0] n); dg = 8'h30 + {4'd0, n}; endfunction
  function [7:0] hx(input [3:0] n); hx = (n < 4'd10) ? 8'h30 + {4'd0, n} : 8'h37 + {4'd0, n}; endfunction
  function [39:0] dec5(input [15:0] v); dec5 = {dg((v / 16'd10000) % 16'd10), dg((v / 16'd1000) % 16'd10), dg((v / 16'd100) % 16'd10), dg((v / 16'd10) % 16'd10), dg(v % 16'd10)}; endfunction
  function [23:0] dec3(input [11:0] v); dec3 = {dg((v / 12'd100) % 12'd10), dg((v / 12'd10) % 12'd10), dg(v % 12'd10)}; endfunction
  function [15:0] dec2(input [11:0] v); dec2 = (v > 12'd99) ? "99" : {dg((v / 12'd10) % 12'd10), dg(v % 12'd10)}; endfunction
  function [55:0] dec7(input [22:0] v); dec7 = {dg((v / 23'd1000000) % 23'd10), dg((v / 23'd100000) % 23'd10), dg((v / 23'd10000) % 23'd10), dg((v / 23'd1000) % 23'd10),
                                                dg((v / 23'd100) % 23'd10), dg((v / 23'd10) % 23'd10), dg(v % 23'd10)}; endfunction
  function [7:0] pf(input b); pf = b ? "P" : "F"; endfunction
  function [255:0] swrow_a(input [8:0] swa, input [31:0] name, input [2:0] r);   // r = rcd - 1; columns rp = 1, 2, 3
    swrow_a = {"  ", name, `PAD(12), pf(swa[r]), `PAD(3), pf(swa[3 + r]), `PAD(3), pf(swa[6 + r]), `PAD(5)};
  endfunction
  function [255:0] swrow_b(input [5:0] swb, input [23:0] name, input [2:0] c);    // c = cl - 2; columns cap 0, 1, 2
    swrow_b = {"  ", name, `PAD(9), pf(swb[c * 3]), `PAD(4), pf(swb[c * 3 + 1]), `PAD(4), pf(swb[c * 3 + 2]), `PAD(7)};
  endfunction
  wire [255:0] l0 = {"TS2068 LAB  SDRAM TESTER", `PAD(8)};
  wire [255:0] l1 = {"CLOCK 112.5 MHZ  CL3 RCD3 RP3", `PAD(3)};
  wire [255:0] l2 = done ? {"STATE DONE", `PAD(22)} : {"STATE RUNNING  PHASE ", dg(ph / 5'd10), dg(ph % 5'd10), `PAD(9)};
  wire [255:0] l3 = {"VERDICT ", done ? (pass ? "PASS" : "FAIL") : "----", `PAD(20)};
  wire [255:0] l4 = {"WORDS ", dec7(NW), " ERRORS ", dec5(err_data), `PAD(6)};
  wire [23:0] ba24 = {3'b000, bad_addr};
  wire [255:0] l5 = have_bad ? {"BAD AT ", hx(ba24[23:20]), hx(ba24[19:16]), hx(ba24[15:12]), hx(ba24[11:8]), hx(ba24[7:4]), hx(ba24[3:0]), " XOR ",
                                hx(bad_xor[31:28]), hx(bad_xor[27:24]), hx(bad_xor[23:20]), hx(bad_xor[19:16]), hx(bad_xor[15:12]), hx(bad_xor[11:8]), hx(bad_xor[7:4]), hx(bad_xor[3:0]), `PAD(6)}
                             : {"BAD AT NONE  BURST ERR ", dec5(err_burst), `PAD(4)};
  wire [255:0] l6 = {"TRCD/TRP SWEEP  RP1 RP2 RP3", `PAD(5)};
  wire [255:0] l7 = swrow_a(swa, "RCD1", 3'd0), l8 = swrow_a(swa, "RCD2", 3'd1), l9 = swrow_a(swa, "RCD3", 3'd2);
  wire [255:0] l10 = {"CL SWEEP   CAP0 CAP1 CAP2", `PAD(7)};
  wire [255:0] l11 = swrow_b(swb, "CL2", 3'd0), l12 = swrow_b(swb, "CL3", 3'd1);
  wire [255:0] l13 = {"CLOCKS TO READ  REFRESHES ", dec5(refs), `PAD(1)};
  wire [255:0] l14 = {"HIT ", dec3(lat_hit), "  EMPTY ", dec3(lat_empty), "  MISS ", dec3(lat_miss), `PAD(4)};
  wire [255:0] l15 = {"BURST8 HIT ", dec2(bl_hit), " EMPTY ", dec2(bl_empty), " MISS ", dec2(bl_miss), `PAD(2)};
  assign lines = {l0, l1, l2, l3, l4, l5, l6, l7, l8, l9, l10, l11, l12, l13, l14, l15};
  assign bg_rgb = !done ? 24'h806000 : pass ? 24'h006000 : 24'h800000;
endmodule
