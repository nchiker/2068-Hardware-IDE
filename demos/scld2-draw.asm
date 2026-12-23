; scld2-draw: the demo of the SCLD 2's drawing commands (docs/SCLD2_DRAWING_BRIEF.md 12; lab version 3). Six pages,
; SPACE goes on: the colour rule, FLIP, FILL (and a FILL stopped), a screen of text by command 10 and by the string,
; circles, and a speed page. Each page says what to look at; times are read from the chip's own frame and line counters
; ($65-$67). Modes 2 and 6. Needs the SCLD 2 with $40 = 3 (the lab's; not the FPGA).
; Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs scld2-draw

SLOT5   equ $15
SPEEDREG equ $08
VERSION equ $40
MODE    equ $41
WBASE   equ $48
PINDEX  equ $50
PDATA   equ $51
CMD     equ $52
WSEL    equ $53
RINDEX  equ $54
RDATA   equ $55
AINDEX  equ $56
ADATA   equ $57
STRDATA equ $5E
FRAMENO equ $65
LINELO  equ $66
LINEHI  equ $67
WINDOW  equ $A000
FIRSTBANK equ $E0
FONTBANK equ 62

CLEARCMD  equ 1
BOXCMD    equ 4
LINECMD   equ 7
LETTERCMD equ 10
FILLCMD   equ 12
STRCMD    equ 13
CIRCLECMD equ 14

RULE    equ $02                 ; parameter 15
FLIP    equ $08
OUTLINE equ $10
RULEB   equ $20
OVERFLAG equ $02                ; window byte 8

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: the SCLD 2
        call findpart
        jp nz,absent
        ld a,VERSION
        call getreg
        cp 3
        jp c,absent
        ld bc,WSEL*256+0        ; window 0: the whole screen
        call setreg
        call loadfont
        ld a,8                  ; parameters 8-14: no line area, no extras
        call setparam
        xor a
        ld b,7
.zero:  out (DATA),a
        djnz .zero

        call page1
        call page2
        call page3
        call page4
        call page5
        call page6

        ld bc,MODE*256          ; the stock picture again
        call setreg
        ld hl,donemsg
        ld de,$4000
        call print
        pop iy
        ret

absent: ld hl,nomsg
        ld de,$4000
        call print
        pop iy
        ret

; ---- page 1: two ways to colour -------------------------------------------------------------------------------------
page1:  ld a,2
        ld hl,t1
        ld de,s1
        call newpage
        ld hl,h1left
        call string
        ld hl,h1right
        call string
        ld a,5                  ; rows 5-19 of coloured letters, the same on both sides
.rows:  ld (row),a
        call colourrow
        ld e,0
        call .letters
        ld e,17
        call .letters
        ld a,(row)
        inc a
        cp 20
        jr c,.rows
        ld c,14                 ; the lines and the box: bright yellow, on black paper for the rule
        ld b,0
        ld d,0
        call colours
        call stamp
        xor a
        ld (p15),a
        ld hl,0
        ld (shift),hl
        call shapes
        ld a,RULE
        ld (p15),a
        ld hl,136
        ld (shift),hl
        call shapes
        call elapsed
        ld d,21
        call showtime
        jp waitkey
.letters:
        ld a,e
        ld (strcol),a
        ld a,(row)
        ld (strrow),a
        ld hl,abc
        jp stringhere

; The same two lines and outline box, at x + shift, with parameter 15 = p15.
shapes: ld hl,lines1
        call line
        ld hl,lines2
        call line
        ld hl,(box1)
        ld de,(shift)
        add hl,de
        ld (boxwork),hl
        ld hl,box1+2
        ld de,boxwork+2
        ld bc,6
        ldir
        ld a,(p15)
        or OUTLINE
        ld hl,boxwork
        jp box
; A line from table HL (x, y, to-x, to-y), moved right by shift.
line:   ld de,linework
        ld bc,8
        ldir
        ld hl,(linework)
        ld de,(shift)
        add hl,de
        ld (linework),hl
        ld hl,(linework+4)
        add hl,de
        ld (linework+4),hl
        xor a
        call setparam
        ld hl,linework
        ld b,4
        call send
        ld a,8
        call setparam
        ld b,4
        call send
        ld a,(p15)
        call set15
        ld a,LINECMD
        jp command

; Colours for row (row): paper cycles, ink white or black on the light ones.
colourrow:
        ld a,(row)
        and 3
        inc a                   ; paper 1-4
        ld (strpaper),a
        ld a,15
        ld (strink),a
        xor a
        ld (strflags),a
        ret

; ---- page 2: turn over ------------------------------------------------------------------------------------------------
page2:  ld a,2
        ld hl,t2
        ld de,s2
        call newpage
        call wallpaper
.again: call stamp
        ld a,FLIP
        ld hl,flipbox
        call box
        call elapsed
        ld d,21
        call showtime
        ld b,45
        call pause
        ret c
        jr .again

; Rows 3-19 of coloured words.
wallpaper:
        ld a,3
.rows:  ld (row),a
        ld (strrow),a
        and 7
        ld e,a
        ld d,0
        ld hl,papers
        add hl,de
        ld a,(hl)
        ld (strpaper),a
        ld a,(row)
        and 1
        ld a,15
        jr z,.ink
        ld a,14
.ink:   ld (strink),a
        xor a
        ld (strflags),a
        ld (strcol),a
        ld hl,words
        call stringhere
        ld a,(row)
        inc a
        cp 20
        jr c,.rows
        ret

; ---- page 3: fill -----------------------------------------------------------------------------------------------------
page3:  ld a,6
        ld hl,t3
        ld de,s3
        call newpage
        ld c,15
        ld b,0
        ld d,0
        call colours
        ld hl,walls             ; a room, a spiral, a comb
        call boxlist
        ld hl,spiral
        call linelist
        ld a,12
        ld hl,fill1
        ld de,time1
        call onefill
        ld b,40
        call pause
        jr c,.snake             ; SPACE in a pause goes on
        ld a,10
        ld hl,fill2
        ld de,time2
        call onefill
        ld b,40
        call pause
        jr c,.snake
        ld a,13
        ld hl,fill3
        ld de,time3
        call onefill
        call waitkey

.snake: ld a,6                  ; a long snake, filled again and again until SPACE
        ld hl,t3
        ld de,s3b
        call newpage
        ld hl,stopprompt        ; here SPACE stops first
        call string
        ld c,7
        ld b,0
        ld d,0
        call colours
        call snake
        ld a,1
        ld (fillink),a
        ld (was),a
        xor a
        ld (wanted),a
.again: ld a,(fillink)
        call snakefill
.busy:  call key
        jr nc,.nokey
        ld a,1
        ld (wanted),a
.nokey: call isbusy
        jr nz,.busy
        call since
        ld (filltime),hl        ; how long this fill took: the next one like it takes the same
        ld a,(fillink)
        xor 5                   ; blue, green
        ld (fillink),a
        ld a,(wanted)
        or a
        jr z,.again

        ; SPACE: one more fill, in red, stopped by the program half way through its painting. The painting is the
        ; last part of a FILL: 2,700 cells of 64 slots, 12 ms or 193 lines. So it stops 100 lines before the end.
        ld hl,(filltime)
        ld de,100
        or a
        sbc hl,de
        jr nc,.late
        ld hl,0
.late:  ld (stopat),hl
        ld a,2
        call snakefill
.wait:  call since
        ld de,(stopat)
        or a
        sbc hl,de
        jr c,.wait
        xor a
        call command
        call waitdone
        ld bc,AINDEX*256
        call setreg
        ld a,ADATA
        call getreg
        ld hl,stoppedmsg
        cp 2
        jr z,.say
        ld hl,finishedmsg
.say:   call string
        ld hl,nextprompt
        call string
        jp waitkey
; The snake filled in ink A, the time taken from here.
snakefill:
        ld c,a
        ld b,0
        ld d,0
        call colours
        call stamp
        ld a,RULEB
        ld hl,snakeseed
        jp startfill

; Fill with ink A from the seed table HL (x, y), rule B; print the time where DE says.
onefill:
        push de
        push hl
        ld c,a
        ld b,0
        ld d,0
        call colours
        call stamp
        pop hl
        ld a,RULEB
        call startfill
        call waitdone
        call elapsed
        pop de
        ld a,(de)
        ld (strcol),a
        inc de
        ld a,(de)
        ld (strrow),a
        jp printtime
startfill:
        push af
        xor a
        call setparam
        ld b,4
        call send
        pop af
        call set15
        ld a,FILLCMD
        jp command

; A frame, and in it 63 walls a dot wide, every 8 dots, joined to the frame at the top and the bottom in turn.
snake:  ld a,OUTLINE
        ld hl,frame
        call box
        ld hl,8
        ld (boxwork),hl
        ld hl,1
        ld (boxwork+4),hl
        ld hl,321
        ld (boxwork+6),hl
        ld b,63
.wall:  push bc
        ld a,b
        rra
        ld hl,23
        jr c,.top
        ld hl,33
.top:   ld (boxwork+2),hl
        xor a
        ld hl,boxwork
        call box
        ld hl,(boxwork)
        ld de,8
        add hl,de
        ld (boxwork),hl
        pop bc
        djnz .wall
        ret

; ---- page 4: a row in one go ------------------------------------------------------------------------------------------
page4:  ld a,2
        ld hl,t4
        ld de,s4
        call newpage
        call stamp
        ld a,3
.ten:   ld (row),a
        call colourrow
        ld hl,words
        ld e,0
.letter:
        ld a,(hl)
        or a
        jr z,.tennext
        push hl
        push de
        call letter10
        pop de
        pop hl
        inc hl
        inc e
        jr .letter
.tennext:
        call key
        ret c
        ld a,(row)
        inc a
        cp 19
        jr c,.ten
        call waitdone
        call elapsed
        push hl
        ld hl,tenmsg
        call string
        ld a,19
        ld (strrow),a
        ld a,20
        ld (strcol),a
        pop hl
        call printtime
        ld b,60
        call pause
        ret c
        call wipe
        ld b,20
        call pause
        ret c
        call stamp
        ld a,3
.str:   ld (row),a
        ld (strrow),a
        call colourrow
        xor a
        ld (strcol),a
        ld hl,words
        call stringhere
        call key
        ret c
        ld a,(row)
        inc a
        cp 19
        jr c,.str
        call waitdone
        call elapsed
        push hl
        ld hl,strmsg
        call string
        ld a,21
        ld (strrow),a
        ld a,20
        ld (strcol),a
        pop hl
        call printtime
        jp waitkey
; Clear rows 3-18.
wipe:   ld c,0
        ld b,0
        ld d,0
        call colours
        xor a
        ld hl,wipebox
        jp box
; Letter A by command 10 at column E of row (row), in the string's colours.
letter10:
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,(CHARS)
        add hl,bc
        ld a,16
        call setparam
        ld b,8
        call send
        ld a,24
        call setparam
        ld a,e
        out (DATA),a
        ld a,(row)
        out (DATA),a
        ld a,(strink)
        out (DATA),a
        ld a,(strpaper)
        out (DATA),a
        xor a
        out (DATA),a
        ld a,LETTERCMD
        jp command

; ---- page 5: circles ---------------------------------------------------------------------------------------------------
page5:  ld a,2
        ld hl,t5
        ld de,s5
        call newpage
        ld hl,panels            ; four coloured panels on the right, for the rings that vanish
        ld b,4
.panel: push bc
        ld c,15
        ld b,(hl)               ; paper
        inc hl
        ld d,0
        call colours
        push hl
        ld a,1                  ; BLOCK in paper: whole cells take the colours
        call box
        pop hl
        ld de,8
        add hl,de
        pop bc
        djnz .panel
        call stamp
        ld hl,target            ; rings with the colour rule, from the outside in
        ld b,7
.ring:  push bc
        ld c,(hl)               ; ink
        inc hl
        ld b,(hl)               ; paper
        inc hl
        ld d,0
        push hl
        call colours
        pop hl
        ld a,(hl)               ; radius
        inc hl
        push hl
        ld (ring+4),a
        ld a,RULE
        ld hl,ring
        call circle
        pop hl
        pop bc
        djnz .ring
        call elapsed
        ld d,21
        call showtime
.again: ld b,40
        call pause
        ret c
        call rings
        ld b,40
        call pause
        jr c,.undo
        call rings
        jr .again
.undo:  call rings
        ret
; Rings turned over on the right.
rings:  ld c,15
        ld b,0
        ld d,OVERFLAG
        call colours
        ld a,4
.next:  ld (small+4),a
        push af
        xor a
        ld hl,small
        call circle
        pop af
        add a,5
        cp 60
        jr c,.next
        ret

; ---- page 6: speed -----------------------------------------------------------------------------------------------------
page6:  ld a,2
        ld hl,t6
        ld de,s6
        call newpage
        ld hl,speedmsg
        call string
        ld a,SPEEDREG
        call getreg             ; 0-3: 1x, 2x, 4x, 8x
        ld b,a
        ld a,'1'
        inc b
        jr .test
.double:
        add a,a
        sub '0'
.test:  djnz .double
        ld (speeddigit),a
        ld hl,speeddigit
        call stringat
        db 11,2,14,0,0
        ld hl,labels
        call string
        ld hl,labels2
        call string
        ld hl,labels3
        call string
        ld hl,labels4
        call string
        ld hl,rule
        call string
        ld c,7                  ; a room to fill, on the right below
        ld b,0
        ld d,0
        call colours
        ld a,OUTLINE
        ld hl,speedroom
        call box
        ld c,3
        ld b,0
        ld d,0
        call colours

        ld hl,onebox
        call measure
        ld d,4
        call rate
        ld hl,onefill6
        call measure
        ld d,6
        call rate
        ld hl,onerow
        call measure
        ld a,32                 ; 32 letters a string
        call times
        ld d,8
        call rate24
        ld hl,onecircle
        call measure
        ld d,10
        call rate
        jp waitkey

; How often the routine at HL runs in 60 frames (a second): DE.
measure:
        ld (.call+1),hl
        call waitdone
        halt
        ld a,FRAMENO
        call getreg
        ld (f0),a
        ld hl,0
        ld (count),hl
.loop:
.call:  call 0
        ld hl,(count)
        inc hl
        ld (count),hl
        ld a,l
        and 7                   ; SPACE: looked for every eighth time, so it hardly costs
        jr nz,.nokey
        call key
        jr c,.go
.nokey: ld a,FRAMENO
        call getreg
        ld hl,f0
        sub (hl)
        cp 60
        jr c,.loop
        call waitdone
        ld de,(count)
        ret
.go:    call waitdone
        pop hl                  ; out of page 6: past the call of measure
        ret
; number24 := DE * A.
times:  ld b,a
        ld hl,0
        ld c,0
.add:   add hl,de
        jr nc,.same
        inc c
.same:  djnz .add
        ld (number24),hl
        ld a,c
        ld (number24+2),a
        ret
; The count, or number24 (rate24), at column 20 of row D.
rate:   ld hl,(count)
        ld (number24),hl
        xor a
        ld (number24+2),a
rate24: ld a,d
        ld (strrow),a
        ld a,20
        ld (strcol),a
        ld a,15
        ld (strink),a
        xor a
        ld (strpaper),a
        ld (strflags),a
        call decimal
        jp stringhere

onebox: xor a
        ld hl,speedbox
        jp box
onefill6:
        ld a,(fillink)
        xor 5
        ld (fillink),a
        ld c,a
        ld b,0
        ld d,0
        call colours
        ld a,RULEB
        ld hl,speedseed
        jp startfill
onerow: ld a,15
        ld (strink),a
        xor a
        ld (strpaper),a
        ld (strflags),a
        ld (strcol),a
        ld a,12
        ld (strrow),a
        ld hl,words
        jp stringhere
onecircle:
        ld c,13
        ld b,0
        ld d,0
        call colours
        xor a
        ld hl,speedring
        jp circle

; ---- common ------------------------------------------------------------------------------------------------------------
; Mode A, cleared, a title bar with the text at HL and the sentence at DE, "SPACE: next" on the last row.
newpage:
        ld (mode),a
        push de
        push hl
        ld c,a
        ld b,MODE
        call setreg
        ld c,0
        ld b,0
        ld d,0
        call colours
        ld a,CLEARCMD
        call command
        ld c,1
        ld b,0
        ld d,0
        call colours
        ld a,(mode)
        cp 6
        ld hl,bar
        jr nz,.bar
        ld hl,bar6
.bar:   xor a
        call box
        pop hl
        ld a,15
        ld (strink),a
        ld a,1
        ld (strpaper),a
        ld (strbold),a
        ld a,1
        ld (strcol),a
        xor a
        ld (strrow),a
        ld (strflags),a
        call stringhere
        xor a
        ld (strbold),a
        ld (strpaper),a
        ld a,14
        ld (strink),a
        ld a,1
        ld (strrow),a
        pop hl
        call stringhere
        ld a,(mode)
        cp 6
        ld a,23
        jr nz,.prompt
        ld a,47
.prompt:
        ld (strrow),a
        ld a,7
        ld (strink),a
        ld hl,prompt
        call stringhere
        ld a,1                  ; a SPACE still held does not count
        ld (was),a
        ret

; "DRAWN IN n.n MS" on row D, from column 1. HL = lines.
showtime:
        push hl
        ld a,d
        ld (strrow),a
        ld a,1
        ld (strcol),a
        ld a,13
        ld (strink),a
        xor a
        ld (strpaper),a
        ld (strflags),a
        ld hl,drawnmsg
        call stringhere
        pop hl
        ld a,10
        ld (strcol),a
        jp printtime
; HL lines as "n.n MS" (and spaces over what was there) at (strcol, strrow). A line is 0.0636 ms.
printtime:
        ld d,h
        ld e,l
        add hl,hl
        add hl,hl
        add hl,hl
        or a
        sbc hl,de               ; 7 x lines
        ld bc,11
        ld de,0
.div:   or a
        sbc hl,bc
        jr c,.done
        inc de
        jr .div
.done:  ld (number24),de        ; tenths of a millisecond
        xor a
        ld (number24+2),a
        call decimal
        push hl                 ; HL: the digits
        ld de,timetext
        ld a,(digits)
        cp 2
        jr nc,.whole
        ld a,'0'
        ld (de),a
        inc de
        jr .point
.whole: dec a
        ld c,a
        ld b,0
        ldir
.point: ld a,'.'
        ld (de),a
        inc de
        ldi
        ld hl,mstail
        ld bc,7
        ldir
        pop hl
        ld hl,timetext
        jp stringhere

; number24 in decimal: HL = the zero-ended digits, (digits) how many.
decimal:
        ld de,numtext
        ld ix,powers
        ld b,0                  ; digits written
.digit: ld c,'0'-1
        ld hl,(number24)
        ld a,(number24+2)
.sub:   inc c
        push de
        ld e,(ix+0)
        ld d,(ix+1)
        or a
        sbc hl,de
        sbc a,(ix+2)
        pop de
        jr nc,.sub
        push de                 ; add the last one back
        ld e,(ix+0)
        ld d,(ix+1)
        add hl,de
        adc a,(ix+2)
        pop de
        ld (number24),hl
        ld (number24+2),a
        ld a,c
        cp '0'
        jr nz,.write
        ld a,b
        or a
        jr z,.skip
.write: ld a,c
        ld (de),a
        inc de
        inc b
.skip:  inc ix
        inc ix
        inc ix
        ld a,(ix+0)
        or (ix+1)
        or (ix+2)
        jr nz,.digit
        ld a,b
        or a
        jr nz,.end
        ld a,'0'
        ld (de),a
        inc de
        inc b
.end:   xor a
        ld (de),a
        ld a,b
        ld (digits),a
        ld hl,numtext
        ret
powers: db $40,$42,$0F, $A0,$86,$01, $10,$27,$00, $E8,$03,$00, $64,$00,$00, $0A,$00,$00, $01,$00,$00, $00,$00,$00

; ---- the chip -------------------------------------------------------------------------------------------------------------
; The strings. A table: column, row, ink, paper, bold, text, 0. "string" prints the table at HL; "stringhere" prints the
; text at HL with the values in strcol...; "stringat" takes HL = text and the five bytes after the call.
string: ld de,strcol
        ld bc,2
        ldir
        ld a,(hl)
        ld (strink),a
        inc hl
        ld a,(hl)
        ld (strpaper),a
        inc hl
        ld a,(hl)
        ld (strbold),a
        inc hl
        xor a
        ld (strflags),a
        call stringhere
        xor a
        ld (strbold),a
        ret
stringat:
        ex (sp),hl              ; HL: the five bytes; the text is on the stack
        ld a,(hl)
        ld (strcol),a
        inc hl
        ld a,(hl)
        ld (strrow),a
        inc hl
        ld a,(hl)
        ld (strink),a
        inc hl
        ld a,(hl)
        ld (strpaper),a
        inc hl
        ld a,(hl)
        ld (strbold),a
        inc hl
        ex (sp),hl              ; the return address past them; HL: the text
        xor a
        ld (strflags),a
stringhere:
        push hl
        ld a,16
        call setparam
        ld hl,strblock
        ld b,13
        call send
        ld a,STRCMD
        call command
        ld a,STRDATA
        out (SELECT),a
        pop hl
.next:  ld a,(hl)
        or a
        ret z
        out (DATA),a
        inc hl
        jr .next

; Command 4 with parameter 15 = A and x, y, width, height from HL.
box:    push af
        xor a
        call setparam
        ld b,8
        call send
        pop af
        call set15
        ld a,BOXCMD
        jp command
; Command 14 with parameter 15 = A and x, y, radius from HL.
circle: push af
        xor a
        call setparam
        ld b,6
        call send
        pop af
        call set15
        ld a,CIRCLECMD
        jp command
; Boxes (x, y, width, height) from HL until x = -1.
boxlist:
        ld e,(hl)
        inc hl
        ld d,(hl)
        dec hl
        ld a,d
        and e
        inc a
        ret z
        ld de,boxwork
        ld bc,8
        ldir
        push hl
        xor a
        ld hl,boxwork
        call box
        pop hl
        jr boxlist
; A path of lines from the points at HL (x, y ...) until x = -1.
linelist:
        ld de,linework
        ld bc,4
        ldir
.next:  ld e,(hl)
        inc hl
        ld d,(hl)
        dec hl
        ld a,d
        and e
        inc a
        ret z
        ld de,linework+4
        ld bc,4
        ldir
        push hl
        xor a
        call setparam
        ld hl,linework
        ld b,4
        call send
        ld a,8
        call setparam
        ld b,4
        call send
        xor a
        call set15
        ld a,LINECMD
        call command
        ld hl,linework+4
        ld de,linework
        ld bc,4
        ldir
        pop hl
        jr .next

set15:  push af
        ld a,15
        call setparam
        pop af
        out (DATA),a
        ret
; The parameter index := A, then DATA is left selected.
setparam:
        push bc
        ld c,a
        ld b,PINDEX
        call setreg
        pop bc
        ld a,PDATA
        out (SELECT),a
        ret
; B bytes from HL to the parameters.
send:   ld c,DATA
        otir
        ret
command:
        push bc
        ld c,a
        ld b,CMD
        call setreg
        pop bc
        ret
; NZ while the engine is busy.
isbusy: ld a,CMD
        call getreg
        and $80
        ret
waitdone:
        call isbusy
        jr nz,waitdone
        ret
; Window 0: ink C, paper B, flags D.
colours:
        push bc
        push de
        ld bc,RINDEX*256+6
        call setreg
        pop de
        pop bc
        ld a,RDATA
        out (SELECT),a
        ld a,c
        out (DATA),a
        ld a,b
        out (DATA),a
        ld a,d
        out (DATA),a
        ret
; The ROM's characters 32-127 into font 0 (video bank 62), through slot 5.
loadfont:
        ld bc,WBASE*256+FONTBANK-4     ; $48 goes to 58 only: bank 62 is the fifth of the window, $E4
        call setreg
        ld bc,SLOT5*256+FIRSTBANK+4
        call setreg
        ld hl,(CHARS)
        inc h                   ; code 32
        ld de,WINDOW+32*8
        ld bc,96*8
        ldir
        ld bc,WBASE*256+0
        call setreg
        ld bc,SLOT5*256+$FF
        jp setreg

; The time: (f0) the frame, (l0) the line of the frame.
stamp:  call waitdone
        call now
        ld (f0),a
        ld (l0),hl
        ret
; HL = lines since stamp (262 a frame).
elapsed:
        call waitdone
; The same without waiting for the chip.
since:  call now
        ld de,(l0)
        or a
        sbc hl,de               ; line - line at the start
        ld b,a
        ld a,(f0)
        ld c,a
        ld a,b
        sub c                   ; frames since
        ret z
        ld b,a
        ld de,262
.add:   add hl,de
        djnz .add
        ret
; A = frame, HL = line, read together.
now:    ld a,FRAMENO
        call getreg
        ld b,a
        ld a,LINELO
        call getreg
        ld l,a
        ld a,LINEHI
        call getreg
        ld h,a
        ld a,FRAMENO
        call getreg
        cp b
        jr nz,now
        ret

; ---- the key ----------------------------------------------------------------------------------------------------------
; Carry: SPACE has just been pressed.
key:    push hl
        ld a,$7F
        in a,($FE)
        and 1
        xor 1
        ld hl,was
        cp (hl)
        ld (hl),a
        pop hl
        jr z,.no
        or a
        jr z,.no
        scf
        ret
.no:    or a
        ret
waitkey:
        halt
        call key
        jr nc,waitkey
        ret
; B frames, or less: carry if SPACE was pressed.
pause:  halt
        call key
        ret c
        djnz pause
        or a
        ret

; ---- data ---------------------------------------------------------------------------------------------------------------
; The string parameters 16-28.
strblock:
        db 0,32,127
strbold: db 0,0,0,0,0
strcol: db 0
strrow: db 0
strink: db 0
strpaper: db 0
strflags: db 0
was:    db 0
mode:   db 0
row:    db 0
p15:    db 0
fillink: db 1
wanted: db 0
filltime: dw 0
stopat: dw 0
digits: db 0
count:  dw 0
f0:     db 0
l0:     dw 0
shift:  dw 0
number24: db 0,0,0
numtext: ds 9
timetext: ds 20
speeddigit: db "1X",0
linework: dw 0,0,0,0
boxwork: dw 0,0,0,0

bar:    dw 0,0,256,8
bar6:   dw 0,0,512,8
frame:  dw 0,22,512,333
wipebox: dw 0,24,256,128
flipbox: dw 40,48,176,96
box1:   dw 24,64,72,64
lines1: dw 4,48,115,150
lines2: dw 4,150,115,48
papers: db 1,2,3,4,5,1,2,3

; page 3: a room with a door, a spiral, a comb (walls a dot wide)
walls:  dw 16,48,144,1, 16,48,1,160, 16,207,144,1, 159,48,1,160                 ; the room, closed, with doors inside
        dw 80,48,1,96, 16,144,40,1, 120,144,39,1
        dw 352,48,144,1, 352,207,144,1, 352,48,1,160, 495,48,1,160             ; the comb
        dw 368,48,1,132, 400,48,1,132, 432,48,1,132, 464,48,1,132
        dw 384,75,1,132, 416,75,1,132, 448,75,1,132, 480,75,1,132
        dw -1
spiral: dw 184,72, 184,48, 327,48, 327,207, 184,207, 184,72, 303,72, 303,183, 208,183, 208,96, 279,96, 279,159, 232,159, 232,120, 256,120
        dw -1
fill1:  dw 20,52
fill2:  dw 188,52
fill3:  dw 356,52
time1:  db 2,27
time2:  db 23,27
time3:  db 44,27
snakeseed: dw 2,26

; page 5: each panel: paper, then x, y, width, height; each ring: ink, paper, radius
panels: db 1
        dw 136,32,56,64
        db 2
        dw 200,32,56,64
        db 3
        dw 136,96,56,64
        db 4
        dw 200,96,56,64
target: db 10,15,64, 9,14,54, 13,10,44, 12,9,36, 14,12,26, 10,13,16, 15,10,7
ring:   dw 64,96,0
small:  dw 196,96,0

; page 6
speedbox: dw 16,104,32,32
speedroom: dw 64,104,66,66
speedseed: dw 66,106
speedring: dw 168,128,20

t1:     db "1. TWO WAYS TO COLOUR",0
s1:     db "Right: touched squares recolour",0
t2:     db "2. TURN OVER",0
s2:     db "A box flips over, and back.",0
t3:     db "3. FILL",0
s3:     db "Three shapes fill: a room, a spiral, a comb.",0
s3b:    db "It fills again and again. SPACE stops one half way.",0
t4:     db "4. A ROW IN ONE GO",0
s4:     db "Same text twice. Compare times.",0
t5:     db "5. CIRCLES",0
s5:     db "Right: drawn twice, it is gone.",0
t6:     db "6. SPEED",0
s6:     db "How many in a second.",0
prompt: db "SPACE: next",0
stopprompt: db 1,47,7,0,0,"SPACE: stop",0
nextprompt: db 1,47,7,0,0,"SPACE: next",0
drawnmsg: db "DRAWN IN",0
mstail: db " MS   ",0
words:  db "The quick brown fox jumps over. ",0
abc:    db "ABCDEFGHIJKLMNO",0
h1left: db 0,3,15,0,1,"OLD COLOURS STAY",0
h1right: db 18,3,15,0,1,"NEW COLOURS",0
stoppedmsg: db 1,45,14,0,1,"Stopped by the program half way: red above, old below.",0
finishedmsg: db 1,45,14,0,1,"It finished before the stop.",0
tenmsg: db 1,19,13,0,0,"LETTER BY LETTER:",0
strmsg: db 1,21,13,0,0,"WHOLE ROW AT ONCE:",0
speedmsg: db 1,2,14,0,0,"CPU speed",0
labels: db 1,4,13,0,0,"Boxes 32x32",0
labels2: db 1,6,13,0,0,"Fills 64x64",0
labels3: db 1,8,13,0,0,"Letters",0
labels4: db 1,10,13,0,0,"Circles r20",0
rule:   db 1,22,7,0,0,"Simulator speed. FPGA may vary.",0

donemsg: db "SCLD 2 DRAWING DEMO DONE",0
nomsg:   db "NEEDS THE SCLD 2, VERSION 3",0

        include "hw.inc"
        SAVEBIN "scld2-draw.bin", main, $-main
