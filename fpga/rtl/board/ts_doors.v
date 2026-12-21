// Ours (F8 part 1; complete here because a stubbed table would be pruned by synthesis and the skeleton measure would mean nothing), MIT. The door part (F8_BRIEF.md 2.4, F-76): address comparators on instruction
// fetches, no tags; the notes, the patch registers, the data watches, the name-copy arming, the IM 2 vector rule and the start-up door, from core/command-hw.js and core/doors.js line by line. clk_mach only, all gated by gw_on.
// Events from ts_machine (one tick each): fetch_go and read_go (phase 0 of the RD row, M1 and not), read_take (phase 6 of a data read), intack (the first acknowledge row).
// The byte the CPU takes comes in three parts (4X-1): di_take the machine-domain byte, dt_fq the SDRAM port's late 4x byte (rd_q, SDRAM domain) and dt_late (machine domain): the late one is the byte taken.
// Same-fetch rule: enter_ev is combinational from the address in the row of the fetch (it is what shows bank 0 for the fetch at $3D00, $3D03, $3D06 itself, 2.4); the registers take the door at the same tick.
// Patch: the place and the target are one 4-bit code (11 pairs, in the table below); the machine puts $C3 and the target over pat_at .. pat_at + 2 while patch_on.
// Letters of a name: c t m w n in either case -> 1 2 3 4 5, else 0.
module ts_doors (
  input  clk, input rst, input gw_on, input [7:0] banks, input ex_sd,
  input  [15:0] a, input [7:0] f4, input exrom,
  input  fetch_go, input read_go, input read_take, input intack, input [7:0] di_take, input dt_late, input [7:0] dt_fq,
  input  cmd_on, input in_door, input s0_nz, input s0_is1, input st0, input st1,
  output enter_ev, output [3:0] enter_which, output enter_b3, output leave_err, output forget, output stale_ev, output hide_eff,
  output pat_on, output [15:0] pat_at, output [15:0] pat_tgt,
  output reg [15:0] ent
);
  wire go = gw_on && fetch_go;
`ifdef PLANT_F9_H16ST0
  wire H0 = !f4[0] && st0, H16 = !f4[0] && !f4[1] && !cmd_on && st1;             // planted fault (bench only, F9 I3): H16 ignores that slot 0 is mapped
`elsif PLANT_GW_HOMEIN
  wire H0 = !f4[0] && st0, H16 = !f4[0] && !f4[1] && st0 && st1;             // planted fault (bench only): homeIn ignores a command bank shown in chunk 1
`else
  wire H0 = !f4[0] && st0, H16 = !f4[0] && !f4[1] && !cmd_on && st0 && st1;  // homeIn(0b01), homeIn(0b11): no $F4 paging in the chunks, no memory slot there (F9: st0/st1, the slot is stock), and in chunk 1 no command bank (no cartridge)
`endif
  // 35 address comparators: the table's addresses and the patch targets (a shared high-byte predecode is Gowin's business)
  wire h_0d31 = a == 16'h0D31, h_1a73 = a == 16'h1A73, h_1a76 = a == 16'h1A76, h_0008 = a == 16'h0008, h_2aad = a == 16'h2AAD, h_2ab0 = a == 16'h2AB0, h_146c = a == 16'h146C, h_1472 = a == 16'h1472;
  wire h_146e = a == 16'h146E, h_1a45 = a == 16'h1A45, h_25c8 = a == 16'h25C8, h_25d4 = a == 16'h25D4, h_3d00 = a == 16'h3D00, h_3d03 = a == 16'h3D03, h_3d06 = a == 16'h3D06, h_13cd = a == 16'h13CD;
  wire h_0068 = a == 16'h0068, h_00fc = a == 16'h00FC, h_01ab = a == 16'h01AB, h_0236 = a == 16'h0236, h_0238 = a == 16'h0238, h_086b = a == 16'h086B, h_0898 = a == 16'h0898, h_0055 = a == 16'h0055;
  wire h_001b = a == 16'h001B, h_007b = a == 16'h007B;
  wire t_2000 = a == 16'h2000, t_2009 = a == 16'h2009, t_200c = a == 16'h200C, t_200f = a == 16'h200F, t_2012 = a == 16'h2012, t_2015 = a == 16'h2015, t_2018 = a == 16'h2018, t_201b = a == 16'h201B, t_202d = a == 16'h202D;
  wire R3 = |banks[7:2];                                                    // banks > 3 (romBanks > TAPE_BANK)
