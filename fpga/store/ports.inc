; Ours (storage S0), MIT. The storage program's ports and the header of STORAGE.BIN (fpga/STORAGE_BRIEF.md 7 and 9, R19). This file is the one place they are
; fixed: ts_store.v (S2), the boot program (S6) and the JS bench (fpga/sim/store/bench.mjs) follow it. All ports are odd and answered only in a visit.

P_SPID   equ $C1            ; SPI data (as the boot program's)
P_SPIC   equ $C3            ; SPI control: bit 0 CS, bit 1 FAST (7.056 MHz), bit 2 14 MHz, bit 3 auto-read (reading $C1 starts the next byte); read: bit 7 BUSY
SPI_CS   equ 1
SPI_FAST equ 2
SPI_X2   equ 4
SPI_AUTO equ 8
SPI_CRCCLR equ $10          ; CRC16 of the bytes written: from 0
SPI_CRCOUT equ $20          ; while set, a data write sends the CRC (high byte, then low)
SPI_CRCBAD equ $40          ; with it: inverted, a wrong CRC on purpose

P_CAUSE  equ $D1            ; read: what caused the visit, one bit each; a visit clears only the bits it read
C_CMD    equ $01            ;   $C2 written
C_USED   equ $02            ;   the 256th count of a handle's buffer
C_LOOK   equ $08            ;   $C1 read while BUSY
C_BAD    equ $10            ;   a $C7 that was not allowed
C_REG    equ $20            ;   $CD written, or $C4 while some handle has an error of its own
C_COLD   equ $40            ;   first access after a reset
C_FRESH  equ $80            ;   first access after NEW
                            ; C_BAD with C_REG: the refused $C7 was a write (C_BAD alone: a read). C_REG with C_LOOK: $CD was written.
P_FLAGS  equ $D1            ; write: the flags the registers show
F_RUN    equ $01            ;   a command runs
F_ERROR  equ $04            ;   the common ERROR bit
F_MEDIA  equ $08
F_RDONLY equ $10
F_C4VIS  equ $20            ;   visit on a write of $C4
F_VOL    equ $40            ;   the volume chosen ($CD bit 0)
F_MRAM   equ $80            ;   m: exists

P_BYTE   equ $D3            ; read: the byte the program wrote (a refused $C7)
P_HANDLE equ $D3            ; write: the handle to work on (0-7; 4-7 for the network)
P_COUNT  equ $D5            ; read/write: the handle's count, low byte (count bit 8 is in P_STATE)
P_STATE  equ $D7            ; read/write: the handle's state bits
S_OPEN   equ $01
S_WRITE  equ $02
S_LAST   equ $04            ;   no bytes follow what is in the buffer (EOF)
S_ERR    equ $08            ;   the handle's own error
S_FILL   equ $10            ;   the storage program refills or empties the buffer when it is used up
S_CNT8   equ $20            ;   count bit 8
S_XORCLR equ $80            ;   write only: clear the handle's XOR
P_BUF    equ $D9            ; read/write: the byte at the buffer pointer; the pointer steps by one
P_PTRL   equ $DB            ; write: buffer pointer, low
P_PTRH   equ $DD            ; write: buffer pointer, high. Buffers: handle h at h*$100 (0-3); register page at $400; network buffers $500-$6FF
P_FRAME  equ $DF            ; read: frame count, 8 bits
P_WINDOW equ $DF            ; write: the page of SDRAM bank 0 (8K pages 8-255) shown at $E000-$FFFF, for m: (ram.inc); 0-7: off, the window is work RAM (bank 3 page $FF). The start of every visit sets it to 0
P_SEL    equ $E1            ; read: the program's chosen handle ($C4)
P_EXIT   equ $E1            ; write: end of the visit (the next JP 0 returns)

; the register page at buffer pointer $400 (offsets)
BUFREGS  equ $0400
R_CMD    equ $00            ; the command written at $C2
R_ERR    equ $01            ; the error code $C3 shows
R_ARG    equ $08            ; 4 bytes: written at $C8-$CB
R_RES    equ $0C            ; 4 bytes: read at $C8-$CB

; ---- the network (step E; fpga/NET_WIRE.md), used only by a program built with -DNET. Hardware: ts_net.v, with a state memory of its own for its handles 0-3;
; it has a pointer and a handle select of its own, so the storage driver's are never touched.
P_NSER   equ $E3            ; the serial line to the helper: read the next byte, write a byte
P_NSST   equ $E5            ; read: bit 0 a byte waits, bit 1 still sending, the rest 0 ($FF: no ts_net); write: forget what was received
P_NCAUSE equ $E7            ; read: the causes (cleared by the read); write: bit 0 BUSY (reads of $D1-$D8 then bring a visit)
P_NSEL   equ $E9            ; read: the program's $D4; write: the handle of P_NCOUNT and P_NSTATE
P_NCOUNT equ $EB            ; read/write: the handle's count (128-255; 256 is N_CNT8): 256 - count bytes may be read, at the buffer's end
P_NSTATE equ $ED            ; read/write:
N_READ   equ $01            ;   $D5 and $D7 reads answer
N_WRITE  equ $02            ;   $D7 writes are taken (into the staging bytes)
N_LINK   equ $04            ;   $D7 writes count in the XOR
N_ERR    equ $08            ;   reads give nothing
N_CNT8   equ $20            ;   count bit 8
N_XORCLR equ $80            ;   write only
P_NBUF   equ $EF            ; read/write: the block RAM at the network's pointer; it steps by one
P_NPTRL  equ $F1            ; write: pointer low; read: the byte the program last wrote to $Dx
P_NPTRH  equ $F3            ; write: pointer high; read: which register brought NC_WR (2, 4 or 8)
P_NTXN   equ $F7            ; read/write: staged bytes, 0-128
; causes: 1 $D2, $D4 or $D8 written; 2 a buffer used up; 4 the staging is full or has a CR; 8 a look while BUSY (and every read of $D8); 16 a $D7 read with nothing;
; 32 a $D7 write not taken; 64 BASIC reported an error. A $D7 write that is taken while BUSY also brings cause 4.
NREGS    equ $0440          ; register page: +0 $D1, +1 $D3, +2 $D8, +3 $D2 (the hardware writes this one)
TXBUF    equ $0480          ; the staged bytes
RXBUF    equ $0500          ; + handle * 128

; STORAGE.BIN: 16 bytes of header at $0000 (mark "TSST", version, 2 reserved, length, sum of the bytes from $0010), then the program. The entry is $0010.
HDR_VERSION equ 1
ENTRY    equ $0010
