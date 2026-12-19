# run first: node fpga/figures/src/scripts/stock_prep.mjs (makes out/fpga/stock_t80 and out/fpga/jt49 from the repo)
set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/stock_t80/T80_Pack.vhd
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/stock_t80/T80_Reg.vhd
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/stock_t80/T80_MCode.vhd
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/stock_t80/T80_ALU.vhd
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/stock_t80/T80.vhd
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/stock_t80/T80s.vhd
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/jt49/jt49.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/jt49/jt49_cen.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/jt49/jt49_div.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/jt49/jt49_eg.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/jt49/jt49_exp.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/out/fpga/jt49/jt49_noise.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/stock/ts_machine.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/stock/ts_vclock.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/stock/ts_contend.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/stock/ts_irq.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/stock/ts_ay.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/stock/ts_ports.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/stock/ts_mem.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/stock/ts_dpram16k.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/rtl/stock/ts_video.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/w_stock.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/stock.cst
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/scripts/stock_gowin.sdc
set_option -synthesis_tool gowinsynthesis
set_option -output_base_name stock
set_option -verilog_std sysv2017
set_option -vhdl_std vhd2008
set_option -top_module w_stock
set_option -use_sspi_as_gpio 1
set_option -gen_text_timing_rpt 1
run all
