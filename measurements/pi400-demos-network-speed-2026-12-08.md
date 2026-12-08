# Pi 400 trial run, 20261208-203042

- build: 6fa6389b9995 2026-12-08
- browser: Chrome/156.0.8078.114
- page: 1920 x 1080, devicePixelRatio 1
- c: files: a folder of the bridge
- 60 s measured per demo

## Speed page
```
Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36
processor threads: 4
times real speed, with video:
Waiting at the BASIC prompt: 7.6x (slowest 7x)
Writing the screen flat out, no video delays: 6.6x (slowest 6.3x)
Writing the screen flat out, with video delays: 6.4x (slowest 6x)
Writing the screen flat out, with video delays at 2× processor speed: 3x (slowest 2.9x)
Writing the screen flat out, with video delays at 4× processor speed: 1.7x (slowest 1.7x)
Writing the screen flat out, with video delays at 8× processor speed: 0.9x (slowest 0.8x)
SCLD 2 mode 6, milliseconds each (one frame is 16.6 ms):
one frame of the whole machine, picture drawn: 4.43 ms (slowest 4.59 ms)
of that, drawing the picture: 2.698 ms (slowest 2.72 ms)
one full scroll (512 x 376 up 8 lines): 0.435 ms (slowest 0.562 ms)
the same scroll with one window open: 1.696 ms (slowest 1.715 ms)
watch on, whole stock screen rewritten, one frame, picture drawn (simulator only): 7.418 ms (slowest 7.463 ms)
one frame with a view offset (77, 33), picture drawn: 4.848 ms (slowest 5.098 ms)
one frame with 16 sprites, picture drawn: 5.834 ms (slowest 6.169 ms)
one frame with 64 sprites, picture drawn: 9.075 ms (slowest 9.472 ms)
the touch pass at a frame end, 64 sprites: 2.45 ms (slowest 2.476 ms)
copy picture 0 to picture 1 (the work; the chip charges 13.5 ms of engine time): 1.782 ms (slowest 1.789 ms)
The page copying one 640 × 240 picture to the screen: 1.41 ms (slowest 1.465 ms)
The page copying one 640 × 480 picture to the screen: 2.768 ms (slowest 2.943 ms)
```

## Idle and demos
Speed is percent of a real 2068 (lowest second in brackets); spare is how many times over the machine could run.
Sound: whether the page's sound output runs, and "heard" if the 2068 made any sound (a quiet demo is rightly "silent");
cut and gap are milliseconds the output ran short. None of it is what came out of the speakers.
Pictures are what the page drew, **not what the monitor shows**. A "look" is something to look at, not a verdict.

| run | load s | speed % | spare low / median | sound | cut ms | gap ms | mark |
|---|---|---|---|---|---|---|---|
| idle | - | 100 (98) | 3.9 / 4.9 | running, silent | 0 | 0 | ok |
| Speed | 5.9 | 100 (98) | 3.3 / 3.7 | running, silent | 0 | 0 | ok |
| Network | 6.4 | 100 (98) | 2.9 / 3.5 | running, heard | 0 | 0 | ok |

## Errors
none

## System and logs
```
before: 6.18.65+rpt-rpi-v8
MemAvailable:    3397960 kB
temp=38.9'C
throttled=0x0
after: 6.18.65+rpt-rpi-v8
MemAvailable:    2867192 kB
temp=40.4'C
throttled=0x0
--- chromium.log

DevTools listening on ws://127.0.0.1:9222/devtools/browser/ae15d0f8-6293-4665-8193-5b4e06e09ecc
[2055:2055:1207/180426.221523:ERROR:dbus/object_proxy.cc:572] Failed to call method: org.freedesktop.DBus.Properties.GetAll: object_path= /org/freedesktop/UPower/devices/DisplayDevice: org.freedesktop.DBus.Error.ServiceUnknown: The name org.freedesktop.UPower was not provided by any .service files
--- lab-server.log
    ~~~~~~^^
  File "/boot/firmware/2068-Hardware-IDE/tools/pi-bridge.py", line 281, in do_GET
    return self.link_request('GET')
           ~~~~~~~~~~~~~~~~~^^^^^^^
  File "/boot/firmware/2068-Hardware-IDE/tools/pi-bridge.py", line 322, in link_request
    return self.reply(200, b''.join(len(b).to_bytes(2, 'little') + b for b in blocks), 'application/octet-stream')
           ~~~~~~~~~~^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  File "/boot/firmware/2068-Hardware-IDE/tools/pi-bridge.py", line 257, in reply
    self.wfile.write(body)
    ~~~~~~~~~~~~~~~~^^^^^^
  File "/usr/lib/python3.13/socketserver.py", line 845, in write
    self._sock.sendall(b)
    ~~~~~~~~~~~~~~~~~~^^^
BrokenPipeError: [Errno 32] Broken pipe
----------------------------------------
```

Not judged by this run: the picture on the monitor, the sound as heard, the keys.

## Owner
