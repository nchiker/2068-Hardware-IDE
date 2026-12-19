// Ours (F1b), MIT.
`include "sd_res.vh"
`define PAD(n) {(n){8'h20}}
// The tester's report as 27 lines of 32 characters, from the results (already in the pixel clock's domain).
module sd_lines #(parameter RB=1, HOLD_MS=60, X=0)(input [`SD_RES_W-1:0] res, output [8191:0] lines, output [23:0] bg_rgb);
  wire done, pass, have_bad; wire [5:0] ph; wire [15:0] err_data, err_burst, kind_err, refs, lock_lost; wire [47:0] swc; wire [2:0] holes; wire disagree; wire [20:0] bad_addr; wire [31:0] bad_xor; wire [8:0] swa, swh; wire [5:0] swb; wire [15:0] hold_err;
  wire [1:0] cap_c, cap_sel; wire [3:0] psda; wire [4:0] win_len;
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
  // whole clocks of 8.889 ns (112.5 MHz) as nanoseconds, four characters: " 8.9", "17.8", "26.7"; 0 (no passing cell) is "----"
  // X = 1 (tester X, 112.896 MHz, 8.858 ns): " 8.9", "17.7", "26.6"
  function [31:0] ns4(input [1:0] n); ns4 = (n == 2'd1) ? " 8.9" : (n == 2'd2) ? (X ? "17.7" : "17.8") : (n == 2'd3) ? (X ? "26.6" : "26.7") : "----"; endfunction
  function [7:0] d1(input [1:0] n); d1 = (n == 2'd0) ? "-" : dg({2'b00, n}); endfunction
  function [255:0] swrow_a(input [8:0] swa, input [31:0] name, input [2:0] r);   // r = rcd - 1; columns rp = 1, 2, 3
    swrow_a = {"  ", name, `PAD(12), pf(swa[r]), `PAD(3), pf(swa[3 + r]), `PAD(3), pf(swa[6 + r]), `PAD(5)};
  endfunction
  function [255:0] swrow_b(input [5:0] swb, input [23:0] name, input [2:0] c);    // c = cl - 2; columns cap 0, 1, 2
    swrow_b = {"  ", name, `PAD(9), pf(swb[c * 3]), `PAD(4), pf(swb[c * 3 + 1]), `PAD(4), pf(swb[c * 3 + 2]), `PAD(7)};
  endfunction
  // what the chip needs, from sweep H (the held rows: the case that can bite, decision F-35; whole clocks; the other setting at the tester's generous nominal 3): the smallest tRCD that
  // passes with tRP 3, the smallest tRP that passes with tRCD 3; the smaller CAS latency that passes at any capture point comes from sweep B
  wire [1:0] rcd_min = swh[6] ? 2'd1 : swh[7] ? 2'd2 : swh[8] ? 2'd3 : 2'd0;
  wire [1:0] rp_min  = swh[2] ? 2'd1 : swh[5] ? 2'd2 : swh[8] ? 2'd3 : 2'd0;
  localparam [11:0] HMS = HOLD_MS;
  wire [1:0] cl_min  = (swb[0] | swb[1] | swb[2]) ? 2'd2 : (swb[3] | swb[4] | swb[5]) ? 2'd3 : 2'd0;
  localparam [255:0] BLANK = {32{8'h20}};
  wire [255:0] l0 = {"TS2068 LAB  SDRAM TESTER", `PAD(8)};
  wire [255:0] l1 = X ? {"CLOCK 112.896 MHZ CL3 RCD3 RP3", `PAD(2)} : {"CLOCK 112.5 MHZ  CL3 RCD3 RP3", `PAD(3)};
  wire [255:0] l2 = done ? {"DONE  VERDICT ", pass ? "PASS" : "FAIL", `PAD(14)} : {"RUNNING PHASE ", dg(ph / 5'd10), dg(ph % 5'd10), "  VERDICT ----", `PAD(2)};
  wire [255:0] l3 = {"WORDS ", dec7(NW), " ERRORS ", dec5(err_data), `PAD(6)};
  wire [23:0] ba24 = {3'b000, bad_addr};
  wire [255:0] l4 = have_bad ? {"BAD AT ", hx(ba24[23:20]), hx(ba24[19:16]), hx(ba24[15:12]), hx(ba24[11:8]), hx(ba24[7:4]), hx(ba24[3:0]), " XOR ",
                                hx(bad_xor[31:28]), hx(bad_xor[27:24]), hx(bad_xor[23:20]), hx(bad_xor[19:16]), hx(bad_xor[15:12]), hx(bad_xor[11:8]), hx(bad_xor[7:4]), hx(bad_xor[3:0]), `PAD(6)}
                             : {"BAD AT NONE  BURST ERR ", dec5(err_burst), `PAD(4)};
  wire [255:0] l5 = {"CL SWEEP   CAP0 CAP1 CAP2", `PAD(7)};
  wire [255:0] l6 = swrow_b(swb, "CL2", 3'd0), l7 = swrow_b(swb, "CL3", 3'd1);
  // sweep C: three rows (capture point 0, 1, 2) of 16 phase steps; HOLES marks a row with more than one run of passing steps (decision F-14)
  function [255:0] swrow_c(input [15:0] r, input [31:0] name, input h);
    swrow_c = {name, "      ", pf(r[0]), pf(r[1]), pf(r[2]), pf(r[3]), pf(r[4]), pf(r[5]), pf(r[6]), pf(r[7]), pf(r[8]), pf(r[9]), pf(r[10]), pf(r[11]), pf(r[12]), pf(r[13]), pf(r[14]), pf(r[15]),
               h ? " HOLES" : "      "};
  endfunction
  wire [255:0] l8 = {"PHASE     0123456789ABCDEF", `PAD(6)};
  wire [255:0] l9 = swrow_c(swc[15:0], "CAP0", holes[0]), l10 = swrow_c(swc[31:16], "CAP1", holes[1]), l11 = swrow_c(swc[47:32], "CAP2", holes[2]);
  wire [255:0] l12 = {"USING PHASE ", hx(psda), " CAP ", dg({2'b00, cap_sel}), " WINDOW ", dec2({7'd0, win_len}), `PAD(3)};
  wire [255:0] l13 = {"LOCK LOST ", dec5(lock_lost), "  ", disagree ? "SWEEPS DISAGREE" : "SWEEPS AGREE   "};
  wire [255:0] l14 = {"TRCD/TRP FRESH  RP1 RP2 RP3", `PAD(5)};
  wire [255:0] l15 = swrow_a(swa, "RCD1", 3'd0), l16 = swrow_a(swa, "RCD2", 3'd1), l17 = swrow_a(swa, "RCD3", 3'd2);
  wire [255:0] l18 = {"TRCD/TRP HELD   RP1 RP2 RP3", `PAD(5)};
  wire [255:0] l19 = swrow_a(swh, "RCD1", 3'd0), l20 = swrow_a(swh, "RCD2", 3'd1), l21 = swrow_a(swh, "RCD3", 3'd2);
  wire [255:0] l22 = {"HOLD ", dec2(HMS), " MS  CONTROL ERR ", dec5(hold_err), `PAD(3)};
  wire [255:0] l23 = {"MIN RCD ", d1(rcd_min), " ", ns4(rcd_min), "NS RP ", d1(rp_min), " ", ns4(rp_min), "NS CL", d1(cl_min)};
  wire [255:0] l24 = {"OWN CLK 1 WORD  H ", dec2(lat_hit), "  E ", dec2(lat_empty), "  M ", dec2(lat_miss)};
  wire [255:0] l25 = {"OWN CLK BURST8  H ", dec2(bl_hit), "  E ", dec2(bl_empty), "  M ", dec2(bl_miss)};
  wire [255:0] l26 = {"REFRESHES ", dec5(refs), `PAD(17)};
  assign lines = {l0, l1, l2, l3, l4, l5, l6, l7, l8, l9, l10, l11, l12, l13, l14, l15, l16, l17, l18, l19, l20, l21, l22, l23, l24, l25, l26, {5{BLANK}}};
  assign bg_rgb = !done ? 24'h806000 : pass ? 24'h006000 : 24'h800000;
endmodule
