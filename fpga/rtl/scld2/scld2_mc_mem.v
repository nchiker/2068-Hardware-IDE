// Ours (Engine 2, fpga/ENGINE2_BRIEF.md 4.4 and 4.5, port rules F-68), MIT. The memory interface of scld2_mc: the request for a memory act (1..8) from the address in RF[d] (half-byte address:
// word = [19:3], lane [2:0]), the stall until the act completes, the one outstanding read (OUTST), the loop counter CNT with LAST and zero, FIRSTF, and the slot count `slot_r` that
// feeds scld2_pace. m_req depends on the microinstruction, OUTST and the phase only: no combinational path from m_ack or m_rvalid to m_req. m_ack does reach `stall` (allowed by F-68).
// A write that reads first (a half lane, a 16-colour point, a pixel copy) has three phases: 0 the read request, 1 waiting for m_rvalid, 2 the write request; every other act has one request.
// M4-3: WRL (28) and GWB with K[0] (30) are writes too (one phase, no read before; their words come from scld2_mc_word, their slots from SLOT, so 0 here); like every write they count CNT down.
// Acts: 1 RD, 2 RD1, 3 RDS, 4 RDS1 (reads); 5 WRF, 6 WRC, 7 WRP, 8 WRX (writes); 10 RWRF and 22 DECN count down CNT; 13 LDCNT loads it (and FIRSTF); 20 SLOT loads slot_r.
// FPGA: a 16-bit down counter (16 ALU cells), about 34 flops, a handful of decodes; no RAM.
module scld2_mc_mem (
  input clk, input rst,
  input [4:0] act, input k0, input cntoff, input n, input done_ui, input [19:0] ra, input [15:0] res, input fl0,
  input rf_needed, input [3:0] wslots, input over,
  input hold, output outst_o,            // G3: a FILL act waits (hold: no request yet)
  input m_ack, input m_rvalid, input m_idle,     // m_idle: no posted write still waits on the way to the memory (W1 review 1)
  output m_req, output m_we, output [16:0] m_addr,
  output stall, output mcmpl,
  output firstf, output last, output cz,
  output reg [9:0] slot_r, output reg rk_desc, output reg rk_snib, output reg [2:0] slc
);
  reg [15:0] cnt; reg ff, outst; reg [1:0] phase;
  reg nocnt;           // LDFL CNTOFF (d = 15): while set, writes and record accesses do not count CNT down (a recolour inside a line); N gives the value, LDCNT clears it
  wire isrd = (act >= 5'd1) & (act <= 5'd4), wext = (act == 5'd28) | ((act == 5'd30) & k0), isw = ((act >= 5'd5) & (act <= 5'd8)) | wext, memact = isrd | isw;
  assign m_req = memact & ~outst & ~hold;
  assign outst_o = outst;
  assign m_we = isw & ((phase == 2'd2) | ~rf_needed);
  assign m_addr = ra[19:3];
  wire ack = m_req & m_ack;
  assign mcmpl = ack & (isrd | m_we);
  // W1 review 1: the engine is busy until its last write is where a CPU access comes after it: $52 must not say free before
`ifdef PLANT_EJIDLE
  assign stall = (memact & ~mcmpl) | (done_ui & outst);                       // planted fault (bench only): m_idle left out
`else
  assign stall = (memact & ~mcmpl) | (done_ui & (outst | ~m_idle));
`endif
  assign firstf = ff; assign last = (cnt == 16'd1); assign cz = (cnt == 16'd0);
  wire rd_ack = ack & ~m_we;                        // a read request is taken (a read act, or the read before a write)
  wire dec = ((mcmpl & isw) | (act == 5'd10) | (act == 5'd22)) & ~nocnt;
  always @(posedge clk) if (rst | (act == 5'd13)) nocnt <= 1'b0; else if ((act == 5'd21) & cntoff) nocnt <= n;
  // the slots of the completing access: a read's by its act (a read before a write: 1 only for a point's OVER, WRP; the reads before WRF and WRX are 0, brief 4.4), a write's from the
  // data unit; SLOT loads a lump. (Mid review I1: this was `isw & over`, which gave a 16-colour fill's half-lane read and a pixel copy's read 1 slot whenever PFL held OVER.)
  wire [9:0] sl = ack ? (m_we ? {6'd0, wext ? 4'd0 : wslots} : {9'd0, (act == 5'd2) | (act == 5'd4) | ((act == 5'd7) & over)}) : (act == 5'd20) ? res[9:0] : 10'd0;
  always @(posedge clk) begin
    if (rst) begin outst <= 1'b0; phase <= 2'd0; end
    else begin
      if (rd_ack) outst <= 1'b1; else if (m_rvalid) outst <= 1'b0;
      if (rd_ack & isw) phase <= 2'd1; else if (m_rvalid & phase == 2'd1) phase <= 2'd2; else if (mcmpl) phase <= 2'd0;
    end
    if (rd_ack) begin rk_desc <= (act == 5'd3) & fl0; rk_snib <= (act == 5'd4); if (act == 5'd4) slc <= ra[2:0]; end
    slot_r <= sl;
    if (act == 5'd13) begin cnt <= res; ff <= 1'b1; end
    else begin
      if (dec) cnt <= cnt - 16'd1;
      if (mcmpl & ((act == 5'd5) | (act == 5'd6))) ff <= 1'b0;
    end
  end
endmodule
