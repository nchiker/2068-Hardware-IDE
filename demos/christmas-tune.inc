; The Christmas demo's music, written note by note (docs/XMAS_DEMO_PLAN.md). Both tunes are traditional and in the public domain:
; Jingle Bells (James Lord Pierpont, 1857; the chorus) and We Wish You a Merry Christmas (an English carol). Both are in C major.
; A step is an eighth note, a bar is 8 steps, the loop is 32 bars = 256 steps = 64 s at 15 frames a step (120 beats a minute):
;   bars 0-15    Jingle Bells, the chorus (4/4, 16 bars); its last bar is a dotted half and the pickup of the next tune
;   bars 16-27   We Wish You a Merry Christmas twice (3/4, 8 bars and its pickup), written in the same 8-step bars: the notes keep their
;                lengths, the bar lines of the 3/4 fall between the player's
;   bars 28-31   "Jingle bells, jingle bells, jingle all the way", then round again
; Each voice a step: tune (chip 2 tone A), harmony (chip 2 tone B, a third below the tune), the bass and the chords bar by bar, the drums.
        MACRO nt note, steps    ; a note, then it carries on for the other steps
        db note
        ds steps-1
        ENDM
c4 equ oct4+_c
d4 equ oct4+_d
e4 equ oct4+_e
f4 equ oct4+_f
g4 equ oct4+_g
a4 equ oct4+_a
b4 equ oct4+_b
c5 equ oct5+_c
d5 equ oct5+_d
e5 equ oct5+_e
f5 equ oct5+_f
g5 equ oct5+_g

tune:
; ---- Jingle Bells: "Jingle bells, jingle bells, jingle all the way" (bars 0-3, again as 8-11)
        nt e5,2 : nt e5,2 : nt e5,4                     ; bar 0: jin-gle bells
        nt e5,2 : nt e5,2 : nt e5,4                     ; bar 1: jin-gle bells
        nt e5,2 : nt g5,2 : nt c5,3 : nt d5,1           ; bar 2: jin-gle all the way
        nt e5,8                                         ; bar 3: (way)
; "Oh what fun it is to ride in a one-horse open sleigh"
        nt f5,2 : nt f5,2 : nt f5,3 : nt f5,1           ; bar 4: oh what fun it
        nt f5,2 : nt e5,2 : nt e5,2 : nt e5,1 : nt e5,1 ; bar 5: is to ride in a
        nt e5,2 : nt d5,2 : nt d5,2 : nt e5,2           ; bar 6: one horse o-pen
        nt d5,4 : nt g5,4                               ; bar 7: sleigh, hey
        nt e5,2 : nt e5,2 : nt e5,4                     ; bar 8
        nt e5,2 : nt e5,2 : nt e5,4                     ; bar 9
        nt e5,2 : nt g5,2 : nt c5,3 : nt d5,1           ; bar 10
        nt e5,8                                         ; bar 11
        nt f5,2 : nt f5,2 : nt f5,3 : nt f5,1           ; bar 12
        nt f5,2 : nt e5,2 : nt e5,2 : nt e5,1 : nt e5,1 ; bar 13
        nt g5,2 : nt g5,2 : nt f5,2 : nt d5,2           ; bar 14: one horse o-pen (the second time up to G)
        nt c5,6 : nt g4,2                               ; bar 15: sleigh. And the pickup of the next tune
; ---- We Wish You a Merry Christmas, first time (steps 128-175); w = steps from its first bar
        nt c5,2 : nt c5,1 : nt d5,1 : nt c5,1 : nt b4,1 ; "wish you a mer-ry"
        nt a4,2 : nt a4,2 : nt a4,2                     ; "Christ-mas we"
        nt d5,2 : nt d5,1 : nt e5,1 : nt d5,1 : nt c5,1 ; "wish you a mer-ry"
        nt b4,2 : nt g4,2 : nt g4,2                     ; "Christ-mas we"
        nt e5,2 : nt e5,1 : nt f5,1 : nt e5,1 : nt d5,1 ; "wish you a mer-ry"
        nt c5,2 : nt a4,2 : nt g4,1 : nt g4,1           ; "Christ-mas and a"
        nt a4,2 : nt d5,2 : nt b4,2                     ; "hap-py new"
        nt c5,4 : nt g4,2                               ; "year", and the pickup for the second time
; ---- second time (steps 176-223)
        nt c5,2 : nt c5,1 : nt d5,1 : nt c5,1 : nt b4,1
        nt a4,2 : nt a4,2 : nt a4,2
        nt d5,2 : nt d5,1 : nt e5,1 : nt d5,1 : nt c5,1
        nt b4,2 : nt g4,2 : nt g4,2
        nt e5,2 : nt e5,1 : nt f5,1 : nt e5,1 : nt d5,1
        nt c5,2 : nt a4,2 : nt g4,1 : nt g4,1
        nt a4,2 : nt d5,2 : nt b4,2
        nt c5,6                                         ; "year"
; ---- the tag: "Jingle bells, jingle bells, jingle all the way" (bars 28-31)
        nt e5,2 : nt e5,2 : nt e5,4
        nt e5,2 : nt e5,2 : nt e5,4
        nt e5,2 : nt g5,2 : nt c5,3 : nt d5,1
        nt e5,8
harmony:
        ASSERT harmony-tune == STEPS
