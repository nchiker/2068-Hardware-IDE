# Draws the Pi's boot logo (pi/plymouth/ts2068/logo.png): "TS2068" in striped heavy letters, "HARDWARE LAB", three bars.
# Lettering chosen by the owner, 2026-12-07. Needs Pillow and the Fira Sans fonts (CREDITS.md).
#   python3 tools/make-boot-logo.py
import os
import subprocess
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'pi', 'plymouth', 'ts2068', 'logo.png')
# 960 wide: half the width of a 1920 x 1080 screen, so the boot logo and the background that follows it match exactly there
WIDTH, HEIGHT = 960, 330
# The 2068's own bright colours (red, yellow, green): change them here.
BARS, BAR_TOP, BAR_HEIGHT, BAR_GAP = [(255, 0, 0), (255, 255, 0), (0, 255, 0)], 276, 10, 4
STRIPE_TOP, STRIPE_BOTTOM, STRIPE_EVERY, STRIPE_HEIGHT = 95, 170, 13, 4


def font(style, size):
    family, file = subprocess.check_output(['fc-match', '-f', '%{family}\n%{file}', 'Fira Sans:style=' + style], text=True).split('\n')
    if 'Fira Sans' not in family:
        raise SystemExit('the Fira Sans fonts are not installed')
    return ImageFont.truetype(file, size)


def line(draw, text, face, baseline, fill, space):
    widths = [face.getlength(c) for c in text]
    x = (WIDTH - sum(widths) - space * (len(text) - 1)) / 2
    for char, width in zip(text, widths):
        draw.text((x, baseline), char, font=face, fill=fill, anchor='ls')
        x += width + space


image = Image.new('RGB', (WIDTH, HEIGHT), 'black')
draw = ImageDraw.Draw(image)
line(draw, 'TS2068', font('Heavy', 195), 165, 'white', 10)
for y in range(STRIPE_TOP, STRIPE_BOTTOM, STRIPE_EVERY):
    draw.rectangle([0, y, WIDTH, y + STRIPE_HEIGHT - 1], fill='black')
line(draw, 'HARDWARE LAB', font('Bold', 50), 245, (170, 170, 170), 16)
for i, colour in enumerate(BARS):
    top = BAR_TOP + i * (BAR_HEIGHT + BAR_GAP)
    draw.rectangle([0, top, WIDTH - 1, top + BAR_HEIGHT - 1], fill=colour)
image.save(OUT)
print('wrote', os.path.normpath(OUT), '%dx%d' % (WIDTH, HEIGHT))
