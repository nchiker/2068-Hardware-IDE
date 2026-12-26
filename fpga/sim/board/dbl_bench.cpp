// Ours (connected stage, mid review finding 6), MIT. Bench of dbl_top: a pixel stream of stock pixels, palette pixels and changes between them inside a line, and every active RGB word of a whole raster frame
// compared with the colour expected. clk_mach and clk_pix have the same rate and another phase. usage: dbl_bench PALETTE_HEX
#include "Vdbl_top.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>

static bool twoMode = false;                 // "two": every third group of 4 machine lines has two monitor lines of its own
static bool isTwo(int l) { return twoMode && ((l / 4) % 3) != 0; }
static void source(int l, int c, int sub, int& sc, int& v) {
  int kind = l % 4;
  if (kind == 0) sc = 0; else if (kind == 1) sc = 1; else if (kind == 2) sc = c >= 64 + (l * 7) % 640; else sc = (c >> 3) & 1;
  v = sc ? (c * 3 + l + sub * 101) & 255 : (c >> 2) & 15;
}
static uint32_t palette(int i) { return (uint32_t)(i * 0x010307 + 0x204060) & 0xFFFFFF; }

int main(int argc, char** argv) {
  if (argc < 2) { printf("usage: dbl_bench PALETTE_HEX\n"); return 2; }
  uint32_t stock[16]; FILE* f = fopen(argv[1], "r"); if (!f) { printf("no palette file\n"); return 2; }
  for (int i = 0; i < 16; i++) if (fscanf(f, "%x", &stock[i]) != 1) { printf("short palette file\n"); return 2; }
  fclose(f);
  twoMode = argc > 2; long twoSeen = 0;
  Vdbl_top* m = new Vdbl_top;
  m->run = 0; m->mrst = 1; m->pix_valid = 0; m->pal_we = 0; m->clk_mach = 0; m->clk_pix = 0; m->eval();
  auto edge = [&]() { m->clk_mach = 1; m->eval(); m->clk_pix = 1; m->eval(); m->clk_mach = 0; m->eval(); m->clk_pix = 0; m->eval(); };
  for (int i = 0; i < 256; i++) { m->pal_we = 1; m->pal_wa = i; m->pal_wd = palette(i); edge(); }
  m->pal_we = 0; m->run = 1; for (int i = 0; i < 16; i++) edge(); m->mrst = 0;
  long t = 0, checked = 0, bad = 0; int h1 = 0, v1 = 0, h2 = 0, v2 = 0, frame = 0, prevv = 0;
  for (; t < 4L * 896 * 524; t++) {
    int col = (int)((t / 2) % 896), line = (int)((t / (2 * 896)) % 262), sc, v; bool two = isTwo(line); int sub = two ? (int)(t & 1) : 0; source(line, col, sub, sc, v);
    m->pix_valid = two || (t & 1) == 0; m->pix_two = two; m->pix_sub = sub; m->pix_line = line; m->pix_col = col; m->pix_sc = sc; m->pix_c = sc ? 0 : v; m->pix_idx = sc ? v : 0;
    h2 = h1; v2 = v1; h1 = m->hc_p; v1 = m->vc_p;
    edge();
    if (m->vc_p == 0 && prevv != 0) frame++;
    prevv = m->vc_p;
    if (frame >= 1 && frame < 3 && m->de_p) {
      int sl = 16 + v2 / 2, sx = 64 + h2, esc, ev; source(sl, sx, isTwo(sl) ? v2 & 1 : 0, esc, ev); if (isTwo(sl)) twoSeen++;
      uint32_t want = esc ? palette(ev) : stock[ev];
      checked++;
      if (m->rgb_p != want && bad++ < 3) printf("DVI %d,%d (machine line %d col %d, %s %d): %06x, want %06x\n", h2, v2, sl, sx, esc ? "palette" : "stock", ev, (unsigned)m->rgb_p, (unsigned)want);
    }
    if (frame >= 3) break;
  }
  printf("DBL checked %ld bad %ld slip %d two %ld\n", checked, bad, (int)m->slip_p, twoSeen);
  delete m; return 0;
}
