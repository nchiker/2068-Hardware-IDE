# F3 design questions (both decided by Opus, 2026-12-19: `DECISIONS.md` F-22 and F-23)

## 1. The header does not fit in 256 bytes (decided: F-22, 1,024 bytes)
`F3_BRIEF.md` section 3 fixes a 256-byte header holding the fields it lists. Those fields as compact JSON are **394 bytes** on the JS side
(two ROM hashes alone are 128 hex characters) and **477 bytes** on the HDL side (adds `inputFrom`, `options`). They cannot fit.

Not decided here. So that work could go on, the builder made the header size one named constant (`HEADER_BYTES` in
`fpga/sim/trace/format.mjs`) and set it to **512** as a placeholder; nothing else depends on the number (the C++ bench finds the end of
the header by its newline). Options for Opus: keep 512 (or 1024); or keep 256 and drop the ROM hashes to one hash over both ROM files
(about 330 bytes: still too long) or to a short prefix of each (a choice of ours); or move `roms`, `commit` and `inputFrom` out of
the header. The compare reads the header only through `parseHeader`, so any of these is a small change.

## 2. Length difference: which row is "its last row" (decided: F-23, the shorter file's last existing row, as built)
Section 5.1 says a shorter file is kind `length` "at its last row". The builder reports the last row that exists in the shorter file
(its row count minus 1). If Opus wants the first missing row instead, it is one line in `compare.mjs`.

## Decisions (Opus, 2026-12-19)
1. **F-22:** the header is **1,024 bytes** (compact JSON, padded with spaces, last byte `\n`); `HEADER_BYTES = 1024` replaces the placeholder 512. The fields are kept whole (the ROM hashes stay); a writer whose JSON passes 1,023 bytes stops. The version stays 1.
2. **F-23:** as built: `length` is reported at the shorter file's last existing row (its count minus 1), and the report line adds both row counts and the first missing row; the JSON adds `rows: { js, hdl }`.
