// Ours (connected stage C1, fpga/SCLD2_CONNECT_BRIEF.md 3.1 and 3.3, decisions F-144, F-143), MIT. The SCLD 2 registers the engine's front does not have: $40 (version 2), $42/$43 (the palette entry and its parts),
// $44 (6 video banks), $48 (the video window's bank, 0-58), $49 (64 RAM banks), $65 (frames since reset), $66/$67 (the line of 262; reading $66 holds the high bit for $67). Every other register reads 0 and ignores writes
// (core/scld2.js read/write; docs/SCLD2_REGISTERS.md "General rules"). The palette RAM is outside (scld2_pal: write port pal_we/pal_wa/pal_wd, read port pal_ra/pal_rq of the entry); a $43 write is a read-modify-write
// of the entry in pal_rq (valid a clock after the entry changes, so accesses must be 4 or more clocks apart, as an I/O cycle always is).
// Access protocol (as scld2_front): an access is performed in the clock cpu_req is high and cpu_ack is high; cpu_wait is high while it is held. $42/$43 are held while the reset loader runs (the 256 clocks after rst
// that write JS's defaultColour(n) into every entry: entries 0-15 the stock colours, n from 16 as RRRGGGBB scaled round(v * 255 / 7) for red and green and b * 85 for blue). rst is the machine's reset or the start-up
// door's strobe (brief 3.1). frame_tick is one clock a frame (the chip's tick: $65 counts it, with interrupts off too), line is the video counter's line 0-261 at the access (R2's first tick, supplied by the caller).
// FPGA: about 41 flops (entry 8, part 2, bank 6, frame 8, held 1, loader 9, wait/we/wa/wd registered), one 8-bit and one 9-bit counter, the 3:1 merge, the read choice over 9 registers and the loader's colour function;
// the palette RAM is two block RAM outside (scld2_pal). Not designed: how the caller places the access in R2 (C4).
module scld2_regs (
  input clk, input rst,
  input cpu_req, input cpu_we, input [5:0] cpu_reg, input [7:0] cpu_wdata,
  output cpu_ack, output cpu_wait, output reg [7:0] cpu_rdata,
  input frame_tick, input [8:0] line,
  output [5:0] wbase,
  output reg pal_we, output reg [7:0] pal_wa, output reg [23:0] pal_wd, output [7:0] pal_ra, input [23:0] pal_rq
);
  reg [7:0] entry; reg [1:0] part; reg [5:0] wb; reg [7:0] frames; reg held_hi; reg [8:0] ld;
  wire loading = ~ld[8];
  wire is42 = cpu_reg == 6'h02, is43 = cpu_reg == 6'h03;
  wire hold = cpu_req & loading & (is42 | is43);
  assign cpu_wait = hold;
  assign cpu_ack = cpu_req & ~hold;
  wire we = cpu_we, rd = ~cpu_we;
  assign wbase = wb; assign pal_ra = entry;
  // the part of the entry the next $43 touches (0 red, 1 green, 2 blue), read from the entry's current word
  wire [7:0] pbyte = (part == 2'd0) ? pal_rq[23:16] : (part == 2'd1) ? pal_rq[15:8] : pal_rq[7:0];
  always @* begin
    case (cpu_reg)
      6'h00: cpu_rdata = 8'd2;
      6'h02: cpu_rdata = entry;
      6'h03: cpu_rdata = pbyte;
      6'h04: cpu_rdata = 8'd6;
      6'h08: cpu_rdata = {2'd0, wb};
      6'h09: cpu_rdata = 8'd64;
      6'h25: cpu_rdata = frames;
      6'h26: cpu_rdata = line[7:0];
      6'h27: cpu_rdata = {7'd0, held_hi};
      default: cpu_rdata = 8'd0;
    endcase
  end
  // the colours a reset gives (core/scld2.js defaultColour)
  function [7:0] scale7(input [2:0] v);
    case (v)
      3'd0: scale7 = 8'd0;   3'd1: scale7 = 8'd36;  3'd2: scale7 = 8'd73;  3'd3: scale7 = 8'd109;
      3'd4: scale7 = 8'd146; 3'd5: scale7 = 8'd182; 3'd6: scale7 = 8'd219; default: scale7 = 8'd255;
    endcase
  endfunction
  function [23:0] defcol(input [7:0] n);
    reg [7:0] v;
    begin
      v = n[3] ? 8'd255 : 8'd205;
      if (n < 8'd16) defcol = {n[1] ? v : 8'd0, n[2] ? v : 8'd0, n[0] ? v : 8'd0};
      else defcol = {scale7(n[7:5]), scale7(n[4:2]), (n[1:0] == 2'd0) ? 8'd0 : (n[1:0] == 2'd1) ? 8'd85 : (n[1:0] == 2'd2) ? 8'd170 : 8'd255};
    end
  endfunction
  wire pw = cpu_ack & we & is43;
  wire [23:0] merged = (part == 2'd0) ? {cpu_wdata, pal_rq[15:0]} : (part == 2'd1) ? {pal_rq[23:16], cpu_wdata, pal_rq[7:0]} : {pal_rq[23:8], cpu_wdata};
`ifdef PLANT_PALSTEP
  wire [1:0] last_part = 2'd1;                             // bench-only fault: the entry steps after green
`else
  wire [1:0] last_part = 2'd2;
`endif
  always @(posedge clk) begin
    pal_we <= 1'b0;
    if (rst) begin
      entry <= 8'd0; part <= 2'd0; wb <= 6'd0; frames <= 8'd0; held_hi <= 1'b0; ld <= 9'd0;
    end else begin
      if (loading) begin pal_we <= 1'b1; pal_wa <= ld[7:0]; pal_wd <= defcol(ld[7:0]); ld <= ld + 9'd1; end
      if (frame_tick) frames <= frames + 8'd1;
      if (cpu_ack) begin
        if (we) begin
          if (is42) begin entry <= cpu_wdata; part <= 2'd0; end
          if (cpu_reg == 6'h08 && cpu_wdata <= 8'd58) wb <= cpu_wdata[5:0];
        end
        if (rd && cpu_reg == 6'h26) held_hi <= line[8];
        if (is43) begin                                      // a $43 read or write: the entry's part, then the next
          if (we) begin pal_we <= 1'b1; pal_wa <= entry; pal_wd <= merged; end
          if (part == last_part) begin part <= 2'd0; entry <= entry + 8'd1; end else part <= part + 2'd1;
        end
      end
    end
  end
endmodule
