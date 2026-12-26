// Ours (F7 part 3), MIT. The ROM controller of F7_BRIEF.md 2.1, 2.2 and 2.4 (F-59, F-60, F-62): the states BOOT / RUN / HOLD, the one-way latch, the ROM map, the banks and name registers, the boot ports
// ($C1-$CF, decoded on the low byte only while BOOT), the SPI master, the bank-2 writer with its image counter, and the 1 ms reset pulse. clk_mach only.
// Its registers are never reset by the machine's reset (mrst): they change only by power-on (the initial values), the menu event, the hand-over and the boot ports (2.1). mrst resets ts_spi.
// Part 4 adds HOLD and the serial route (2.6): frame 87 (sel_ev, sel_t) enters HOLD, clears the image counter and sets the bank-2 address; the bytes of frames 88 and 89 (img_valid, img_byte, img_dst, img_first, img_ready) are
// written to bank 2 (88: in HOLD only, one write every 8 machine clocks, counted, never past the image's end) or taken as the start frame (89: m, b, 8 name bytes; refused unless HOLD, m[7:2] = 0, b <= 228); every refusal
// of a well-formed frame counts once in img_err (also ibad, a bad sum, from the frame parser). menu_ev (S1 long press, frame 8B) opens the latch from any state. LOADER = 0 (the --ram bram build): no menu, no HOLD, every serial frame
// refused and counted. The machine is held in reset by the top while st is HOLD.
// Boot ports (odd, boot mode only): $C1 SPI data (read: last byte), $C3 SPI control {CS, FAST} (read {BUSY, 5'b0, FAST, CS}), $C5 write $A5 hand-over / $C0 clear the image counter / $B0-$B3 the speed ceiling (F10; a code above the board's top TOP gives TOP, F-160: 3 gives 2 at TOP 2, the board's TOP is 1; the setting stays at 1x until the hand-over's reset, so the boot program runs at 1x) (read FIT0),
// $C7 ROM map (read menu_asked), $C9 banks (read FIT1), $CB name (8 writes), $CD bank-2 address (3 writes), $CF bank-2 data (one write at the address, which then moves on, counted).
// Cartridge (F-223): $C5 $40 | writable<<4 | page says that page is there; $C5 $60 takes all out; $C7 read bit 2 = a cartridge is in. Set by the boot program; kept through a reset and a visit to the menu (the pages
// stay in SDRAM); taken out by the serial route's frame 87.
// The name of the loaded tape or cartridge (they exclude each other), kept through a visit to the menu: $C5 $61 takes the name register's 8 bytes, $CB read gives its first byte, $C5 $62 turns it by one byte (8 turns: as before).
// Planted faults for the unit fpga-rom-map (bench defines only): PLANT_NOGUARD (the boot ports are decoded in every state: lock 1 of 2.4 off), PLANT_LATCH (the hand-over leaves the state BOOT).
// RS (the tape from the card): a bank-2 address with bit 23 set selects tape space, the lower 1 MB of SDRAM bank 1, so $CF then writes there (w2_tape; not counted in the image counter); $C2 to $C5 gives the tape
// player its length, the low 22 bits of what was written to $CD; $C7 read bit 1 = a tape is in. Planted faults (bench defines only): PLANT_TAPEBANK (tape bytes go to bank 2), PLANT_TAPE2M (no 1 MB wrap).
// FPGA: about 150 registers (name 64, address 24, image counter 21 + 16 + 8, banks 8, state, map, reset counter 15) and a small decoder; guess 210 to 350 cells with the SPI master (measured: budget-by-module.md).
module ts_romctl #(parameter BOOT0 = 1, FIT0 = 8'h00, FIT1 = 8'h00, PULSE = 28224, LOADER = 1, TOP = 2, LOADER_SERIAL = 1)(
  input clk, input mrst,
  input io_wr, input [7:0] io_addr, input [7:0] io_wdata, output xio_sel, output [7:0] xio_q,
  input spd_ev, input [1:0] spd_v,                         // F10 (F-101): developer frame 8C s: the ceiling becomes s (the machine's setting follows in ts_speed)
  output [1:0] ceil,                                       // F10: the speed ceiling code 0 (1x), 1, 2, 3 (8x); a code above TOP gives TOP (the board builds with TOP 3 since W3)
  input menu_ev,                                           // S1 held 2 s, or developer frame 8B: open the latch, menu_asked 1, a 1 ms reset
  input sel_ev, input [2:0] sel_t,                         // frame 87: image select (t 1 HOME, 2 EXROM, 3 BANKS, 4 the storage program; img_t reads 0 for it), enters HOLD
  input img_valid, input [7:0] img_byte, input [1:0] img_dst, input img_first, output img_ready,      // the bytes of frames 88 (dst 1) and 89 (dst 2)
  input ibad,                                              // a bad sum of an 88 or 89 frame (or an 89 whose n is not 10): counted in img_err
  output [1:0] st, output boot_open, output home_sd, output ex_sd, output ex_std, output [7:0] banks, output [63:0] name, output [1:0] src, output menu_asked,
  output rst_pulse,
  output gw_on,                                            // F8 (F-74): RUN with command banks loaded: the gateway exists (a function of registers, constant between hand-overs)
  output w2_wr, output [20:0] w2_addr, output [7:0] w2_data,
  output w2_tape, output tape_ld, output [21:0] tape_ld_len, input tape_in,   // RS: the card's tape
  // the cartridge (F-223): page {exrom, chunk} is "there" (cart_on) and takes writes (cart_wr); its bytes are in bank 2 page 236 + {exrom, chunk}. Both 0 in boot mode (the boot program pages the EXROM to check it)
  output [15:0] cart_on, output [15:0] cart_wr,
  output [1:0] img_t, output [20:0] img_len, output [15:0] img_sum, output [7:0] img_err,
  output spi_cs_n, output spi_sck, output spi_mosi, input spi_miso,
  // storage S2: in a visit of the storage program (vis) the SPI master answers at $C1/$C3 (the other boot ports stay boot only); io_rd_take starts the next byte with auto-read; stor: the storage program is loaded ($C7 bit 4, or bit 2 of the serial start frame's map byte)
  input vis, input io_rd_take, output stor,
  // a read or write of $C1 begins (io_rd_start / io_wr_start): spi_wait holds the CPU while the transfer before it runs
  input io_rd_start, input io_wr_start, output spi_wait
);
  localparam [1:0] S_BOOT = 2'd0, S_RUN = 2'd1, S_HOLD = 2'd2;
  localparam [1:0] SRC_BRAM = 2'd0, SRC_SD = 2'd1, SRC_SERIAL = 2'd2;
  reg [1:0] cl_r = 2'd0;                                  // F10: the ceiling; never reset by mrst, 0 at power-on and at the menu
  reg [15:0] con = 16'd0, cwr = 16'd0;                     // the cartridge's pages (F-223)
  reg xs = 1'b0; assign ex_std = xs;                      // RS: the EXROM in bank 2 holds stock's bytes at the tape door's places (the boot program or fpga-load checked them)
  reg [1:0] stq; reg hs, es, ma; reg sl = 1'b0; assign stor = sl; reg [7:0] bk; reg [63:0] nm; reg [1:0] sr;
  reg [63:0] kn = 64'h2020202020202020;                    // the loaded tape's or cartridge's name; never reset
  reg [23:0] wa; reg [1:0] it; reg [20:0] il; reg [15:0] is; reg [7:0] ie; reg [14:0] pc;
  initial begin
    stq = BOOT0 ? S_BOOT : S_RUN; hs = 1'b0; es = 1'b0; bk = 8'd0; sr = SRC_BRAM; ma = 1'b0;
    nm = BOOT0 ? 64'h2020202020202020 : 64'h434C415353494320;       // 8 spaces, or "CLASSIC "
    wa = 24'd0; it = 2'd0; il = 21'd0; is = 16'd0; ie = 8'd0; pc = 15'd0;
  end
  assign ceil = cl_r;
  assign st = stq; assign boot_open = (stq == S_BOOT); assign home_sd = hs; assign ex_sd = es; assign banks = bk; assign name = nm; assign src = sr; assign menu_asked = ma;
  assign img_t = it; assign img_len = il; assign img_sum = is; assign img_err = ie;
  assign rst_pulse = (pc != 15'd0);
  assign gw_on = (stq == S_RUN) && (bk != 8'd0);

  // ---- the boot ports (lock 1: only while BOOT)
`ifdef PLANT_NOGUARD
  wire en = 1'b1;
`else
  wire en = (stq == S_BOOT);
`endif
  wire bp = en && io_addr[7:4] == 4'hC && io_addr[0];
  wire w = io_wr && bp;
`ifdef PLANT_ST_C5
  wire vp = vis && io_addr[7:4] == 4'hC && io_addr[0];                                  // planted fault (bench only): every boot port is open in a visit
`else
  wire vp = vis && (io_addr == 8'hC1 || io_addr == 8'hC3);
`endif
  wire wv = io_wr && vp;
  wire w_c1 = (w || wv) && io_addr[3:1] == 3'd0, w_c3 = (w || wv) && io_addr[3:1] == 3'd1, w_c5 = w && io_addr[3:1] == 3'd2, w_c7 = w && io_addr[3:1] == 3'd3,
       w_c9 = w && io_addr[3:1] == 3'd4, w_cb = w && io_addr[3:1] == 3'd5, w_cd = w && io_addr[3:1] == 3'd6, w_cf = w && io_addr[3:1] == 3'd7;
  assign xio_sel = (bp || vp) && io_addr[3:1] <= 3'd5;               // $C1 $C3 $C5 $C7 $C9 $CB are claimed; $CD $CF read $FF as the stock machine's odd ports do
  wire [7:0] spi_rd; wire spi_busy, spi_cs, spi_fast, spi_x2, spi_auto;
  wire spi_next = io_rd_take && (bp || vp) && io_addr[3:1] == 3'd0;
  wire spi_acc = (io_rd_start || io_wr_start) && (bp || vp) && io_addr[3:1] == 3'd0;
  assign xio_q = (io_addr[3:1] == 3'd0) ? spi_rd : (io_addr[3:1] == 3'd1) ? {spi_busy, 3'b0, spi_auto, spi_x2, spi_fast, spi_cs} : (io_addr[3:1] == 3'd2) ? FIT0 : (io_addr[3:1] == 3'd3) ? {5'b0, |con, tape_in, ma} : (io_addr[3:1] == 3'd4) ? FIT1 : kn[63:56];
  ts_spi u_spi(.clk(clk), .rst(mrst), .data_wr(w_c1), .ctl_wr(w_c3), .wdata(io_wdata), .auto_next(spi_next), .data_acc(spi_acc), .hold(spi_wait), .x2(spi_x2), .auto_on(spi_auto), .rdata(spi_rd), .busy(spi_busy), .cs(spi_cs), .fast(spi_fast),
    .spi_sck(spi_sck), .spi_mosi(spi_mosi), .spi_cs_n(spi_cs_n), .spi_miso(spi_miso));

  // ---- the bank-2 writer: the CPU write path of the SDRAM port, one strobe a $CF write
  // the serial route's byte (frame 88): taken when img_ready; written at wa when HOLD and not past the image's end
  reg inc, refused, first_b; reg [3:0] ix;
  reg [2:0] hg = 3'd0; reg rf = 1'b0, ok89 = 1'b0; reg [3:0] si = 4'd0; reg [3:0] tm = 4'd0; reg [7:0] bq = 8'd0;
  assign img_ready = (hg == 3'd0);
  wire take = LOADER_SERIAL != 0 && img_valid && img_ready;          // LOADER_SERIAL 0 (the release build): no image over the serial pin
`ifdef PLANT_NOHOLD
  wire in_hold = LOADER != 0;                               // planted fault (bench only): frames 88 and 89 are taken in every state (lock 2 of 2.4 off)
`else
  wire in_hold = LOADER != 0 && stq == S_HOLD;
`endif
  wire past = (it == 2'd1 && wa[14]) || (it == 2'd2 && wa[14] && wa[13]) || (it == 2'd3 && wa[21]) || (it == 2'd0 && wa[21]);       // it 0 with HOLD: t = 4, the storage program at $1F8000
  wire ser_wr = take && img_dst == 2'd1 && in_hold && !past;
  assign w2_wr = w_cf || ser_wr; assign w2_data = ser_wr ? img_byte : io_wdata;
  wire tsp = wa[23] && !ser_wr;                            // tape space
`ifdef PLANT_TAPEBANK
  assign w2_tape = 1'b0;                                   // planted fault (bench only): tape bytes go to bank 2
`else
  assign w2_tape = tsp;
`endif
`ifdef PLANT_TAPE2M
  assign w2_addr = wa[20:0];                               // planted fault (bench only): a tape write can pass 1 MB, into the video memory
`else
  assign w2_addr = tsp ? {1'b0, wa[19:0]} : wa[20:0];
`endif
  assign tape_ld = w_c5 && io_wdata == 8'hC2; assign tape_ld_len = wa[21:0];
  assign cart_on = boot_open ? 16'd0 : con; assign cart_wr = boot_open ? 16'd0 : cwr;

  wire hand = w_c5 && io_wdata == 8'hA5, clr = w_c5 && io_wdata == 8'hC0, spd_b = w_c5 && io_wdata[7:2] == 6'b101100;       // $B0-$B3
  always @(posedge clk) begin
    if (pc != 15'd0) pc <= pc - 15'd1;
    if (w_c7) begin hs <= io_wdata[0]; es <= io_wdata[1]; xs <= io_wdata[2]; sl <= io_wdata[4]; end
    if (w_c9) bk <= io_wdata;
    if (w_c5 && io_wdata[7:5] == 3'b010) begin con[io_wdata[3:0]] <= 1'b1; cwr[io_wdata[3:0]] <= io_wdata[4]; end
    if ((w_c5 && io_wdata == 8'h60) || (LOADER_SERIAL != 0 && sel_ev)) begin con <= 16'd0; cwr <= 16'd0; end
    if (w_cb) nm <= {nm[55:0], io_wdata};
    if (w_c5 && io_wdata == 8'h61) kn <= nm;
    if (w_c5 && io_wdata == 8'h62) kn <= {kn[55:0], kn[63:56]};
    if (w_cd) wa <= {wa[15:0], io_wdata};
    if (w_cf) wa <= wa + 24'd1;
    if (w_cf && !wa[23]) begin
      it <= (wa[20:14] == 7'd0) ? 2'd1 : (wa[20:13] == 8'd2) ? 2'd2 : 2'd3;           // HOME $0000-$3FFF, EXROM $4000-$5FFF, else banks (pages 3-7 are reserved, counted as banks)
      if (il != 21'h1FFFFF) il <= il + 21'd1;
      is <= is + {8'd0, io_wdata};
    end
    if (spd_b) cl_r <= (io_wdata[1:0] > TOP) ? TOP[1:0] : io_wdata[1:0];       // F-160: a code above the board's top gives the top (at TOP 2: 3 gives 2, F-94)
    if (spd_ev) cl_r <= (spd_v > TOP) ? TOP[1:0] : spd_v;
    if (clr) begin it <= 2'd0; il <= 21'd0; is <= 16'd0; ie <= 8'd0; end
    if (hand) begin
`ifndef PLANT_LATCH
      stq <= S_RUN;
`endif
      ma <= 1'b0; sr <= (hs || es || bk != 8'd0) ? SRC_SD : SRC_BRAM; pc <= PULSE;
    end
    // ---- the serial route
    if (hg != 3'd0) hg <= hg - 3'd1;
    begin
      inc = LOADER_SERIAL != 0 && ibad; refused = 1'b0; first_b = img_first; ix = img_first ? 4'd0 : si;
      if (LOADER_SERIAL != 0 && sel_ev) begin
        if (LOADER != 0) begin stq <= S_HOLD; it <= sel_t[1:0]; wa <= (sel_t == 3'd1) ? 24'h000000 : (sel_t == 3'd2) ? 24'h004000 : (sel_t == 3'd4) ? 24'h1F8000 : 24'h010000; il <= 21'd0; is <= 16'd0; ie <= 8'd0; inc = 1'b0; end
        else inc = 1'b1;
      end
      if (take) begin
        if (img_dst == 2'd1) begin
          if (ser_wr) begin
            wa <= wa + 24'd1; hg <= 3'd7;
            if (il != 21'h1FFFFF) il <= il + 21'd1;
            is <= is + {8'd0, img_byte};
          end else refused = 1'b1;
          if (refused && (first_b || !rf)) inc = 1'b1;
          rf <= first_b ? refused : (rf || refused);
        end else begin                                         // frame 89: m, b, the 8 name bytes
          si <= ix + 4'd1;
          case (ix)
            4'd0: begin ok89 <= in_hold && img_byte[7:4] == 4'd0; tm <= img_byte[3:0]; if (!(in_hold && img_byte[7:4] == 4'd0)) inc = 1'b1; end
            4'd1: if (ok89) begin if (img_byte <= 8'd228) bq <= img_byte; else begin ok89 <= 1'b0; inc = 1'b1; end end
            4'd9: if (ok89) begin nm <= {nm[55:0], img_byte}; bk <= bq; stq <= S_RUN; sr <= SRC_SERIAL; hs <= tm[0]; es <= tm[1]; sl <= tm[2]; xs <= tm[3]; ma <= 1'b0; pc <= PULSE; end
            default: if (ok89 && ix >= 4'd2 && ix <= 4'd8) nm <= {nm[55:0], img_byte};      // F8 M1: a name byte is stored as sent (the frame's sum guards it)
          endcase
        end
      end
      if (inc && ie != 8'hFF) ie <= ie + 8'd1;
    end
    if (menu_ev && LOADER != 0) begin                          // from any state: the power-on values, menu_asked 1, a 1 ms reset
      stq <= S_BOOT; sl <= 1'b0; hs <= 1'b0; es <= 1'b0; xs <= 1'b0; bk <= 8'd0; nm <= 64'h2020202020202020; sr <= SRC_BRAM; ma <= 1'b1; cl_r <= 2'd0;
      wa <= 24'd0; it <= 2'd0; il <= 21'd0; is <= 16'd0; ie <= 8'd0; pc <= PULSE;
    end
  end
endmodule
