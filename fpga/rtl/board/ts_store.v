// Ours (storage S2), MIT. The storage registers $C0-$CF and the storage program's ports (fpga/STORAGE_BRIEF.md sections 4 and 9; the bit names are fpga/store/ports.inc). The registers' data is hardware: the program
// is visited only for what needs thought. ts_storage joins it to ts_visit; the tops and the benches wire that.
// gw_on off (stock ROM sets, BOOT): nothing here answers. gw_on and not loaded: $C0 reads 0, $C1 $02, $C3 1, nothing happens and there is never a visit.
// Outside a visit: $C0-$CF, chosen with OUT ($27) and used at $2F. In a visit (vis): $D1 $D3 $D5 $D7 $D9 $DB $DD $DF $E1 (the SPI master at $C1/$C3 is ts_romctl's). Handles 0-3 are the program's; over 3 is refused.
// Storage in the command store's block RAM (ts_gw_store, 2K x 8; bytes 0-255 are the store): buffer pointer p is byte p + $100: handle h's buffer at h*$100, the register page at $400 (+0 last command, +1 error,
// +8..11 argument, +12..15 result), $500-$6FF kept for the network. Handle state (count 9, open, write, last, error, fill, XOR 8) in 6 RAM16; no reset: a sweep after a reset or NEW clears it and the register page's first 16 bytes.
// Read data is captured at the start of the I/O read (qr), as the gateway's $34: the CPU takes it at the read's end, when the count steps.
// FPGA: about 70 flops (the figure is from before the frame tick was taken out), two 9-bit incrementers, a 9-bit subtract, an 8-bit counter, RAM16. Figures: fpga/figures/f-storage-s2.md.
module ts_store (
  input  clk, input rst, input forget, input on, input loaded,
  input  vis,
  input  [7:0] reg_sel,                                      // the register chosen with OUT ($27) (the gateway's): the program reaches $C0-$CF at port $2F, as every part register (docs/STORAGE.md)
  input  io_wr, input [7:0] io_addr, input [7:0] io_wdata, input io_rd_start, input io_rd_take,
  output sel, output reg [7:0] q,
  // the block RAM, shared with the command store (ts_gw)
  output bsel, output [10:0] b_ra, input [7:0] b_q, output b_we, output [10:0] b_wa, output [7:0] b_wd, input b_busy,
  input  [8:0] line,
  output trap, output exit_w,
  output reg [7:0] wpage                                     // m: (fpga/RAMDISK_HIT_DESIGN.md 1.3): the page of SDRAM bank 0 the storage program's window shows ($DF); 0 outside a visit, so every visit starts with it off
);
  initial wpage = 8'd0;
  always @(posedge clk) if (rst || !vis) wpage <= 8'd0; else if (io_wr && on && io_addr == 8'hDF) wpage <= io_wdata;
  wire cpage = io_addr == 8'h2F && reg_sel[7:4] == 4'hC;      // the program's side: the pair. The raw ports $C0-$CF stay the stock machine's
  wire vpage = io_addr[0] && (io_addr[7:4] == 4'hD || io_addr == 8'hE1);
  assign sel = on && (vis ? vpage : cpage);
  wire rd_start = sel && io_rd_start, rd_take = sel && io_rd_take, wr = sel && io_wr;
  wire pr = rd_take && !vis, pw = wr && !vis;                  // the 2068 program's accesses
  wire vr = rd_take && vis, vw = wr && vis;                    // the storage program's
  wire lr = pr && loaded, lw = pw && loaded;
  wire [3:0] r = reg_sel[3:0];
  wire [2:0] vk = io_addr[3:1];
  wire vd = io_addr[7:4] == 4'hD, ve = io_addr == 8'hE1;
  assign exit_w = vw && ve;

  // ---- flags, pointers
  reg [7:0] flags = 8'h08, hsel = 8'd0, kept = 8'd0, frame = 8'd0; reg [2:0] wh = 3'd0; reg [10:0] ptr = 11'd0;   // frame: for the storage program's time-outs; it brings no visit (STORAGE_REDESIGN.md 5)
  wire f_run = flags[0], f_error = flags[2], f_media = flags[3], f_rdonly = flags[4], f_c4vis = flags[5], f_vol = flags[6], f_mram = flags[7];
  // ---- causes of a visit: bit 0 command, 1 buffer used, 2 unused (was the frame tick), 3 look, 4 not allowed, 5 register; cold, fresh
  reg [5:0] cause = 6'd0; reg cold = 1'b1, fresh = 1'b0, touched = 1'b0;

  // ---- the sweep after a reset or NEW: 16 bytes of the register page, 8 handles
  reg [4:0] sw = 5'd0;
  wire sweeping = !sw[4];
  wire sw_step = sweeping && !b_busy;

  // ---- the handle state
  reg [21:0] hmem [0:7];
  wire [2:0] ha = sweeping ? sw[2:0] : vis ? wh : hsel[2:0];
  wire [21:0] hv = hmem[ha];
  wire [8:0] cnt = hv[8:0]; wire h_open = hv[9], h_write = hv[10], h_last = hv[11], h_err = hv[12], h_fill = hv[13]; wire [7:0] h_xor = hv[21:14];
  wire h_ok = hsel[7:2] == 6'd0;
  wire full = cnt[8];
  wire [8:0] cnt1 = cnt + 9'd1;
  wire [8:0] avail = 9'd256 - cnt;
