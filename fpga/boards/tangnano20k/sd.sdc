create_clock -name clk27 -period 37.037 [get_ports {clk27}]
create_clock -name clk_sd -period 8.889 [get_pins {u_pll1/CLKOUT}]
create_clock -name clk_ser -period 7.937 [get_pins {u_pll2/CLKOUT}]
create_clock -name clk_pix -period 39.683 [get_pins {u_div/CLKOUT}]
set_clock_groups -asynchronous -group [get_clocks {clk_sd}] -group [get_clocks {clk_pix clk_ser}]
// No input or output delays are written for the SDRAM pins, on purpose (decision F-15). The chip's datasheet (DS226 2.2.1) gives only tAC 5.4 ns, 166 MHz and the array size:
// no setup time, hold time or pin loading, and the die is not named. Delays made from guesses would make the timing report look checked when it is not. What carries over from
// the tester to the machine is fixed another way: every register on the SDRAM path sits in an I/O cell (build.mjs writes -ireg_in_iob, -oreg_in_iob, -ioreg_in_iob), and the
// chip's clock leaves through an ODDR, so the times from clock to pin and from pin to register are set by the silicon and not by where a build places the logic. The phase window
// is then measured at B3 by sweep C, on the board. Whether the in-package pins accept those I/O-cell registers and the ODDR is in fpga/figures/sdram-tester.md.
