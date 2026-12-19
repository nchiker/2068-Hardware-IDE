create_clock -name clk -period 35.431 [get_ports {clk}]
create_clock -name clk5 -period 7.086 [get_ports {clk5}]
create_clock -name clka -period 177.154 [get_ports {clka}]
set_clock_groups -asynchronous -group [get_clocks {clk clk5}] -group [get_clocks {clka}]
