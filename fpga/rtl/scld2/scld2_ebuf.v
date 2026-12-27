// Ours (step EB, fpga/ENGINE_MEMORY_BRIEF.md 3; decision F-203), MIT. The engine's SDRAM client: it moves aligned lines of 4 words (16 bytes), a job each, through two small buffers. Core side as the engine has it
// (m_*), one tick a request; port side: a job (ej_we, ej_h, ej_line) offered by toggling ej_t, taken when ej_tk has the same value; a read's 4 words are written into the read line by the port on clk_sd (sd_rwe,
// sd_ra, sd_rd) and er_t toggles when the last is in; a write's words and byte enables are read by the port from here (sd_wa[2:0] = {half, word}; a copy of the word for each other lane above); the enables of the half named are registered on clk_sd first. The clock is the machine clock but for the two RAMs'
// SDRAM side. Model the rules were tried in: fpga/model/engine/ebuf.mjs.
// The state (brief 3.3): J, the last write accepted (jv ja jbe jwd); two write lines (tag wt, byte enables be, wb: closed and not yet taken by the SDRAM side; wq: closed, not yet sent), c the current one, wo: it is
// open; two read lines (tag rt, tv, here: the data has arrived, ok: the word is still true); a waiting read (rp, rz); the fetch (fs 0 none, 1 wanted, 2 under way; its line fl, half fk, fdem: the core waits for it).
// Rules: 1 accept, m_ack = no J or J can go (from registers only). 2 a write to J's word merges into J, else J moves to a write line. 3 a move clears the ok bit of that word in a read line. 4 the open line closes
// with all 16 bytes in, when J goes to another line, or on a flush. 5 a read is looked up in the tick it is accepted: a hit gives the word with J's bytes laid over it at the end of the tick, a miss wants a fetch.
// 6 a fetch waits while J or the open line belongs to its line (that forces a flush) and while a closed line has not been sent: closed lines go first, the older before the newer, so jobs reach the SDRAM in the
// order sent. 7 start empties the read lines. 8 m_idle = nothing unwritten. 9 a flush after 4 ticks without a request: the core stops at DONE until m_idle, and DONE cannot be seen from here.
// rst: the engine's reset. ej_t, the job's fields and the samplers of the port's toggles are not reset (the port is not: a reset toggle would make a job of its own).
// FPGA: 4 x 8-bit x 8 and 32-bit x 8 in LUT RAM (RAM16, no block RAM), 32 byte-enable flip-flops, two 15-bit tags each side, about 300 flip-flops in all (estimate, not built).
// Planted faults (bench only): EB_NOHZ EB_PASS EB_NOKILL EB_NOFWD EB_STALE EB_IDLE EB_NOFLUSH EB_MASK.
module scld2_ebuf (
  input clk, input rst, input start,
  input m_req, input m_we, input [16:0] m_addr, input [3:0] m_be, input [31:0] m_wdata,
  output m_ack, output m_idle, output reg m_rvalid, output reg [31:0] m_rdata,
  output reg ej_t, output reg ej_we, output reg ej_h, output reg [14:0] ej_line, input ej_tk, input er_t,
  input clk_sd, input [8:0] sd_wa, output [31:0] sd_wq, output [3:0] sd_wm, input sd_rwe, input [2:0] sd_ra, input [31:0] sd_rd
);
  reg jv = 1'b0; reg [16:0] ja = 17'd0; reg [3:0] jbe = 4'd0; reg [31:0] jwd = 32'd0;
  reg c = 1'b0, wo = 1'b0; reg [14:0] wt0 = 15'd0, wt1 = 15'd0; reg [15:0] be0 = 16'd0, be1 = 16'd0; reg [1:0] wq = 2'd0, wb = 2'd0; reg wiss_v = 1'b0, wiss_h = 1'b0;
  reg [1:0] tv = 2'd0, here = 2'd0; reg [14:0] rt0 = 15'd0, rt1 = 15'd0; reg [3:0] ok0 = 4'd0, ok1 = 4'd0; reg lk = 1'b0;
  reg rp = 1'b0; reg [16:0] rz = 17'd0;
  reg [1:0] np = 2'd0; reg [16:0] lr = 17'd0;                  // np: no early read made from this read line yet; lr: the last word read
  reg [1:0] fs = 2'd0; reg [14:0] fl = 15'd0; reg fk = 1'b0, fdem = 1'b0;
  reg tk_m = 1'b0, er_m = 1'b0, er_s = 1'b0;                  // the port's toggles, sampled
  reg [2:0] qc = 3'd0;                                        // ticks since the last accepted request, up to 4
  initial begin ej_t = 1'b0; ej_we = 1'b0; ej_h = 1'b0; ej_line = 15'd0; m_rvalid = 1'b0; m_rdata = 32'd0; end

  // ---- J and the write lines
  wire arr = er_m != er_s;                                    // the fetch's data has arrived
  wire [1:0] herec = here | (arr ? (fk ? 2'b10 : 2'b01) : 2'b00);
  wire [14:0] jl = ja[16:2]; wire [1:0] jw = ja[1:0];
  wire [14:0] wtc = c ? wt1 : wt0;
  wire jmv = wo ? (wtc == jl || !wb[~c]) : !wb[c];            // J has a line to go to
  wire jok = !jv || jmv;
  assign m_ack = jok;
  wire acc = m_req && jok, wacc = acc && m_we, racc = acc && !m_we;
`ifdef EB_NOHZ
  wire hz = 1'b0;                                             // planted fault (bench only): a fetch does not wait for J or the open line
`else
  wire hz = fs == 2'd1 && ((jv && jl == fl) || (wo && wtc == fl));
`endif
`ifdef EB_NOFLUSH
  wire quiet = 1'b0;                                          // planted fault (bench only): no flush by silence
`else
  wire quiet = qc[2];
`endif
  wire flush = quiet || hz;
  wire same = jv && ja == m_addr;
  wire move = jv && jmv && ((wacc && !same) || (flush && !wacc));
  wire into = (wo && wtc != jl) ? ~c : c;
  wire full = wo && (c ? &be1 : &be0);
  wire close = wo && (full || (move && into != c) || (flush && !jv));
  wire fresh = move && !(wo && into == c);                    // the line J goes into is opened now

  // ---- the job register
  wire jfree = ej_t == tk_m;
  wire anyq = wq != 2'd0;
  wire ih = wq[c] ? c : ~c;                                   // with both closed, the current one is the older
`ifdef EB_PASS
  wire send_w = jfree && anyq && !(fs == 2'd1 && !wacc);      // planted fault (bench only): a fetch goes before closed lines
  wire qclear = 1'b1;
`else
  wire send_w = jfree && anyq;
  wire qclear = !anyq;
`endif

  // ---- the read look-up
  wire look = rp || racc;
  wire [16:0] za = rp ? rz : m_addr;
  wire [14:0] zl = za[16:2]; wire [1:0] zw = za[1:0];
  wire pres0 = tv[0] && rt0 == zl, pres1 = tv[1] && rt1 == zl;
  wire hit0 = pres0 && herec[0] && ok0[zw], hit1 = pres1 && herec[1] && ok1[zw];
  wire hit = look && (hit0 || hit1), miss = look && !(hit0 || hit1);
  wire hk = hit1;
  // rule 10: a hit beside the last word read, in the same line, wants the next line in that direction
  wire beside = lr[16:2] == zl && ({1'b0, zw} == {1'b0, lr[1:0]} + 3'd1 || {1'b0, zw} + 3'd1 == {1'b0, lr[1:0]});
  wire down = zw < lr[1:0];
  wire [31:0] rq;                                             // the read RAM's word at {hk, zw}
`ifdef EB_NOFWD
  wire [3:0] fwd = 4'd0;                                      // planted fault (bench only): J's bytes not laid over a hit
`else
  wire [3:0] fwd = (jv && ja == za) ? jbe : 4'd0;
`endif
  wire [31:0] word = {fwd[3] ? jwd[31:24] : rq[31:24], fwd[2] ? jwd[23:16] : rq[23:16], fwd[1] ? jwd[15:8] : rq[15:8], fwd[0] ? jwd[7:0] : rq[7:0]};

  // ---- the fetch
  wire can = fs == 2'd0 || (fs == 2'd2 && arr);
  wire infl = (pres0 && !herec[0]) || (pres1 && !herec[1]);   // the wanted line is on its way
  wire khalf = pres0 ? 1'b0 : pres1 ? 1'b1 : ~lk;             // the half that has the tag, else the one not read last
  reg [1:0] fs_n; reg [14:0] fl_n; reg fk_n, fdem_n;
  wire early = hit && beside && np[hk] && can;                // once a line, into the other half
  always @* begin
    fs_n = (fs == 2'd2 && arr) ? 2'd0 : fs; fl_n = fl; fk_n = fk; fdem_n = fdem;
    if (early) begin fs_n = 2'd1; fl_n = down ? zl - 15'd1 : zl + 15'd1; fk_n = ~hk; fdem_n = 1'b0; end
    if (miss) begin
      if (can && !infl) begin fs_n = 2'd1; fl_n = zl; fk_n = khalf; fdem_n = 1'b1; end
      else if (fs == 2'd1 && !fdem && fl != zl) begin fl_n = zl; fk_n = khalf; fdem_n = 1'b1; end      // a waiting early read gives way
      else if (fs == 2'd1) fdem_n = 1'b1;
    end
  end
  wire send_r = jfree && qclear && fs == 2'd1 && !hz && !wacc && (fdem || !quiet) && fl_n == fl && !close && !send_w;
  wire drop = quiet && fs == 2'd1 && !fdem && !miss && !send_r;       // an early read not yet sent is dropped on a flush by silence

  assign m_idle = !jv && !wo
`ifdef EB_IDLE
    ;                                                         // planted fault (bench only): free with a closed line not yet taken
`else
    && wb == 2'd0;
`endif

  always @(posedge clk) begin
    tk_m <= ej_tk; er_m <= er_t; er_s <= er_m;
    m_rdata <= word;
    if (send_w && !rst) begin ej_we <= 1'b1; ej_h <= ih; ej_line <= ih ? wt1 : wt0; ej_t <= ~ej_t; end
    else if (send_r && !rst) begin ej_we <= 1'b0; ej_h <= fk; ej_line <= fl; ej_t <= ~ej_t; end
    if (rst) begin
      jv <= 1'b0; c <= 1'b0; wo <= 1'b0; wq <= 2'd0; wb <= 2'd0; wiss_v <= 1'b0; tv <= 2'd0; here <= 2'd0; np <= 2'd0; rp <= 1'b0; fs <= 2'd0; fdem <= 1'b0; qc <= 3'd0; m_rvalid <= 1'b0;
    end else begin
      // J
      if (wacc) begin
        if (same) begin
          if (m_be[0]) jwd[7:0] <= m_wdata[7:0];
          if (m_be[1]) jwd[15:8] <= m_wdata[15:8];
          if (m_be[2]) jwd[23:16] <= m_wdata[23:16];
          if (m_be[3]) jwd[31:24] <= m_wdata[31:24];
          jbe <= jbe | m_be;
        end else begin jv <= 1'b1; ja <= m_addr; jwd <= m_wdata; jbe <= m_be; end
      end else if (move) jv <= 1'b0;
      // the write lines
      if (wiss_v && jfree) begin wb[wiss_h] <= 1'b0; wiss_v <= 1'b0; end      // taken: the line is free again
      if (close) begin wq[c] <= 1'b1; wb[c] <= 1'b1; c <= ~c; wo <= 1'b0; end
      if (move) begin
        if (!(close && into == c)) begin wo <= 1'b1; c <= into; end
        if (fresh) begin if (into) wt1 <= jl; else wt0 <= jl; end
        if (into) be1 <= (fresh ? 16'd0 : be1) | ({12'd0, jbe} << {jw, 2'b00});
        else      be0 <= (fresh ? 16'd0 : be0) | ({12'd0, jbe} << {jw, 2'b00});
      end
      if (send_w) begin wq[ih] <= 1'b0; wiss_v <= 1'b1; wiss_h <= ih; end
      // the read
      m_rvalid <= hit;
      if (hit) begin lk <= hk; lr <= za; rp <= 1'b0; end
      else if (miss) begin rp <= 1'b1; if (!rp) rz <= m_addr; end
      // the fetch and the read lines
      here <= herec;
      fs <= drop ? 2'd0 : fs_n; fl <= fl_n; fk <= fk_n; fdem <= fdem_n;
      if (early) np[hk] <= 1'b0;
      if (send_r) begin
        fs <= 2'd2; np[fk] <= 1'b1;
        if (fk) begin rt1 <= fl; tv[1] <= 1'b1; here[1] <= 1'b0; ok1 <= 4'hF; end
        else    begin rt0 <= fl; tv[0] <= 1'b1; here[0] <= 1'b0; ok0 <= 4'hF; end
      end
`ifndef EB_NOKILL
      if (move && tv[0] && rt0 == jl) ok0[jw] <= 1'b0;
      if (move && tv[1] && rt1 == jl) ok1[jw] <= 1'b0;
`endif
      // start: the CPU or the DMA may have written video memory since the last command
      if (start) begin
`ifndef EB_STALE
        tv <= 2'd0;
`endif
        if (fs_n == 2'd1 && !send_r) fs <= 2'd0;              // (a fetch sent in this tick stays under way and is not used)
      end
      qc <= (acc || rp) ? 3'd0 : qc[2] ? qc : qc + 3'd1;
    end
  end

  // ---- the write lines' data: one RAM a byte lane, written here, read by the port
  reg [7:0] w0 [0:7] /* synthesis syn_ramstyle="distributed_ram" */;
  reg [7:0] w1 [0:7] /* synthesis syn_ramstyle="distributed_ram" */;
  reg [7:0] w2 [0:7] /* synthesis syn_ramstyle="distributed_ram" */;
  reg [7:0] w3 [0:7] /* synthesis syn_ramstyle="distributed_ram" */;
  reg [31:0] rr [0:7] /* synthesis syn_ramstyle="distributed_ram" */;
  integer i;
  initial for (i = 0; i < 8; i = i + 1) begin w0[i] = 8'd0; w1[i] = 8'd0; w2[i] = 8'd0; w3[i] = 8'd0; rr[i] = 32'd0; end
  wire [2:0] wad = {into, jw};
  always @(posedge clk) begin
    if (move && jbe[0]) w0[wad] <= jwd[7:0];
    if (move && jbe[1]) w1[wad] <= jwd[15:8];
    if (move && jbe[2]) w2[wad] <= jwd[23:16];
    if (move && jbe[3]) w3[wad] <= jwd[31:24];
  end
  // each byte lane is read by its own copy of the word number (timing, ts_sdram.v)
  wire [1:0] k0 = sd_wa[1:0], k1 = sd_wa[4:3], k2 = sd_wa[6:5], k3 = sd_wa[8:7];
  assign sd_wq = {w3[{sd_wa[2], k3}], w2[{sd_wa[2], k2}], w1[{sd_wa[2], k1}], w0[{sd_wa[2], k0}]};
  // Timing: the line's 16 enables are copied onto clk_sd first, so the copy can stand beside the port's mask register and the word select (bword) has no half select or long way there and
  // back in front of it (that path was the release build's worst, 0.241 ns). The half (sd_wa[2]) is set a clock after the job's go and the first word is read a clock later, so the copy
  // holds that half by then; a line's enables stand from before its job until after it.
  reg [15:0] beh = 16'd0;
  always @(posedge clk_sd) beh <= sd_wa[2] ? be1 : be0;
`ifdef EB_MASK
  assign sd_wm = beh[3:0];                                    // planted fault (bench only): word 0's mask for all four
`else
  assign sd_wm = {beh[{k3, 2'd3}], beh[{k2, 2'd2}], beh[{k1, 2'd1}], beh[{k0, 2'd0}]};
`endif
  // ---- the read lines: written by the port on clk_sd
  always @(posedge clk_sd) if (sd_rwe) rr[sd_ra] <= sd_rd;
  assign rq = rr[{hk, zw}];
endmodule
