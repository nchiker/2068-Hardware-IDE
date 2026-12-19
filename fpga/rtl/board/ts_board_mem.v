// Ours (F5 part 2), MIT.
// The board's outside memory for ts_machine (F5_BRIEF.md part 2, F-45): F4's port (ext_addr[16:0], ext_rd, ext_wr, ext_wdata, ext_rdata; F4_BRIEF.md 4.3) to the ROM in block RAM (ext_addr[16] = 0) or the RAM
// $8000-$FFFF (ext_addr[16] = 1): in the SDRAM through ts_sdram_port (the default), or, with the define RAM_BRAM, in 16 block RAMs (the bring-up fallback: --ram bram, one load splits an SDRAM
// fault from a machine fault; the port, the SDRAM pins and the second user then do nothing).
// ext_rdata is the ROM byte or ram_q, chosen by the ext_addr[16] registered at the edge that ends the tick of ext_rd (phase 0): both the ROM byte and the SDRAM port's ram_q (loaded at the edge that starts
// phase 6) are held from phase 6 to phase 7, where the machine takes the byte (F4 4.3: valid from phase 6 to phase 7).
// Bench only (define BOARD_BENCH): plant_en/plant_addr flip bit 0 of the first ROM byte read from plant_addr (as ext_mem_model.v does), and the RAM backdoor of the BRAM variant is the bench's.
// FPGA: 12 block RAMs of ROM, a 2:1 multiplexer, the port. Guess 30 to 60 cells without the port.
module ts_board_mem #(parameter INIT_WAIT=22500, REFI=640)(
  input clk_mach, input clk_sd, input rst_sd_n, input mrst,
  input [2:0] ph, input [16:0] ext_addr, input ext_rd, input ext_wr, input [7:0] ext_wdata, output [7:0] ext_rdata,
  input t_req, input t_we, input [20:0] t_addr, input [7:0] t_wdata, output t_done, output [7:0] t_q,
  output ready_m, output [31:0] cnt_rd, output [31:0] cnt_wr, output [31:0] cnt_ref, output [15:0] gap_max, output [15:0] late_cnt, input gap_clr,
  output dbg_rd_load, output dbg_slot, output dbg_slot_lost,
  output cs_n, output ras_n, output cas_n, output we_n, output [10:0] a, output [1:0] ba, output [3:0] dqm, output [31:0] dq_o, output [31:0] dq_oen, input [31:0] dq_i
`ifdef BOARD_BENCH
  , input plant_en, input [16:0] plant_addr
`endif
);
  wire [7:0] rom_q, ram_q; reg sel_ram = 1'b0;
  ts_rom24k rom(.clk(clk_mach), .en(ext_rd && !ext_addr[16]), .addr(ext_addr[14:0]), .q(rom_q));
  always @(posedge clk_mach) if (ext_rd) sel_ram <= ext_addr[16];
`ifdef BOARD_BENCH
  reg planted = 1'b0, pflip = 1'b0;
  always @(posedge clk_mach) if (ext_rd) begin pflip <= plant_en && !planted && ext_addr == plant_addr && !ext_addr[16]; if (plant_en && ext_addr == plant_addr) planted <= 1'b1; end
  wire [7:0] rom_byte = rom_q ^ {7'd0, pflip};
`else
  wire [7:0] rom_byte = rom_q;
`endif
  assign ext_rdata = sel_ram ? ram_q : rom_byte;
`ifdef RAM_BRAM
  // 32K bytes in block RAM (16 of the GW2A-18's 2K x 9): written at the tick of ext_wr, read at the edge that ends the tick of ext_rd
  reg [7:0] bram [0:32767]; reg [7:0] bq;
  always @(posedge clk_mach) begin
    if (ext_wr && ext_addr[16]) bram[ext_addr[14:0]] <= ext_wdata;
    if (ext_rd && ext_addr[16]) bq <= bram[ext_addr[14:0]];
  end
  assign ram_q = bq;
  assign t_done = 1'b0; assign t_q = 8'd0; assign ready_m = 1'b1; assign cnt_rd = 32'd0; assign cnt_wr = 32'd0; assign cnt_ref = 32'd0; assign gap_max = 16'd0; assign late_cnt = 16'd0;
  assign dbg_rd_load = 1'b0; assign dbg_slot = 1'b0; assign dbg_slot_lost = 1'b0;
  assign cs_n = 1'b1; assign ras_n = 1'b1; assign cas_n = 1'b1; assign we_n = 1'b1; assign a = 11'd0; assign ba = 2'd0; assign dqm = 4'd0; assign dq_o = 32'd0; assign dq_oen = {32{1'b1}};
`else
  ts_sdram_port #(INIT_WAIT, REFI) port(.clk_mach(clk_mach), .clk_sd(clk_sd), .rst_sd_n(rst_sd_n), .mrst(mrst), .ph(ph), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ram_q(ram_q),
    .t_req(t_req), .t_we(t_we), .t_addr(t_addr), .t_wdata(t_wdata), .t_done(t_done), .t_q(t_q), .ready_m(ready_m), .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .gap_max(gap_max), .late_cnt(late_cnt), .gap_clr(gap_clr),
    .dbg_rd_load(dbg_rd_load), .dbg_slot(dbg_slot), .dbg_slot_lost(dbg_slot_lost),
    .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(dq_i));
`endif
endmodule
