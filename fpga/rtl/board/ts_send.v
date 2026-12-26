// Ours (send from the PC, fpga/SEND.md), MIT. The PC's serial line for the boot program: an 8N1 receiver with a 2,048-byte FIFO, a transmitter and a CRC-32 (the zlib one), behind four odd ports that exist only
// while on (the boot latch is open). While on is 0 the FIFO is held empty, the line idles and nothing is read: a program on the 2068 cannot see any of it.
//   $D1 read: the oldest byte of the FIFO (it is taken off at the next I/O cycle) and into the CRC; write: send it (ignored while the transmitter is busy) and into the CRC
//   $D3 read: {4'b0, lost (overflow or framing), 0... bit 1 tx busy, bit 0 a byte waits}: bit 2 lost; write: bit 0 clear the CRC, bit 1 empty the FIFO and clear lost
//   $D5 read: the next byte of the CRC (least significant first, four reads); write: clocks a bit (245 = 115,200 at 28.224 MHz, 61 = 462,689)
//   $D7 write: into the CRC only
// The byte is taken off lazily (at the next I/O), and so is the CRC read's step to its next byte, because T80 samples q after io_rd_take, at the end of the read: q must be steady for the whole read. active: the program has written to a port since on rose.
// FPGA: one block RAM, about 120 flip-flops and the CRC's XOR tree.
module ts_send #(parameter [7:0] DIV0 = 8'd245)(
  input clk, input on, input rx, output reg tx,
  input io_wr, input [7:0] io_addr, input [7:0] io_wdata, input io_rd_start, input io_rd_take,
  output sel, output [7:0] q, output reg active);
  wire mine = io_addr[7:3] == 5'b11010 && io_addr[0];           // $D1 $D3 $D5 $D7
  wire [1:0] ix = io_addr[2:1];
  assign sel = on && mine && ix != 2'd3;
  wire wr = io_wr && on && mine;

  reg [7:0] div = DIV0;
  // ---- the receiver
  reg r1 = 1'b1, r2 = 1'b1; reg [7:0] rcnt = 8'd0; reg [3:0] rn = 4'd0; reg [7:0] rsh = 8'd0; reg rvalid = 1'b0, rferr = 1'b0;
  always @(posedge clk) begin
    r1 <= rx; r2 <= r1; rvalid <= 1'b0; rferr <= 1'b0;
    if (!on) rn <= 4'd0;
    else if (rn == 4'd0) begin if (!r2) begin rn <= 4'd1; rcnt <= {1'b0, div[7:1]} - 8'd1; end end
    else if (rcnt != 8'd0) rcnt <= rcnt - 8'd1;
    else begin
      rcnt <= div - 8'd1;
      if (rn == 4'd1) rn <= r2 ? 4'd0 : 4'd2;
      else if (rn <= 4'd9) begin rsh <= {r2, rsh[7:1]}; rn <= rn + 4'd1; end
      else begin rn <= 4'd0; if (r2) rvalid <= 1'b1; else rferr <= 1'b1; end
    end
  end
  // ---- the FIFO
  (* syn_ramstyle = "block_ram" *) reg [7:0] fm [0:2047];
  reg [10:0] wp = 11'd0, rp = 11'd0; reg [11:0] cnt = 12'd0; reg [7:0] fq = 8'd0; reg pend = 1'b0, lost = 1'b0;
  wire push = rvalid && !cnt[11];
  wire pop = pend && (io_rd_start || io_wr);
  wire flush = !on || (wr && ix == 2'd1 && io_wdata[1]);
  wire take = io_rd_take && on && mine && ix == 2'd0 && cnt != 12'd0;
  always @(posedge clk) begin
    if (push) fm[wp] <= rsh;
    fq <= fm[pop ? rp + 11'd1 : rp];
  end
  always @(posedge clk) begin
    if (flush) begin wp <= 11'd0; rp <= 11'd0; cnt <= 12'd0; pend <= 1'b0; lost <= 1'b0; end
    else begin
      if (push) wp <= wp + 11'd1;
      if (pop) rp <= rp + 11'd1;
      cnt <= cnt + {11'd0, push} - {11'd0, pop};
      if (take) pend <= 1'b1; else if (pop) pend <= 1'b0;
      if (rferr || (rvalid && cnt[11])) lost <= 1'b1;
    end
  end
  // ---- the transmitter
  reg [9:0] tsh = 10'h3FF; reg [7:0] tcnt = 8'd0; reg [3:0] tn = 4'd0;
  wire tbusy = tn != 4'd0;
  initial tx = 1'b1;
  always @(posedge clk) begin
    if (!on) begin tn <= 4'd0; tx <= 1'b1; end
    else if (tn == 4'd0) begin
      tx <= 1'b1;
      if (wr && ix == 2'd0) begin tsh <= {1'b1, io_wdata, 1'b0}; tn <= 4'd10; tcnt <= 8'd0; end
    end else if (tcnt != 8'd0) tcnt <= tcnt - 8'd1;
    else begin tx <= tsh[0]; tsh <= {1'b1, tsh[9:1]}; tcnt <= div - 8'd1; tn <= tn - 4'd1; end
  end
  // ---- the divisor, the CRC, active
  reg [31:0] crc = 32'hFFFFFFFF; reg [1:0] ci = 2'd0;
  wire feed = take || (wr && ((ix == 2'd0 && !tbusy) || ix == 2'd3));
  wire [7:0] din = take ? fq : io_wdata;
  function [31:0] step(input [31:0] c, input [7:0] d);
    integer i; reg [31:0] x;
    begin x = c ^ {24'd0, d}; for (i = 0; i < 8; i = i + 1) x = x[0] ? (x >> 1) ^ 32'hEDB88320 : x >> 1; step = x; end
  endfunction
  initial active = 1'b0;
  // the CRC's next byte comes at the next I/O cycle, as the FIFO's does: the CPU samples q after io_rd_take
  reg cpend = 1'b0;
  wire cstep = cpend && (io_rd_start || io_wr);
  always @(posedge clk) begin
    if (!on || (wr && ix == 2'd1 && io_wdata[0])) begin crc <= 32'hFFFFFFFF; ci <= 2'd0; cpend <= 1'b0; end
    else begin
      if (feed) crc <= step(crc, din);
      if (cstep) ci <= ci + 2'd1;
      if (io_rd_take && mine && ix == 2'd2) cpend <= 1'b1; else if (cstep) cpend <= 1'b0;
    end
    if (!on) div <= DIV0; else if (wr && ix == 2'd2) div <= io_wdata;
    if (!on) active <= 1'b0; else if (wr) active <= 1'b1;
  end
  wire [31:0] crcx = ~crc;
  wire [7:0] cbyte = ci == 2'd0 ? crcx[7:0] : ci == 2'd1 ? crcx[15:8] : ci == 2'd2 ? crcx[23:16] : crcx[31:24];
  wire ready = cnt > {11'd0, pend};
  assign q = ix == 2'd0 ? fq : ix == 2'd1 ? {5'd0, lost, tbusy, ready} : cbyte;
endmodule
