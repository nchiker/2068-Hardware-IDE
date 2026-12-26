// Ours (SCLD 2 rest plan R2, fpga/SCLD2_REST_PLAN.md section 10 and fpga/DESIGN_REVIEW_BEFORE_R2.md 2.2, decision F-175), MIT. Sprites: registers $60-$63 ($64 is scld2_motion's), the shadow
// and live records, one line's scan, fetch and composer, the line buffer the display reads, and the touches of $83. The lab's rules: core/scld2.js (listLive, overlay, touchPass, clearSprites).
// Records: 64 x 8 bytes, held as 256 words of 16: word 0 x, word 1 y (signed), word 2 {flags (1 visible, 2 mirrored, 4 upside down), shape}, word 3 spare. Shapes: 16 x 16 bytes at video byte
// $60000 + shape * 256, so one sprite row is 4 words of the SDRAM (one burst), word address $18000 + shape * 64 + row * 4.
// A line: in machine line 39 + y (y 0-175, modes 1-4, sprites on) the scanner takes the records in turn and lists the first 16 visible sprites on picture line y; the fetcher asks the SDRAM port for each row
// (two buffers, one job at a time); the composer writes a pixel every 2 clocks into half y[0] of the line buffer, lowest number first: a place already drawn is not written and flags both sprites. A line not
// finished when the next one is triggered is dropped and counted (unfin). The display (scld2_disp) reads its half one line later and clears every entry it has read, sprites on or not.
// R3b, modes 5 and 6 (y 0-183): machine line 39 + y does picture line 2y into the first line buffer, then picture line 2y + 1 (its own list of 16) into the second.
// Clearing: a reset and a mode write start a 1,024-clock sweep of both record copies, the line buffer and the touches; $61, the latch's copy and $83 wait for it (difference SC12).
// The latch (sp_latch from scld2_motion, line 39, not held by "with flip"): $62, $63 and $64 bit 0 go live; with $64 bit 1 the shadow records are copied to the live ones, 257 clocks, $61 held.
// Touches: the composer flags both sprites of a shared place (other in one RAM, itself in another), the display flags the background touch; at each frame tick a walker ORs them into the public copy and clears
// them. $83 (q_req from the front, its $52 write held until q_done) copies the public copy into the front's answer bytes, 8 + 8, and clears it, one bit a clock.
// FPGA: 4 block RAM (shadow 256 x 16, live 256 x 16, two line buffers 1,024 x 15 true dual port); 16 x 30 list, 8 x 32 row buffers and 5 x 64 x 1 touch bits in LUT RAM; no multiplier. The row buffers are
// written on clk_sd by the SDRAM port.
module scld2_spr (
  input clk, input rst, input [2:0] mode, input mode_wr,
  // the CPU's registers ($60-$63: cpu_reg $20-$23)
  input cpu_req, input cpu_we, input [5:0] cpu_reg, input [7:0] cpu_wdata,
  output cpu_hit, output cpu_ack, output cpu_wait, output reg [7:0] cpu_rdata,
  // the latch (scld2_motion): one clock; sp_on = $64 bit 0, sp_go = bit 1
  input sp_latch, input sp_on, input sp_go,
  input frame_tick, input s_valid, input [8:0] s_line, input [9:0] s_col,
  // the display's side of the line buffer: a read at {half, x}; lb_clr: clear that entry in the next clock; lb_q is valid in the next clock. lb_hide: the sweep runs, show nothing
  input lb_rd, input [9:0] lb_ra, input lb_clr, output reg [14:0] lb_q, output reg [14:0] lb_q2, output lb_hide, output reg [7:0] bg_live,
  input bg_set, input [5:0] bg_num,
  // $83
  input q_req, output q_done, output q_we, output [3:0] q_idx, output [7:0] q_d,
  // the SDRAM port: a job is there while sp_t differs from the port's answer; sp_rt toggles when the fourth word is in
  output reg sp_t, output reg sp_b, output reg [14:0] sp_line, input sp_rt,
  input clk_sd, input sp_rwe, input [2:0] sp_wa, input [31:0] sp_rd,
  output act, output reg [7:0] unfin
);
  wire is60 = cpu_reg == 6'h20, is61 = cpu_reg == 6'h21, is62 = cpu_reg == 6'h22, is63 = cpu_reg == 6'h23;
  assign cpu_hit = is60 | is61 | is62 | is63;

  // ---- the sweep (reset, mode write)
  reg sweeping = 1'b0; reg [9:0] sw = 10'd0;
  assign lb_hide = sweeping;
  always @(posedge clk) begin
