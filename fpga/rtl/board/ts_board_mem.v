// Ours (F5 part 2), MIT.
// The board's outside memory for ts_machine (F5_BRIEF.md part 2, F-45): F4's port (ext_addr[16:0], ext_rd, ext_wr, ext_wdata, ext_rdata; F4_BRIEF.md 4.3) to the ROM in block RAM (ext_addr[16] = 0) or the RAM
// $8000-$FFFF (ext_addr[16] = 1): in the SDRAM through ts_sdram_port (the default), or, with the define RAM_BRAM, in 16 block RAMs (the bring-up fallback: --ram bram, one load splits an SDRAM
// fault from a machine fault; the port, the SDRAM pins and the second user then do nothing).
// RS: ROM_BRAM 1 keeps the stock ROM in block RAM (ts_rom24k; the build's --rom bram, and the benches by default). ROM_BRAM 0 (the card build, the default on the board) has no block ROM: in RUN every HOME and EXROM read
// is a read of bank 2, where the boot program (or the serial route) put it; in boot mode HOME is the boot ROM and the EXROM is read from bank 2 (the boot program's EXROM check).
// ext_rdata is the ROM byte or ram_q, chosen by the ext_addr[16] registered at the edge that ends the tick of ext_rd (phase 0): both the ROM byte and the SDRAM port's ram_q (loaded at the edge that starts
// phase 6) are held from phase 6 to phase 7, where the machine takes the byte (F4 4.3: valid from phase 6 to phase 7).
// Bench only (define BOARD_BENCH): plant_en/plant_addr flip bit 0 of the first ROM byte read from plant_addr (as ext_mem_model.v does), and the RAM backdoor of the BRAM variant is the bench's.
// FPGA: 12 block RAMs of ROM, a 2:1 multiplexer, the port. Guess 30 to 60 cells without the port.
module ts_board_mem #(parameter INIT_WAIT=22500, REFI=640, TOP=2, BOOT_F0="out/fpga/boot/boot0.hex", BOOT_F1="out/fpga/boot/boot1.hex", BOOT_F2="out/fpga/boot/boot2.hex", BOOT_F3="out/fpga/boot/boot3.hex", BOOT_F4="out/fpga/boot/boot4.hex", BOOT_F5="out/fpga/boot/boot5.hex", ROM_BRAM=1)(
  input clk_mach, input clk_sd, input rst_sd_n, input mrst,
  input [2:0] ph, input [1:0] eff, input rslot_ev, input hold_run, input sc_hold,                       // F-166: sc_hold: an SCLD 2 wait is running; F10 (F-97): the speed in effect, the refresh slot strobe at speed, a DMA hold runs
  input dma_go, input mv_busy,                                                                        // W2: the read buffer: emptied at a DMA's go, off while the movers are busy
  // connected stage C4: the SCLD 2 display's and engine's word jobs on the SDRAM port (ts_sdram_port). Tie the inputs 0 without the SCLD 2.
  input sc_d_req, input [16:0] sc_d_addr, output sc_d_ack, output sc_d_rvalid, output [31:0] sc_d_rdata,
  input ej_t, input ej_we, input ej_h, input [14:0] ej_line, output ej_tk, output er_t,
  output [2:0] sd_wa, input [31:0] sd_wq, input [3:0] sd_wm, output sd_rwe, output [2:0] sd_ra, output [31:0] sd_rd,
  // R2: the sprites' row job (ts_sdram_port; scld2_spr). Tie sp_t 0 without the SCLD 2.
  input sp_t, input sp_b, input [14:0] sp_line, output sp_rt, output sp_rwe, output [2:0] sp_wa,
  // SC3 (fpga/SC3_BRIEF.md, F-234): a CPU write to video memory waits while the SCLD 2 draws. vw_hold from scld2_conn (tie 0 without it); vw_wait holds the CPU (with sc_wait); vw_want: a write is kept back
  input vw_hold, output vw_wait, output vw_want,
  input [22:0] ext_addr, input ext_rd, input ext_wr, input [7:0] ext_wdata, output [7:0] ext_rdata, output [23:0] ext_fq, output ext_fsel,
  input boot_open, input home_sd, input ex_sd,                                                       // F7 (F-59, F-62): the boot ROM, and the ROM map (HOME and EXROM from bank 2)
  input ext_ov, input [20:0] ov_addr,                                                                // F8 (F-75, 4.3): this read is the command bank over slot 1: a bank-2 read at ov_addr = {page 8 + cmd, a[12:0]}
  input w2_wr, input [20:0] w2_addr, input [7:0] w2_data, input w2_tape,                               // a bank-2 write from the boot ports or the serial image; w2_tape (RS): it is the card's tape, bank 1
  input t_req, input t_we, input [20:0] t_addr, input [7:0] t_wdata, output t_done, output [7:0] t_q,
  output rd_wait, output wr_wait,                                                                     // W1: the CPU waits for the SDRAM (ts_contend)
  input d_rd, input d_wr, input [1:0] d_bank, input [20:0] d_addr, input [31:0] d_wword, input [3:0] d_wmask, output [31:0] d_q, output d_ok, output slot_want, input [1:0] d_mode, output d_busy,       // F9 part 3: the DMA's word jobs (ts_sdram_port)
  output ready_m, output [31:0] cnt_rd, output [31:0] cnt_wr, output [31:0] cnt_ref, output [15:0] gap_max, output [15:0] late_cnt, input gap_clr,
  output dbg_rd_load, output dbg_slot, output dbg_slot_lost,
  output cs_n, output ras_n, output cas_n, output we_n, output [10:0] a, output [1:0] ba, output [3:0] dqm, output [31:0] dq_o, output [31:0] dq_oen, input [31:0] dq_i
