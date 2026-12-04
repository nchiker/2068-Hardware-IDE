; Command bank $F3: storage (step E; docs/STEP_E_PLAN.md). EMPTY for now (step E0): header, gate, no names.
; Written for TS2068 Hardware Lab (MIT).
        DEVICE NOSLOT64K
        include "lib.inc"

        BANKHEADER names, 1
names:  db 0

        STOCKSUBS
codeend:
        ASSERT $ <= GATE

        include "gate.inc"
        ds $4000-$, $FF
        SAVEBIN "bank-f3.bin", $2000, $2000
