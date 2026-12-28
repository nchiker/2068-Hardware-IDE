// Ours (fpga/SCREEN_LINK_REVIEW.md and SCREEN_LINK_PART2.md, decisions F-231, F-236), MIT. The screen watch: register $45 and, in picture modes 1 to 6, what stock programs write to the stock screen is drawn into the
// picture by the engine's command 10, as core/scld2.js viewCell. ts_mem's hook gives every write of the display RAM (CPU and DMA), one clock after it; cells are marked in a block RAM; a sweep walks the
// marked rows, clears each mark, reads the cell's 8 bitmap bytes and colour byte through the display RAM's port B (free phases only), puts them in a 16-byte parameter bank and starts command 10
// (parameters 16 to 28 of the engine come from this bank). A sweep starts once a frame, at once after watch-on and a mode write ("all"), and on demand before a command, $47, $83, $84 and a DMA that
// touches video memory; flush_wait holds those until nothing is marked. A change of the view ($58-$5A) starts a whole redraw (view_wr, as mode_wr).
// The view's scale ($5A: bit 0 twice as wide, bit 1 twice as tall) makes a stock cell 1, 2 or 4 runs of command 10, one picture cell each: each run fetches the cell again and doubles on the way into the
// parameter bank (rows twice, bits twice); the mark is cleared once, before the first run. In modes 3 to 6 window 0 is the whole picture, so the view ($58, $59) is added here; in modes 1 and 2 the engine adds it.
// Registers: $45 bits 0 watch, 2 video ROM (stored only), 3 hold (writes are not marked); only these read back. 0 after reset and NEW (rst).
// FPGA: 1 block RAM (768 x 1 of it used), 16 x 8 of LUT RAM, about 120 flops, a 10-bit cell counter, a 9-bit adder. Nothing outside the chip.
module scld2_watch (
  input clk, input rst, input [2:0] mode, input mode_wr,
  // $45
  input cpu_wr45, input [7:0] cpu_wdata, output [7:0] link_o,
  // the hook (ts_mem): a byte written to the display RAM, address within its 16K
  input hk_we, input [13:0] hk_a,
  input [7:0] view_left, input [7:0] view_top, input [1:0] view_scale, input view_wr,
  input frame_tick, input demand, input mv_vid,
  // the engine: its real busy, the window sweep, the record clear, and accesses a start must not meet
  input busy, input sweeping, input r_hold, input block, output int_start,
  input [3:0] p_idx, output [7:0] p_q,
  // the display RAM's port B
  output v_req, output [12:0] v_addr, input v_take, input [7:0] v_q,
  output flush_wait,       // marks pending or a sweep running: commands wait
  output mark_o,           // SC3: the hook marks a cell this clock
  output sw_act,           // a sweep runs, or a whole redraw or the frame's sweep is due: the CPU's "busy"
  output dma_busy          // for the DMA: as flush_wait, but not the marks its own writes make (dv_open)
);
  reg [3:0] link = 4'd0;
  assign link_o = {4'd0, link};
  wire stock = mode != 3'd0;
  wire stock_size = mode == 3'd1 || mode == 3'd2;       // the stock screen's size: there the engine adds the view
  wire watching = link[0] && stock;
`ifdef PLANT_HOLD
  wire held = 1'b0;                                        // planted fault (bench only): the hold bit is ignored
`else
  wire held = link[3];
`endif
  // ---- the mark
  wire hk_hit = hk_we && hk_a < 14'h1B00 && watching && !held;
  wire [9:0] hk_cell = (hk_a[12:11] == 2'b11) ? hk_a[9:0] : {hk_a[12:11], hk_a[7:5], hk_a[4:0]};
  wire [4:0] hk_row = hk_cell[9:5];
  assign mark_o = hk_hit;

  localparam [2:0] S_IDLE = 3'd0, S_MARK = 3'd1, S_TEST = 3'd2, S_CLR = 3'd3, S_FETCH = 3'd4, S_PARAM = 3'd5, S_START = 3'd6, S_RUN = 3'd7;
  reg [2:0] st = S_IDLE;
  reg any = 1'b0, all = 1'b0, fr = 1'b0, w_all = 1'b0, dv_open = 1'b0;
  reg [4:0] first = 5'd0, last = 5'd0, w_last = 5'd0;
  reg [9:0] cell_n = 10'd0;
  reg [3:0] fi = 4'd0, tki = 4'd0; reg tk = 1'b0; reg sx = 1'b0, sy = 1'b0; reg [2:0] pj = 3'd0; reg [7:0] attr = 8'd0;
  wire walking = st != S_IDLE;

  wire view_bad = stock_size && ((view_left[7:5] != 3'd0) || (view_top[7:5] != 3'd0));       // JS: in modes 1 and 2 a view of 32 or more draws nothing
  // ---- the runs of a cell: across (sx), then down (sy)
  wire wide = view_scale[0], tall = view_scale[1];
`ifdef PLANT_HALF
  wire fx = 1'b0;                                          // planted fault (bench only): the doubled column's second half draws the first
`else
  wire fx = sx;
`endif
`ifdef PLANT_TALL
  wire fy = 1'b0;                                          // planted fault (bench only): the doubled row's second half draws the first
`else
  wire fy = sy;
`endif
  wire last_run = (sx || !wide) && (sy || !tall);
  // the picture cell of a run, and in modes 3 to 6 the view added to it (one adder, the column in pj 0, the row in pj 1); a sum of 64 or more would wrap in the parameter byte: the run is skipped
  wire [8:0] at_c = wide ? {3'd0, cell_n[4:0], sx} : {4'd0, cell_n[4:0]};
  wire [8:0] at_r = tall ? {3'd0, cell_n[9:5], sy} : {4'd0, cell_n[9:5]};
  wire [8:0] at_sum = (pj == 3'd0 ? at_c : at_r) + (stock_size ? 9'd0 : {1'b0, pj == 3'd0 ? view_left : view_top});
`ifdef PLANT_NOSKIP
  wire at_off = 1'b0;                                      // planted fault (bench only): a sum past the picture wraps in the byte
`else
  wire at_off = !stock_size && at_sum[8:6] != 3'd0;
`endif
  wire at_end = cell_n == (w_all ? 10'd767 : {w_last, 5'd31});

  // ---- the marks: one write port (the hook first, the walker's clear waits), one read port
  (* syn_ramstyle = "block_ram" *) reg mk [0:1023] /* synthesis syn_ramstyle = "block_ram" */;
  reg mk_q = 1'b0;
