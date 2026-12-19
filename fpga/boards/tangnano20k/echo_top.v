// Ours (F5 part 0), MIT.
// Echo test: the byte the PC sends over the BL616's serial bridge arrives on pin 70 (key_rx_dev) and goes straight out on pin 69 (uart_tx) through two
// synchroniser registers and one output register on the crystal clock. If a byte sent to /dev/ttyUSB1 comes back, pin 70 receives (the F5 key and tape routes can use it)
// and the report port works both ways; if nothing comes back, pin 70 does not receive and F-47 (5) falls back to pin 71 with a 3.3 V USB-serial adapter.
// LED 2 lights (active low) for about 0.1 s after each low level on pin 70, so a byte shows without the serial port. Nothing else.
module echo_top(input clk27, input key_rx_dev, output uart_tx, output [5:2] O_led);
  reg [1:0] s = 2'b11; reg q = 1'b1; reg [21:0] seen = 22'd0;
  always @(posedge clk27) begin
    s <= {s[0], key_rx_dev}; q <= s[1];
    if (!s[1]) seen <= 22'h3FFFFF; else if (seen != 22'd0) seen <= seen - 22'd1;
  end
  assign uart_tx = q;
  assign O_led = {3'b111, ~(seen != 22'd0)};
endmodule
