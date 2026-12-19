// Ours (F5 part 8), MIT. Stand-ins for the Gowin primitives of ts_top, with the ports the real ones have (Gowin's UG286 / the library files), for the Verilator lint of the board top only: they do nothing.
module rPLL #(parameter FCLKIN="", DEVICE="", IDIV_SEL=0, FBDIV_SEL=0, ODIV_SEL=0, DYN_SDIV_SEL=2, CLKFB_SEL="", PSDA_SEL="0000", DUTYDA_SEL="1000", DYN_IDIV_SEL="false", DYN_FBDIV_SEL="false", DYN_ODIV_SEL="false", DYN_DA_EN="false")
  (output CLKOUT, output LOCK, output CLKOUTP, output CLKOUTD, output CLKOUTD3, input RESET, input RESET_P, input CLKIN, input CLKFB, input [5:0] FBDSEL, input [5:0] IDSEL, input [5:0] ODSEL, input [3:0] PSDA, input [3:0] DUTYDA, input [3:0] FDLY);
  assign CLKOUT = CLKIN; assign LOCK = 1'b1; assign CLKOUTP = CLKIN; assign CLKOUTD = CLKIN; assign CLKOUTD3 = CLKIN;
endmodule
module CLKDIV #(parameter DIV_MODE="2")(output CLKOUT, input HCLKIN, input RESETN, input CALIB); assign CLKOUT = HCLKIN; endmodule
module ODDR #(parameter TXCLK_POL=1'b0)(input D0, input D1, input TX, input CLK, output Q0, output Q1); assign Q0 = CLK; assign Q1 = TX; endmodule
module OSER10(output Q, input D0, input D1, input D2, input D3, input D4, input D5, input D6, input D7, input D8, input D9, input PCLK, input FCLK, input RESET); assign Q = D0 ^ D9 ^ PCLK ^ FCLK ^ RESET; endmodule
module TLVDS_OBUF(input I, output O, output OB); assign O = I; assign OB = ~I; endmodule