`ifdef PLANT_CLRLATE
  // planted fault (bench only): the mark is cleared after the bytes are read; for cell 0 4,095 clocks after, so that a program's write meets the gap
  reg [11:0] cl = 12'd0; wire late_ok = cell_n != 10'd0 || &cl; always @(posedge clk) cl <= st == S_PARAM && pj == 3'd0 ? cl + 12'd1 : 12'd0;
  wire clr_req = st == S_PARAM && pj == 3'd0 && late_ok;
`else
  wire clr_req = st == S_CLR;
`endif
  wire mk_we = hk_hit || clr_req;
  wire [9:0] mk_wa = hk_hit ? hk_cell : cell_n;
  always @(posedge clk) if (mk_we) mk[mk_wa] <= hk_hit;
  always @(posedge clk) mk_q <= mk[cell_n];
  integer i;
  initial for (i = 0; i < 1024; i = i + 1) mk[i] = 1'b0;

  // ---- the parameter bank
  reg [7:0] wp [0:15];
  wire [7:0] pval = (pj == 3'd0 || pj == 3'd1) ? at_sum[7:0] : (pj == 3'd2) ? {5'd0, attr[2:0]} : (pj == 3'd3) ? {5'd0, attr[5:3]} : {4'd0, attr[7], attr[6], 2'b00};
  wire wp_we = tk ? !tki[3] : st == S_PARAM;
  wire [3:0] wp_wa = tk ? {1'b0, tki[2:0]} : {1'b1, pj};
  wire [3:0] half = fx ? v_q[3:0] : v_q[7:4];
  wire [7:0] wp_wd = !tk ? pval : wide ? {{2{half[3]}}, {2{half[2]}}, {2{half[1]}}, {2{half[0]}}} : v_q;
  always @(posedge clk) if (wp_we) wp[wp_wa] <= wp_wd;
  assign p_q = wp[p_idx];
  initial for (i = 0; i < 16; i = i + 1) wp[i] = 8'd0;

  // ---- the display RAM: 8 rows of the bitmap, then the colour byte
  assign v_req = st == S_FETCH && fi < 4'd9;
  wire [2:0] frow = tall ? {fy, fi[2:1]} : fi[2:0];       // twice as tall: each source row is asked twice
  assign v_addr = fi[3] ? {3'b110, cell_n} : {cell_n[9:8], frow, cell_n[7:0]};

  assign int_start = st == S_START && !busy && !sweeping && !r_hold && !block && !mode_wr;

  // ---- flush, busy, the video DMA
`ifdef PLANT_NOFLUSH
  assign flush_wait = 1'b0;                                // planted fault (bench only): commands do not wait for the marked cells
`else
  assign flush_wait = walking || any || all;
`endif
`ifdef PLANT_FRWAIT
  assign sw_act = walking || all;                          // planted fault (bench only): the frame's sweep, held back by the engine's debt, is not seen by $5C and the view writes
`else
  assign sw_act = walking || all || (fr && any);           // the frame's sweep too: it can be held back while the engine still owes time (run low, busy high)