`ifdef PLANT_F9_EXROMST0
  wire exrom_ok = f4 == 8'h01 && exrom && !cmd_on && !ex_sd;                     // planted fault (bench only, F9 I3): exromHas ignores that slot 0 is mapped
`else
  wire exrom_ok = f4 == 8'h01 && exrom && !cmd_on && !ex_sd && st0;                // exromHas: $F4 exactly 1, the EXROM signal, no command bank, and the stock EXROM (block RAM; ex_sd is D-F8-2)
`endif

  reg noted = 1'b0, fnNote = 1'b0, openNote = 1'b0, word = 1'b0, char_next = 1'b0, taking = 1'b0, patch_on = 1'b0, hide = 1'b0;
  reg [2:0] armed_v = 3'd0; reg [1:0] count = 2'd0; reg [3:0] pc = 4'd0;
  // F-162 (Fable 1.3): the doors keep the raw byte the CPU took and decode it here, behind the register.
  // 4X-1 (the crossing NextNano uses, resp_pub_data into RAM_A_DO): the late 4x byte goes from rd_q straight into registers of the doors' own (at_q, fl_q, ar_q: no logic and no shared multiplexer in the
  // one-SDRAM-clock path, no reset on them); the machine-domain byte (at_s ...) and which of the two was taken (at_l ...) are registered at the same tick, and the choice is made behind the registers.
  // at_b, fl_b, ar_b are then, on every tick, what F-162's registers held: (dt_late ? dt_fq : di_take) at the capture tick.
  reg [7:0] at_s = 8'd0, fl_s = 8'd0, ar_s = 8'd0, at_q = 8'd0, fl_q = 8'd0, ar_q = 8'd0; reg at_l = 1'b0, fl_l = 1'b0, ar_l = 1'b0;
  wire [7:0] at_b = at_l ? at_q : at_s, fl_b = fl_l ? fl_q : fl_s, ar_b = ar_l ? ar_q : ar_s;
  wire atSign = at_b == 8'h40;
  // the letter of a name's first byte
`ifdef PLANT_GW_ARM
  wire [7:0] lc = fl_b;                                                     // planted fault (bench only): only a lower-case letter arms
