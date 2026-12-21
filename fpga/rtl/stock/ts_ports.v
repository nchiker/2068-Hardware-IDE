// ts_ports: the port decode and the port registers. Ports are decoded by the low address byte: $F4 (memory paging) and $FF (screen mode, EXROM
// select) read and write; reads of other odd ports give $FF. Any other even port that $F4 and $F6 (the AY, part 6) do not claim writes the border colour
// (bits 2-0), MIC (bit 3) and the speaker (bit 4) (TM 1046-1056; "any even port" is TSRun's choice, not measured: ACC). A write lands at the edge that ends the take tick (phase 6 at 1x, c_take) of
// the second non-stop row with IORQ and WR (T80's R3; F-27). Any even port that $F4 and $F6 do not claim reads the keyboard (TSRun's choice, not measured: ACC): $A0 | EAR << 6 | the
// 5-bit rows whose address line A8 + r is low, ANDed (TM 755-766: rows on A8-A15; bits 7 and 5 are not used and read 1; bit 6 is the tape input, 1 with nothing plugged in, TM 2493).
// Every port is one low byte: the high byte is not looked at (JS: bus.js decodes by low byte, scld.js, memory.js).
// FPGA: five small registers, a write strobe, an AND tree over the 40 key inputs and a read multiplexer; about 50 + 40 cells (guess). Outside: the 13 wires of the matrix (F5).
module ts_ports (
  input  clk, input tick, input rst,
  input  c_first, input c_take, input row_new, input prev_io,       // F10: the CPU's T-state strobes (ts_speed) replace the video phase: c_first = phase 0, c_take = phase 6 at 1x
  input  [39:0] keys_n, input ear,
  input  [15:0] a, input [7:0] dout, input iorq_n, input rd_n, input wr_n, input m1_n,
  output reg [7:0] f4, output reg [7:0] ff, output reg [2:0] border, output reg mic, output reg spk,
  input  [7:0] ay_rd, output ay_wr_sel, output ay_wr_dat,
  output [7:0] rd_data,
  output wr_strobe_o,                     // F7 (F-60): the write strobe, for the outside ports of ts_romctl; the low address byte is a[7:0]
  output io_rd_start, output io_rd_take, output io_wr_start  // F8 (F-75): the read twins of wr_strobe: phase 0 of the first IORQ+RD row (R2), and phase 6 of the second (R3) where T80 takes the byte (after it the byte is taken at the edge that ends the row)
`ifdef TRACE_BENCH
  , input pl_en, input [7:0] pl_f4, input [7:0] pl_ff, input [2:0] pl_border, input pl_mic, input pl_spk
`endif
);
  localparam [7:0] PORT_F4 = 8'hF4, PORT_FF = 8'hFF, PORT_F5 = 8'hF5, PORT_F6 = 8'hF6;
  wire wr_strobe = c_take && row_new && !iorq_n && !wr_n && m1_n && prev_io;
  wire [7:0] low = a[7:0];
  assign wr_strobe_o = wr_strobe;
  assign io_wr_start = c_first && row_new && !iorq_n && !wr_n && m1_n && !prev_io;     // F9 (F-83): the write twin of io_rd_start: phase 0 of the first IORQ+WR row (R2), where the DMA's go is seen (the JS device tick)
  assign io_rd_start = c_first && row_new && !iorq_n && !rd_n && m1_n && !prev_io;
  assign io_rd_take  = c_take && row_new && !iorq_n && !rd_n && m1_n && prev_io;
  assign ay_wr_sel = wr_strobe && low == PORT_F5;
  assign ay_wr_dat = wr_strobe && low == PORT_F6;
  always @(posedge clk) begin
    if (rst) begin f4 <= 8'h00; ff <= 8'h00; border <= 3'd0; mic <= 1'b0; spk <= 1'b0; end
`ifdef TRACE_BENCH
    else if (pl_en) begin f4 <= pl_f4; ff <= pl_ff; border <= pl_border; mic <= pl_mic; spk <= pl_spk; end
`endif
    else if (wr_strobe) begin
      if (low == PORT_F4) f4 <= dout;
      else if (low == PORT_FF) ff <= dout;
      else if (low[0] == 1'b0 && low != PORT_F6) begin border <= dout[2:0]; mic <= dout[3]; spk <= dout[4]; end
    end
  end
  // the keyboard: row r (address line A8 + r) is bits 5r..5r+4 of keys_n, 0 = key down; the rows whose line is low are ANDed
  reg [4:0] keys;
  integer r;
  always @* begin
    keys = 5'h1F;
    for (r = 0; r < 8; r = r + 1) if (!a[8 + r]) keys = keys & keys_n[5 * r +: 5];
  end
  wire [7:0] key_byte = {1'b1, ear, 1'b1, keys};
  assign rd_data = (low == PORT_F4) ? f4 : (low == PORT_FF) ? ff : (low == PORT_F6) ? ay_rd : (low[0] == 1'b0 && low != PORT_F6) ? key_byte : 8'hFF;
endmodule
