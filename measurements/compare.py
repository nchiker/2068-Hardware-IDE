#!/usr/bin/env python3
"""Compare the real-machine q10probe counts with the Fuse-pattern model and with no contention.
Model rows are the numbers published in ts2068-p4 docs/NOTES.md; the no-contention counts are what our spike
machine shows (its REF, INFB and FRM).   python3 measurements/compare.py"""
import json, os
hw = json.load(open(os.path.join(os.path.dirname(__file__), 'q10-2026-11-28.json')))
c, lost = hw['counts'], hw['lost']
free_in = [2021,1987,1954,1922,1891,1861,1832,1804]                      # IN, no contention (spike machine)
free_ref = [2212,2171,2131,2093,2057,2021,1987,1954]
free_frm = [55287,54263,53277,52325,51407,50521,49665,48837]
ula_hi80 = [57,32,42,39,43,22,0,28]                                      # model: 80FE/80FF/80F4 lost
ula_hi40 = [57,66,42,39,44,22,0,44]                                      # model: 40FE/40FF/40F4 lost
mem = {'R40': [86,57,28,0,37,57,32,42], 'X5A': [471,441,412,384,358,373,361,352]}

def worst(a, b): return max(abs(x - y) for x, y in zip(a, b))
def show(name, got, want): print(f'{name:34} worst difference {worst(got, want)}')

show('REF vs no contention', c['REF'], free_ref)
show('FRM vs 58,688 T frame', c['FRM'], free_frm)
for r in ('R40', 'R7F', 'W5A', 'EXR', 'DCK'): show(f'{r} vs model HOME read pattern', lost[r], mem['R40'])
show('X5A (code in screen RAM) vs model', lost['X5A'], mem['X5A'])
print()
for port in ('80FB', '80FE', '80FF', '80F4', '40FE', '40FF', '40F4', '40FB'):
    base = c['INFB'] if port != '80FB' else c['INFB']
    count = base if port == '80FB' else [b - l for b, l in zip(base, lost[port])]
    absolute = [f - n for f, n in zip(free_in, count)]                   # passes lost against a free IN
    want = ula_hi80 if port.startswith('80') else ula_hi40
    show(f'IN {port} vs model ULA-port, high {port[:2]}', absolute, want)
