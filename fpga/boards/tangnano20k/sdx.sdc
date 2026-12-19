create_clock -name clk27 -period 37.037 [get_ports {clk27}]
create_clock -name clk_ms -period 35.431 [get_ports {clk_ms}]
create_clock -name clk_sd -period 8.858 [get_pins {u_pll1/CLKOUT}]
create_clock -name clk_ser -period 7.937 [get_pins {u_pll2/CLKOUT}]
create_clock -name clk_pix -period 39.683 [get_pins {u_div/CLKOUT}]
set_clock_groups -asynchronous -group [get_clocks {clk27}] -group [get_clocks {clk_ms}] -group [get_clocks {clk_sd}] -group [get_clocks {clk_pix clk_ser}]
// Tester X (decision F-37): sd.sdc with the SDRAM clock at 112.896 MHz (8.858 ns) from pin 10. The constraint is the real one; it is never relaxed (if Gowin does not meet it, tester X is left out).
// As in sd.sdc, no input or output delays are written for the SDRAM pins (decision F-15).
