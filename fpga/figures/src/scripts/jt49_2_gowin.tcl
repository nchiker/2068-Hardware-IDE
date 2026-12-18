set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C
add_file /home/charlie.day/fpga-src/jt49/hdl/jt49.v
add_file /home/charlie.day/fpga-src/jt49/hdl/jt49_cen.v
add_file /home/charlie.day/fpga-src/jt49/hdl/jt49_div.v
add_file /home/charlie.day/fpga-src/jt49/hdl/jt49_eg.v
add_file /home/charlie.day/fpga-src/jt49/hdl/jt49_exp.v
add_file /home/charlie.day/fpga-src/jt49/hdl/jt49_noise.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/w_jt49_2.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/jt49_2.cst
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/scripts/jt49_2_gowin.sdc
set_option -synthesis_tool gowinsynthesis
set_option -output_base_name jt49_2
set_option -verilog_std sysv2017
set_option -vhdl_std vhd2008
set_option -top_module w_jt49_2
set_option -use_sspi_as_gpio 1
set_option -gen_text_timing_rpt 1
run all