`ifdef BOARD_BENCH
  , input plant_en, input [22:0] plant_addr
`endif
);
  wire [7:0] rom_q, ram_q, boot_q; wire [23:0] fast_q; wire fast4; reg sel_ram = 1'b0, sel_boot = 1'b0;
  // where a read goes (F-62): the RAM $8000-$FFFF; in RUN a HOME read with home_sd or an EXROM read with ex_sd (a CPU read of bank 2 at {6'b0, ext_addr[14:0]}); in BOOT HOME is the boot ROM, EXROM and RAM as stock
  wire m3 = ext_addr[22:21] == 2'b11;                                                                 // F9 (F-82): added or system RAM, SDRAM bank 3, byte ext_addr[20:0]; the old codes below mean nothing then
  wire mv = ext_addr[22:21] == 2'b10;                                                                 // connected stage: video memory, SDRAM bank 1, byte {2'b10, ext_addr[18:0]}
  wire mr = ext_addr[22:21] == 2'b01;                                                                 // m: (the storage program's window): SDRAM bank 0, byte ext_addr[20:0]
  wire msd = m3 || mv || mr;                                                                          // a data access to the SDRAM by its own address: not a ROM, not RAM $8000
  // SC3: in front of the SDRAM port only. The address stands from T1 and the write is in T2, so vh may be a register; while the write is kept back the CPU stands in its T-state, so address and data stand
`ifdef RAM_BRAM
  wire ext_wr_p = ext_wr; assign vw_wait = 1'b0; assign vw_want = 1'b0;
`else
  reg vh = 1'b0, vdef = 1'b0;                  // vh: this address is video memory and the engine is drawing; vdef: a write is kept back
  wire vnew = ext_wr && vh;
  always @(posedge clk_mach) begin
`ifdef PLANT_VW_LOST
    vh <= 1'b0;                                // planted fault (bench only): no write is held, the engine draws over it
`else
    vh <= mv && vw_hold;
`endif
    vdef <= !mrst && (vnew || (vdef && vh));
  end
  wire ext_wr_p = (ext_wr || vdef) && !vh;     // to the port, in place of ext_wr
  assign vw_wait = vdef || (vnew && eff == 2'd3);      // 8x: the write's tick is also the T-state's last (as sc_wait in ts_gw)
  assign vw_want = vdef;
`endif
  wire is_exrom = ext_addr[14], is_home = !ext_addr[16] && !ext_addr[14] && !msd;