`ifdef PLANT_ST_BUSYNOCNT
  wire busy = f_run || (h_ok && h_open && h_fill && !h_err && !h_last);   // planted fault (bench only): BUSY without "the count is 256"
`else
  wire busy = f_run || (h_ok && h_open && h_fill && !h_err && full && !h_last);
`endif

  // ---- the 2068 program's accesses
  wire rd7_ok = h_ok && h_open && !h_write && !h_err && !full;
  wire wr7_data = h_ok && h_open && h_write && !h_err && !full;
  wire wr7_name = h_ok && !h_open;
  wire w7 = lw && r == 4'h7;
  wire take_w = w7 && (wr7_data || (wr7_name && !full));
  reg ok7 = 1'b0;                                              // the read of $C7 being made gives a byte
  wire take_r = lr && r == 4'h7 && ok7;
  wire accept_cmd = lw && r == 4'h2 && (!f_run || io_wdata == 8'd9);
  wire set_used = (take_r || (take_w && wr7_data)) && cnt1[8];
  wire set_bad_r = lr && r == 4'h7 && !ok7, set_bad_w = w7 && !wr7_data && !wr7_name;
  wire set_look = (lr && r == 4'h1 && q[0]) || (lw && r == 4'hD);
  wire set_reg = (lw && r == 4'hD) || (lw && r == 4'h4 && f_c4vis) || set_bad_w;

  // ---- the frame count: line 232
  reg was232 = 1'b0;
  wire at232 = line == 9'd232;
  wire tick232 = at232 && !was232;
  // a visit comes only from what the running program does (a command, a BUSY read, a used-up buffer, a register): never by itself
  assign trap = on && loaded && !sweeping && (cause[0] || cause[1] || cause[3] || cause[4] || cause[5] || touched);

  // ---- reading
  wire [7:0] status = {2'b00, h_ok && h_open, f_rdonly, f_media, h_ok && h_last, f_error || (h_ok && h_err), busy};
  wire [7:0] causes = {fresh, cold, cause[5], cause[4], cause[3], 1'b0, cause[1], cause[0]};
  reg [7:0] pq, vq;
  always @* begin
    case (r)
      4'h0: pq = loaded ? 8'd1 : 8'd0;
      4'h1: pq = loaded ? status : 8'h02;
      4'h2: pq = loaded ? b_q : 8'd0;
      4'h3: pq = loaded ? b_q : 8'd1;
      4'h4: pq = hsel;
      4'h5: pq = (loaded && h_ok && h_open) ? avail[7:0] : 8'd0;
      4'h6: pq = (loaded && h_ok && h_open) ? {7'd0, avail[8]} : 8'd0;
      4'h7: pq = (loaded && rd7_ok) ? b_q : 8'd0;
      4'h8, 4'h9, 4'hA, 4'hB: pq = loaded ? b_q : 8'd0;
      4'hC: pq = (loaded && h_ok) ? h_xor : 8'd0;
      4'hD: pq = loaded ? {6'd0, f_mram, f_vol} : 8'd0;
      default: pq = 8'd0;
    endcase
    if (ve) vq = hsel;
    else case (vk)
      3'd0: vq = causes;
      3'd1: vq = kept;
      3'd2: vq = cnt[7:0];
      3'd3: vq = {2'b00, cnt[8], h_fill, h_err, h_last, h_write, h_open};
      3'd4: vq = b_q;
      3'd7: vq = frame;
      default: vq = 8'hFF;
    endcase
  end
  initial q = 8'd0;
  always @(posedge clk) if (rd_start) begin q <= vis ? vq : pq; ok7 <= !vis && loaded && rd7_ok; end

  // ---- the block RAM
  assign bsel = on && (vis ? (vd && vk == 3'd4) : cpage);
  wire [2:0] hpage = {1'b0, hsel[1:0]} + 3'd1;
  assign b_ra = vis ? (ptr + 11'h100) : (r == 4'h7) ? {hpage, cnt[7:0]} : (r[3:2] == 2'b10) ? {7'b1010000, 2'b11, r[1:0]} : {10'b1010000000, r[0]};
  wire vw9 = vw && vd && vk == 3'd4;
  wire wres = lw && r[3:2] == 2'b10;
  assign b_we = sw_step || vw9 || accept_cmd || wres || take_w;
  assign b_wa = sw_step ? {7'b1010000, sw[3:0]} : vw9 ? (ptr + 11'h100) : accept_cmd ? 11'h500 : wres ? {7'b1010000, 2'b10, r[1:0]} : {hpage, cnt[7:0]};
  assign b_wd = sw_step ? 8'd0 : io_wdata;

  // ---- the handle state's one write port
  wire vw5 = vw && vd && vk == 3'd2, vw7 = vw && vd && vk == 3'd3;
  wire xclr = lw && r == 4'hC && h_ok;
  wire h_we = sw_step || vw5 || vw7 || take_r || take_w || xclr;
  wire [7:0] xor_n = take_r ? (h_xor ^ q) : (take_w && wr7_data) ? (h_xor ^ io_wdata) : (xclr || (vw7 && io_wdata[7])) ? 8'd0 : h_xor;
  wire [4:0] st_n = vw7 ? io_wdata[4:0] : {h_fill, h_err, h_last, h_write, h_open};
  wire [8:0] cnt_n = vw5 ? {cnt[8], io_wdata} : vw7 ? {io_wdata[5], cnt[7:0]} : (take_r || take_w) ? cnt1 : cnt;
  always @(posedge clk) if (h_we) hmem[ha] <= sw_step ? 22'd0 : {xor_n, st_n, cnt_n};

  // ---- the state
  wire d1r = vr && vd && vk == 3'd0;
  wire [5:0] clr = d1r ? {q[5:0]} : 6'd0;                      // a visit clears only the bits it read
  wire [5:0] set = {set_reg, set_bad_r || set_bad_w, set_look, 1'b0, set_used, accept_cmd};
  always @(posedge clk) begin
    was232 <= at232;
    if (tick232) frame <= frame + 8'd1;
    if (rst || forget) begin
      flags <= 8'h08; hsel <= 8'd0; kept <= 8'd0; wh <= 3'd0; ptr <= 11'd0; cause <= 6'd0; touched <= 1'b0; sw <= 5'd0;
      if (rst) begin cold <= 1'b1; fresh <= 1'b0; end else fresh <= 1'b1;
    end else begin
      if (sw_step) sw <= sw + 5'd1;
      cause <= (cause & ~clr) | set;
      if (d1r) begin if (q[6]) cold <= 1'b0; if (q[7]) fresh <= 1'b0; touched <= 1'b0; end
      if ((cold || fresh) && (lr || lw)) touched <= 1'b1;
      if (lw) kept <= io_wdata;
      if (lw && r == 4'h4) hsel <= io_wdata;
      if (vw && vd) case (vk)
        3'd0: flags <= io_wdata;
        3'd1: wh <= io_wdata[2:0];
        3'd5: ptr[7:0] <= io_wdata;
        3'd6: ptr[10:8] <= io_wdata[2:0];
        default: ;
      endcase
      if (vw9 || (vr && vd && vk == 3'd4)) ptr <= ptr + 11'd1;
    end
  end
endmodule

// The storage part as the tops see it: the registers and the visit. No logic of its own but the trap's join with the bench's forced visits (force_v: benches only; the tops tie 0).
module ts_storage (
  input  clk, input rst, input forget, input on, input loaded, input force_v,
  // from ts_machine
  input  [7:0] reg_sel, input v_start, input v_take, input [15:0] a, input [8:0] line,
  input  io_wr, input [7:0] io_addr, input [7:0] io_wdata, input io_rd_start, input io_rd_take,
  // to ts_machine
  output vis, output vsub, output [7:0] vbyte, output vwin, output vint,
  output sel, output [7:0] q, output [7:0] wpage,
  // to ts_gw's block RAM
  output bsel, output [10:0] b_ra, input [7:0] b_q, output b_we, output [10:0] b_wa, output [7:0] b_wd, input b_busy,
  output go
);
  wire trap, exit_w;
  ts_store u_store (.clk(clk), .rst(rst), .forget(forget), .on(on), .loaded(loaded), .vis(vis), .reg_sel(reg_sel), .io_wr(io_wr), .io_addr(io_addr), .io_wdata(io_wdata), .io_rd_start(io_rd_start), .io_rd_take(io_rd_take),
    .sel(sel), .q(q), .bsel(bsel), .b_ra(b_ra), .b_q(b_q), .b_we(b_we), .b_wa(b_wa), .b_wd(b_wd), .b_busy(b_busy), .line(line), .trap(trap), .exit_w(exit_w), .wpage(wpage));
  ts_visit u_visit (.clk(clk), .rst(rst), .trap(trap || force_v), .start(v_start), .take(v_take), .exit_w(exit_w), .a(a), .vis(vis), .vsub(vsub), .vbyte(vbyte), .vwin(vwin), .vint(vint), .go(go));
endmodule
