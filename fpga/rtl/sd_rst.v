// Ours (F1b follow-up, review fix), MIT.
// The tester's reset: held until both rPLLs have locked for the first time, then released on the tester's clock after four clocks. It is NOT made again if LOCK drops
// later: the tester changes the chip clock's phase while it runs (sweep C) and counts what LOCK does then (LOCK LOST); a reset on that would clear the count and start the
// whole run again with the phase back at 8, which the careful phase change is there to avoid. Used by sd_top (the board) and sd_sim_top (the bench), so that the
// bench's LOCK drops go through this logic.
module sd_rst(input clk, input lock1, input lock2, output rst);
  reg up = 1'b0;                      // both rPLLs have been locked at least once
  reg [3:0] rs = 4'hF;
  always @(posedge clk) begin
    if (lock1 && lock2) up <= 1'b1;
    rs <= up ? {rs[2:0], 1'b0} : 4'hF;
  end
  assign rst = rs[3];
endmodule
