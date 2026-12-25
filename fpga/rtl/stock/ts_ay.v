// ts_ay: the AY port pair around JT49 (F4_BRIEF.md part 6, F-33). Ours (MIT); JT49 (GPL-3.0 or later, fpga/vendor/jt49/) is the chip.
//   $F5 write: latches the whole byte as the register select (TM 399, 1009). A select whose high nibble is not 0 deselects the chip: writes go nowhere and $F6 reads $FF (TSRun's
//              "mask-programmed 0000", core/tsrun/ay.js).
//   $F6 write: the register selected gets the value; the AY-3-8912 stores only some bits (FF 0F FF 0F FF 0F 1F FF 1F 1F 1F FF FF 0F FF FF) and the rest read back as 0; JT49 stores
//              the whole byte and masks on reading (its read mask is the same table), and a write to register 13 restarts the envelope (JT49, wr_edge).
//   $F6 read:  the register as stored; register 14 while register 7 bit 6 is 0 (port A an input): the joysticks, joy0_n if A8 is 1, ANDed with joy1_n if A9 is 1 ($FF if neither);
//              register 15 reads $FF (the 8912 has no port B); a deselected select reads $FF. $F5 read: nothing answers ($FF, in ts_ports).
//   reset: every register 0, select 0 (TM silent: the datasheet as TSRun read it; not measured).
//   clock: 1.764 MHz = one clock enable every 16 master ticks (TM 425: 14.112 / 8 on the machine; here 28.224 MHz / 16). JT49 is driven with its register number on each write, with
//   the select held in this module (JT49 has no address latch, F-19 (c)); its clock enable is a pulse every 16 ticks and `sel` is high (the tone counters then step every 8 AY clocks, so a tone's period is 16 x TP AY clocks); MUTE_NULL_PERIOD 0 makes a tone or noise period of 0 count as 1, as ay.js does (the default would silence it).
// FPGA: JT49 (Gowin 346 LUT + 73 ALU, 402 registers with the measurement wrapper, 173.6 MHz; figures/cores.md) plus about 30-60 cells of glue; no RAM. Outside: none here (the audio pin is F5's).
module ts_ay (
  input  clk, input tick, input rst,
  input  wr_sel, input wr_dat, input [7:0] dout, input [15:0] a,
  input  [7:0] joy0_n, input [7:0] joy1_n,
  input  hush,                                        // one tick: the start-up door (NEW), from the gateway; stock ties it 0
  output reg [7:0] rd_data,
  output [9:0] sound
);
  reg [7:0] sel;
  reg [3:0] cnt; reg cen; reg wr; reg [7:0] din;
  wire chip = (sel[7:4] == 4'd0);
  wire [7:0] jt_dout, ioa_out; wire ioa_oe;
  // Second AY (core/sound.js startupSilence): at NEW this chip goes quiet only if it is sounding, so that a stock boot stays stock's. A copy of registers 7-10 (23 bits) says whether it is; then one write a
  // clock: register 7 ORed with $3F (port directions kept), and volume 0 for each channel on the envelope. The select register is not touched.
  reg [7:0] m7 = 8'd0; reg [4:0] va = 5'd0, vb = 5'd0, vc = 5'd0; reg [2:0] hs = 3'd0; reg [3:0] wa = 4'd0;
  wire snd = va[4] || vb[4] || vc[4] || (va[3:0] != 4'd0 && !(m7[0] && m7[3])) || (vb[3:0] != 4'd0 && !(m7[1] && m7[4])) || (vc[3:0] != 4'd0 && !(m7[2] && m7[5]));
  always @(posedge clk) begin
    if (rst) begin sel <= 8'd0; cnt <= 4'd0; cen <= 1'b0; wr <= 1'b0; din <= 8'd0; m7 <= 8'd0; va <= 5'd0; vb <= 5'd0; vc <= 5'd0; hs <= 3'd0; wa <= 4'd0; end
    else begin
      wr <= 1'b0;                                       // JT49 sees a write for one clock
      cen <= 1'b0;
      if (tick) begin
        cnt <= cnt + 4'd1; cen <= (cnt == 4'd15);
        if (wr_sel) sel <= dout;
        if (wr_dat && chip) begin
          wr <= 1'b1; din <= dout; wa <= sel[3:0];
          case (sel[3:0]) 4'd7: m7 <= dout; 4'd8: va <= dout[4:0]; 4'd9: vb <= dout[4:0]; 4'd10: vc <= dout[4:0]; default: ; endcase
        end
      end
      // the start-up silence (a CPU write cannot meet it: the door is an instruction fetch)
      if (hush && snd) hs <= 3'd1; else if (hs != 3'd0) hs <= (hs == 3'd4) ? 3'd0 : hs + 3'd1;
      case (hs)
        3'd1: begin wr <= 1'b1; wa <= 4'd7;  din <= m7 | 8'h3F; m7 <= m7 | 8'h3F; end
        3'd2: if (va[4]) begin wr <= 1'b1; wa <= 4'd8;  din <= 8'd0; va <= 5'd0; end
        3'd3: if (vb[4]) begin wr <= 1'b1; wa <= 4'd9;  din <= 8'd0; vb <= 5'd0; end
        3'd4: if (vc[4]) begin wr <= 1'b1; wa <= 4'd10; din <= 8'd0; vc <= 5'd0; end
        default: ;
      endcase
    end
  end
  jt49 #(.CLKDIV(3), .MUTE_NULL_PERIOD(0)) u_jt49 (.rst_n(!rst), .clk(clk), .clk_en(cen), .addr(wr ? wa : sel[3:0]), .cs_n(1'b0), .wr_n(!wr), .din(din), .sel(1'b1), .dout(jt_dout),
    .sound(sound), .A(), .B(), .C(), .sample(), .IOA_in(8'hFF), .IOA_out(ioa_out), .IOA_oe(ioa_oe), .IOB_in(8'hFF), .IOB_out(), .IOB_oe());
  wire [7:0] sticks = 8'hFF & (a[8] ? joy0_n : 8'hFF) & (a[9] ? joy1_n : 8'hFF);
  always @* begin
    if (!chip) rd_data = 8'hFF;
    else if (sel[3:0] == 4'd14) rd_data = ioa_oe ? ioa_out : sticks;
    else if (sel[3:0] == 4'd15) rd_data = 8'hFF;
    else rd_data = jt_dout;
  end
endmodule
