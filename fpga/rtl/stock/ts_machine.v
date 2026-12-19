// ts_machine: the stock TS2068 around T80s (F4_BRIEF.md 4). One clock domain: `clk` with the clock enable `tick` (one master tick of 28.224 MHz, 8 a
// T-state); only rising edges. The CPU's clock enable is phase 7 of a T-state unless the SCLD stops it (ts_contend). Memory and ports as the JS machine has them.
// Outside memory (ROM images, RAM $8000-$FFFF) is the port of F4_BRIEF.md 4.3 / F-30: a read starts at phase 0 of the RD row and must arrive by phase 6, a
// write is posted at phase 6. Under TRACE_BENCH (simulation only) the bench port group of section 7.2 is added; in a build it is absent.
module ts_machine (
  input  clk, input tick, input rst,
  output [16:0] ext_addr, output ext_rd, output ext_wr, output [7:0] ext_wdata, input [7:0] ext_rdata
`ifdef TRACE_BENCH
  , // T80 observation
  output [15:0] dbg_a, output [7:0] dbg_do, output [6:0] dbg_pins, output dbg_intack_n, output [7:0] dbg_di, output dbg_int_n, output dbg_cen, output [2:0] dbg_phase,
  output dbg_row_new, output [7:0] dbg_f4, output [7:0] dbg_ff,
  // register readout and load (F3 section 4.4)
  input  dbg_wait_n, input dbg_hold, input dbg_cen_in,
  output [211:0] dbg_reg, output [15:0] dbg_bwz, output dbg_bq, output dbg_bsetei,
  input  dbg_dirset, input [211:0] dbg_dir, input [15:0] dbg_dirwz, input dbg_dirq,
  // overrides, each with an enable
  input  ov_stop_en, input ov_stop, input ov_int_en, input ov_int, input ov_di_en, input [7:0] ov_di,
  // preload (rst low, dbg_hold high)
  input  pl_en, input [7:0] pl_f4, input [7:0] pl_ff, input [2:0] pl_ph, input [7:0] pl_lt, input [8:0] pl_line,
  // display RAM backdoor
  input  bd_we, input [13:0] bd_addr, input [7:0] bd_din, output [7:0] bd_q
`endif
);
  wire [15:0] a; wire [7:0] cpu_do;
  wire mreq_n, iorq_n, rd_n, wr_n, m1_n, rfsh_n, halt_n, intack_n;
  wire [2:0] ph; wire [7:0] lt; wire [8:0] line; wire frame_start;
  wire row_new, prev_io, cen_sched;
  wire [7:0] f4, ff, port_byte, mem_byte, vid_q;
  wire exrom = ff[7];

  // the machine does not move while the bench holds it for a register read
`ifdef TRACE_BENCH
  wire tick_m = tick && !dbg_hold;
`else
  wire tick_m = tick;
`endif

  ts_vclock u_vclock (.clk(clk), .tick(tick_m), .rst(rst), .ph(ph), .lt(lt), .line(line), .frame_start(frame_start)
`ifdef TRACE_BENCH
    , .pl_en(pl_en), .pl_ph(pl_ph), .pl_lt(pl_lt), .pl_line(pl_line)
`endif
  );
  ts_contend u_contend (.clk(clk), .tick(tick_m), .rst(rst), .ph(ph), .mreq_n(mreq_n), .iorq_n(iorq_n), .rfsh_n(rfsh_n),
    .row_new(row_new), .prev_io(prev_io), .cen(cen_sched)
`ifdef TRACE_BENCH
    , .stop_ov_en(ov_stop_en), .stop_ov(ov_stop)
`endif
  );
  ts_ports u_ports (.clk(clk), .tick(tick_m), .rst(rst), .ph(ph), .row_new(row_new), .prev_io(prev_io),
    .a(a), .dout(cpu_do), .iorq_n(iorq_n), .rd_n(rd_n), .wr_n(wr_n), .m1_n(m1_n), .f4(f4), .ff(ff), .rd_data(port_byte)
`ifdef TRACE_BENCH
    , .pl_en(pl_en), .pl_f4(pl_f4), .pl_ff(pl_ff)
`endif
  );
  ts_mem u_mem (.clk(clk), .tick(tick_m), .ph(ph), .row_new(row_new), .a(a), .dout(cpu_do), .mreq_n(mreq_n), .rd_n(rd_n), .wr_n(wr_n),
    .f4(f4), .exrom(exrom), .mem_byte(mem_byte),
    .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata),
    .vid_addr(14'd0), .vid_q(vid_q)
`ifdef TRACE_BENCH
    , .bd_we(bd_we), .bd_addr(bd_addr), .bd_din(bd_din), .bd_q(bd_q)
`endif
  );

  // the data bus (F-28): the selected memory byte while MREQ and RD are active, the selected port byte while IORQ and RD are, else $FF
  wire mem_rd = !mreq_n && !rd_n, io_rd = !iorq_n && !rd_n;
  wire [7:0] di_hdl = mem_rd ? mem_byte : io_rd ? port_byte : 8'hFF;
`ifdef TRACE_BENCH
  wire [7:0] di = (ov_di_en && io_rd) ? ov_di : di_hdl;
  wire int_n = ov_int_en ? !ov_int : 1'b1;
  wire cen = dbg_hold ? dbg_cen_in : cen_sched;
  wire wait_n = dbg_wait_n;
`else
  wire [7:0] di = di_hdl;
  wire int_n = 1'b1;
  wire cen = cen_sched;
  wire wait_n = 1'b1;
`endif

  T80s u_cpu (.RESET_n(!rst), .CLK(clk), .CEN(cen), .WAIT_n(wait_n), .INT_n(int_n), .NMI_n(1'b1), .BUSRQ_n(1'b1),
    .M1_n(m1_n), .MREQ_n(mreq_n), .IORQ_n(iorq_n), .RD_n(rd_n), .WR_n(wr_n), .RFSH_n(rfsh_n), .HALT_n(halt_n), .IntAck_n_o(intack_n), .BUSAK_n(),
    .OUT0(1'b0), .A(a), .DI(di), .DO(cpu_do)
`ifdef TRACE_BENCH
    , .REG(dbg_reg), .DIRSet(dbg_dirset), .DIR(dbg_dir), .DIRWZ(dbg_dirwz), .DIRQ(dbg_dirq), .BWZ(dbg_bwz), .BQ(dbg_bq), .BSetEI(dbg_bsetei), .BMC(), .BTS()
`endif
  );
`ifdef TRACE_BENCH
  assign dbg_a = a; assign dbg_do = cpu_do; assign dbg_pins = {!halt_n, !rfsh_n, !m1_n, !iorq_n, !mreq_n, !wr_n, !rd_n};
  assign dbg_intack_n = intack_n; assign dbg_di = di; assign dbg_int_n = int_n; assign dbg_cen = cen; assign dbg_phase = ph; assign dbg_row_new = row_new; assign dbg_f4 = f4; assign dbg_ff = ff;
`endif
endmodule
