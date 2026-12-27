The helper board's logic, plain C++17 with no board calls (`fpga/NET_WIRE.md`, step E2). The board's firmware (not written) supplies `Platform`.
Test on a PC: `node tests/fpga-net-helper.mjs` (needs g++).
`pretend.cpp` (step E3) is the pretend network the present Pico runs: machine 2 (it answers "2 got: " and the line) and one web page for every address.
