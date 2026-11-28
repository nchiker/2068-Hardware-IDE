; Spike C demo: a 16x16 chart of all 256 colours, 16x12 pixels each.
PORT    equ $E3
        org $8000
        ld e,0          ; line y
        ld c,0          ; colour of the first swatch on this row of swatches
        ld d,12         ; lines left in this row of swatches
line:   ld a,e          ; page = y / 32
        rlca : rlca : rlca
        and 7
        or $C0          ; show + window
        out (PORT),a
        ld a,e          ; window address = $C000 + (y & 31) * 256
        and 31
        or $C0
        ld h,a
        ld l,0
pixel:  ld a,l          ; colour = row base + x / 16
        rrca : rrca : rrca : rrca
        and 15
        or c
        ld (hl),a
        inc l
        jr nz,pixel
        dec d
        jr nz,next
        ld d,12
        ld a,c
        add a,16
        ld c,a
next:   inc e
        ld a,e
        cp 192
        jr nz,line
        ld a,$80        ; window off, picture on
        out (PORT),a
done:   jr done
