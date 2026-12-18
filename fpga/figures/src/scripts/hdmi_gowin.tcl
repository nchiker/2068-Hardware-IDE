set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C
add_file /home/charlie.day/fpga-src/NextNano/source/video/hdmi/hdmi.vhd
add_file /home/charlie.day/fpga-src/NextNano/source/video/hdmi/encoder.vhd
add_file /home/charlie.day/fpga-src/NextNano/source/video/hdmi/hdmidelay.vhd
add_file /home/charlie.day/fpga-src/NextNano/source/video/hdmi/hdmidataencoder.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/w_hdmi.v
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/hdmi.cst
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/scripts/hdmi_gowin.sdc
set_option -synthesis_tool gowinsynthesis
set_option -output_base_name hdmi
set_option -verilog_std sysv2017
set_option -vhdl_std vhd2008
set_option -top_module w_hdmi
set_option -use_sspi_as_gpio 1
set_option -gen_text_timing_rpt 1
run all
