// Ours (F9 part 2), MIT. The DMA's front (F9_BRIEF.md 2.3; F-83): the registers $F0-$F3 (reached through the pair $27/$2F), the descriptor, the checks of core/dma.js refused() in its order, left / MORE / ERROR,
// stop, the go count. clk_mach only. ONE shared 25-bit adder and a small sequencer do every sum (target + length, source + length, left - n): the movers of part 4 use the same adder.
// Part 2 has no movers: a go with something to move only takes n off `left` (as JS does at once) and sets MORE; nothing is copied and nobody is held. Part 4 puts the moving behind `mv_start`.
// The go itself is decoded in ts_machine at phase 0 of the first I/O row (R2) of the OUT that writes $01 to $F1 (`go`, one tick: the JS device tick); the register write at R3 (`w`) handles every other write.
// The checks run in the sequencer (about 8 clocks) and are done before the CPU can read a register (R2 and R3 are 16 clocks).
// R3b: place 2 is video memory (512K, the SDRAM's bank 1 from byte $100000), there when the SCLD 2 is (vid_on); a go that reads or writes it waits until the drawing engine is free (eng_busy), as core/dma.js's freeAt.
// Registers: $F0 reads 1; $F1 reads {6'b0, ERROR, MORE}; $F2 the index; $F3 the descriptor byte at the index, captured at the start of the read (io_rd_start) because T80 takes the byte at the edge that ends R3;
// the index steps at io_rd_take. Bytes 0-11 are flip-flops (96), byte 12 reads the error code, bytes 13-15 `left`; $F4-$FF read 0. Writes to bytes 12-15 do nothing (index steps). A write to bytes 0-11 drops a transfer in progress.
// Part 4b: the movers are ts_dma_mv (instantiated here), started from S_L.
// FPGA: about 150 flops, one 25-bit adder, a 4-bit index incrementer, a 16-bit go counter; no RAM. (Not designed beyond this file and its Gowin trial: fpga/figures/f9-memory-dma.md.)
module ts_dma (
  input  clk, input clr, input on,
  input  [2:0] ph, input tick,
  input  [7:0] sel, input w, input [7:0] wd, input go, input io_rd_start, input io_rd_take, input is2F,
  output [7:0] q, output hit,
  // the report and part 4
  output reg [15:0] n_go, output [23:0] left_o, output [7:0] err_o,
  output busy,
  input vid_on, input eng_busy,                                           // R3b: video memory is a place (the SCLD 2 is fitted); the drawing engine is busy (a go that touches video waits for it)
  input sc_on,                                                            // connected stage (SC8, F-212): an SCLD 2 mode is on (ts_dma_mv's late flag)
  output mv_busy_o,                                                       // connected stage (F-154 (3)): the movers are still copying (the DMA hold waits for them in mode 4)
  output mv_vid_o,                                                        // R3b: the piece being copied touches video memory (the hold then waits for the movers in every mode)
  output mv_left_o,                                                       // W1: the movers have something not yet issued to the port (the DMA hold's guard above 1x)
  output ghv, output [12:0] gn,                                          // F10 (F-98): what the go latches, combinational and valid at the go's tick: this go moves something (ghv) and how many bytes in its piece (gn, 1..4096): ts_contend makes the hold and the pause from them
  // part 4b: the movers (ts_dma_mv): the SDRAM word jobs (ts_sdram_port), port A of the display RAM (ts_mem), and the two flags the bench reads (late, bad: both stay 0)
  output d_rd, output d_wr, output [1:0] d_bank, output [20:0] d_addr, output [31:0] d_wword, output [3:0] d_wmask, input [31:0] d_q, input d_ok, input slot_want, input fast, input fast8, input d_busy, output [1:0] d_mode,
  output dp_use, output dp_we, output [13:0] dp_addr, output [7:0] dp_din, input [7:0] dp_q, output mv_late, output mv_bad
);
  reg [7:0] d [0:11];                                     // descriptor bytes 0-11 (flip-flops; the index selects by a multiplexer)
  reg [1:0] err; reg [23:0] left; reg more; reg [3:0] index; reg [7:0] rd_q;
  integer i;
  initial begin for (i = 0; i < 12; i = i + 1) d[i] = 8'd0; err = 2'd0; left = 24'd0; more = 1'b0; index = 4'd0; rd_q = 8'd0; n_go = 16'd0; end
  assign left_o = left; assign err_o = {6'd0, err};

  // ---- the registers: the read side
  wire in_f = sel[7:4] == 4'hF;
  assign hit = on && in_f && sel[3:2] == 2'b00;           // $F0-$F3; $F4-$FF read 0 (the gateway's default)
  reg [7:0] cur;                                          // the descriptor byte at the index
  always @* begin
    case (index)
      4'd12: cur = {6'd0, err};
      4'd13: cur = left[7:0];
      4'd14: cur = left[15:8];
      4'd15: cur = left[23:16];
      default: cur = d[index[3:0] < 4'd12 ? index : 4'd0];
    endcase
  end
  reg [7:0] rq;
  always @* case (sel[1:0]) 2'd0: rq = 8'h01; 2'd1: rq = {6'd0, err != 2'd0, more}; 2'd2: rq = {4'd0, index}; default: rq = rd_q; endcase
  assign q = hit ? rq : 8'h00;

  // ---- the descriptor fields
  wire [7:0] sp = d[0], tp = d[4], kept = d[11];
  wire [23:0] source = {d[3], d[2], d[1]}, target = {d[7], d[6], d[5]}, length = {d[10], d[9], d[8]};
  wire fill = sp == 8'd4;
  // place 0: 64K; place 1: 224 banks of 8K = $1C0000; place 2: video memory, 512K. Anything else has no size (an unknown place).
  wire t_ok = tp == 8'd0 || tp == 8'd1 || (tp == 8'd2 && vid_on), s_ok = sp == 8'd0 || sp == 8'd1 || (sp == 8'd2 && vid_on);
  wire t_big = tp == 8'd0 ? (target[23:16] != 8'd0) : tp == 8'd2 ? (target[23:19] != 5'd0) : (target >= 24'h1C0000);                // target >= size(target place)
  wire s_big = sp == 8'd0 ? (source[23:16] != 8'd0) : sp == 8'd2 ? (source[23:19] != 5'd0) : (source >= 24'h1C0000);
  wire e1_pre = kept != 8'd0 || !t_ok || t_big || (!fill && (!s_ok || s_big));                // error 1
  // ---- the shared adder: sum = a + b (sub = 0) or a - b (sub = 1), 25 bits
  reg [24:0] ra, rb; reg sub;
  wire [24:0] sum = sub ? ra - rb : ra + rb;
  wire [24:0] t_size = tp == 8'd0 ? 25'h010000 : tp == 8'd2 ? 25'h080000 : 25'h1C0000, s_size = sp == 8'd0 ? 25'h010000 : sp == 8'd2 ? 25'h080000 : 25'h1C0000;
  // ---- the sequencer
  localparam S_IDLE = 4'd0, S_E1 = 4'd1, S_T = 4'd2, S_T2 = 4'd3, S_S = 4'd4, S_S2 = 4'd5, S_FIN = 4'd6, S_L = 4'd7, S_L2 = 4'd8;
  reg [3:0] st; reg e2, e1; reg nt;
  // F10 (F-98): the checks of refused() (F-83's order) and the sums the movers need run after every write to descriptor bytes 0-11 (and after reset), not at the go: the go then takes the latched result in one clock and the hold can be made at the go's tick.
  // pre_pend: a check is due; e1, e2: the latched result of the descriptor as it stands (the movers capture the sums in S_T and S_S, as before). The next OUT to $2F is at least 11 T-states away (22 ticks at 4x, 11 at 8x), the sequence takes about 8 clocks.
  reg pre_pend; initial begin pre_pend = 1'b1; e1 = 1'b0; e2 = 1'b0; end
  wire pre_bad = e1 || e2;
  wire [23:0] gx = more ? left : length;                                                       // the piece's byte count the go latches: min(gx, 4096)
  assign gn = (gx[23:12] != 12'd0) ? 13'd4096 : {1'b0, gx[11:0]};
  assign ghv = on && st == S_IDLE && ((!more && !pre_bad && length != 24'd0) || (more && left != 24'd0));
  assign busy = st != S_IDLE;
  wire [23:0] n_move = (left[23:12] != 12'd0) ? 24'd4096 : left;                              // min(left, 4096)
  // ---- the movers start when the piece's n is known (S_L: `left` still holds the count before this piece); a new transfer loads their counters, a piece that goes on keeps them
  wire mv_abort = w && on && ((sel == 8'hF1 && wd == 8'd0) || (sel == 8'hF3 && index < 4'd12));
  wire mv_busy;
  assign mv_busy_o = mv_busy;
  assign mv_vid_o = mv_busy && (sp == 8'd2 || tp == 8'd2);
  ts_dma_mv u_mv (.eng_busy(eng_busy), .sc_on(sc_on), .clk(clk), .clr(clr), .tick(tick), .ph(ph), .go_t(go && on), .cap_t(st == S_T), .cap_s(st == S_S), .sum(sum), .start(st == S_L), .newt(nt), .n(n_move[12:0]), .abort(mv_abort),
    .sp(sp), .tp(tp), .source(source[20:0]), .target(target[20:0]), .fv(d[1]), .busy(mv_busy), .left(mv_left_o), .late(mv_late), .bad(mv_bad),
    .d_rd(d_rd), .d_wr(d_wr), .d_bank(d_bank), .d_addr(d_addr), .d_wword(d_wword), .d_wmask(d_wmask), .d_q(d_q), .d_ok(d_ok), .slot_want(slot_want), .fast(fast), .fast8(fast8), .d_busy(d_busy), .d_mode(d_mode),
    .dp_use(dp_use), .dp_we(dp_we), .dp_addr(dp_addr), .dp_din(dp_din), .dp_q(dp_q));
  always @(posedge clk) begin
    if (io_rd_start && on && is2F && sel == 8'hF3) rd_q <= cur;
    if (clr) begin
      for (i = 0; i < 12; i = i + 1) d[i] <= 8'd0;
      err <= 2'd0; left <= 24'd0; more <= 1'b0; index <= 4'd0; st <= S_IDLE; e1 <= 1'b0; e2 <= 1'b0; n_go <= 16'd0; rd_q <= 8'd0; nt <= 1'b0; pre_pend <= 1'b1;
    end else begin
      if (on && io_rd_take && is2F && sel == 8'hF3) index <= index + 4'd1;
      // ---- writes (R3 of an OUT through the pair)
      if (w && on) begin
        if (sel == 8'hF1 && wd == 8'd0) begin more <= 1'b0; left <= 24'd0; err <= 2'd0; st <= S_IDLE; end       // stop: abandon, status 0, error byte 0
        if (sel == 8'hF2) index <= wd[3:0];
        if (sel == 8'hF3) begin
          if (index < 4'd12) begin d[index] <= wd; more <= 1'b0; left <= 24'd0; pre_pend <= 1'b1; end
          index <= index + 4'd1;
        end
      end
      // ---- the sequencer
      case (st)
        S_IDLE: if (go && on) begin
          n_go <= n_go + 16'd1;
          if (!more) begin                                                                          // a new transfer: the latched checks (F10; the sequencer ran after the last descriptor write)
`ifdef PLANT_DMA_ORDER
            err <= e2 ? 2'd2 : e1 ? 2'd1 : 2'd0;                                                  // planted fault (bench only): error 2 reported where error 1 is due
`else
            err <= e1 ? 2'd1 : e2 ? 2'd2 : 2'd0;
`endif
            left <= pre_bad ? 24'd0 : length; more <= 1'b0;
            if (!pre_bad && length != 24'd0) begin st <= S_L; nt <= 1'b1; end                       // length 0: nothing to move, no hold
          end
          else if (left != 24'd0) begin st <= S_L; nt <= 1'b0; end                                  // a transfer goes on
        end else if (pre_pend) begin st <= S_E1; pre_pend <= 1'b0; end                              // F10: the checks, in order
        S_E1: begin
          e1 <= e1_pre; e2 <= 1'b0;
`ifdef PLANT_DMA_ORDER
          begin
`else
          if (e1_pre) st <= S_IDLE;
          else begin
`endif
          ra <= {1'b0, target}; rb <= {1'b0, length}; sub <= 1'b0; st <= S_T; end
        end
        S_T: begin                                                                              // sum = target + length
          e2 <= e2 || (tp == 8'd0 && target < 24'h4000) || sum > t_size;
          ra <= {1'b0, source}; rb <= {1'b0, length}; st <= S_S;
        end
        S_S: begin                                                                              // sum = source + length (a fill has no source range)
          if (!fill) e2 <= e2 || (sp == 8'd0 && source < 24'h4000) || sum > s_size;
          st <= S_IDLE;
        end
        S_L: begin ra <= {1'b0, left}; rb <= {1'b0, n_move}; sub <= 1'b1; st <= S_L2; end      // left - n
        S_L2: begin
          more <= left > n_move; left <= sum[23:0]; err <= 2'd0; st <= S_IDLE;                  // part 4 starts the movers here
        end
        default: st <= S_IDLE;
      endcase
    end
  end
endmodule
