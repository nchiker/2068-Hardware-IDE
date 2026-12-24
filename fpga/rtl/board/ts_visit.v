// Ours (storage S2), MIT. The hidden entry of the storage program (fpga/STORAGE_BRIEF.md section 3). A "visit": the next true opcode fetch that starts an instruction is given "JP $0010" in place of memory's bytes,
// the hidden map (vis) comes in after the third byte, the program does one step, writes the EXIT port and runs JP 0, whose two address bytes are replaced by the address of the fetch that was replaced (ret).
// Nothing is written to the program's memory or stack. The door mechanism (patch bytes) with one more source, chosen by a state register instead of an address compare.
// trap: a visit is asked for (ts_store). start: the first tick of T1 of an opcode fetch that starts an instruction (no prefix pending, not HALT). take: the tick in which the CPU takes a memory read's byte.
// vwin: from the first tick of the replaced fetch (combinational there) to the take of the return's last byte: the doors' events and the slow door's tag are masked and the frame request does not count.
// vsub / vbyte: the byte the CPU is given (registered; the CPU takes it in T2 or later). vis: the hidden map, from the third byte to the last. vint: the Z80's interrupt line is held off: from the replaced fetch
// until one instruction of the program has started after the return.
// FPGA: 3 + 16 + 8 + 2 flops, a few gates. Planted faults for tests/fpga-store-door.mjs (bench only): PLANT_ST_INTEARLY, PLANT_ST_VISEARLY, PLANT_ST_VISLATE, PLANT_ST_MASKVIS.
module ts_visit #(parameter [15:0] ENTRY = 16'h0010) (
  input  clk, input rst,
  input  trap, input start, input take, input exit_w, input [15:0] a,
  output vis, output reg vsub, output reg [7:0] vbyte, output vwin, output vint,
  output go                                  // one tick: a visit begins
);
  localparam [2:0] IDLE = 3'd0, OP = 3'd1, LO = 3'd2, HI = 3'd3, IN = 3'd4, XOP = 3'd5, XLO = 3'd6, XHI = 3'd7;
  reg [2:0] st = IDLE; reg [15:0] ret = 16'd0; reg imask = 1'b0, late = 1'b0;
  initial begin vsub = 1'b0; vbyte = 8'hC3; end
  assign go = start && trap && st == IDLE;
`ifdef PLANT_ST_VISEARLY
  assign vis = st == HI || st >= IN;                                     // planted fault (bench only): the hidden map comes in one byte early
`elsif PLANT_ST_VISLATE
  assign vis = st >= IN && !late;                                        // planted fault (bench only): the hidden map comes in one byte late
`else
  assign vis = st >= IN;
`endif
`ifdef PLANT_ST_MASKVIS
  assign vwin = vis;                                                     // planted fault (bench only): the masks act only while the hidden map is in
`else
  assign vwin = go || st != IDLE;
`endif
  assign vint = st != IDLE || imask;
  always @(posedge clk) begin
    if (rst) begin st <= IDLE; vsub <= 1'b0; imask <= 1'b0; late <= 1'b0; end
    else begin
      if (take) late <= 1'b0;
      if (start && st == IDLE) imask <= 1'b0;                            // the first instruction after a return has started: its end may take the interrupt
      if (go) begin st <= OP; ret <= a; vsub <= 1'b1; vbyte <= 8'hC3; end
      else case (st)
        OP:  if (take) begin st <= LO; vbyte <= ENTRY[7:0]; end
        LO:  if (take) begin st <= HI; vbyte <= ENTRY[15:8]; end
        HI:  if (take) begin st <= IN; vsub <= 1'b0; late <= 1'b1; end
        IN:  if (exit_w) st <= XOP;
        XOP: if (take) begin st <= XLO; vsub <= 1'b1; vbyte <= ret[7:0]; end      // the JP's opcode is the program's own byte
        XLO: if (take) begin st <= XHI; vbyte <= ret[15:8]; end
        XHI: if (take) begin st <= IDLE; vsub <= 1'b0;
`ifdef PLANT_ST_INTEARLY
          imask <= 1'b0;                                                 // planted fault (bench only): the request can be taken before any instruction of the program has run
`else
          imask <= 1'b1;
`endif
        end
        default: ;
      endcase
    end
  end
endmodule