`ifdef PLANT_NOSWEEP
    if (rst) begin sweeping <= 1'b1; sw <= 10'd0; end           // planted fault (bench only): a mode write leaves records, line buffer and touches
`else
    if (rst || mode_wr) begin sweeping <= 1'b1; sw <= 10'd0; end
`endif
    else if (sweeping) begin sw <= sw + 10'd1; if (sw == 10'd1023) sweeping <= 1'b0; end
  end

  // ---- the registers, the latch, the copy
  reg [8:0] idx = 9'd0; reg [7:0] see_a = 8'd0, bg_a = 8'd0, see_l = 8'd0; reg on_l = 1'b0;
  reg cp_pend = 1'b0; reg cp_run = 1'b0; reg [8:0] cp = 9'd0;
  wire copying = cp_pend | cp_run;
  wire ready = ~sweeping & ~copying & ~sp_latch;
  reg got = 1'b0;
  wire hold = cpu_req & is61 & ~(ready & got);
  assign cpu_wait = hold;
  assign cpu_ack = cpu_req & cpu_hit & ~hold;
  wire wr = cpu_ack & cpu_we;
  // shadow: one write port (the CPU's merged word, the sweep), one read port (the CPU, the copy)
  reg [15:0] shm [0:255]; reg [15:0] shq;
  wire [15:0] merged = idx[0] ? {cpu_wdata, shq[7:0]} : {shq[15:8], cpu_wdata};
  wire sh_we = sweeping ? (sw[9:8] == 2'd0) : (wr & is61);
  wire [7:0] sh_wa = sweeping ? sw[7:0] : idx[8:1];
  wire [7:0] sh_ra = cp_run ? cp[7:0] : idx[8:1];
  always @(posedge clk) if (sh_we) shm[sh_wa] <= sweeping ? 16'd0 : merged;
  always @(posedge clk) shq <= shm[sh_ra];
  always @(posedge clk) got <= cpu_req & is61 & ready & ~got;
  always @(posedge clk) begin
    if (wr && is60) idx <= {cpu_wdata[5:0], 3'd0};
    if (cpu_ack && is61) idx <= idx + 9'd1;
    if (wr && is62) see_a <= cpu_wdata;
    if (wr && is63) bg_a <= cpu_wdata;
    if (sp_latch) begin see_l <= see_a; bg_live <= bg_a; on_l <= sp_on; if (sp_go) cp_pend <= 1'b1; end
    if (cp_pend && !sweeping && !cp_run) begin cp_pend <= 1'b0; cp_run <= 1'b1; cp <= 9'd0; end
    if (cp_run) begin cp <= cp + 9'd1; if (cp == 9'd256) cp_run <= 1'b0; end
    if (mode_wr || rst) begin idx <= 9'd0; on_l <= 1'b0; cp_pend <= 1'b0; cp_run <= 1'b0; end
    if (rst) begin see_a <= 8'd0; bg_a <= 8'd0; see_l <= 8'd0; bg_live <= 8'd0; end
  end
  always @* case (cpu_reg)
    6'h20: cpu_rdata = {2'd0, idx[8:3]};
    6'h21: cpu_rdata = idx[0] ? shq[15:8] : shq[7:0];
    6'h22: cpu_rdata = see_a;
    6'h23: cpu_rdata = bg_a;
    default: cpu_rdata = 8'd0;
  endcase

  // ---- the live records: written by the copy and the sweep, read by the scanner
  reg [15:0] lvm [0:255]; reg [15:0] lvq; reg [7:0] la;
  wire lv_we = sweeping ? (sw[9:8] == 2'd0) : (cp_run & (cp != 9'd0));
  wire [7:0] lv_wa = sweeping ? sw[7:0] : cp[7:0] - 8'd1;
  always @(posedge clk) if (lv_we) lvm[lv_wa] <= sweeping ? 16'd0 : shq;
  always @(posedge clk) lvq <= lvm[la];

  // ---- the line
  wire trig = s_valid && s_col == 10'd0 && s_line >= 9'd39 && s_line <= 9'd222;
  wire [8:0] ty = s_line - 9'd39;
  wire two_mode = mode == 3'd5 || mode == 3'd6;
  wire pic_mode = mode >= 3'd1 && mode <= 3'd6;
  reg run = 1'b0; reg [8:0] ly; reg wide;              // run: this line's work is under way; ly: the picture line
  reg two = 1'b0, sub = 1'b0, half = 1'b0;             // R3b: two picture lines this machine line; the one being made (also the buffer); the buffers' half
  reg [4:0] cnt = 5'd0;                                // sprites listed (0-16)
  // the scanner: an address, a clock for the RAM, then the word
  reg scan = 1'b0, sv; reg [1:0] sw_k; reg [5:0] sn; reg [7:0] s_shape; reg s_mir, s_up; reg [3:0] s_row; reg start_scan;
  wire [16:0] dy = {8'd0, ly} - {lvq[15], lvq};
  wire on_line = dy[16:4] == 13'd0;
  // the list
  reg [29:0] lst [0:15] /* synthesis syn_ramstyle="distributed_ram" */;
  // x of an entry: off the picture (x <= -16 or x >= width), sign, low 9 bits
  wire x_neg = lvq[15];
  wire x_low = x_neg && ($signed(lvq) <= -16'sd16);
  wire x_high = !x_neg && (wide ? (lvq[15:9] != 7'd0) : (lvq[15:8] != 8'd0));
  wire push = scan && sv && sw_k == 2'd0;
  wire [29:0] entry = {x_low | x_high, x_neg, lvq[8:0], sn, s_shape, s_row, s_mir};
  always @(posedge clk) if (push) lst[cnt[3:0]] <= entry;
`ifdef PLANT_17
  wire last_one = sn == 6'd63 || (push && cnt == 5'd16);     // planted fault (bench only): a 17th sprite on a line
