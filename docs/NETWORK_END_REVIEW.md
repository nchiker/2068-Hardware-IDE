# Network step: end-of-step review and what was done (2026-12-08)

The review's findings, and the builder's fixes. Nothing here was tried between two computers or on a Pi 400.

| # | Finding | Done | Shown by |
|---|---|---|---|
| 1 | Unread lines sent to everyone filled a sender's 4 KB, and addressed lines then waited for ever | Lines to all have their own room per sender (1 KB, 32 lines): the oldest go. They never cause "full", and never push out a sender whose addressed mail is unread | `link` |
| 2 | A delayed copy of an earlier message was stored again | Each room keeps the number of the last message completed; one not newer (within 1,024 behind, counting round 65,536) is answered "taken" and not stored | `link` |
| 3 | The demo had nothing to read off the public web; its words named a tick the Pi lacks; "Network needs the network"; the line was covered at once | Elsewhere it reads the project's public `demos/network.txt`; "Is the network on?"; "This demo uses your network. Turn it on?"; the receiver waits 5 s before the picture | `network-demo`, `link-lab` |
| 4 | `CLOSE #` said nothing when its last line or end mark was lost | **J** (**D** at BREAK) and the stream stays, keeping its handle; `CLOSE #` again closes it. A stream that sent nothing closes quietly | `link` |
| 5 | A newcomer with a lower id could take a number from a machine long holding it | "here" carries a flag "held longer than the claim time"; that holder keeps it. Claim time 1 s through the bridge | `link`, `bridge-net` |
| 6 | The bridge loaded `pi_net` without `--net`; `net on` trusted only the file | Loaded only with `--net`; `pi-kit net on\|off` also checks `/pi/info`'s `net` field after the restart | `pi-card` |
| 7 | Tunnels and virtual interfaces counted as home; too many sources cleared every count; `:443` allowed | Left out by name; a count is forgotten only once full again, else the new source is refused, with 2,000 a second over all; `:443` refused. Manual: a public Wi-Fi with private addresses counts as home | `bridge-net` |
| 8 | `SAVE CODE` of ROM addresses on `c:` and `n:` differs from tape | Said in `STORAGE.md` and the manual | |
| 9 | `link-lab` failed under load and pressed the key matrix | The owner's lines are real key events, held for frames of the 2068. The cause of the failures was the test reading the character shapes through memory while a command bank lay over them: it reads the ROM file now. Four copies run at once passed | `link-lab` |
| 10 | Docs | Any rebuild of the machine empties the mailbox; "a redirect is J" is the browser's; "choose the ROM in both" gone; `LOAD "n:1" CODE` of a BASIC program uses it up and gives R | |
| 11 | "2nd machine" did not set up what it needs | It asks once ("2nd machine needs Network and Classic + * commands. Set both? (restarts)"), sets both on yes, and the second window is past the start screen | `link-lab` |

Also: Chrome in the tests now resolves no outside name, so no test can reach the internet by mistake. The demo has not read
the real public file (it is there only once this work is pushed).

## The owner's typed test, key for key
1. Open the lab. On the Machine tab press **2nd machine**, then **Set both**.
2. First window: `Alt`, `Ctrl+4`, `4,"n:2":`, `P`, `#4;"HELLO":`, `Alt`, `Ctrl+5`, `4`, `Enter`. It shows `0 OK`.
3. Second window: `Alt`, `Ctrl+4`, `4,"n:1":`, `I`, `#4;`, `Alt`, `Ctrl+3`, `a$:`, `P`, `a$`, `Enter`. It shows `HELLO`.

(`Alt` is EXTEND MODE, `Ctrl` is SYMBOL SHIFT: `Ctrl+4` types OPEN #, `Ctrl+5` CLOSE #, `Ctrl+3` LINE; `P` is PRINT and
`I` INPUT at the start of a statement.)
