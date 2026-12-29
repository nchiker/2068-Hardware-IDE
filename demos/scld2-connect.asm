; scld2-connect: the connected SCLD 2, all in one picture (mode 4: 512 x 192 dots in 16 colours): a palette of 16 colours, a title of 64 letters in a black band (command 10), a box in every colour (command 4), a copy of
; them (command 5), letters flipped into a box (OVER), and then, on the stock screen, what the chip answers when asked about a dot ($80) and a cell ($81), with a CRC of the 98,304 bytes of video memory read back through
; slot 5. SPACE goes from the picture to the answers. Written for TS2068 Hardware Lab (MIT).  Build: node probes/build.mjs scld2-connect
; Needs the register pair switched on (Classic+* banks, or any ROM that leaves them on) and the SCLD 2.

SLOT5   equ $15
MODE    equ $41
ENTRY   equ $42
COLOUR  equ $43
BANK    equ $48
PINDEX  equ $50
PDATA   equ $51
CMD     equ $52
WSEL    equ $53
RINDEX  equ $54
RDATA   equ $55
AINDEX  equ $56
ADATA   equ $57
WINDOW  equ $A000
CRCHI   equ $9000               ; two 256-byte tables of CRC-16/CCITT (polynomial $1021), built at the start
CRCLO   equ $9100

        DEVICE ZXSPECTRUM48
        org $8000

main:   push iy
        call cls
        ld c,2                  ; part bit 1: the SCLD 2
        call findpart
        jp nz,absent
        xor a                   ; a black border: in the SCLD 2 modes it is this program's palette entry of the border colour
        out ($FE),a

        ld bc,MODE*256+4
        call setreg
        ld bc,ENTRY*256         ; the 16 colours: entries 0-15
        call setreg
        ld a,COLOUR
        out (SELECT),a
        ld hl,colours
        ld b,48
        ld c,DATA
        otir

        ld bc,WSEL*256          ; the whole picture cleared first: video memory holds anything at power-on (SC17)
        call setreg
        ld bc,RINDEX*256+6
        call setreg
        ld bc,RDATA*256+0
        call setreg
        ld hl,wipe
        ld a,4
        call command
        call idle

        ld hl,title             ; row 0 and the lines of words
        ld de,$0000             ; D = row, E = column
        ld c,0                  ; flags
        call text
        ld hl,line1
        ld de,$0100
        ld c,0
        call text

        ; sixteen boxes, box i in colour i, 28 dots wide every 32
        ld bc,WSEL*256          ; window 0 is the whole screen
        call setreg
        xor a
        ld (boxno),a
.boxes: ld bc,RINDEX*256+6      ; the window's ink := i
        call setreg
        ld a,(boxno)
        ld c,a
        ld b,RDATA
        call setreg
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl
        inc hl
        inc hl
        ld (boxp),hl            ; x = i * 32 + 2
        ld hl,boxp
        ld a,4
        call command
        ld a,(boxno)
        inc a
        ld (boxno),a
        cp 16
        jr nz,.boxes
        ld bc,RINDEX*256+6      ; box 0 is black on black: a white edge round it
        call setreg
        ld bc,RDATA*256+15
        call setreg
        ld hl,edge0
        ld a,4
        call command
        ld bc,RINDEX*256+6
        call setreg
        ld bc,RDATA*256+0
        call setreg
        ld hl,inner0
        ld a,4
        call command
        ld hl,numbers
        ld de,$0900
        ld c,0
        call text
        ld hl,line2
        ld de,$0A00
        ld c,0
        call text
        ld hl,copyp             ; the chip copies the row of boxes down
        ld a,5
        call command

        ld bc,RINDEX*256+6      ; a pink box, and letters flipped into it
        call setreg
        ld bc,RDATA*256+9
        call setreg
        ld hl,overp
        ld a,4
        call command
        ld hl,over
        ld de,$1318             ; row 19, column 24
        ld c,2                  ; OVER
        call text
        ld hl,line3
        ld de,$1600
        ld c,0
        call text
        call space

        ; ask: the dot at 200,40 and the cell at column 24, row 19
        ld hl,askpt
        ld a,$80
        ld de,answers
        ld b,3
        call ask
        ld hl,askcell
        ld a,$81
        ld de,answers+3
        ld b,11
        call ask

        call maketable          ; the CRC of the 96K picture: banks 0-11, each seen at $A000 through slot 5
        call idle               ; (video memory read while the chip works would show work half done)
        ld bc,SLOT5*256+$E0
        call setreg
        ld hl,$FFFF
        ld (crc),hl
        xor a