`else
  wire last_one = sn == 6'd63 || (push && cnt == 5'd15);
`endif
  reg next_s;                                           // this sprite is done with
  always @* begin
    next_s = 1'b0;
    if (scan && sv) next_s = (sw_k == 2'd2) ? !lvq[8] : (sw_k == 2'd1) ? !on_line : 1'b1;
  end

  // ---- the fetch: 4 words a sprite, two buffers, one job at a time
  reg [31:0] spbuf [0:7] /* synthesis syn_ramstyle="distributed_ram" */;
  always @(posedge clk_sd) if (sp_rwe) spbuf[sp_wa] <= sp_rd;
  reg rt_m = 1'b0, pend = 1'b0, stale = 1'b0;
  wire out_job = sp_t != rt_m;
  reg [4:0] fi = 5'd0, ci = 5'd0; reg [1:0] full = 2'd0;
  reg b_off [0:1], b_neg [0:1], b_mir [0:1]; reg [8:0] b_x [0:1]; reg [5:0] b_n [0:1];
  wire [29:0] fe = lst[fi[3:0]];
`ifdef PLANT_SLOWJOB
  reg [9:0] slw = 10'd0; wire held_job = slw != 10'd0;  // planted fault (bench only): a row job reaches the port 1,023 clocks late
`else
  wire held_job = 1'b0;
