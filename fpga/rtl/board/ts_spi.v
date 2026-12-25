// Ours (F7 part 1), MIT. SPI-mode SD master, F7_BRIEF.md 2.3 (F-61). Mode 0 (SCK idles low, MOSI changes on falling edges, MISO taken on rising edges), MSB first, 8 bits a transfer, all in clk_mach.
// Half period 2 clocks when fast (SCK 7.056 MHz), 36 clocks when slow (392 kHz): a transfer is 32 or 576 clocks, BUSY high from the write's clock to the end.
// Storage S2: bit 2 X2 (with FAST: half period 1 clock, SCK 14.112 MHz; not tried on a card) and bit 3 AUTO (auto_next, a data byte has been read: a transfer of $FF starts, so the next byte is on its way).
// data_acc: the CPU begins a read or a write of the data port (one clock). hold: keep the CPU waiting while that access finds a transfer running, so no byte is lost or read early at any speed (at 8x OTIR
// takes 21 clocks a byte, a fast transfer 32).
// CRC16 (x^16 + x^12 + x^5 + 1, from 0: the SD data CRC) over the bytes written to the data port: ctl bit 4 clears it; while bit 5 is set a data write sends the CRC's high byte instead of wdata and
// shifts it, so two writes send both; bit 6 with it sends the bytes inverted (a wrong CRC on purpose: to see that a card checks it). Auto-read bytes are not counted.
// Ports: data_wr (send wdata, ignored while busy), ctl_wr (bit 0 CS, bit 1 FAST, 2 X2, 3 AUTO, 4-6 the CRC; ignored while busy); rdata the last byte received. rst (the machine's reset) clears CS, FAST, BUSY.
module ts_spi (
  input clk, input rst,
  input data_wr, input ctl_wr, input [7:0] wdata, input auto_next, input data_acc, output hold, output reg x2, output reg auto_on,
  output reg [7:0] rdata, output reg busy, output reg cs, output reg fast,
  output reg spi_sck, output reg spi_mosi, output spi_cs_n, input spi_miso
);
  reg miso_r;                                  // one input register, no enable, no reset (2.3)
  always @(posedge clk) miso_r <= spi_miso;
  assign spi_cs_n = ~cs;
  reg waiting = 1'b0;                          // an access found the transfer running
`ifdef PLANT_SPI_NOHOLD
  assign hold = 1'b0;                          // planted fault (bench only): no wait
`else
  assign hold = waiting || (data_acc && busy);
`endif
  always @(posedge clk) waiting <= !rst && busy && (waiting || data_acc);
  reg [7:0] sh, rx;
  reg [5:0] cnt;                               // clocks left in the half period
  reg [3:0] hp;                                // half period 0-15 (even: SCK low, odd: SCK high)
  wire [5:0] half = fast ? (x2 ? 6'd0 : 6'd1) : 6'd35;       // HALF - 1
  wire go_auto = auto_next && auto_on;
  reg [15:0] crc = 16'd0; reg crc_out = 1'b0, crc_bad = 1'b0;
  wire [7:0] c0 = crc[15:8] ^ wdata, cx = c0 ^ {4'd0, c0[7:4]};
  wire [15:0] crc_n = {crc[7:0], 8'd0} ^ {cx[3:0], 12'd0} ^ {3'd0, cx, 5'd0} ^ {8'd0, cx};
  wire [7:0] send = !data_wr ? 8'hFF : crc_out ? crc[15:8] ^ {8{crc_bad}} : wdata;
  wire last = (cnt == 6'd0);
  wire [7:0] rx_n = {rx[6:0], miso_r};
  initial begin busy = 0; cs = 0; fast = 0; x2 = 0; auto_on = 0; spi_sck = 0; spi_mosi = 1; rdata = 8'hFF; rx = 0; sh = 0; cnt = 0; hp = 0; end
  always @(posedge clk) begin
    if (rst) begin
      busy <= 0; cs <= 0; fast <= 0; x2 <= 0; auto_on <= 0; spi_sck <= 0; spi_mosi <= 1; crc_out <= 0; crc_bad <= 0;
    end else if (!busy) begin
      if (ctl_wr) begin cs <= wdata[0]; fast <= wdata[1]; x2 <= wdata[2]; auto_on <= wdata[3]; crc_out <= wdata[5]; crc_bad <= wdata[6]; if (wdata[4]) crc <= 16'd0; end
      if (data_wr) crc <= crc_out ? {crc[7:0], 8'd0} : crc_n;
      if (data_wr || go_auto) begin
        sh <= send; spi_mosi <= send[7]; busy <= 1; cnt <= half; hp <= 0;
      end
    end else if (!last) begin
      cnt <= cnt - 6'd1;
    end else begin                             // the last clock of a half period
      cnt <= half; hp <= hp + 4'd1;
      if (!hp[0]) spi_sck <= 1;                // a low half ends: rising edge
      else begin                               // a high half ends: sample, falling edge, next bit
        rx <= rx_n; spi_sck <= 0;
        sh <= {sh[6:0], 1'b1}; spi_mosi <= sh[6];
        if (hp == 4'd15) begin busy <= 0; spi_mosi <= 1; rdata <= rx_n; end
      end
    end
  end
endmodule
