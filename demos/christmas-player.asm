; The Christmas demo's music player (docs/XMAS_DEMO_PLAN.md): the shared player (music-player.inc) with this demo's numbers and tunes.
; Tested by tests/christmas-player.mjs.
        DEVICE NOSLOT64K
PLAYER  equ $F780
STEPF   equ 15                  ; frames a step (an eighth note): 120 beats a minute, 64 s round
STEPS   equ 256                 ; 32 bars of 8 eighths
BARSHIFT equ 3                  ; 8 steps a bar
CHORDMASK equ 3                 ; a chord stab on beats 2 and 4 of the bar (steps 2 and 6)
CHORDTICK equ 2
FILLBAR equ 31                  ; the drum fill in the last bar
        INCLUDE "music-player.inc"
        INCLUDE "christmas-tune.inc"
end:
        ASSERT end <= TABLE
        SAVEBIN "christmas-player.bin",PLAYER,end-PLAYER
