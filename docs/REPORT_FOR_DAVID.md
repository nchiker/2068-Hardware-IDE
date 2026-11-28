# TS2068 contention: results from two real machines (28 November 2026)

Hi David,

I ran the Q10 probe from ts2068-p4 on two stock TS2068s, then a second small probe to check the DOCK/EXROM result.
One of the results differs from what your PLAN.md says, so I thought you'd want to see it.

## Setup

- Two stock TS2068s, no cartridge fitted.
- Probes loaded into EAR as audio from a laptop. For Q10, your `q10probe.tap` was converted to audio, with its code
  unchanged.
- Results were read from photos of the screen.

## Short version

1. **EXROM and empty DOCK paged into $4000 are contended, the same as HOME RAM.**
2. HOME RAM contention matches your model's 6,5,4,3,2,1,0,0 rows to within 1 count.
3. All the port reads tested behave alike, **including low byte $FB**.
4. Frame length agrees with 58,688 T-states.
5. No snow seen on either machine.

## Q10 probe, machine 1 (pads 11 to 18)

    REF   2212 2171 2131 2093 2057 2021 1987 1954
    R40     86   57   28    0   38   57   32   42
    R7F     86   57   28    0   38   57   32   42
    W5A     86   57   28    0   38   57   32   42
    X5A    471  441  411  384  359  374  361  352
    EXR     86   57   28    0   38   57   32   42
    DCK     86   57   28    0   38   57   32   42
    INFB  1964 1955 1912 1883 1848 1839 1832 1776
    80FE     0    0    0    0    0    0    0    0
    40FE     0   34    0    0    0    0    0   16
    80FF     0    0    0    0    0    0    0    0
    40FF     0   34    0    0    0    0    0   16
    80F4     0    0    0    0    0    0    0    0
    40F4     0   34    0    0    0    0    0   16
    40FB     0   34    0    0    0    0    0   16
    FRM  55287 54263 53277 52325 51407 50521 49665 48837



Compared with the table in your `docs/NOTES.md`:

- **R40/R7F/W5A and X5A:** match within 1.
- **EXR/DCK:** your model has 0 lost. Both machines match the R40 row instead.
- **Ports:** the 80FE/80FF/80F4 rows read 0 here because the INFB reference (port $80FB) is itself delayed. Taking
  an uncontended IN as 2021 1987 1954 1922 1891 1861 1832 1804 (from a simulator run with contention off):
  - $80FB, $80FE, $80FF and $80F4 all lose 57 32 42 39 43 22 0 28, your model's high-byte-$80 SCLD-port row.
  - $40FB, $40FE, $40FF and $40F4 all match your model's 40FE row within 1.
  - So $FB behaved like $FE, $FF and $F4. The model's 40FB row did not appear.

## Paging check (second probe)

Q10 doesn't read back anything to show that the bank was really switched in, so this probe does, in the same paged
state that it times. Three loops of 45, 47 and 51 T-states, each reading $4000 once per pass, counted over 8 frames.
**All 12 counts were identical on both machines**, and on a repeat run on machine 2:

    8000 (uncontended)   10419  9976  9193
    HOME $4000           10196  9823  8975
    EXROM at $4000       10196  9823  8975
    DOCK at $4000        10196  9823  8975

- **Ports read back:** $F4/$FF gave 04/80 with EXROM paged and 04/00 with DOCK paged.
- **Writes:** a write to $4008 reached HOME RAM when unpaged (the control), and did not with EXROM or DOCK paged.

First 8 bytes read at $4000:

|                  | EXROM at $4000              | EXROM at $C000  | Empty DOCK at $4000                   |
| ---------------- | --------------------------- | --------------- | ------------------------------------- |
| Machine 1        | F3 18 46 FF FF FF FF FF     | F3 18 46 FF ... | B6 x 8                                |
| Machine 2, run 1 | **F3 B8 F6** FF FF FF FF FF | F3 18 46 FF ... | F7 F7 F6 F7 F7 F7 F7 F7, then changed |
| Machine 2, run 2 | **F3 B8 F6** FF FF FF FF FF | F3 18 46 FF ... | F7 x 8                                |

Machine 2's wrong EXROM bytes at $4000 repeated across both runs. They differ only by extra 1 bits. I don't know why.
Because of the changing bytes, my probe reported "switch not shown" for DOCK on machine 2's first run, although the
write check and $F4 indicated it was switched. Its second run reported it as switched.

## What this does not show

- Only two machines, both stock.
- No cartridge: DOCK ROM or RAM from a real cartridge was not tested.
- The counts average over many positions, so they don't pin down the first contended T-state.
- Port writes, ports $F5/$F6, and an interrupt during DI were not tested.

I can send the screen photos and the source of the paging probe if they're useful. If I've misread your model or the
PLAN.md statement, or there's another test you'd like run, let me know.