`ifdef RAM_BRAM
  wire rd_b2 = 1'b0;                                                            // the --ram bram build has no bank 2 (F7 mid review: no loader, Classic only)
`else
  // the EXROM from bank 2 in boot mode too once ex_sd is set (the boot program pages it in to check it)
  wire rom_b2 = ROM_BRAM != 0 ? (is_exrom ? ex_sd : home_sd && !boot_open) : (is_exrom || !boot_open);
  wire rd_b2 = (!ext_addr[16] && !msd && rom_b2) || ext_ov;
`endif
  wire rd_sd = ext_addr[16] || msd || rd_b2;
`ifdef PLANT_ROMWR
  // planted fault (bench only): a write to a HOME address goes to bank 2 when home_sd is 1 (lock 3 of 2.4 off; ts_mem emits ext_wr for HOME under the same define)
  wire pw = ext_wr && !ext_addr[16] && !ext_addr[14] && !msd && home_sd;
  wire w2_wr_i = w2_wr || pw; wire [20:0] w2_addr_i = pw ? {6'd0, ext_addr[14:0]} : w2_addr; wire [7:0] w2_data_i = pw ? ext_wdata : w2_data;
`elsif PLANT_GW_GUARD
  // planted fault (bench only): a slot-1 write (ts_mem emits ext_wr for it, ext_addr bit 15 set) goes to the command bank's page in bank 2
  wire pw = ext_wr && !ext_addr[16] && !msd && ext_addr[15];
  wire w2_wr_i = w2_wr || pw; wire [20:0] w2_addr_i = pw ? ov_addr : w2_addr; wire [7:0] w2_data_i = pw ? ext_wdata : w2_data;
`elsif PLANT_ST_WRLOW
  // planted fault (bench only): the storage map's lower half takes writes (ts_mem emits ext_wr for them under the same define): they reach the program's own pages in bank 2
  wire pw = ext_wr && !ext_addr[16] && !msd;
  wire w2_wr_i = w2_wr || pw; wire [20:0] w2_addr_i = pw ? ov_addr : w2_addr; wire [7:0] w2_data_i = pw ? ext_wdata : w2_data;
`else
  wire w2_wr_i = w2_wr; wire [20:0] w2_addr_i = w2_addr; wire [7:0] w2_data_i = w2_data;
`endif
  generate if (ROM_BRAM != 0) begin : g_rom
    ts_rom24k rom(.clk(clk_mach), .en(ext_rd && !ext_addr[16] && !msd), .addr(ext_addr[14:0]), .q(rom_q));
  end else begin : g_norom
    assign rom_q = 8'hFF;
  end endgenerate
  ts_bootrom #(.F0(BOOT_F0), .F1(BOOT_F1), .F2(BOOT_F2), .F3(BOOT_F3), .F4(BOOT_F4), .F5(BOOT_F5)) bootrom(.clk(clk_mach), .en(ext_rd && is_home), .addr(ext_addr[13:0]), .q(boot_q));
  always @(posedge clk_mach) if (ext_rd) begin sel_ram <= rd_sd; sel_boot <= boot_open && is_home; end
`ifdef BOARD_BENCH
  reg planted = 1'b0, pflip = 1'b0;
  always @(posedge clk_mach) if (ext_rd) begin pflip <= plant_en && !planted && ext_addr == plant_addr && (!ext_addr[16] || msd); if (plant_en && ext_addr == plant_addr) planted <= 1'b1; end
  wire [7:0] flip = {7'd0, pflip};      // F7: the flip is applied to whatever the read took (block RAM ROM, boot ROM, or a ROM region from bank 2)
`else
  wire [7:0] flip = 8'd0;
`endif
  assign ext_rdata = (sel_ram ? ram_q : sel_boot ? boot_q : rom_q) ^ flip;
  assign ext_fq = fast_q ^ {3{flip}}; assign ext_fsel = fast4 && sel_ram;      // F-119: the 4x byte for the last multiplexer of the CPU's data bus (ts_machine fq_on); both 0 with the block RAM RAM. 4X-2: three copies of the byte, [7:0] T80's, [15:8] the snoop's, [23:16] the doors'
`ifdef RAM_BRAM
  // 32K bytes in block RAM (16 of the GW2A-18's 2K x 9): written at the tick of ext_wr, read at the edge that ends the tick of ext_rd
  reg [7:0] bram [0:32767]; reg [7:0] bq;
  always @(posedge clk_mach) begin
    if (ext_wr && ext_addr[16] && !m3 && !mr) bram[ext_addr[14:0]] <= ext_wdata;
    if (ext_rd && ext_addr[16] && !m3) bq <= bram[ext_addr[14:0]];
  end
  assign ram_q = bq; assign fast_q = 24'd0; assign fast4 = 1'b0;
  assign rd_wait = 1'b0; assign wr_wait = 1'b0;
  assign d_q = 32'd0; assign d_ok = 1'b0; assign slot_want = 1'b0; assign d_busy = 1'b0;
  assign sc_d_ack = 1'b0; assign sc_d_rvalid = 1'b0; assign sc_d_rdata = 32'd0; assign ej_tk = ej_t; assign er_t = 1'b0; assign sd_wa = 3'd0; assign sd_rwe = 1'b0; assign sd_ra = 3'd0; assign sd_rd = 32'd0; assign sp_rt = sp_t; assign sp_rwe = 1'b0; assign sp_wa = 3'd0;
  assign t_done = 1'b0; assign t_q = 8'd0; assign ready_m = 1'b1; assign cnt_rd = 32'd0; assign cnt_wr = 32'd0; assign cnt_ref = 32'd0; assign gap_max = 16'd0; assign late_cnt = 16'd0;
  assign dbg_rd_load = 1'b0; assign dbg_slot = 1'b0; assign dbg_slot_lost = 1'b0;
  assign cs_n = 1'b1; assign ras_n = 1'b1; assign cas_n = 1'b1; assign we_n = 1'b1; assign a = 11'd0; assign ba = 2'd0; assign dqm = 4'd0; assign dq_o = 32'd0; assign dq_oen = {32{1'b1}};
`else
  ts_sdram_port #(.INIT_WAIT(INIT_WAIT), .REFI(REFI), .TOP(TOP)) port(.clk_mach(clk_mach), .clk_sd(clk_sd), .rst_sd_n(rst_sd_n), .mrst(mrst), .ph(ph), .eff(eff), .rslot_ev(rslot_ev), .hold_run(hold_run), .sc_hold(sc_hold), .go_dma(dma_go), .mv_busy(mv_busy), .ext_addr(ext_addr), .ext_m3(m3), .ext_vid(mv), .rd_wait(rd_wait), .wr_wait(wr_wait), .sc_d_req(sc_d_req), .sc_d_addr(sc_d_addr), .sc_d_ack(sc_d_ack), .sc_d_rvalid(sc_d_rvalid), .sc_d_rdata(sc_d_rdata),
    .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_tk), .er_t(er_t), .sd_wa(sd_wa), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(sd_rwe), .sd_ra(sd_ra), .sd_rd(sd_rd), .sp_t(sp_t), .sp_b(sp_b), .sp_line(sp_line), .sp_rt(sp_rt), .sp_rwe(sp_rwe), .sp_wa(sp_wa), .ext_rd(ext_rd), .ext_wr(ext_wr_p), .ext_wdata(ext_wdata), .ram_q(ram_q), .fast_q(fast_q), .fast4(fast4), .rd_sd(rd_sd), .rd_b2(rd_b2), .ext_ov(ext_ov), .ov_addr(ov_addr), .w2_wr(w2_wr_i), .w2_addr(w2_addr_i), .w2_data(w2_data_i), .w2_tape(w2_tape && w2_wr),
    .d_rd(d_rd), .d_wr(d_wr), .d_bank(d_bank), .d_addr(d_addr), .d_wword(d_wword), .d_wmask(d_wmask), .d_q(d_q), .d_ok(d_ok), .slot_want(slot_want), .d_mode(d_mode), .d_busy(d_busy),
    .t_req(t_req), .t_we(t_we), .t_addr(t_addr), .t_wdata(t_wdata), .t_done(t_done), .t_q(t_q), .ready_m(ready_m), .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .gap_max(gap_max), .late_cnt(late_cnt), .gap_clr(gap_clr),
    .dbg_rd_load(dbg_rd_load), .dbg_slot(dbg_slot), .dbg_slot_lost(dbg_slot_lost),
    .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(dq_i));
`endif
endmodule
