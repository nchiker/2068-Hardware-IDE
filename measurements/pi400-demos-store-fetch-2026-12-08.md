# Pi 400 trial run, 20261208-140023

- build: a263909d2452 2026-12-08
- browser: Chrome/156.0.8078.114
- page: 1920 x 1080, devicePixelRatio 1
- c: files: a folder of the bridge
- 60 s measured per demo

## Speed page
```
Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36
processor threads: 4
times real speed, with video:
Waiting at the BASIC prompt: 7.8x (slowest 7x)
Writing the screen flat out, no video delays: 6.5x (slowest 6.4x)
Writing the screen flat out, with video delays: 5.7x (slowest 5.7x)
Writing the screen flat out, with video delays at 2× processor speed: 3.2x (slowest 3x)
Writing the screen flat out, with video delays at 4× processor speed: 1.8x (slowest 1.8x)
Writing the screen flat out, with video delays at 8× processor speed: 1x (slowest 0.9x)
SCLD 2 mode 6, milliseconds each (one frame is 16.6 ms):
one frame of the whole machine, picture drawn: 4.444 ms (slowest 4.46 ms)
of that, drawing the picture: 2.681 ms (slowest 2.682 ms)
one full scroll (512 x 376 up 8 lines): 0.438 ms (slowest 0.575 ms)
the same scroll with one window open: 1.699 ms (slowest 1.716 ms)
watch on, whole stock screen rewritten, one frame, picture drawn (simulator only): 7.436 ms (slowest 7.44 ms)
one frame with a view offset (77, 33), picture drawn: 4.882 ms (slowest 4.888 ms)
one frame with 16 sprites, picture drawn: 5.806 ms (slowest 5.91 ms)
one frame with 64 sprites, picture drawn: 9.124 ms (slowest 9.188 ms)
the touch pass at a frame end, 64 sprites: 2.471 ms (slowest 2.5 ms)
copy picture 0 to picture 1 (the work; the chip charges 13.5 ms of engine time): 1.764 ms (slowest 1.796 ms)
The page copying one 640 × 240 picture to the screen: 1.414 ms (slowest 1.45 ms)
The page copying one 640 × 480 picture to the screen: 2.802 ms (slowest 2.9 ms)
```

## Idle and demos
Speed is percent of a real 2068 (lowest second in brackets); spare is how many times over the machine could run.
Sound: whether the page's sound output runs, and "heard" if the 2068 made any sound (a quiet demo is rightly "silent");
cut and gap are milliseconds the output ran short. None of it is what came out of the speakers.
Pictures are what the page drew, **not what the monitor shows**. A "look" is something to look at, not a verdict.

| run | load s | speed % | spare low / median | sound | cut ms | gap ms | mark |
|---|---|---|---|---|---|---|---|
| idle | - | 100 (98) | 4.0 / 5.2 | running, silent | 0 | 0 | ok |
| Added memory | 6.2 | 100 (97) | 3.0 / 4.9 | running, silent | 0 | 0 | ok |
| Flip book | 6.4 | 100 (98) | 2.4 / 3.4 | running, silent | 0 | 0 | ok |
| Block copy | 5.5 | 100 (98) | 2.7 / 3.3 | running, silent | 0 | 0 | ok |
| Speed | 5.9 | 100 (98) | 3.5 / 3.6 | running, silent | 0 | 0 | ok |
| Two chips | 5.9 | 100 (97) | 3.3 / 3.7 | running, heard | 0 | 0 | ok |
| Ask the machine | 5.4 | 100 (98) | 2.8 / 3.2 | running, heard | 0 | 0 | ok |
| New colours | 11.3 | 100 (98) | 3.3 / 4.0 | running, heard | 1 | 0 | **look** |
| Bigger screens | 12.5 | 100 (98) | 3.8 / 6.3 | running, heard | 0 | 0 | ok |
| Video from BASIC | 5.9 | 100 (97) | 2.4 / 3.1 | running, silent | 0 | 0 | ok |
| Files on c: | 5.7 | 100 (96) | 3.2 / 4.1 | running, heard | 0 | 0 | **look** |
| Motion | 6.0 | 100 (97) | 2.8 / 3.1 | running, silent | 0 | 0 | ok |
| Pi pins | 9.7 | 100 (98) | 8.0 / 9.2 | running, silent | 0 | 0 | ok |

## Errors
- Files on c:: Failed to load resource: the server responded with a status of 404 (Not Found) http://127.0.0.1:8068/pi/file/VISITS.TAP
- Files on c:: Failed to load resource: the server responded with a status of 404 (Not Found) http://127.0.0.1:8068/pi/file/VISITS.TAP
- Files on c:: Failed to load resource: the server responded with a status of 404 (Not Found) http://127.0.0.1:8068/pi/file/NOTES.TAP

## System and logs
```
before: 6.18.65+rpt-rpi-v8
MemAvailable:    3291672 kB
temp=29.7'C
throttled=0x0
after: 6.18.65+rpt-rpi-v8
MemAvailable:    2903400 kB
temp=36.0'C
throttled=0x0
--- chromium.log

DevTools listening on ws://127.0.0.1:9222/devtools/browser/12714a7b-737b-4df7-bcc3-da7c2a80e2c0
[6578:6578:1208/090032.721736:ERROR:dbus/object_proxy.cc:572] Failed to call method: org.freedesktop.DBus.Properties.GetAll: object_path= /org/freedesktop/UPower/devices/DisplayDevice: org.freedesktop.DBus.Error.ServiceUnknown: The name org.freedesktop.UPower was not provided by any .service files
--- lab-server.log
TS2068 Hardware Lab: http://127.0.0.1:8068/   pins: pretend   files: /mnt/ts2068-files   (Ctrl+C stops it)
```

Not judged by this run: the picture on the monitor, the sound as heard, the keys.

## Owner
(Claude's notes, not the owner's.)
- The two "look" rows: New colours had 1 ms of sound cut (0 the day before). Files on c:'s 404s are the demo asking for
  files not yet in the Pi's folder; its last screen shows it ran to the end.
- Typed afterwards with key events through debugging (not the Pi's keyboard):
  `DIM n$(32): LET n$="(a seven-letter name)": *store 0,0,n$` gave 0 OK; `LET n$="": *fetch 0,0,n$: PRINT n$` printed the name.
- The owner watched "Added memory" and had no issue with its length.