`else
  wire [7:0] lc = fl_b | 8'h20;                                             // upper case to lower
`endif
  wire [2:0] flet = lc == 8'h63 ? 3'd1 : lc == 8'h74 ? 3'd2 : lc == 8'h6D ? 3'd3 : lc == 8'h77 ? 3'd4 : lc == 8'h6E ? 3'd5 : 3'd0;
  wire [2:0] armed = (ar_b == 8'h3A) ? armed_v : 3'd0;
  initial ent = 16'd0;

  // ---- the doors (core/command-hw.js fetched(), in its order)
  wire trap = go && h_0008;
  wire e_stmt = trap && noted && H16;
  wire e_fn   = trap && !(noted && H16) && fnNote && H16;
  wire e_wtr  = trap && !(noted && H16) && !(fnNote && H16) && word && H16 && R3;
  wire e_open = go && h_146e && openNote && H16 && R3;
  wire e_cat  = go && h_25c8 && word && H16 && R3, e_era = go && h_25d4 && word && H16 && R3;
`ifdef PLANT_GW_RET_LATE
  reg [11:0] ret_q = 12'd0; always @(posedge clk) ret_q <= {ret_q[10:0], go && h_3d00 && H16};   // planted fault (bench only): the $3D00 door is decided a row late (12 clocks: after the byte of the fetch is taken)
  wire e_ret  = ret_q[11];
`else
  wire e_ret  = go && h_3d00 && H16;
`endif
  wire e_chan = go && (h_3d03 || h_3d06) && H16, e_close = go && h_13cd && H16;
  wire tape_ok = R3 && (armed != 3'd0 || s0_nz) && exrom_ok;
  wire e_tw = go && h_0068 && tape_ok, e_tr = go && h_00fc && tape_ok;
  wire e_sm = go && h_086b && armed != 3'd0 && armed != 3'd2 && R3 && exrom_ok;      // armed c, m, w or n
  wire e_sp = go && h_0898 && s0_is1 && R3 && exrom_ok;
  wire e_tape = e_tw || e_tr || e_sm || e_sp, e_words = e_wtr || e_cat || e_era;
  assign enter_ev = e_stmt || e_fn || e_words || e_open || e_ret || e_chan || e_close || e_tape;
  assign enter_which = e_stmt ? 4'd1 : e_ret ? 4'd2 : e_chan ? 4'd3 : e_close ? 4'd4 : e_tape ? 4'd5 : e_words ? 4'd6 : e_open ? 4'd7 : 4'd8;
  assign enter_b3 = e_tape || e_words || e_open;
  wire [3:0] enter_pc = e_stmt ? 4'd0 : e_fn ? 4'd1 : e_wtr ? 4'd2 : e_cat ? 4'd3 : e_era ? 4'd4 : e_open ? 4'd5 : e_close ? 4'd6 : e_tw ? 4'd7 : e_tr ? 4'd8 : e_sm ? 4'd9 : 4'd10;
  assign leave_err = go && h_0055 && in_door;
  assign forget = go && h_0d31 && H0;
  assign stale_ev = go && (h_1a45 || h_0055);
  assign hide_eff = hide && !fetch_go;

  // ---- the patch: pairs 0 $0008->$2000 statement, 1 $0008->$2018 function, 2 $0008->$2015 words, 3 $25C8->$2018 CAT, 4 $25D4->$201B ERASE, 5 $146E->$202D OPEN, 6 $13CD->$2009 close,
  // 7 $0068->$2009 W_TAPE, 8 $00FC->$200C R_TAPE, 9 $086B->$200F save message, 10 $0898->$2012 save pause
  reg [15:0] p_at, p_tgt; reg p_hit;
  always @* begin
    case (pc)
      4'd0: begin p_at = 16'h0008; p_tgt = 16'h2000; p_hit = t_2000; end
      4'd1: begin p_at = 16'h0008; p_tgt = 16'h2018; p_hit = t_2018; end
      4'd2: begin p_at = 16'h0008; p_tgt = 16'h2015; p_hit = t_2015; end
      4'd3: begin p_at = 16'h25C8; p_tgt = 16'h2018; p_hit = t_2018; end
      4'd4: begin p_at = 16'h25D4; p_tgt = 16'h201B; p_hit = t_201b; end
      4'd5: begin p_at = 16'h146E; p_tgt = 16'h202D; p_hit = t_202d; end
      4'd6: begin p_at = 16'h13CD; p_tgt = 16'h2009; p_hit = t_2009; end
      4'd7: begin p_at = 16'h0068; p_tgt = 16'h2009; p_hit = t_2009; end
      4'd8: begin p_at = 16'h00FC; p_tgt = 16'h200C; p_hit = t_200c; end
      4'd9: begin p_at = 16'h086B; p_tgt = 16'h200F; p_hit = t_200f; end
      default: begin p_at = 16'h0898; p_tgt = 16'h2012; p_hit = t_2012; end
    endcase
  end
  assign pat_on = patch_on && gw_on; assign pat_at = p_at; assign pat_tgt = p_tgt;

  wire word_rd = (a[15:1] == 15'h0CA3) || (a[15:1] == 15'h0CA4);            // $1946-$1949, the keyword-table offsets of CAT, FORMAT, MOVE, ERASE

  always @(posedge clk) begin
    if (rst) begin
      noted <= 1'b0; fnNote <= 1'b0; openNote <= 1'b0; word <= 1'b0; at_s <= 8'd0; at_l <= 1'b0; char_next <= 1'b0; taking <= 1'b0; patch_on <= 1'b0; hide <= 1'b0; armed_v <= 3'd0; count <= 2'd0; fl_s <= 8'd0; fl_l <= 1'b0; pc <= 4'd0; ent <= 16'd0;
    end else if (forget) begin                                              // start-up: forget() of the command hardware (ENT is a report counter, not a register)
      noted <= 1'b0; fnNote <= 1'b0; openNote <= 1'b0; word <= 1'b0; at_s <= 8'd0; at_l <= 1'b0; char_next <= 1'b0; taking <= 1'b0; patch_on <= 1'b0; armed_v <= 3'd0; count <= 2'd0;
    end else begin
      if (go) begin
        // notes
        if (h_1a73 && H16) noted <= 1'b1; else if (h_1a76) noted <= 1'b0;
        if (h_2aad) fnNote <= H16 && atSign; else if (h_2ab0) fnNote <= 1'b0;
        if (h_146c) openNote <= H16; else if (h_1472 || h_146e) openNote <= 1'b0;
        if (h_1a45) word <= 1'b0;
`ifdef PLANT_GW_ATSIGN
        char_next <= 1'b0; if ((h_001b || h_007b) && H0) begin at_s <= di_take; at_q <= dt_fq; at_l <= dt_late; end    // planted fault (bench only): atSign taken from the fetch's own byte (LD A,(HL) is $7E)
`else
        char_next <= (h_001b || h_007b) && H0;
`endif
        // the tape door's arming
        if (h_01ab && exrom_ok) begin armed_v <= 3'd0; count <= 2'd0; taking <= 1'b0; end
        if (h_0236 && count[1] == 1'b0 && exrom_ok) taking <= 1'b1;
        if (h_0238) taking <= 1'b0;
        // the patch ends at the fetch from its target
        if (patch_on && p_hit) patch_on <= 1'b0;
        if (leave_err) patch_on <= 1'b0;
        if (e_tw || e_tr) armed_v <= 3'd0;
      end
      if (gw_on && read_go && H0 && word_rd) word <= 1'b1;
      if (gw_on && read_take) begin
        if (char_next) begin at_s <= di_take; at_q <= dt_fq; at_l <= dt_late; char_next <= 1'b0; end
        if (taking) begin
          taking <= 1'b0;
          if (count == 2'd0) begin fl_s <= di_take; fl_q <= dt_fq; fl_l <= dt_late; count <= 2'd1; end
          else begin count <= 2'd2; ar_s <= di_take; ar_q <= dt_fq; ar_l <= dt_late; armed_v <= flet; end
        end
      end
      if (enter_ev) begin                                                   // enter(which, at, target, bank)
        noted <= 1'b0; fnNote <= 1'b0; if (!e_fn && !e_ret) word <= 1'b0;
        patch_on <= !(e_ret || e_chan); pc <= enter_pc; ent <= ent + 16'd1;
      end
`ifdef PLANT_GW_IM2
      if (1'b0) hide <= 1'b1;                                               // planted fault (bench only): the IM 2 hide is never set
      else if (gw_on && fetch_go) hide <= 1'b0;
`else
      if (gw_on && intack && cmd_on) hide <= 1'b1;
      else if (gw_on && fetch_go) hide <= 1'b0;                             // (no code after a directive on its line: Gowin's preprocessor is not proven to keep it)
`endif
    end
  end
endmodule
