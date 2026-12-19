// Ours (F5 part 3b), MIT. Timing of the stock machine on the Tang Nano 20K (F5_BRIEF.md section 3). Nothing is relaxed: no multicycle path, no false path inside a group, no input or output delays on the SDRAM pins
// (decision F-15: the register is in the I/O cell and the chip's clock leaves through an ODDR, so the pin times are the silicon's).
// clk_sd is rPLL A's CLKOUT (112.896 MHz) and clk_mach is its CLKOUTD, declared as clk_sd divided by 4, so Gowin times the machine <-> SDRAM paths as one domain (8.858 ns); clk_ser is rPLL B's CLKOUT
// (141.12 MHz) and clk_pix the CLKDIV 5 output, declared as clk_ser divided by 5. The crystal and the MS5351 input are their own clocks.
create_clock -name clk27 -period 37.037 [get_ports {clk27}]
create_clock -name clk_ms -period 35.431 [get_ports {clk_ms}]
create_clock -name clk_sd -period 8.858 [get_pins {u_pll_a/CLKOUT}]
create_generated_clock -name clk_mach -source [get_pins {u_pll_a/CLKOUT}] -master_clock clk_sd -divide_by 4 [get_pins {u_pll_a/CLKOUTD}]
create_clock -name clk_ser -period 7.086 [get_pins {u_pll_b/CLKOUT}]
create_generated_clock -name clk_pix -source [get_pins {u_pll_b/CLKOUT}] -master_clock clk_ser -divide_by 5 [get_pins {u_div/CLKOUT}]
# F6 note (figures/tangnano20k.md, "F6 Gowin trial"): a path limit on the audio sample crossing, `set_max_delay -from [get_regs {*smp*}] -to [get_regs {*u_xs/smp_q*}] 30`, is accepted by Gowin but reports no paths while the groups below make clk_mach and clk_pix asynchronous (measured: 1.3 ns), so it is not enabled.
set_clock_groups -asynchronous -group [get_clocks {clk27}] -group [get_clocks {clk_ms}] -group [get_clocks {clk_sd clk_mach}] -group [get_clocks {clk_ser clk_pix}]
