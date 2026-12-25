; Ours (storage S0). SD command bytes. Moved unchanged out of boot.asm (fpga/STORAGE_BRIEF.md 8); the boot image is the same byte for byte.
; The includer supplies the variables (equates) and the failure labels (E1-E5, WAITF and so on).
CMD0:   db $40,0,0,0,0,$95
CMD8:   db $48,0,0,1,$AA,$87
CMD55:  db $77,0,0,0,0,$65
ACMD41V2: db $69,$40,0,0,0,$77
ACMD41V1: db $69,0,0,0,0,$E5
CMD58:  db $7A,0,0,0,0,$FD
CMD16:  db $50,0,0,2,0,$15
CMD59ON:  db $7B,0,0,0,1,$83
CMD59OFF: db $7B,0,0,0,0,$91
