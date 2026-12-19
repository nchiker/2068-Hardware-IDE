# prep (F-52): cp ~/fpga-src/hdmi-candidates/hdlutil/src/*.sv /home/charlie.day/fpga-src/work/hdmihu/src/ and put the line `define GW_IDE in front of serializer.sv (Gowin scripts have no define option); run gw_sh in /home/charlie.day/fpga-src/work/hdmihu/d
set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C
add_file /home/charlie.day/fpga-src/work/hdmihu/src/hdmi.sv
add_file /home/charlie.day/fpga-src/work/hdmihu/src/packet_picker.sv
add_file /home/charlie.day/fpga-src/work/hdmihu/src/packet_assembler.sv
add_file /home/charlie.day/fpga-src/work/hdmihu/src/audio_clock_regeneration_packet.sv
add_file /home/charlie.day/fpga-src/work/hdmihu/src/audio_sample_packet.sv
add_file /home/charlie.day/fpga-src/work/hdmihu/src/auxiliary_video_information_info_frame.sv
add_file /home/charlie.day/fpga-src/work/hdmihu/src/audio_info_frame.sv
add_file /home/charlie.day/fpga-src/work/hdmihu/src/source_product_description_info_frame.sv
add_file /home/charlie.day/fpga-src/work/hdmihu/src/tmds_channel.sv
add_file /home/charlie.day/fpga-src/work/hdmihu/src/serializer.sv
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/w_hdmi_hu.sv
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/hdmihu.cst
add_file /home/charlie.day/Projects/2068-Hardware-IDE/fpga/figures/src/scripts/hdmihu_gowin.sdc
set_option -synthesis_tool gowinsynthesis
set_option -output_base_name hdmihu_d
set_option -verilog_std sysv2017
set_option -top_module w_hdmi_hu_d
set_option -use_sspi_as_gpio 1
set_option -gen_text_timing_rpt 1
set_option -include_path {/home/charlie.day/fpga-src/hdmi-candidates/hdlutil/src}
run all