.banks: ld (bank),a
        ld c,a
        ld b,BANK
        call setreg
        call crcbank
        ld a,(bank)
        inc a
        cp 12
        jr nz,.banks
        ld bc,BANK*256
        call setreg
        ld bc,SLOT5*256+$FF
        call setreg
        ld bc,MODE*256          ; the stock screen again
        call setreg

        call cls
        ld hl,s1
        ld de,$4000
        call print
        ld hl,s2
        ld de,$4040
        call print
        ld hl,s2b
        ld de,$4060
        call print
        ld a,(answers)
        ld de,$4064
        call number
        ld a,(answers+1)
        ld de,$406F
        call number
        ld a,(answers+2)
        ld de,$407A
        call number
        ld hl,s3
        ld de,$40A0
        call print
        ld hl,s3b
        ld de,$40C0
        call print
        ld a,(answers+11)
        ld de,$40C4
        call number
        ld a,(answers+12)
        ld de,$40CE
        call number
        ld a,(answers+13)
        ld de,$40D9
        call number
        ld hl,s3c
        ld de,$40E0
        call print
        ld hl,answers+3         ; the cell's eight rows of dots, in hex
        ld de,$40E8
        ld b,8
.rows:  ld a,(hl)
        inc hl
        call hex
        inc de
        djnz .rows
        ld hl,s4
        ld de,$4800
        call print
        ld hl,crc+1
        ld de,$481A
        ld a,(hl)
        call hex
        dec hl
        ld a,(hl)
        call hex
        ld hl,s5
        ld de,$4840
        call print
        ld hl,s6
        ld de,$4860
        call print
        ld a,($5C48)            ; BASIC's border again (BORDCR)
        rrca
        rrca
        rrca
        and 7
        out ($FE),a
        ld a,$A5
        ld (done),a
        pop iy
        ret

absent: ld hl,nomsg
        ld de,$4000
        call print
        pop iy
        ret

; The command A with the 16 parameters at HL ($51 steps by itself; the writes wait while the chip is busy).
command:
        push af
        ld bc,PINDEX*256
        call setreg
        ld a,PDATA
        out (SELECT),a
        ld bc,16*256+DATA
        otir
        pop af
        ld c,a
        ld b,CMD
        jp setreg

; The zero-ended text at HL from column E of row D with flags C, each letter told in full (command 10): ink 15, paper 0.
text:   ld a,c
        ld (flags),a
.next:  ld a,(hl)
        or a
        ret z
        push hl
        push de
        ld l,a
        ld h,0
        add hl,hl
        add hl,hl
        add hl,hl
        ld bc,(CHARS)
        add hl,bc
        ld bc,PINDEX*256+16
        call setreg
        ld a,PDATA
        out (SELECT),a
        ld bc,8*256+DATA
        otir
        pop de
        ld a,e
        out (DATA),a            ; 24: column
        ld a,d
        out (DATA),a            ; 25: row
        ld a,15
        out (DATA),a            ; 26: ink
        xor a
        out (DATA),a            ; 27: paper
        ld a,(flags)
        out (DATA),a            ; 28: flags
        ld bc,CMD*256+10
        call setreg
        inc e
        pop hl
        inc hl
        jr .next

; The question A with the 4 parameter bytes at HL; B answers to DE.
ask:    push bc
        push de
        push af
        ld bc,PINDEX*256
        call setreg
        ld a,PDATA
        out (SELECT),a
        ld bc,4*256+DATA
        otir
        pop af
        ld c,a
        ld b,CMD
        call setreg
        ld bc,AINDEX*256
        call setreg
        ld a,ADATA
        out (SELECT),a
        pop de
        pop bc
