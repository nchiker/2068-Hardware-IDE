// Ours (F1b), MIT.
// Behavioural model of a 4-bank, 2048-row, 256-column, 32-bit SDR SDRAM (simulation only), with timing checks.
// The minimum spacings (in clocks) are inputs so the bench can change them; the others are parameters. The defaults are decision F-34's figures at 112.5 MHz (8.889 ns):
// the envelope of two comparable 64 Mbit parts, ISSI IS42S32200L-6 and Winbond W9864G2JH-6 (tRAS 5, tWR 2, tRFC and tRC 7, tMRD 2 clocks; a refresh at least every 1,757 clocks), mark C:
// the die's own datasheet is not published (U), so these are about other dies. A violated command is not obeyed or returns garbage, and a bit is set in viol_mask.
// Data timing: a READ sampled at edge s puts its first word on dq_o after edge s + CL - 1 + m_dly (CL from the mode register), one word a clock, so a controller that
// samples at edge s + CL + m_dly sees it: m_dly = 0 is a chip whose data is ready at CL (review finding 1), 1 and 2 are chips (or clock phases) that deliver one
// or two clocks later. m_wlo..m_whi are the clock phase steps (psda) at which the data is good; outside them reads return the word with its bits flipped (a model of
// a phase window, nothing more; with m_wrap the good phases are m_wlo to 15 and 0 to m_whi, and m_hole (0 to 15) is one bad phase inside the window, which makes two runs;
// m_badb makes every read bad during sweep B (jobs 1 to 4), so that sweep B can disagree with sweep C). max_gap is the longest spacing between two refreshes after the start-up ones.
// Aged rows (decision F-35, a hypothesis (I) that only shows sweep H can catch what sweep A cannot): from phase 28 on (sweep H, the part of the tester that leaves rows idle), a row whose last ACTIVE was AGE_MIN
// or more clocks earlier is aged; an ACTIVE of an aged row needs max(m_trp, m_atrp) after the precharge and a READ or WRITE after it max(m_trcd, m_atrcd); a failure only because of age is violation
// bit 10 (tRP) or 11 (tRCD) and is treated as bits 1 and 2 are (not obeyed, garbage data). With m_atrcd = m_trcd and m_atrp = m_trp (the bench's default) nothing changes.
module sd_model #(parameter INIT_MIN=22000, TRAS_MIN=5, TWR_MIN=2, TRFC_MIN=7, TMRD_MIN=2, REF_MAXGAP=1757, AGE_MIN=400)(
  input clk, input cs_n, input ras_n, input cas_n, input we_n, input [10:0] a, input [1:0] ba, input [3:0] dqm, input [31:0] dq_i, output reg [31:0] dq_o,
  input [3:0] m_trcd, input [3:0] m_trp, input [3:0] m_atrcd, input [3:0] m_atrp, input [1:0] m_dly, input [3:0] m_wlo, input [3:0] m_whi, input m_wrap, input [4:0] m_hole, input m_badb, input [5:0] ph, input [3:0] psda, input fault_en, input [31:0] fault_addr, input [31:0] fault_mask,
  output reg [31:0] viol, output reg [15:0] viol_mask, output reg [31:0] nref, output reg [31:0] max_gap, output reg [2:0] mode_cl, output reg [2:0] mode_bl, output reg inited);
  reg [31:0] mem [0:2097151];
  reg [31:0] now = 0, t_ref = 0, t_mrs = 0, t_any_pre = 0;
  reg [3:0] open_b = 0; reg [10:0] brow [0:3]; reg [31:0] t_act [0:3]; reg [31:0] t_pre [0:3]; reg [31:0] t_wr [0:3];
  reg pv [0:15]; reg [31:0] pd [0:15];
  reg [31:0] r_act [0:8191]; reg r_v [0:8191]; reg [3:0] ag_b = 0; reg aged;     // the last ACTIVE of each row of each bank, and whether this bank's open row was aged when it was opened
  reg [3:0] ap_v = 0; reg [31:0] ap_t [0:3];       // auto-precharge pending per bank, and the clock it happens at
  reg seen_pre = 0; reg [3:0] nrefi = 0; reg first_cmd_seen = 0; reg [31:0] gapchk;
  wire good_phase = (m_wrap ? (psda >= m_wlo || psda <= m_whi) : (psda >= m_wlo && psda <= m_whi)) && ({1'b0, psda} != m_hole);
  integer i, k, n; reg [20:0] w; reg [31:0] dat; reg bad; reg [2:0] bl_n;
  initial begin viol = 0; viol_mask = 0; nref = 0; max_gap = 0; mode_cl = 3'd3; mode_bl = 3'd0; inited = 0; dq_o = 0;
    for (i = 0; i < 4; i = i + 1) begin t_act[i] = 0; t_pre[i] = 0; t_wr[i] = 0; brow[i] = 0; ap_t[i] = 0; end
    for (i = 0; i < 16; i = i + 1) begin pv[i] = 0; pd[i] = 0; end
    for (i = 0; i < 8192; i = i + 1) begin r_act[i] = 0; r_v[i] = 0; end end
  task flag(input integer bit_n); begin
`ifdef SD_DEBUG
    if (viol < 5) $display("model: violation bit %0d at %0d", bit_n, now);
`endif
    viol <= viol + 32'd1; viol_mask <= viol_mask | (16'd1 << bit_n); end endtask
  always @(posedge clk) begin
    now <= now + 32'd1;
    for (i = 0; i < 4; i = i + 1) if (ap_v[i] && now >= ap_t[i]) begin open_b[i] <= 1'b0; t_pre[i] <= ap_t[i]; ap_v[i] <= 1'b0; end      // an auto-precharge that is due
    // data out: shift the pipeline, then the READs of this edge add to it
    dq_o <= pv[1] ? pd[1] : 32'd0;
    for (i = 0; i < 15; i = i + 1) begin pv[i] <= pv[i+1]; pd[i] <= pd[i+1]; end
    pv[15] <= 1'b0;
    if (inited && now - t_ref > REF_MAXGAP && (now - t_ref) % REF_MAXGAP == 1) flag(8);
    if (!cs_n && !(ras_n && cas_n && we_n)) begin
      if (!first_cmd_seen) begin first_cmd_seen <= 1'b1; if (now < INIT_MIN) flag(6); end
      if (inited && now - t_mrs < TMRD_MIN && {ras_n, cas_n, we_n} != 3'b000) flag(7);
      case ({ras_n, cas_n, we_n})
        3'b011: begin   // ACTIVE
          if (!inited) flag(6);
          aged = r_v[{ba, a}] && (now - r_act[{ba, a}] >= AGE_MIN) && (ph >= 6'd28);
          if (open_b[ba]) flag(0);
          else if (now - t_pre[ba] < m_trp) flag(1);
          else if (aged && now - t_pre[ba] < m_atrp) flag(10);
          else if (now - t_ref < TRFC_MIN) flag(9);
          else begin open_b[ba] <= 1'b1; brow[ba] <= a; t_act[ba] <= now; ag_b[ba] <= aged; r_act[{ba, a}] <= now; r_v[{ba, a}] <= 1'b1; end
        end
        3'b101, 3'b100: begin   // READ, WRITE
          bad = 1'b0;
          if (!open_b[ba]) begin flag(0); bad = 1'b1; end
          else if (now - t_act[ba] < m_trcd) begin flag(2); bad = 1'b1; end
          else if (ag_b[ba] && now - t_act[ba] < m_atrcd) begin flag(11); bad = 1'b1; end
          w = {ba, brow[ba], a[7:0]};
          if (!we_n) begin
            if (!bad) begin
              dat = mem[w];
              if (!dqm[0]) dat[7:0] = dq_i[7:0]; if (!dqm[1]) dat[15:8] = dq_i[15:8]; if (!dqm[2]) dat[23:16] = dq_i[23:16]; if (!dqm[3]) dat[31:24] = dq_i[31:24];
              mem[w] <= dat; t_wr[ba] <= now;
            end
          end else begin
            bl_n = (mode_bl == 3'd3) ? 3'd7 : 3'd0;
            for (k = 0; k <= 7; k = k + 1) if (k <= bl_n) begin
              n = mode_cl + k - 1 + m_dly;
              w = {ba, brow[ba], a[7:3], a[2:0] ^ k[2:0]};
              dat = bad ? (32'hDEADBEEF ^ {11'd0, w}) : mem[w];
              if (!bad && fault_en && {11'd0, w} == fault_addr) dat = dat ^ fault_mask;
              if (!good_phase || (m_badb && ph >= 5'd1 && ph <= 5'd4)) dat = ~dat;
              pv[n] <= 1'b1; pd[n] <= dat;
            end
          end
          // READ or WRITE with auto-precharge (A10 = 1; F5, decision F-46: every access of the machine's controller is closed-page): the chip closes the bank itself, at the later of tRAS after
          // its ACTIVE and (a read) the next clock or (a write) tWR after the command, and the bank is then precharged as by a PRECHARGE at that clock (t_pre, for the next ACTIVE's tRP).
          if (a[10] && !bad) begin ap_v[ba] <= 1'b1; ap_t[ba] <= (t_act[ba] + TRAS_MIN > now + (we_n ? 1 : TWR_MIN)) ? t_act[ba] + TRAS_MIN : now + (we_n ? 1 : TWR_MIN); end
        end
        3'b010: begin   // PRECHARGE
          for (i = 0; i < 4; i = i + 1) if ((a[10] || ba == i) && open_b[i]) begin
            if (now - t_act[i] < TRAS_MIN) flag(3);
            if (t_wr[i] > t_act[i] && now - t_wr[i] < TWR_MIN) flag(4);
            open_b[i] <= 1'b0;
          end
          for (i = 0; i < 4; i = i + 1) if (a[10] || ba == i) t_pre[i] <= now;
          seen_pre <= 1'b1;
        end
        3'b001: begin   // AUTO REFRESH
          if (open_b != 4'b0) flag(5);
          else if (now - t_pre[0] < m_trp || now - t_pre[1] < m_trp || now - t_pre[2] < m_trp || now - t_pre[3] < m_trp) flag(1);
          if (now - t_ref < TRFC_MIN) flag(9);
          if (nref >= 2 && now - t_ref > max_gap) max_gap <= now - t_ref;
          t_ref <= now; nref <= nref + 32'd1;
        end
        3'b000: begin   // LOAD MODE REGISTER
          if (open_b != 4'b0) flag(5);
          mode_cl <= a[6:4]; mode_bl <= a[2:0]; t_mrs <= now;
          if (!inited && seen_pre && nref >= 2) inited <= 1'b1;
        end
        default: ;
      endcase
    end
  end
endmodule