`endif
`ifdef PLANT_DMAFLUSH
  assign dma_busy = walking;                               // planted fault (bench only): the DMA does not wait for marked cells
  wire dv_dem = 1'b0;
`else
  assign dma_busy = walking || ((any || all) && !dv_open);
  wire dv_dem = mv_vid && !dv_open;
`endif
  always @(posedge clk) if (rst) dv_open <= 1'b0; else dv_open <= mv_vid && (dv_open || !(busy || dma_busy));

  wire start_w = st == S_IDLE && watching && !dv_open && !busy && (all || (fr && any) || ((demand || dv_dem) && any));

  // the next run of this cell (fetched again), or the next cell
  task step_on;
    begin
      if (!last_run) begin
        st <= S_FETCH; fi <= 4'd0;
        if (!sx && wide) sx <= 1'b1; else begin sx <= 1'b0; sy <= 1'b1; end
      end else begin
        sx <= 1'b0; sy <= 1'b0;
        if (at_end) st <= S_IDLE; else begin st <= S_MARK; cell_n <= cell_n + 10'd1; end
      end
    end
  endtask

  always @(posedge clk) begin
    if (rst) begin
      link <= 4'd0; st <= S_IDLE; any <= 1'b0; all <= 1'b0; fr <= 1'b0; tk <= 1'b0;
    end else begin
      tk <= v_take;
      if (v_take) begin tki <= fi; fi <= fi + 4'd1; end
      if (frame_tick && any) fr <= 1'b1;
      case (st)
        S_IDLE: if (start_w) begin
`ifndef PLANT_RUNKEEP
          sx <= 1'b0; sy <= 1'b0;
`endif
          st <= S_MARK; w_all <= all; w_last <= last; cell_n <= all ? 10'd0 : {first, 5'd0};
          any <= 1'b0; all <= 1'b0; fr <= 1'b0;
        end
        S_MARK: st <= S_TEST;
        S_TEST: if (w_all || mk_q) begin
`ifdef PLANT_CLRLATE
            st <= view_bad ? S_PARAM : S_FETCH; fi <= 4'd0; pj <= 3'd0;
`else
            st <= S_CLR;
`endif
          end else if (at_end) st <= S_IDLE;
          else begin st <= S_MARK; cell_n <= cell_n + 10'd1; end
        S_CLR: if (!hk_hit) begin
`ifndef PLANT_RUNKEEP
          sx <= 1'b0; sy <= 1'b0;                          // P1: every cell starts at its first run
`endif
          if (!view_bad) begin st <= S_FETCH; fi <= 4'd0; end
          else if (at_end) st <= S_IDLE;
          else begin st <= S_MARK; cell_n <= cell_n + 10'd1; end
        end
        S_FETCH: if (tk && tki[3]) begin attr <= v_q; st <= S_PARAM; pj <= 3'd0; end
        S_PARAM:
`ifdef PLANT_CLRLATE
          if (pj == 3'd0 && !late_ok) ;
          else if (pj == 3'd0 && (hk_hit || view_bad)) begin
            if (!hk_hit) begin if (at_end) st <= S_IDLE; else begin st <= S_MARK; cell_n <= cell_n + 10'd1; end end
          end else
`endif
          if ((pj == 3'd0 || pj == 3'd1) && at_off) step_on();      // off the picture: the next run
          else if (pj == 3'd4) st <= S_START; else pj <= pj + 3'd1;
        S_START: if (int_start) st <= S_RUN;
        S_RUN: if (!busy) step_on();
      endcase
      // a mark, after the sweep's start has taken the rows: it belongs to the next sweep
      if (hk_hit) begin
        any <= 1'b1;
        first <= (any && !start_w && first < hk_row) ? first : hk_row;
        last <= (any && !start_w && last > hk_row) ? last : hk_row;
      end
      if (!watching) begin any <= 1'b0; all <= 1'b0; fr <= 1'b0; end      // watch off, or a mode without it: the marks are dropped, a sweep running ends by itself
      if (cpu_wr45) begin
        link <= cpu_wdata[3:0] & 4'b1101;
        if (!cpu_wdata[0]) begin any <= 1'b0; all <= 1'b0; fr <= 1'b0; end
        else if (!link[0]) all <= 1'b1;
      end
      if (mode_wr || view_wr) begin                        // the walker stops; with the watch on, the whole view of the new mode or place (dropped next clock if it has none)
        st <= S_IDLE; tk <= 1'b0; any <= 1'b0; fr <= 1'b0; all <= link[0];
      end
    end
  end
endmodule
