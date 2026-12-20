# run through node fpga/figures/src/scripts/engine_build.mjs (it runs gw_sh in out/fpga/build/engine/ on a copy of this file)
set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/scld2/scld2_front.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/scld2/scld2_engine.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/scld2/scld2_pace.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/scld2/scld2_rect.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/scld2/scld2_line.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/scld2/scld2_point.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/w_engine.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/engine.cst
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/scripts/engine_gowin.sdc
set_option -synthesis_tool gowinsynthesis
set_option -output_base_name engine
set_option -verilog_std sysv2017
set_option -top_module w_engine
set_option -use_sspi_as_gpio 1
set_option -gen_text_timing_rpt 1
run all