; ---- a third below the tune (a fourth below the tune's high G)
        nt c5,2 : nt c5,2 : nt c5,4
        nt c5,2 : nt c5,2 : nt c5,4
        nt c5,2 : nt e5,2 : nt a4,3 : nt b4,1
        nt c5,8
        nt d5,2 : nt d5,2 : nt d5,3 : nt d5,1
        nt d5,2 : nt c5,2 : nt c5,2 : nt c5,1 : nt c5,1
        nt c5,2 : nt b4,2 : nt b4,2 : nt c5,2
        nt b4,4 : nt e5,4
        nt c5,2 : nt c5,2 : nt c5,4
        nt c5,2 : nt c5,2 : nt c5,4
        nt c5,2 : nt e5,2 : nt a4,3 : nt b4,1
        nt c5,8
        nt d5,2 : nt d5,2 : nt d5,3 : nt d5,1
        nt d5,2 : nt c5,2 : nt c5,2 : nt c5,1 : nt c5,1
        nt e5,2 : nt e5,2 : nt d5,2 : nt b4,2
        nt a4,6 : nt e4,2
        nt a4,2 : nt a4,1 : nt b4,1 : nt a4,1 : nt g4,1
        nt f4,2 : nt f4,2 : nt f4,2
        nt b4,2 : nt b4,1 : nt c5,1 : nt b4,1 : nt a4,1
        nt g4,2 : nt e4,2 : nt e4,2
        nt c5,2 : nt c5,1 : nt d5,1 : nt c5,1 : nt b4,1
        nt a4,2 : nt f4,2 : nt e4,1 : nt e4,1
        nt f4,2 : nt b4,2 : nt g4,2
        nt a4,4 : nt e4,2
        nt a4,2 : nt a4,1 : nt b4,1 : nt a4,1 : nt g4,1
        nt f4,2 : nt f4,2 : nt f4,2
        nt b4,2 : nt b4,1 : nt c5,1 : nt b4,1 : nt a4,1
        nt g4,2 : nt e4,2 : nt e4,2
        nt c5,2 : nt c5,1 : nt d5,1 : nt c5,1 : nt b4,1
        nt a4,2 : nt f4,2 : nt e4,1 : nt e4,1
        nt f4,2 : nt b4,2 : nt g4,2
        nt a4,6
        nt c5,2 : nt c5,2 : nt c5,4
        nt c5,2 : nt c5,2 : nt c5,4
        nt c5,2 : nt e5,2 : nt a4,3 : nt b4,1
        nt c5,8
roots_at:
        ASSERT roots_at-harmony == STEPS

; ---- the accompaniment: a chord a bar (C, F, G and D minor) ----
; the bass is added to the root: the root on the first beat, its fifth on the third (a slow boom, not a run of octaves)
rC      equ oct3+_c
rF      equ oct3+_f
rG      equ oct2+_g
rD      equ oct3+_d
basspat: db 0,255,255,255, 7,255,255,255
; the chord of each bar (chosen to sit under the tune and its harmony): bars 0-15 Jingle Bells: C C C C F C C G, C C C C F C G C.
; 16-27 We Wish You: F Dm G C Dm C, F Dm G C Dm C. 28-31 the tag: C C C C
roots:  db rC, rC, rC, rC, rF, rC, rC, rG
        db rC, rC, rC, rC, rF, rC, rG, rC
        db rF, rD, rG, rC, rD, rC, rF, rD
        db rG, rC, rD, rC, rC, rC, rC, rC
; the two notes of the chord (chip 1 tones B and C): C = E G, F = A C, G = B D, Dm = A D
chordlo: db oct4+_e, oct4+_e, oct4+_e, oct4+_e, oct3+_a, oct4+_e, oct4+_e, oct3+_b
        db oct4+_e, oct4+_e, oct4+_e, oct4+_e, oct3+_a, oct4+_e, oct3+_b, oct4+_e
        db oct3+_a, oct3+_a, oct3+_b, oct4+_e, oct3+_a, oct4+_e, oct3+_a, oct3+_a
        db oct3+_b, oct4+_e, oct3+_a, oct4+_e, oct4+_e, oct4+_e, oct4+_e, oct4+_e
chordhi: db oct4+_g, oct4+_g, oct4+_g, oct4+_g, oct4+_c, oct4+_g, oct4+_g, oct4+_d
        db oct4+_g, oct4+_g, oct4+_g, oct4+_g, oct4+_c, oct4+_g, oct4+_d, oct4+_g
        db oct4+_c, oct4+_d, oct4+_d, oct4+_g, oct4+_d, oct4+_g, oct4+_c, oct4+_d
        db oct4+_d, oct4+_g, oct4+_d, oct4+_g, oct4+_g, oct4+_g, oct4+_g, oct4+_g
        ASSERT $-chordhi == STEPS/8
        ASSERT chordhi-chordlo == STEPS/8 && chordlo-roots == STEPS/8
; ---- the drums, the sleigh bells' beat: 1 soft kick, 2 jingle, 3 a small bell, on the beats only ----
beat:   db 1,0,3,0, 2,0,3,0
fill:   db 1,3,2,3, 2,2,2,2
; noise period, volume, how much it falls each frame
kit:    db 31,12,3
        db 4,13,1
        db 2,7,1
