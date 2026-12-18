set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C
add_file /home/charlie.day/fpga-src/NextNano/source/sdram/ram_wrapper.sv
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/w_sdram.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/sdram.cst
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/scripts/sdram_gowin.sdc
set_option -synthesis_tool gowinsynthesis
set_option -output_base_name sdram
set_option -verilog_std sysv2017
set_option -vhdl_std vhd2008
set_option -top_module w_sdram
set_option -use_sspi_as_gpio 1
set_option -gen_text_timing_rpt 1
run all
