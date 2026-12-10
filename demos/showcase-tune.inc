; The Showcase's tune: 8 bars of 16 sixteenths, Am F C G, Am F G E (about 15 s). Included by showcase-player.asm after the player.
; the tune, a bar a line. Am F C G, Am F G E
tune:
        db oct4+_a,0,oct5+_c,0, oct5+_e,0,0,0, oct5+_d,0,oct5+_c,0, oct4+_b,0,oct5+_c,0
        db oct4+_a,0,oct5+_c,0, oct5+_f,0,0,0, oct5+_e,0,oct5+_d,0, oct5+_c,0,oct4+_a,0
        db oct4+_g,0,oct5+_c,0, oct5+_e,0,0,0, oct5+_g,0,oct5+_e,0, oct5+_d,0,oct5+_c,0
        db oct5+_d,0,0,0, oct4+_b,0,oct5+_d,0, oct5+_g,0,oct5+_f,0, oct5+_e,0,oct5+_d,0
        db oct5+_e,0,0,oct5+_a, 0,0,oct5+_e,0, oct5+_a,0,oct5+_g,0, oct5+_e,0,oct5+_d,0
        db oct5+_f,0,0,oct5+_a, 0,0,oct5+_f,0, oct6+_c,0,oct5+_a,0, oct5+_g,0,oct5+_f,0
        db oct5+_g,0,0,oct5+_b, 0,0,oct5+_g,0, oct6+_d,0,oct5+_b,0, oct5+_a,0,oct5+_g,0
        db oct5+_gs,0,oct5+_b,0, oct6+_e,0,0,0, oct6+_d,0,oct5+_b,0, oct5+_gs,0,oct5+_e,255
harmony:
        db oct4+_e,0,oct4+_a,0, oct5+_c,0,0,0, oct4+_b,0,oct4+_a,0, oct4+_gs,0,oct4+_a,0
        db oct4+_f,0,oct4+_a,0, oct5+_c,0,0,0, oct5+_c,0,oct4+_a,0, oct4+_a,0,oct4+_f,0
        db oct4+_e,0,oct4+_g,0, oct5+_c,0,0,0, oct5+_e,0,oct5+_c,0, oct4+_b,0,oct4+_g,0
        db oct4+_b,0,0,0, oct4+_g,0,oct4+_b,0, oct5+_d,0,oct5+_d,0, oct5+_c,0,oct4+_b,0
        db oct5+_c,0,0,oct5+_e, 0,0,oct5+_c,0, oct5+_e,0,oct5+_e,0, oct5+_c,0,oct4+_b,0
        db oct5+_c,0,0,oct5+_f, 0,0,oct5+_c,0, oct5+_a,0,oct5+_f,0, oct5+_e,0,oct5+_c,0
        db oct5+_d,0,0,oct5+_g, 0,0,oct5+_d,0, oct5+_b,0,oct5+_g,0, oct5+_f,0,oct5+_d,0
        db oct5+_e,0,oct5+_gs,0, oct5+_b,0,0,0, oct5+_b,0,oct5+_gs,0, oct5+_e,0,oct4+_b,0
; the bass: what is added to the bar's root at each step (an octave jump); 255: carry on
basspat: db 0,255,12,255, 0,255,12,255, 0,255,12,255, 0,255,7,12
roots:  db _a+1,_f+1,oct3+_c,_g+1, _a+1,_f+1,_g+1,_e+1
chordlo: db oct4+_c,oct3+_a,oct4+_e,oct3+_b, oct4+_c,oct3+_a,oct3+_b,oct3+_gs
chordhi: db oct4+_e,oct4+_c,oct4+_g,oct4+_d, oct4+_e,oct4+_c,oct4+_d,oct3+_b
; drums: 1 kick, 2 snare, 3 hat
beat:   db 1,0,3,0, 2,0,3,0, 1,0,3,1, 2,0,3,3
fill:   db 1,0,2,0, 1,2,2,0, 2,1,2,2, 2,2,2,2
; noise period, volume, how much it falls each frame
kit:    db 31,15,2
        db 9,14,2
        db 2,9,3
