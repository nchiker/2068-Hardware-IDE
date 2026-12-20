// Ours (engine core measurement, fpga/ENGINE_BRIEF.md 4.3), MIT. The drawing engine: loads a command's parameters (byte 14 first, so ans_clr comes at most 3 clocks after the command write), computes the
// box and colours, runs the rectangle mover, writes the cursor bytes and answers, and keeps the pacing debt (scld2_pace). It sees no CPU: the front gives it `start` (the clock c0 of the command write) and
// `go` (the next clock), and reads its busy and run. Commands 1 (clear), 4 (box) in part 1; 2, 5 in part 2; 7, 8 in part 3.
module scld2_engine (
  input clk, input rst,
  input start, input go, input [3:0] cmd, input [2:0] mode, input drawn, input romset, input [2:0] win,
  input [7:0] view_left, input [7:0] view_top,
  output [4:0] p_idx, input [7:0] p_q, output [3:0] w_idx, input [7:0] w_q, output w_we, output [7:0] w_wd,
  output ans_clr, output ans_we, output [39:0] ans,
  input clr_pace,
  output busy, output run, output [9:0] slot_v,
  output m_req, output m_we, output [16:0] m_addr, output [3:0] m_be, output [31:0] m_wdata, input m_ack, input m_rvalid, input [31:0] m_rdata,
  output [12:0] r_addr, output r_re, output r_we, output [17:0] r_d, input [17:0] r_q,
  output [11:0] c_addr, input c_q, input any_cov
);
  localparam [3:0] E_IDLE = 0, E_LOAD = 1, E_BOX = 2, E_PREP = 3, E_RECT = 4, E_END = 5, E_END2 = 6, E_DONE = 7, E_FL = 8;
  reg [3:0] st; reg run_r;
  reg [4:0] ld;
  // the mode's shape
  wire c256 = (mode == 3'd2) | (mode == 3'd4) | (mode == 3'd6);
  wire cols64 = mode >= 3'd3;
  wire tall = mode >= 3'd5;
  wire [2:0] lw = (mode == 3'd1) ? 3'd5 : (mode == 3'd4 || mode == 3'd6) ? 3'd7 : 3'd6;
  wire [9:0] width = cols64 ? 10'd512 : 10'd256;
  wire [9:0] height = tall ? 10'd384 : 10'd192;
  wire [6:0] cols = cols64 ? 7'd64 : 7'd32;
  wire [6:0] rows = tall ? 7'd48 : 7'd24;
  // the parameter index and the window byte shown this clock
  reg [4:0] pi;
  always @* begin
    case (ld)
      5'd0: pi = 5'd14;
      5'd15: pi = 5'd15;
      5'd16: pi = 5'd26;
      5'd17: pi = 5'd28;
      5'd18: pi = 5'd29;
      5'd19: pi = 5'd30;
      5'd20: pi = 5'd31;
      default: pi = ld - 5'd1;
    endcase
  end
  assign p_idx = pi;
  wire [3:0] wseq = (ld < 5'd4) ? ld[3:0] : (ld[3:0] + 4'd1);                      // ld 0..3 -> bytes 0..3; 4..7 -> 5..8
  assign w_idx = (st == E_END) ? 4'd4 : (st == E_END2) ? 4'd5 : wseq;
  // the loaded parameters
  reg [7:0] p12, p13, p14, p15, p26, p28, p29, p30, p31, w0, w1, w2, w3, w5, w6, w7, w8;
  reg signed [15:0] x, y, w, h, tx, ty;
  // the box (registered at E_BOX)
  reg [9:0] left, top, bw, bh; reg clipped;
  reg [7:0] ink, paper; reg [5:0] flags;
  wire basic = romset & (win == 3'd0) & (mode >= 3'd3);
  wire signed [9:0] colsm = $signed({3'd0, cols}) - $signed({2'b0, w0});
  wire signed [9:0] rowsm = $signed({3'd0, rows}) - $signed({2'b0, w1});
  wire signed [9:0] bwc = ($signed({2'b0, w2}) < colsm) ? $signed({2'b0, w2}) : colsm;
  wire signed [9:0] bhc = ($signed({2'b0, w3}) < rowsm) ? $signed({2'b0, w3}) : rowsm;
  wire stock = (mode <= 3'd2);
  reg [7:0] vlq, vtq;
  wire [9:0] vl8 = {2'd0, vlq[4:0], 3'd0}, vt8 = {2'd0, vtq[4:0], 3'd0};
  wire [9:0] bw_n = (win == 3'd0) ? (stock ? (width - vl8) : width) : (bwc[9] ? 10'd0 : {bwc[6:0], 3'd0});
  wire [9:0] bh_n = (win == 3'd0) ? (stock ? (height - vt8) : height) : (bhc[9] ? 10'd0 : {bhc[6:0], 3'd0});
  wire [9:0] left_n = (win == 3'd0) ? (stock ? vl8 : 10'd0) : {w0[6:0], 3'd0};
  wire [9:0] top_n = (win == 3'd0) ? (stock ? vt8 : 10'd0) : {w1[6:0], 3'd0};
  // colours: clears (1, 2, 4) take the permanent set when basic, draws (7, 8) the temporary one
  wire is_clear = (cmd == 4'd1) | (cmd == 4'd2) | (cmd == 4'd4);
  wire [7:0] ink_n = is_clear ? (basic ? p29 : w6) : (basic ? p26 : w6);
  wire [7:0] paper_n = basic ? p30 : w7;
  wire [5:0] flags_n = is_clear ? {2'b0, (basic ? p31[3:2] : w8[3:2]), 2'b0} : (basic ? p28[5:0] : {2'b0, w8[3:0]});
  function [7:0] shade(input [7:0] c, input bright);
    shade = ((bright && c[7:3] == 5'd0) ? (c | 8'd8) : c) & (c256 ? 8'hFF : 8'h0F);
  endfunction
  wire bright = flags[2];
`ifdef PLANT_RECORD
  wire rbright = 1'b0;
`else
  wire rbright = bright;
`endif
  wire [7:0] sh_ink = shade(ink, rbright), sh_paper = shade(paper, bright);
  wire [7:0] fcol = (cmd == 4'd4 && !p15[0]) ? shade(ink, bright) : sh_paper;
  wire [17:0] frec = {flags[3], flags[2], sh_paper, sh_ink};
  // the rectangle mover
  reg rect_go, opc, phase; wire rect_done;
  wire spic = (cmd == 4'd5 && p14[7]) ? p14[0] : drawn;
  wire [6:0] mrows = ({2'b0, p13} < {2'b0, bh[9:3]}) ? p13[6:0] : bh[9:3];
  wire [9:0] by = {mrows, 3'd0};
  wire [9:0] rect_slots;
  wire use_pt = (cmd == 4'd7) | (cmd == 4'd8);
  wire rm_req, rm_we; wire [16:0] rm_addr; wire [3:0] rm_be; wire [31:0] rm_wdata; wire [12:0] rr_addr; wire rr_re, rr_we; wire [17:0] rr_d; wire [11:0] rc_addr;
  scld2_rect u_rect (.clk(clk), .rst(rst), .go(rect_go), .op_copy(opc), .x(x), .y(y), .w(w), .h(h), .tx(tx), .ty(ty),
    .left(left), .top(top), .bw(bw), .bh(bh), .clipped(clipped), .c256(c256), .cols64(cols64), .lw(lw), .pic(drawn), .spic(spic),
    .fcol(fcol), .frec(frec), .done(rect_done),
    .m_req(rm_req), .m_we(rm_we), .m_addr(rm_addr), .m_be(rm_be), .m_wdata(rm_wdata), .m_ack(m_ack), .m_rvalid(m_rvalid), .m_rdata(m_rdata),
    .r_addr(rr_addr), .r_re(rr_re), .r_we(rr_we), .r_d(rr_d), .r_q(r_q), .c_addr(rc_addr), .c_q(c_q), .any_cov(any_cov), .slot_v(rect_slots));
  // lines and points
  reg line_go, e_pt_go, pt_fl, pt_clr;
  wire line_done, line_ans_we, line_pt_go, pt_done; wire signed [15:0] line_px, line_py; wire [39:0] line_ans;
  wire [15:0] lines = {p13, p12};
  wire [9:0] ah = (lines != 16'd0 && lines < {6'd0, bh}) ? lines[9:0] : bh;
  wire [9:0] bh_pt = (cmd == 4'd7) ? ah : bh;
  wire pm_req, pm_we; wire [16:0] pm_addr; wire [3:0] pm_be; wire [31:0] pm_wdata; wire [12:0] pr_addr; wire pr_re, pr_we; wire [17:0] pr_d; wire [11:0] pc_addr; wire [9:0] pt_slots;
  scld2_line u_line (.clk(clk), .rst(rst), .go(line_go), .stock(p14[0]), .x0(x), .y0(y), .x1(tx), .y1(ty), .bw(bw), .ah(ah),
    .pt_go(line_pt_go), .pt_x(line_px), .pt_y(line_py), .pt_done(pt_done), .done(line_done), .ans_we(line_ans_we), .ans(line_ans));
  scld2_point u_point (.clk(clk), .rst(rst), .go((cmd == 4'd7) ? line_pt_go : e_pt_go), .flush(pt_fl), .clr(pt_clr),
    .px((cmd == 4'd7) ? line_px : x), .py((cmd == 4'd7) ? line_py : y),
    .left(left), .top(top), .bw(bw), .bh(bh_pt), .clipped(clipped), .c256(c256), .cols64(cols64), .lw(lw), .pic(drawn), .ink(ink), .flags(flags), .done(pt_done),
    .m_req(pm_req), .m_we(pm_we), .m_addr(pm_addr), .m_be(pm_be), .m_wdata(pm_wdata), .m_ack(m_ack), .m_rvalid(m_rvalid), .m_rdata(m_rdata),
    .r_addr(pr_addr), .r_re(pr_re), .r_we(pr_we), .r_d(pr_d), .r_q(r_q), .c_addr(pc_addr), .c_q(c_q), .any_cov(any_cov), .slot_v(pt_slots));
  assign m_req = rm_req | pm_req; assign m_we = use_pt ? pm_we : rm_we; assign m_addr = use_pt ? pm_addr : rm_addr; assign m_be = use_pt ? pm_be : rm_be; assign m_wdata = use_pt ? pm_wdata : rm_wdata;
  assign r_addr = use_pt ? pr_addr : rr_addr; assign r_re = rr_re | pr_re; assign r_we = rr_we | pr_we; assign r_d = use_pt ? pr_d : rr_d;
  assign c_addr = use_pt ? pc_addr : rc_addr;
  // cursor bytes and answers
`ifdef PLANT_CURSOR
  wire cur2 = 1'b0;
`else
  wire cur2 = (cmd == 4'd2) && (w5 >= p13);
`endif
  assign w_we = (st == E_END && cmd == 4'd1) | (st == E_END2 && (cmd == 4'd1 || cur2));
  assign w_wd = (cmd == 4'd2) ? (w5 - p13) : 8'd0;
  assign ans_clr = (st == E_LOAD) && (ld == 5'd0) && (cmd == 4'd7) && p_q[0];
  assign ans_we = line_ans_we; assign ans = line_ans;
  // pacing
  reg [9:0] slot_r;
  scld2_pace u_pace (.clk(clk), .rst(rst), .start(start), .clr(clr_pace), .run(run_r), .v(slot_r), .busy(busy));
  assign run = run_r;
  assign slot_v = slot_r;
  always @(posedge clk) begin
    slot_r <= rect_slots + pt_slots;
    rect_go <= 1'b0; line_go <= 1'b0; e_pt_go <= 1'b0; pt_fl <= 1'b0; pt_clr <= 1'b0;
    if (rst) begin st <= E_IDLE; run_r <= 1'b0; ld <= 5'd0; end
    else begin
      if (start) run_r <= 1'b1;
      case (st)
        E_IDLE: if (go) begin st <= E_LOAD; ld <= 5'd0; vlq <= view_left; vtq <= view_top; end
        E_LOAD: begin
          case (ld)
            5'd0: p14 <= p_q;
            5'd1: x[7:0] <= p_q;   5'd2: x[15:8] <= p_q;
            5'd3: y[7:0] <= p_q;   5'd4: y[15:8] <= p_q;
            5'd5: w[7:0] <= p_q;   5'd6: w[15:8] <= p_q;
            5'd7: h[7:0] <= p_q;   5'd8: h[15:8] <= p_q;
            5'd9: tx[7:0] <= p_q;  5'd10: tx[15:8] <= p_q;
            5'd11: ty[7:0] <= p_q; 5'd12: ty[15:8] <= p_q;
            5'd13: p12 <= p_q;
            5'd14: p13 <= p_q;
            5'd15: p15 <= p_q;
            5'd16: p26 <= p_q;
            5'd17: p28 <= p_q;
            5'd18: p29 <= p_q;
            5'd19: p30 <= p_q;
            5'd20: p31 <= p_q;
            default: ;
          endcase
          case (ld)
            5'd0: w0 <= w_q; 5'd1: w1 <= w_q; 5'd2: w2 <= w_q; 5'd3: w3 <= w_q;
            5'd4: w5 <= w_q; 5'd5: w6 <= w_q; 5'd6: w7 <= w_q; 5'd7: w8 <= w_q;
            default: ;
          endcase
          ld <= ld + 5'd1;
          if (ld == 5'd20) st <= E_BOX;
        end
        E_BOX: begin
          pt_clr <= 1'b1;
          left <= left_n; top <= top_n; bw <= bw_n; bh <= bh_n; clipped <= (win == 3'd0);
          ink <= ink_n; paper <= paper_n; flags <= flags_n;
          st <= E_PREP;
        end
        E_PREP: begin
          phase <= 1'b0; opc <= 1'b0;
          if (cmd == 4'd1) begin x <= 16'sd0; y <= 16'sd0; w <= {6'd0, bw}; h <= {6'd0, bh}; end
          if (cmd == 4'd2) begin x <= 16'sd0; y <= {6'd0, by}; w <= {6'd0, bw}; h <= {6'd0, bh - by}; tx <= 16'sd0; ty <= 16'sd0; opc <= 1'b1; end
          if (cmd == 4'd5) opc <= 1'b1;
          if (cmd == 4'd7) line_go <= 1'b1;
          if (cmd == 4'd8) e_pt_go <= 1'b1;
          if (!use_pt) rect_go <= 1'b1;
          st <= E_RECT;
        end
        E_RECT: if (use_pt) begin
          if ((cmd == 4'd7) ? line_done : pt_done) begin pt_fl <= 1'b1; st <= E_FL; end
        end else if (rect_done) begin
          if (cmd == 4'd2 && !phase) begin
            phase <= 1'b1; opc <= 1'b0; x <= 16'sd0; y <= {6'd0, bh - by}; w <= {6'd0, bw}; h <= {6'd0, by}; rect_go <= 1'b1;
          end else st <= E_END;
        end
        E_FL: if (pt_done) st <= E_END;
        E_END: st <= E_END2;
        E_END2: st <= E_DONE;
        E_DONE: begin run_r <= 1'b0; st <= E_IDLE; end
        default: st <= E_IDLE;
      endcase
    end
  end
endmodule
