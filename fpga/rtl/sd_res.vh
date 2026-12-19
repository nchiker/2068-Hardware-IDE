// Ours (F1b), MIT.
// The tester's results, one list used on both sides of the bus (sd_core packs them, sd_lines unpacks them): the order is the bus order.
// Width: 1 + 1 + 6 + 16 + 1 + 21 + 32 + 9 + 6 + 48 (swc) + 3 (holes) + 1 (disagree) + 16 (lock_lost) + 2 (cap_c) + 2 (cap_sel) + 4 (psda) + 5 (win_len) + 6 x 12 + 16 + 16 + 16 + 12 + 9 (swh) + 16 (hold_err) = 331 (sd_core's res and sd_lines' wires must both match it).
`define SD_RES_LIST done, pass, ph, err_data, have_bad, bad_addr, bad_xor, swa, swb, swc, holes, disagree, lock_lost, cap_c, cap_sel, psda, win_len, lat_hit, lat_empty, lat_miss, bl_hit, bl_empty, bl_miss, err_burst, kind_err, refs, lat_max, swh, hold_err
`define SD_RES_W 331
