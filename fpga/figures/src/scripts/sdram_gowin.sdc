create_clock -name clk -period 8.889 [get_ports {clk}]
create_clock -name clk_sdram -period 8.889 [get_ports {clk_sdram}]
create_clock -name clk_ram -period 35.556 [get_ports {clk_ram}]
