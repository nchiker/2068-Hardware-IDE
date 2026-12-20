// Ours (engine core measurement, fpga/ENGINE_BRIEF.md 4.4), MIT. The point unit (JS drawPoint, 708-724): skip a point outside the box or in a covered cellx (no slots); take the cellx's record from a
// one-entry write-back cache (cellx, record, dirty: consecutive points in one cellx read the record once; written back when the cellx changes and at the end, `flush`); KEEP bits 4, 5 of the flags take
// BRIGHT and FLASH from the record; colour = shade(ink, bright); on = OVER ? ((pixel != record paper) == INVERSE) : !INVERSE; the pixel is written (a 16-colour pixel is a read-modify-write of its
// word); the record becomes {flash, bright, paper, on ? colour : record ink}. Slots: (OVER ? 1 : 0) at the read, 1 (256 colours) or 2 (16) at the write.
module scld2_point (
  input clk, input rst,
  input go, input flush, input clr,
  input signed [15:0] px, input signed [15:0] py,
  input [9:0] left, input [9:0] top, input [9:0] bw, input [9:0] bh, input clipped,
  input c256, input cols64, input [2:0] lw, input pic,
  input [7:0] ink, input [5:0] flags,
  output reg done,
  output m_req, output m_we, output [16:0] m_addr, output [3:0] m_be, output [31:0] m_wdata,
  input m_ack, input m_rvalid, input [31:0] m_rdata,
  output [12:0] r_addr, output r_re, output r_we, output [17:0] r_d, input [17:0] r_q,
  output [11:0] c_addr, input c_q, input any_cov,
  output [9:0] slot_v
);
  localparam [3:0] P_IDLE = 0, P_CHK = 1, P_COV1 = 2, P_COV2 = 3, P_REC = 4, P_WB = 5, P_RR = 6, P_RR2 = 7, P_ACT = 8, P_PR = 9, P_PRW = 10, P_WR = 11, P_FL = 12, P_DONE = 13;
  reg [3:0] st;
  reg signed [15:0] qx, qy;
  reg [11:0] ccell; reg [17:0] crec; reg cvalid, cdirty;
  reg [31:0] rdat;
  wire lookup = clipped & any_cov;
  wire [3:0] cs = cols64 ? 4'd6 : 4'd5;
  wire inr = (qx >= 0) && (qy >= 0) && (qx < $signed({6'd0, bw})) && (qy < $signed({6'd0, bh}));
  wire [9:0] ax = left + qx[9:0], ay = top + qy[9:0];
  wire [11:0] cellx = ({5'd0, ay[9:3]} << cs) + {5'd0, ax[9:3]};
  wire hit = cvalid && (ccell == cellx);
  wire [5:0] fl = flags;
  wire inv = fl[0], over = fl[1];
  wire bright = fl[4] ? crec[16] : fl[2];
  wire flash = fl[5] ? crec[17] : fl[3];
  wire [7:0] colour = (((bright && ink[7:3] == 5'd0) ? (ink | 8'd8) : ink)) & (c256 ? 8'hFF : 8'h0F);
  wire [7:0] paper = crec[15:8];
  wire [1:0] lane = c256 ? ax[1:0] : ax[2:1];
  wire [31:0] sh = rdat >> {lane, 3'd0};
  wire [7:0] oldb = sh[7:0];
  wire [7:0] oldp = c256 ? oldb : (ax[0] ? {4'd0, oldb[3:0]} : {4'd0, oldb[7:4]});
  wire [7:0] papm = c256 ? paper : {4'd0, paper[3:0]};
  wire on = over ? ((oldp != papm) == inv) : ~inv;
  wire [7:0] newp = on ? colour : papm;
  wire [7:0] nbyte = c256 ? newp : (ax[0] ? {oldb[7:4], newp[3:0]} : {newp[3:0], oldb[3:0]});
  wire need_read = over | ~c256;
  assign c_addr = cellx;
  assign m_req = (st == P_PR) | (st == P_WR);
  assign m_we = (st == P_WR);
  assign m_addr = (pic ? 17'hC000 : 17'h0) + ({7'd0, ay} << lw) + {9'd0, c256 ? ax[9:2] : {1'b0, ax[9:3]}};
  assign m_be = m_we ? (4'b0001 << lane) : 4'hF;
  assign m_wdata = {4{nbyte}};
  assign r_re = (st == P_RR);
  `ifdef PLANT_CACHE
  assign r_we = (st == P_WB);
`else
  assign r_we = (st == P_WB) | (st == P_FL && cvalid && cdirty);
`endif
  assign r_addr = {pic, (st == P_WB || st == P_FL) ? ccell : cellx};
  assign r_d = crec;
  assign slot_v = ((st == P_PR && m_ack && over) ? 10'd1 : 10'd0) + ((st == P_WR && m_ack) ? (c256 ? 10'd1 : 10'd2) : 10'd0);
  always @(posedge clk) begin
    done <= 1'b0;
    if (rst || clr) begin st <= P_IDLE; cvalid <= 1'b0; cdirty <= 1'b0; end
    else case (st)
      P_IDLE: begin
        if (go) begin qx <= px; qy <= py; st <= P_CHK; end
        else if (flush) st <= P_FL;
      end
      P_CHK: st <= inr ? (lookup ? P_COV1 : P_REC) : P_DONE;
      P_COV1: st <= P_COV2;
      P_COV2: st <= c_q ? P_DONE : P_REC;
      P_REC: st <= hit ? P_ACT : (cvalid && cdirty) ? P_WB : P_RR;
      P_WB: begin cdirty <= 1'b0; cvalid <= 1'b0; st <= P_RR; end
      P_RR: st <= P_RR2;
      P_RR2: begin crec <= r_q; ccell <= cellx; cvalid <= 1'b1; cdirty <= 1'b0; st <= P_ACT; end
      P_ACT: st <= need_read ? P_PR : P_WR;
      P_PR: if (m_ack) st <= P_PRW;
      P_PRW: if (m_rvalid) begin rdat <= m_rdata; st <= P_WR; end
      P_WR: if (m_ack) begin
        crec <= {flash, bright, paper, on ? colour : crec[7:0]}; cdirty <= 1'b1; st <= P_DONE;
      end
      P_FL: begin
        cdirty <= 1'b0;
        st <= P_DONE;
      end
      P_DONE: begin done <= 1'b1; st <= P_IDLE; end
      default: st <= P_IDLE;
    endcase
  end
endmodule
