// Ours (network E3), MIT. The network registers $D0-$DF and the serial line to the helper board (fpga/NET_WIRE.md section 3). A copy in hardware of the model
// fpga/sim/store/net-hw.mjs: the registers' data is hardware, the storage program (built with NET, fpga/store/net.inc) is visited only for what needs thought.
// Program's side: $D0-$DF chosen with OUT ($27), used at $2F (reg_sel, as ts_store's $Cx). Storage program's side, in a visit: $E3-$F7 (fpga/store/ports.inc).
// The storage is ts_gw_store's block RAM, shared with ts_store: pointer p is byte p + $100 ($440 the register page, $480 the staged bytes, $500 the handles' bytes).
// The handle state (count 9, state 4, XOR 8) is in RAM16; a sweep after a reset or NEW clears it and sets the four register bytes: status $02 (error), code 1
// (off), 0, 0. The storage program writes over them at its first visit; an older STORAGE.BIN without NET never does, and programs then see "off" (report J),
// not a command that seems to work.
// The serial line: 1 Mbaud, 8N1 (DIV 28 of 28.224 MHz: 0.8 % fast), received bytes in 256 bytes of block RAM. With nothing wired the input is pulled up: no byte ever comes.
// A visit is asked for once and dropped when a visit ends, whatever was read: an older STORAGE.BIN without NET then cannot be visited for ever.
// The report: stock's error path is $0053 POP HL, $0054 LD L,(HL), $0055 LD (IY+0),L. The byte read at $0054 is the report's code less one: $FF "0 OK" and 8 "STOP"
// are no failure (core/command-hw.js). A report brings a visit only when a program has used the network since the reset.
module ts_net #(parameter DIV = 28) (
  input  clk, input rst, input forget, input on, input loaded,
  input  vis,
  input  boot,                                          // the boot latch is open: the boot program has the serial line ($E3, $E5) and nothing else, to greet the helper for the menu
  input  [7:0] reg_sel,
  input  io_wr, input [7:0] io_addr, input [7:0] io_wdata, input io_rd_start, input io_rd_take,
  output sel, output reg [7:0] q,
  // the report snoop
  input  fetch_go, input [15:0] a, input home0, input read_take, input [7:0] di_take,
  // the block RAM (ts_gw_store), shared with ts_store
  output bsel, output [10:0] b_ra, input [7:0] b_q, output b_we, output [10:0] b_wa, output [7:0] b_wd, input b_busy,
  output trap,
  input  rx, output reg tx
);
  wire cpage = io_addr == 8'h2F && reg_sel[7:4] == 4'hD;
  wire vport = io_addr[0] && (io_addr == 8'hE3 || io_addr == 8'hE5 || io_addr == 8'hE7 || io_addr == 8'hE9 || io_addr == 8'hEB || io_addr == 8'hED || io_addr == 8'hEF || io_addr == 8'hF1 || io_addr == 8'hF3 || io_addr == 8'hF7);
  wire bport = io_addr == 8'hE3 || io_addr == 8'hE5;
  assign sel = boot ? bport : on && (vis ? vport : cpage);
  wire own = vis || boot;                                   // the storage program's side, or the boot program's two ports of it
  wire rd_start = sel && io_rd_start, rd_take = sel && io_rd_take, wr = sel && io_wr;
  wire pr = rd_take && !own && loaded, pw = wr && !own && loaded;
  wire vr = rd_take && own, vw = wr && own;
  wire [3:0] r = reg_sel[3:0];

  // ---- the state
  reg [7:0] hsel = 8'd0, last = 8'd0, txn = 8'd0; reg [1:0] psel = 2'd0; reg [3:0] wreg = 4'd0; reg [10:0] ptr = 11'd0;
  reg [6:0] cause = 7'd0; reg busy = 1'b0, used = 1'b0, pend = 1'b0;

  // ---- the sweep after a reset or NEW: 4 handles and the 4 register bytes
  reg [2:0] sw = 3'd0;
  wire sweeping = !sw[2];
  wire sw_step = sweeping && !b_busy && on && loaded;                  // the register bytes are $440-$443 of the pointer's space

  // ---- the handles
  reg [20:0] hmem [0:3];
  wire [1:0] ha = sweeping ? sw[1:0] : vis ? psel : hsel[1:0];
  wire [20:0] hv = hmem[ha];
  wire [8:0] cnt = hv[8:0]; wire [3:0] state = hv[12:9]; wire [7:0] h_xor = hv[20:13];
  wire h_ok = hsel[7:2] == 6'd0;
  wire readable = h_ok && state[0] && !state[3];
  wire [8:0] cnt1 = cnt + 9'd1;
  wire [8:0] avail = 9'd256 - cnt;

  // ---- the program's accesses
  reg ok7 = 1'b0;                                            // the read of $D7 being made gives a byte
  wire r7 = pr && r == 4'h7, w7 = pw && r == 4'h7;
  wire take_r = r7 && ok7;
  wire take_w = w7 && h_ok && state[1] && !txn[7];
  wire bad_w = w7 && h_ok && !(state[1] && !txn[7]);
  wire c_wrote = pw && (r == 4'h2 || r == 4'h4 || r == 4'h8);
  wire c_used = take_r && cnt1[8];
  wire c_tx = take_w && (txn == 8'd127 || io_wdata == 8'd13 || busy);
  wire c_look = pr && (r == 4'h8 || (busy && r >= 4'h1 && r <= 4'h8));
  wire c_badr = r7 && h_ok && !ok7;
  wire first = (pr || pw) && !used;

  // ---- the report
  reg want_l = 1'b0, have_l = 1'b0; reg [7:0] code = 8'd0;
  wire home_fetch = on && fetch_go && home0 && !vis;
  wire at55 = home_fetch && a == 16'h0055;
  wire c_rep = at55 && used && !(have_l && (code == 8'hFF || code == 8'h08));
  always @(posedge clk) begin
    if (rst || forget) begin want_l <= 1'b0; have_l <= 1'b0; end
    else begin
      if (home_fetch) want_l <= a == 16'h0054;
      if (want_l && read_take) begin code <= di_take; have_l <= 1'b1; want_l <= 1'b0; end
      if (at55) have_l <= 1'b0;
    end
  end

  wire [6:0] set = {c_rep, bad_w, c_badr, c_look, c_tx, c_used, c_wrote};
  assign trap = on && loaded && !sweeping && pend;

  // ---- the serial line
  wire urx_v, urx_e; wire [7:0] urx_d;
  ts_uart_rx #(.DIV(DIV)) u_rx(.clk(clk), .rx(rx), .valid(urx_v), .data(urx_d), .ferr(urx_e));
  (* syn_ramstyle = "block_ram" *) reg [7:0] fm [0:255];
  reg [7:0] wp = 8'd0, rp = 8'd0, fq = 8'd0; reg waiting = 1'b0, got = 1'b0;
  wire push = urx_v && (wp + 8'd1) != rp;
  wire clear = rst || forget || (vw && io_addr == 8'hE5);
  wire pop = vr && io_addr == 8'hE3 && got;
  always @(posedge clk) begin
    if (push) fm[wp] <= urx_d;
    fq <= fm[rp];
  end
  always @(posedge clk) begin
    waiting <= (wp != rp) && !pop && !clear;              // one clock behind: fq holds the byte when this says so
    if (clear) begin wp <= 8'd0; rp <= 8'd0; end
    else begin
      if (push) wp <= wp + 8'd1;
      if (pop) rp <= rp + 8'd1;
    end
    if (rd_start) got <= waiting;
  end

  reg [9:0] tsh = 10'h3FF; reg [4:0] tcnt = 5'd0; reg [3:0] tn = 4'd0;
  wire sending = tn != 4'd0 || tcnt != 5'd0;               // to the end of the stop bit
  initial tx = 1'b1;
  always @(posedge clk) begin
    if (rst) begin tn <= 4'd0; tcnt <= 5'd0; tx <= 1'b1; end
    else if (!sending) begin
      tx <= 1'b1;
      if (vw && io_addr == 8'hE3) begin tsh <= {1'b1, io_wdata, 1'b0}; tn <= 4'd10; end
    end else if (tcnt != 5'd0) tcnt <= tcnt - 5'd1;
    else begin tx <= tsh[0]; tsh <= {1'b1, tsh[9:1]}; tcnt <= DIV - 1; tn <= tn - 4'd1; end
  end

  // ---- reading
  reg [7:0] pq, vq;
  always @* begin
    case (r)
      4'h0: pq = 8'd1;
      4'h1, 4'h2, 4'h3, 4'h8: pq = b_q;
      4'h4: pq = hsel;
      4'h5: pq = readable ? avail[7:0] : 8'd0;
      4'h6: pq = readable ? {7'd0, avail[8]} : 8'd0;
      4'h7: pq = (readable && !cnt[8]) ? b_q : 8'd0;
      4'h9: pq = h_ok ? h_xor : 8'd0;
      default: pq = 8'd0;
    endcase
    case (io_addr)
      8'hE3: vq = waiting ? fq : 8'd0;
      8'hE5: vq = {6'd0, sending, waiting};
      8'hE7: vq = {1'b0, cause};
      8'hE9: vq = hsel;
      8'hEB: vq = cnt[7:0];
      8'hED: vq = {2'b00, cnt[8], 1'b0, state};
      8'hEF: vq = b_q;
      8'hF1: vq = last;
      8'hF3: vq = {4'd0, wreg};
      8'hF7: vq = txn;
      default: vq = 8'hFF;
    endcase
  end
  initial q = 8'd0;
  always @(posedge clk) if (rd_start) begin q <= own ? vq : loaded ? pq : 8'd0; ok7 <= !own && loaded && readable && !cnt[8]; end

  // ---- the block RAM
  assign bsel = on && (vis ? io_addr == 8'hEF : cpage);
  wire [10:0] pbase = (r == 4'h7) ? {2'b11, hsel[1:0], cnt[6:0]} : (r == 4'h1) ? 11'h540 : (r == 4'h2) ? 11'h543 : (r == 4'h3) ? 11'h541 : 11'h542;
  assign b_ra = vis ? ptr + 11'h100 : pbase;
  wire vwb = vw && io_addr == 8'hEF;
  wire wcmd = pw && r == 4'h2;
  assign b_we = sw_step || vwb || wcmd || take_w;
  assign b_wa = sw_step ? {9'b101010000, sw[1:0]} : vwb ? ptr + 11'h100 : wcmd ? 11'h543 : {4'b1011, txn[6:0]};
  assign b_wd = !sw_step ? io_wdata : (sw[1:0] == 2'd0) ? 8'h02 : (sw[1:0] == 2'd1) ? 8'h01 : 8'h00;   // $440 status: ERROR; $441: off

  // ---- the handle state's one write port
  wire vwc = vw && io_addr == 8'hEB, vws = vw && io_addr == 8'hED;
  wire xclr = pw && r == 4'h9 && h_ok;
  wire xlink = w7 && h_ok && state[2];
  wire h_we = sw_step || vwc || vws || take_r || xlink || xclr;
  wire [7:0] xor_n = take_r ? (h_xor ^ q) : xlink ? (h_xor ^ io_wdata) : (xclr || (vws && io_wdata[7])) ? 8'd0 : h_xor;
  wire [3:0] st_n = vws ? io_wdata[3:0] : state;
  wire [8:0] cnt_n = vwc ? {cnt[8], io_wdata} : vws ? {io_wdata[5], cnt[7:0]} : take_r ? cnt1 : cnt;
  always @(posedge clk) if (h_we) hmem[ha] <= sw_step ? 21'd0 : {xor_n, st_n, cnt_n};

  // ---- the state
  wire [6:0] clr = (vr && io_addr == 8'hE7) ? q[6:0] : 7'd0;
  wire leave = vis && io_wr && io_addr == 8'hE1;
  always @(posedge clk) begin
    if (rst || forget) begin
      hsel <= 8'd0; psel <= 2'd0; txn <= 8'd0; cause <= 7'd0; busy <= 1'b0; used <= 1'b0; pend <= 1'b0; sw <= 3'd0; ptr <= 11'd0; wreg <= 4'd0; last <= 8'd0;
    end else begin
      if (sw_step) sw <= sw + 3'd1;
      cause <= (cause & ~clr) | set;
      pend <= (set != 7'd0 || first) ? 1'b1 : leave ? 1'b0 : pend;
      if (pr || pw) used <= 1'b1;
      if (pw) last <= io_wdata;
      if (pw && r == 4'h4) hsel <= io_wdata;
      if (c_wrote) wreg <= r;
      if (take_w) txn <= txn + 8'd1;
      if (vw) case (io_addr)
        8'hE7: busy <= io_wdata[0];
        8'hE9: psel <= io_wdata[1:0];
        8'hF1: ptr[7:0] <= io_wdata;
        8'hF3: ptr[10:8] <= io_wdata[2:0];
        8'hF7: txn <= io_wdata;
        default: ;
      endcase
      if (vwb || (vr && io_addr == 8'hEF)) ptr <= ptr + 11'd1;
    end
  end
endmodule