.read:  in a,(DATA)             ; waits until the chip has the answer
        ld (de),a
        inc de
        djnz .read
        ret

idle:   ld a,CMD
        out (SELECT),a
.busy:  in a,(DATA)
        and $80
        jr nz,.busy
        ret

space:  ld a,$7F                ; wait for SPACE to be let go, then pressed
        in a,($FE)
        rra
        jr nc,space
.down:  ld a,$7F
        in a,($FE)
        rra
        jr c,.down
        ret

; The two CRC tables: for each byte i, the CRC of i alone.
maketable:
        ld e,0
.entry: ld h,e
        ld l,0
        ld b,8
.bit:   add hl,hl
        jr nc,.no
        ld a,h
        xor $10
        ld h,a
        ld a,l
        xor $21
        ld l,a
.no:    djnz .bit
        ld d,CRCHI/256
        ld a,h
        ld (de),a
        inc d
        ld a,l
        ld (de),a
        inc e
        jr nz,.entry
        ret

; (crc) := the CRC run over the 8K at WINDOW. HL = the CRC, DE = the byte's address, B = the high table's page.
crcbank:
        ld hl,(crc)
        ld de,WINDOW
        ld b,CRCHI/256
.byte:  ld a,(de)
        xor h
        ld c,a
        ld a,(bc)
        xor l
        ld h,a
        inc b
        ld a,(bc)
        ld l,a
        dec b
        inc de
        ld a,d
        cp WINDOW/256+$20
        jr nz,.byte
        ld (crc),hl
        ret

; A as two hex digits at screen address DE.
hex:    push af
        rrca
        rrca
        rrca
        rrca
        call .nib
        pop af
.nib:   and 15
        cp 10
        jr c,.dig
        add a,7
.dig:   add a,'0'
        jp putc

colours:                        ; red, green, blue: black blue red magenta green cyan yellow grey orange pink lime sky brown violet teal white
        db 0,0,0, 0,0,205, 205,0,0, 205,0,205, 0,180,0, 0,205,205, 230,230,0, 150,150,150
        db 255,140,0, 255,105,180, 160,255,60, 100,180,255, 140,80,30, 140,60,220, 0,140,130, 255,255,255
wipe:    dw 0,0,512,192,0,0,0,0
boxp:    dw 2,24,28,48,0,0,0,0          ; x (set per box), y, width, height; byte 15 = 0: the window's ink
edge0:   dw 2,24,28,48,0,0,0,0
inner0:  dw 4,26,24,44,0,0,0,0
copyp:   dw 0,24,512,48,0,88,0,0        ; x, y, width, height, to x, to y
overp:   dw 128,144,256,24,0,0,0,0
askpt:   dw 200,40
askcell: dw 24,19

title:   db " SCLD 2 CONNECTED DEMO: MODE 4, 512 X 192 DOTS IN 16 COLOURS    ",0
line1:   db "THE CHIP DRAWS ALL OF THIS: LETTERS, 16 BOXES AND A COPY.       ",0
numbers: db "  0   1   2   3   4   5   6   7   8   9  10  11  12  13  14  15",0
line2:   db "ABOVE: BOXES (COMMAND 4). BELOW: THE CHIP'S OWN COPY (COMMAND 5)",0
over:    db "SCLD 2 CONNECTED",0
line3:   db "LETTERS (10) FLIPPED INTO A BOX.      SPACE: ASK THE CHIP       ",0
s1:      db "SCLD 2: WHAT THE CHIP SAYS",0
s2:      db "$80, THE DOT AT 200,40:",0
s2b:     db "SET     COLOUR     INSIDE",0
s3:      db "$81, THE LETTER CELL 24,19:",0
s3b:     db "INK     PAPER      FLAGS",0
s3c:     db "DOTS:",0
s4:      db "CRC OF THE 96K PICTURE:",0
s5:      db "Read back through slot 5 and",0
s6:      db "added up by the Z80.",0
nomsg:   db "NO SCLD 2 FITTED",0

flags:   db 0
boxno:   db 0
bank:    db 0
crc:     dw 0
answers: ds 14
done:    db 0

        include "hw.inc"
        SAVEBIN "scld2-connect.bin", main, $-main
