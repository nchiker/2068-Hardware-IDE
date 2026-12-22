// Ours (F5 part 7), MIT. The tape from the PC (F-50, F5_BRIEF.md part 7): TAP bytes arrive from the developer frames (ts_keys: tape_valid, tape_byte, tape_ready) and are kept in SDRAM bank 1 through the port's second user
// (t_req / t_we / t_addr[20:0] / t_wdata / t_done / t_q: byte address a is row a[20:10], column a[9:2], lane a[1:0]); the player plays them into EAR as the ROM loader's pulses (the simulator's player, core/tsrun/tape.js, is the
// reference: the test compares every edge). LEN is the number of bytes held, SUM their 16-bi sum (the report's LEN and SUM); 'playing' is the report's P.
// The player: a TAP is blocks of a 2-byte length n (low byte first) and n bytes; the first byte is the flag (below 128: a header, 8,063 pilot pulses; else 3,223). Intervals in T-states (8 machine clocks, a free-running counter
// that restarts at the first edge): pilot 2,168 each; sync 667 and 735; data MSB first, a bit is two intervals of 855 (0) or 1,710 (1); then 3,528 (the 1 ms tail) and the pause 3,524,472 (the 1 s pause less the tail), after
// which the next block's pilot follows at once. EAR is 1 when not playing; play starts with EAR 0 (the first edge), toggles at the end of every interval except the pause (the level is 0 through it), and goes back to 1 at the end of the
// last pause. ev_play starts at the first byte of the block that was playing (or the first block after the end or a clear); ev_stop and a machine reset (mrst) stop, with EAR 1; ev_clr empties the tape.
// How it runs: a generator produces the next interval one interval ahead (during the one being timed: the shortest is 667 T-states, 5,336 clocks, against about 100 clocks of SDRAM access) and the timer takes it at the edge, so the
// intervals add up without drift. The second user is shared: a read of the player first, else the write of a received byte; tape_ready is low while a received byte waits for its write.
// A TAP whose block runs past LEN, or an empty block (n = 0), ends the tape at that block (the simulator refuses such a file when it is inserted). 1 MB at most; bytes beyond are dropped.
// PAUSE is a parameter only for the bench (the real value is the default).
// FPGA: a byte fetcher, a block-length counter, a pulse timer, a 24-bi address and length, a 16-bi sum: about 250 cells, no block RAM (guess, not designed past this module).
module ts_tape #(parameter PAUSE = 3524472)(
  input clk, input mrst, input ev_clr, input ev_play, input ev_stop,
  input tape_valid, input [7:0] tape_byte, output tape_ready,
  output reg t_req, output reg t_we, output reg [20:0] t_addr, output reg [7:0] t_wdata, input t_done, input [7:0] t_q,
  output ear, output reg [21:0] len, output reg [15:0] sum, output reg playing);
  localparam [21:0] FULL = 22'h100000;          // 1 MB: the SCLD 2's video memory starts at 1 MB of the same SDRAM bank (F-141)
  // ---- the second user: one job at a time
  reg jbusy = 1'b0, jwr = 1'b0, dprev = 1'b0; reg rd_go = 1'b0; reg [20:0] rd_addr = 21'd0; reg rd_ack = 1'b0; reg [7:0] rd_data = 8'd0;
  reg wbusy = 1'b0; reg [7:0] wbyte = 8'd0; reg [20:0] waddr = 21'd0; reg wr_issued = 1'b0;
  assign tape_ready = !wbusy;                          // bytes past FULL are taken and dropped, so the frame parser never stalls on a full tape
  // ---- the generator (one interval ahead) and the timer
  localparam [2:0] P_PILOT = 3'd0, P_S1 = 3'd1, P_S2 = 3'd2, P_DATA = 3'd3, P_TAIL = 3'd4, P_PAUSE = 3'd5, P_NEXT = 3'd6;
  localparam [3:0] GS_IDLE = 4'd0, GS_RUN = 4'd1, GS_PF = 4'd2, GS_PFW = 4'd3, GS_EMIT = 4'd4, GS_H0W = 4'd6, GS_H1W = 4'd8, GS_H2W = 4'd10, GS_HF = 4'd11;
  reg [2:0] gp = P_NEXT; reg [3:0] gs = GS_IDLE;
  reg [21:0] blkstart = 22'd0, nbs = 22'd0, rp = 22'd0; reg [15:0] bl = 16'd0, nn = 16'd0; reg [7:0] cur = 8'd0, nxt = 8'd0, flag = 8'd0; reg [2:0] bi = 3'd0; reg half = 1'b0; reg [13:0] gcnt = 14'd0;
  reg [21:0] nd = 22'd1; reg nsil = 1'b0, nfin = 1'b0, ndv = 1'b0, pf = 1'b0, starting = 1'b0;
  reg [21:0] tt = 22'd1; reg ld_sil = 1'b0; reg lvl = 1'b0; reg [2:0] sub = 3'd0;
  initial begin t_req = 1'b0; t_we = 1'b0; t_addr = 21'd0; t_wdata = 8'd0; len = 22'd0; sum = 16'd0; playing = 1'b0; end
  assign ear = playing ? lvl : 1'b1;
  wire [21:0] pos_end = nbs + 22'd2 + {6'd0, nn};
  wire stop = ev_stop || mrst || ev_clr;
  always @(posedge clk) begin
    t_req <= 1'b0; rd_ack <= 1'b0;
    if (!jbusy) begin
      dprev <= t_done;
      if (rd_go) begin t_we <= 1'b0; t_addr <= rd_addr; t_req <= 1'b1; jbusy <= 1'b1; jwr <= 1'b0; rd_go <= 1'b0; end
      else if (wbusy && !wr_issued) begin t_we <= 1'b1; t_addr <= waddr; t_wdata <= wbyte; t_req <= 1'b1; jbusy <= 1'b1; jwr <= 1'b1; wr_issued <= 1'b1; end
    end else if (t_done != dprev) begin
      jbusy <= 1'b0; dprev <= t_done;
      if (jwr) begin wbusy <= 1'b0; wr_issued <= 1'b0; end else begin rd_data <= t_q; rd_ack <= 1'b1; end
    end
    // a received byte
    if (tape_valid && tape_ready && len != FULL) begin wbyte <= tape_byte; waddr <= len[20:0]; wbusy <= 1'b1; wr_issued <= 1'b0; len <= len + 22'd1; sum <= sum + {8'd0, tape_byte}; end
    if (ev_clr) begin len <= 22'd0; sum <= 16'd0; end
    if (stop) begin
      playing <= 1'b0; starting <= 1'b0; gs <= GS_IDLE; ndv <= 1'b0; nbs <= ev_clr ? 22'd0 : blkstart; if (ev_clr) blkstart <= 22'd0;
    end else begin
      if (ev_play && !playing && !starting && !jbusy && len != 22'd0) begin starting <= 1'b1; gp <= P_NEXT; ndv <= 1'b0; gs <= GS_RUN; end
      // the timer: a T-state is 8 clocks
      sub <= sub + 3'd1;
      if (starting && ndv && gs == GS_IDLE) begin       // the first edge: EAR falls, the timer starts
        starting <= 1'b0; playing <= 1'b1; lvl <= 1'b0; sub <= 3'd0; tt <= nd; ld_sil <= nsil; ndv <= 1'b0; gs <= GS_RUN;
      end else if (playing && sub == 3'd7) begin
        if (tt != 22'd1) tt <= tt - 22'd1;
        else if (ndv && nfin) begin playing <= 1'b0; ndv <= 1'b0; gs <= GS_IDLE; nbs <= 22'd0; blkstart <= 22'd0; end       // the end of the last pause: the tape is at its start again
        else if (ndv) begin
          if (!ld_sil) lvl <= ~lvl;
          tt <= nd; ld_sil <= nsil; ndv <= 1'b0; gs <= GS_RUN;
        end
      end
      // the generator
      case (gs)
        GS_RUN: begin
          pf <= 1'b0; nsil <= 1'b0; nfin <= 1'b0;
          case (gp)
            P_PILOT: begin nd <= 22'd2168; gcnt <= gcnt - 14'd1; if (gcnt == 14'd1) gp <= P_S1; gs <= GS_EMIT; end
            P_S1: begin nd <= 22'd667; gp <= P_S2; gs <= GS_EMIT; end
            P_S2: begin nd <= 22'd735; gp <= P_DATA; bi <= 3'd0; half <= 1'b0; gs <= GS_EMIT; end
            P_DATA: begin
              nd <= cur[7] ? 22'd1710 : 22'd855;
              if (!half) begin half <= 1'b1; if (bi == 3'd0 && bl > 16'd1) begin rd_addr <= rp[20:0]; rp <= rp + 22'd1; gs <= GS_PF; end else gs <= GS_EMIT; end
              else begin
                half <= 1'b0; bi <= bi + 3'd1; cur <= {cur[6:0], 1'b0}; gs <= GS_EMIT;
                if (bi == 3'd7) begin if (bl == 16'd1) gp <= P_TAIL; else begin bl <= bl - 16'd1; cur <= nxt; end end
              end
            end
            P_TAIL: begin nd <= 22'd3528; gp <= P_PAUSE; gs <= GS_EMIT; end
            P_PAUSE: begin nd <= PAUSE; nsil <= 1'b1; gp <= P_NEXT; gs <= GS_EMIT; end
            default: begin   // P_NEXT: the next block's header, or the end of the tape
              if (nbs + 22'd2 >= len) begin nfin <= 1'b1; nd <= 22'd1; gs <= GS_EMIT; end
              else begin rd_addr <= nbs[20:0]; rd_go <= 1'b1; gs <= GS_H0W; end
            end
          endcase
        end
        GS_PF: begin rd_go <= 1'b1; gs <= GS_PFW; end
        GS_PFW: if (rd_ack) begin nxt <= rd_data; gs <= GS_EMIT; end
        GS_H0W: if (rd_ack) begin nn[7:0] <= rd_data; rd_addr <= nbs[20:0] + 21'd1; rd_go <= 1'b1; gs <= GS_H1W; end
        GS_H1W: if (rd_ack) begin nn[15:8] <= rd_data; rd_addr <= nbs[20:0] + 21'd2; rd_go <= 1'b1; gs <= GS_H2W; end
        GS_H2W: if (rd_ack) begin flag <= rd_data; gs <= GS_HF; end
        GS_HF: begin
          if (nn == 16'd0 || pos_end > len) begin nfin <= 1'b1; nd <= 22'd1; gs <= GS_EMIT; end
          else begin
            blkstart <= nbs; nbs <= pos_end; rp <= nbs + 22'd3; bl <= nn; cur <= flag; gcnt <= (flag < 8'd128) ? 14'd8063 : 14'd3223; gp <= P_PILOT; gs <= GS_RUN;
          end
        end
        GS_EMIT: begin ndv <= 1'b1; gs <= GS_IDLE; end
        default: ;
      endcase
    end
  end
endmodule