`endif
  wire issue = run && !pend && !out_job && !held_job && fi < cnt && !full[fi[0]] && !trig && !mode_wr;

  // ---- the composer: a pixel in 2 clocks (A: the address, B: decide and write)
  reg cbusy = 1'b0, phb = 1'b0; reg [3:0] c = 4'd0; reg [7:0] pix;
  reg c_off, c_mir; reg [10:0] c_x; reg [5:0] c_n;
  wire [3:0] cc = c_mir ? 4'd15 - c : c;
  wire [31:0] bw = spbuf[{ci[0], cc[3:2]}];
  wire [7:0] bbyte = bw[8*cc[1:0] +: 8];
  wire [10:0] lx = c_x + {7'd0, c};
  wire in_pic = !lx[10] && !lx[9] && (wide || !lx[8]);
  reg [14:0] lb_qa0, lb_qa1;
  wire [14:0] lb_qa = sub ? lb_qa1 : lb_qa0;
  wire drawn = lb_qa[14];
  wire [5:0] other = lb_qa[13:8];
  wire solid = phb && in_pic && pix != see_l;
`ifdef PLANT_ORDER
  wire cw = solid;                                      // planted fault (bench only): the highest number ends on top
`else
  wire cw = solid && !drawn;
`endif
  wire hit = solid && drawn;

  reg wait_copy = 1'b0;
  always @(posedge clk) rt_m <= sp_rt;
  always @(posedge clk) begin
    start_scan <= 1'b0;
    // the scanner
    if (start_scan) begin scan <= 1'b1; sv <= 1'b0; sw_k <= 2'd2; sn <= 6'd0; la <= 8'd2; end
    if (scan) begin
      sv <= !sv;
      if (sv) begin
        if (sw_k == 2'd2 && lvq[8]) begin s_shape <= lvq[7:0]; s_mir <= lvq[9]; s_up <= lvq[10]; sw_k <= 2'd1; la <= {sn, 2'd1}; end
        if (sw_k == 2'd1 && on_line) begin s_row <= s_up ? 4'd15 - dy[3:0] : dy[3:0]; sw_k <= 2'd0; la <= {sn, 2'd0}; end
        if (push) cnt <= cnt + 5'd1;
        if (next_s) begin
          if (last_one) scan <= 1'b0; else begin sn <= sn + 6'd1; sw_k <= 2'd2; la <= {sn + 6'd1, 2'd2}; end
        end
      end
    end
    // the fetch
    if (issue) begin
      if (fe[29]) begin full[fi[0]] <= 1'b1; fi <= fi + 5'd1; end
      else begin
        pend <= 1'b1; sp_b <= fi[0]; sp_line <= {3'b110, fe[12:5], fe[4:1]};
`ifdef PLANT_SLOWJOB
        slw <= 10'd1023;
`else
        sp_t <= ~sp_t;
`endif
      end
      b_off[fi[0]] <= fe[29]; b_neg[fi[0]] <= fe[28]; b_x[fi[0]] <= fe[27:19]; b_n[fi[0]] <= fe[18:13]; b_mir[fi[0]] <= fe[0];
    end
`ifdef PLANT_SLOWJOB
    if (slw != 10'd0) begin slw <= slw - 10'd1; if (slw == 10'd1) sp_t <= ~sp_t; end
`endif
    if (pend && !out_job && !held_job) begin pend <= 1'b0; if (stale) stale <= 1'b0; else begin full[sp_b] <= 1'b1; fi <= fi + 5'd1; end end
    // the composer
    if (run && !cbusy && ci != fi && full[ci[0]]) begin
      c_off <= b_off[ci[0]]; c_mir <= b_mir[ci[0]]; c_n <= b_n[ci[0]]; c_x <= {{2{b_neg[ci[0]]}}, b_x[ci[0]]};
      cbusy <= 1'b1; c <= 4'd0; phb <= 1'b0;
    end
    if (cbusy) begin
      if (c_off) begin cbusy <= 1'b0; full[ci[0]] <= 1'b0; ci <= ci + 5'd1; end
      else if (!phb) begin pix <= bbyte; phb <= 1'b1; end
      else begin
        phb <= 1'b0; c <= c + 4'd1;
        if (c == 4'd15) begin cbusy <= 1'b0; full[ci[0]] <= 1'b0; ci <= ci + 5'd1; end
      end
    end
    if (run && !wait_copy && !scan && !start_scan && ci == cnt && !cbusy) begin
      if (two && !sub) begin                             // the second picture line of this machine line
        sub <= 1'b1; ly[0] <= 1'b1; cnt <= 5'd0; fi <= 5'd0; ci <= 5'd0; full <= 2'd0; phb <= 1'b0; start_scan <= 1'b1;
      end else run <= 1'b0;
    end
    // the next line: what is not finished is dropped
    if (trig) begin
      if (run && unfin != 8'd255) unfin <= unfin + 8'd1;
      scan <= 1'b0; cbusy <= 1'b0; full <= 2'd0; fi <= 5'd0; ci <= 5'd0; cnt <= 5'd0; phb <= 1'b0;
      if (pend && out_job) stale <= 1'b1; else begin pend <= 1'b0; stale <= 1'b0; end
      run <= 1'b0;
      if (on_l && pic_mode && ty <= (two_mode ? 9'd183 : 9'd175) && !sweeping) begin
        run <= 1'b1; ly <= two_mode ? {ty[7:0], 1'b0} : ty; wide <= mode >= 3'd3; wait_copy <= 1'b1; two <= two_mode; sub <= 1'b0; half <= ty[0];
      end
    end
    if (wait_copy && !copying && !sp_latch) begin wait_copy <= 1'b0; start_scan <= 1'b1; end
    if (rst || mode_wr) begin
      run <= 1'b0; scan <= 1'b0; cbusy <= 1'b0; wait_copy <= 1'b0; start_scan <= 1'b0; full <= 2'd0; fi <= 5'd0; ci <= 5'd0; cnt <= 5'd0; phb <= 1'b0;
      if (pend && out_job) stale <= 1'b1; else begin pend <= 1'b0; stale <= 1'b0; end
    end
    if (rst) begin unfin <= 8'd0; end
  end
  assign act = run;
  initial begin sp_t = 1'b0; sp_b = 1'b0; sp_line = 15'd0; unfin = 8'd0; bg_live = 8'd0; end

  // ---- the line buffers (one for each picture line of a machine line; modes 1-4 use the first): port A composer and sweep, port B display ({half, x}), which reads and clears both at once
  reg [14:0] lbm0 [0:1023];
  reg [14:0] lbm1 [0:1023];
  wire [9:0] a_a = sweeping ? sw : {half, lx[8:0]};
  wire a_we0 = sweeping | (cbusy & cw & !sub), a_we1 = sweeping | (cbusy & cw & sub);
  wire [14:0] a_d = sweeping ? 15'd0 : {1'b1, c_n, pix};
  always @(posedge clk) if (a_we0) lbm0[a_a] <= a_d;
  always @(posedge clk) if (!a_we0) lb_qa0 <= lbm0[a_a];
  always @(posedge clk) if (a_we1) lbm1[a_a] <= a_d;
  always @(posedge clk) if (!a_we1) lb_qa1 <= lbm1[a_a];
  reg [9:0] b_hold; reg b_clr;
  wire [9:0] b_a = lb_rd ? lb_ra : b_hold;
`ifdef PLANT_NOCLEAR
  wire b_we = 1'b0;                                     // planted fault (bench only): the buffers are not cleared as they are read
`else
  wire b_we = b_clr && !lb_rd;
`endif
  always @(posedge clk) if (b_we) lbm0[b_a] <= 15'd0;
  always @(posedge clk) if (!b_we) lb_q <= lbm0[b_a];
  always @(posedge clk) if (b_we) lbm1[b_a] <= 15'd0;
  always @(posedge clk) if (!b_we) lb_q2 <= lbm1[b_a];
  always @(posedge clk) begin b_clr <= lb_rd && lb_clr; if (lb_rd) b_hold <= lb_ra; end

  // ---- touches: the frame's (cur_o, cur_m: sprites; cur_b: background) and the public copy (pub_s, pub_b)
  reg cur_o [0:63] /* synthesis syn_ramstyle="distributed_ram" */;
  reg cur_m [0:63] /* synthesis syn_ramstyle="distributed_ram" */;
  reg cur_b [0:63] /* synthesis syn_ramstyle="distributed_ram" */;
  reg pub_s [0:63] /* synthesis syn_ramstyle="distributed_ram" */;
  reg pub_b [0:63] /* synthesis syn_ramstyle="distributed_ram" */;
  reg walk = 1'b0; reg [5:0] wi = 6'd0; reg q_run = 1'b0; reg [6:0] qk = 7'd0; reg [6:0] qsh;
  wire tclr = sweeping && sw[9:6] == 4'd0;
`ifdef PLANT_WALKCOPY
  wire wk = walk && !sweeping;                          // planted fault (bench only): the walker runs into a $83 copy at the frame's end
`else
  wire wk = walk && !sweeping && !q_run;                // a running $83 copy goes first (it has the RAMs' address for 128 clocks); no new one starts while walk is set
`endif
  wire [5:0] ta = tclr ? sw[5:0] : wk ? wi : qk[5:0];
  wire qbit = qk[6] ? pub_b[ta] : pub_s[ta];
  assign q_done = q_run && qk == 7'd127;
  assign q_we = q_run && qk[2:0] == 3'd7;
  assign q_idx = qk[6:3];
  assign q_d = {qbit, qsh};
`ifdef PLANT_TOUCHHID
  wire bset = bg_set || (cbusy && hit);                 // planted fault (bench only): a hidden pixel touches the picture
  wire [5:0] bsn = bg_set ? bg_num : c_n;
`else
  wire bset = bg_set;
  wire [5:0] bsn = bg_num;
`endif
  always @(posedge clk) begin
    if (tclr || wk) begin cur_o[ta] <= 1'b0; cur_m[ta] <= 1'b0; cur_b[ta] <= 1'b0; end
    else begin
      if (cbusy && hit) begin cur_o[other] <= 1'b1; cur_m[c_n] <= 1'b1; end
      if (bset) cur_b[bsn] <= 1'b1;
    end
    if (tclr) begin pub_s[ta] <= 1'b0; pub_b[ta] <= 1'b0; end
    else if (wk) begin pub_s[ta] <= pub_s[ta] | cur_o[ta] | cur_m[ta]; pub_b[ta] <= pub_b[ta] | cur_b[ta]; end
`ifndef PLANT_KEEPTOUCH
    else if (q_run) begin if (qk[6]) pub_b[ta] <= 1'b0; else pub_s[ta] <= 1'b0; end      // planted fault (bench only, without this): $83 does not clear
`endif
    if (frame_tick) begin walk <= 1'b1; wi <= 6'd0; end
    else if (wk) begin wi <= wi + 6'd1; if (wi == 6'd63) walk <= 1'b0; end
    if (q_req && !q_run && !walk && !frame_tick && !sweeping) begin q_run <= 1'b1; qk <= 7'd0; end
    if (q_run) begin qk <= qk + 7'd1; qsh <= {qbit, qsh[6:1]}; if (qk == 7'd127) q_run <= 1'b0; end
    if (rst || mode_wr) begin walk <= 1'b0; q_run <= 1'b0; end
  end
endmodule
