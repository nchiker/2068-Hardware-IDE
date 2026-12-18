set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C
add_file /home/charlie.day/fpga-src/T80/T80_Pack.vhd
add_file /home/charlie.day/fpga-src/T80/T80_Reg.vhd
add_file /home/charlie.day/fpga-src/T80/T80_MCode.vhd
add_file /home/charlie.day/fpga-src/T80/T80_ALU.vhd
add_file /home/charlie.day/fpga-src/T80/T80.vhd
add_file /home/charlie.day/fpga-src/T80/T80s.vhd
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/w_t80.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/t80.cst
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/scripts/t80_gowin.sdc
set_option -synthesis_tool gowinsynthesis
set_option -output_base_name t80
set_option -verilog_std sysv2017
set_option -vhdl_std vhd2008
set_option -top_module w_t80
set_option -use_sspi_as_gpio 1
set_option -gen_text_timing_rpt 1
run all
