; The storage part's registers, status bits and commands (docs/STORAGE.md). Shared by demos/storage-hw.asm and tests/storage-speed.asm.
ST_VER   equ $C0
ST_STAT  equ $C1
ST_CMD   equ $C2
ST_ERR   equ $C3
ST_HANDLE equ $C4
ST_AVL   equ $C5
ST_AVH   equ $C6
ST_DATA  equ $C7
ST_RES   equ $C8
ST_XOR   equ $CC
B_BUSY   equ 0                  ; status bits (bit numbers)
B_ERROR  equ 1
B_EOF    equ 2
B_MEDIA  equ 3
B_RDONLY equ 4
B_OPEN   equ 5
S_ERROR  equ 1 << B_ERROR       ; the same as masks
C_OPENR  equ 1
C_OPENW  equ 2
C_OPENA  equ 3
C_CLOSE  equ 4
C_FLUSH  equ 5
C_ERASE  equ 6
C_DIR    equ 7
C_INFO   equ 8
C_ABORT  equ 9
