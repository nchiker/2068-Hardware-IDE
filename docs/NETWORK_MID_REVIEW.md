# Step N, mid-step review (after N2) and what was done

| # | Finding | Done |
|---|---|---|
| 1 | `INPUT #4;a$` fails on a quote, TAB or a control byte in the received line | The manual, `NETWORK.md` and the plan teach `INPUT #n;LINE a$`; text mode gives TAB as a space and any other byte under 32 (not CR) as `?` |
| 2 | A click on the words of the Network tick left it focused, so the next Space flipped it | The tick gives the keyboard back after any pointer click; `tests/web-lab.mjs` checks the words and a Space |
| 3 | A failed `MOVE` left a partial file over the old one | Storage command 11, DISCARD (`STORAGE.md`): a failed `MOVE`, from any source, leaves the destination file as it was |
| 4 | More home-network name endings | `.localdomain .internal .home .intranet .corp .private` and `fritz.box` (and below) are refused |
| 5 | A handle stayed taken when `CHANOPEN` failed, or when `MOVE`'s stream raised | Bank code catches stock's error (`TRAPERR`, `lib.inc`: `ERR_SP` and the existing door 2, no new door), tidies and lets stock report |
| 6 | Bytes already received were readable after off then on | The host counts switch-offs; a handle opened before one stays failed |
| 7 | `MOVE`'s 256-byte buffer could run under the machine stack | Under many `GO SUB`s (or with the second display file) `MOVE` copies byte by byte |
| 8 | A wrong comment; `COMMANDS.md` behind; numeric `INPUT` | Fixed; the manual and `NETWORK.md` say that `INPUT #4;n` evaluates names found in the received text |
| 9 | Missing tests | `ON ERR` around `OPEN` and `INPUT`, `MOVE` into and out of a stream that errors, `$D4` put back (`tests/web.mjs`) |

Not tried on a Pi 400.
