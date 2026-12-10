; The Showcase demo's music player (docs/STEP_R_PLAN.md): the shared player (music-player.inc) with the Showcase's numbers and tune.
; Tested by tests/showcase-player.mjs.
        DEVICE NOSLOT64K
PLAYER  equ $F800
STEPF   equ 7                   ; frames a step (a sixteenth): about 128 beats a minute
STEPS   equ 128                 ; 8 bars of 16: about 15 s round
BARSHIFT equ 4                  ; 16 steps a bar
CHORDMASK equ 3                 ; a chord stab on the off beats: 2, 6, 10, 14 of the bar
CHORDTICK equ 2
FILLBAR equ 7                   ; the drum fill in the last bar
        INCLUDE "music-player.inc"
        INCLUDE "showcase-tune.inc"
end:
        ASSERT end <= TABLE
        SAVEBIN "showcase-player.bin",$F800,end-$F800
