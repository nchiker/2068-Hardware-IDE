// Verilator bench for the SDRAM tester against the SDRAM model (F1b, ours, MIT).
// Usage: sd_bench M_TRCD M_TRP FAULT_EN FAULT_ADDR FAULT_MASK RENDER PPMFILE [M_DLY M_WLO M_WHI M_WRAP M_HOLE M_BADB LOCK_DROP M_ATRCD M_ATRP FAULT_ADDR2]
// M_ATRCD, M_ATRP: the model's tRCD and tRP for aged rows (decision F-35; default: the same as M_TRCD, M_TRP). FAULT_ADDR2, if given, replaces FAULT_ADDR.
// M_WRAP 1: the good phases are M_WLO to 15 and 0 to M_WHI. M_HOLE 0..15: one bad phase inside the window (16: none). M_BADB 1: reads are bad during sweep B.
// LOCK_DROP 0..15 (16: none): the rPLL's LOCK is held low for 300 clocks after the phase changes to that value.
// Prints key=value lines for tests/fpga-sdram.mjs to judge. With RENDER = 1 it also decodes the TMDS words after the tester is done and
// writes one frame of the screen as a PPM.
#include "Vsd_sim_top.h"
#include "verilated.h"
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <string>
#include <vector>

static uint8_t decode(uint32_t q) {
  uint32_t x = (q & 0x200) ? (~q & 0xFF) : (q & 0xFF); bool m8 = q & 0x100; uint8_t d = x & 1;
  for (int i = 1; i < 8; i++) { int b = ((x >> i) ^ (x >> (i - 1))) & 1; if (!m8) b ^= 1; d |= b << i; }
  return d;
}
static bool control(uint32_t q, int &c) {
  switch (q) { case 0x354: c = 0; return true; case 0x0AB: c = 1; return true; case 0x154: c = 2; return true; case 0x2AB: c = 3; return true; }
  return false;
}

// F-18: word 0 of every burst of sweeps B and C must differ from word 1 (and the others) of its burst and from the last word the bus carried before the read (the previous
// burst's word 7, or the last word written), and from 0 (what the model puts on an idle bus). The patterns are worked out here again from the rules of sd_core.v (xorshift32 of the
// word number plus a constant, xor the cell's salt), for every cell's salt and both burst orders (sequential, as the real chip's mode register says, and the model's interleaved one).
static uint32_t xs(uint32_t x) { x ^= x << 13; x ^= x >> 7; x ^= x << 17; return x; }
static uint32_t pat(uint32_t w, uint32_t salt) { return xs(w + 0x1F2E3D4Cu) ^ (salt * 0x01010101u); }
static uint32_t addr_k(int k) { return ((uint32_t)(k & 3) << 19) | ((uint32_t)(2 | ((k >> 2) & 1)) << 8) | (uint32_t)(128 | ((k >> 3) & 7)); }
static uint32_t addr_j(uint32_t a, int j, bool seq) { uint32_t c = a & 7, base = a & ~7u; return base | (seq ? ((c + j) & 7) : (c ^ j)); }
static void pattern_check(int &checked, int &bad) {
  checked = 0; bad = 0;
  for (uint32_t salt = 1; salt < 64; salt++) {
    if (salt > 6 && salt < 16) continue;            // sweep B uses 1..6, sweep C 16..63
    for (int k = 0; k < 64; k++) for (int s = 0; s < 2; s++) {
      bool seq = s == 0; uint32_t a = addr_k(k), w0 = pat(a, salt);
      if (w0 == 0) bad++;
      for (int j = 1; j < 8; j++) if (pat(addr_j(a, j, seq), salt) == w0) bad++;
      uint32_t prev = (k == 0) ? pat(addr_k(63), salt) : pat(addr_j(addr_k(k - 1), 7, seq), salt);
      if (prev == w0) bad++;
      checked++;
    }
  }
}

// The serial report (ts_uart_report with 4 pixel clocks to the bit): decoded here from the pin, the bytes compared with the result bus and the screen lines the design holds.
static std::string ucur, ufirst; static int ust = 0, ucnt = 0, ubit = 0, ubyte = 0, umsgs = 0, ubad = 0, uearly = 0, ulen = 0;
static const int UDIV = 4;
static void uart_sample(Vsd_sim_top *t, bool done) {
  int tx = t->uart_tx;
  if (ust == 0) { if (!tx) { ust = 1; ucnt = UDIV / 2; ubit = 0; ubyte = 0; } return; }
  if (--ucnt > 0) return;
  ucnt = UDIV;
  if (ust == 1) { if (tx) { ubad++; ust = 0; return; } ust = 2; return; }          // the middle of the start bit
  if (ubit < 8) { ubyte |= tx << ubit; ubit++; return; }
  if (!tx) ubad++;                                                                  // the stop bit
  ust = 0; if (!done) uearly++;
  ucur += (char)ubyte;
  if (ucur.size() >= 2 && ucur[ucur.size() - 1] == '\n' && ucur[ucur.size() - 2] == '\n') {
    std::string want = "RES ";
    for (int k = 83; k >= 0; k--) { int bit = 4 * k; unsigned w = (bit / 32 < 11) ? t->res_o[bit / 32] : 0; if (bit >= 331) w = 0; want += "0123456789ABCDEF"[(w >> (bit % 32)) & 15]; }
    want += '\n';
    for (int r = 0; r < 27; r++) { for (int c = 0; c < 32; c++) { int p = 8184 - 8 * (r * 32 + c); want += (char)((t->lines_o[p / 32] >> (p % 32)) & 255); } want += '\n'; }
    want += '\n';
    if (ucur != want) ubad++;
    if (!umsgs) ufirst = ucur.substr(4, 84); ulen = (int)ucur.size(); umsgs++; ucur.clear();
  }
}
int main(int argc, char **argv) {
  if (argc < 8) { printf("usage\n"); return 2; }
  int m_trcd = atoi(argv[1]), m_trp = atoi(argv[2]), fault_en = atoi(argv[3]); unsigned fault_addr = strtoul(argv[4], 0, 0), fault_mask = strtoul(argv[5], 0, 0);
  int render = atoi(argv[6]); std::string ppm = argv[7];
  int m_dly = argc > 8 ? atoi(argv[8]) : 0, m_wlo = argc > 9 ? atoi(argv[9]) : 0, m_whi = argc > 10 ? atoi(argv[10]) : 15;
  int m_wrap = argc > 11 ? atoi(argv[11]) : 0, m_hole = argc > 12 ? atoi(argv[12]) : 16, m_badb = argc > 13 ? atoi(argv[13]) : 0, lock_drop = argc > 14 ? atoi(argv[14]) : 16;
  int m_atrcd = argc > 15 ? atoi(argv[15]) : m_trcd, m_atrp = argc > 16 ? atoi(argv[16]) : m_trp; if (argc > 17) fault_addr = strtoul(argv[17], 0, 0);
  Vsd_sim_top *t = new Vsd_sim_top;
  t->m_trcd = m_trcd; t->m_trp = m_trp; t->m_atrcd = m_atrcd; t->m_atrp = m_atrp; t->fault_en = fault_en; t->fault_addr = fault_addr; t->fault_mask = fault_mask; t->m_dly = m_dly; t->m_wlo = m_wlo; t->m_whi = m_whi; t->m_wrap = m_wrap; t->m_hole = m_hole; t->m_badb = m_badb; t->lock = 1;
  const long P_SD = 8889, P_PIX = 39683;          // ps: 112.5 MHz and 25.2 MHz
  long next_sd = P_SD / 2, next_pix = P_PIX / 2; long now = 0; long sd_clocks = 0;
  t->clk = 0; t->pclk = 0; t->rst = 1; t->eval();
  bool sd_hi = false, pix_hi = false;
  unsigned vA = 0, vB = 0, vC = 0, vD = 0, vH = 0, gapPre = 0, nrefD = 0; bool gotA = false, gotB = false, gotC = false, gotH = false;
  long done_at = -1; int frames_after = 0; bool vs_prev = true; int phase = 0;     // render: 0 waiting for done, 1 skip frames, 2 capture
  std::vector<uint32_t> img; int line = -1, x = 0; bool in_de = false; int vs_falls = 0; int cap_lines = 0;
  const long LIMIT = 40000000;
  int psda_prev = -1; long psda_changed_at = -1000000;
  while (sd_clocks < LIMIT) {
    long tn = next_sd < next_pix ? next_sd : next_pix; now = tn;
    if (next_sd == tn) { sd_hi = !sd_hi; t->clk = sd_hi; next_sd += P_SD / 2; if (sd_hi) sd_clocks++; }
    if (next_pix == tn) { pix_hi = !pix_hi; t->pclk = pix_hi; next_pix += P_PIX / 2; }
    if (sd_clocks == 20) t->rst = 0;
    t->eval();
    if (sd_hi && next_sd - P_SD / 2 == tn) {       // after a rising edge of clk
      if ((int)t->psda != psda_prev) { psda_prev = t->psda; psda_changed_at = sd_clocks; }
      t->lock = !(lock_drop < 16 && psda_prev == lock_drop && sd_clocks - psda_changed_at < 300);
      // checkpoints (job numbers of sd_core.v): 19 = sweep A starts, 22 = sweep A done, 25 = the burst part starts
      if (!gotA && t->ph >= 19) { vA = t->viol; gotA = true; }
      if (!gotB && t->ph >= 22) { vB = t->viol; gotB = true; }
      if (!gotC && t->ph >= 25) { vC = t->viol; gotC = true; }
      if (!gotH && t->ph >= 28) { vH = t->viol; gapPre = t->max_gap; gotH = true; }     // 28: sweep H starts (its quiet windows are longer than a refresh interval on purpose)
      if (t->done && done_at < 0) { done_at = sd_clocks; vD = t->viol; nrefD = t->nref; if (!render) { for (int i = 0; i < 100; i++) { /* let the last pulses settle */ } } }
      if (done_at >= 0 && !render && (umsgs >= 2 || sd_clocks > done_at + 3000000)) break;
    }
    if (pix_hi && next_pix - P_PIX / 2 == tn) uart_sample(t, done_at >= 0);
    if (render && pix_hi && next_pix - P_PIX / 2 == tn && done_at >= 0) {
      uint32_t b = t->tmds_b, g = t->tmds_g, r = t->tmds_r; int c; bool ctl = control(b, c);
      if (ctl) {
        bool vs = (c >> 1) & 1;
        if (!vs && vs_prev) { vs_falls++; }
        vs_prev = vs;
        if (in_de) { in_de = false; }
        if (phase == 2 && cap_lines >= 480) break;
      } else {
        if (!in_de) { in_de = true; x = 0; if (vs_falls >= 3) { phase = 2; line++; cap_lines = line + 1; if (line == 0) img.assign(640 * 480, 0); } }
        if (phase == 2 && line >= 0 && line < 480 && x < 640) img[(size_t)line * 640 + x] = (decode(r) << 16) | (decode(g) << 8) | decode(b);
        x++;
      }
    }
  }
  { int pc, pb; pattern_check(pc, pb); printf("pattern_checked=%d\npattern_bad=%d\n", pc, pb); }
  printf("uart_msgs=%d\nuart_bad=%d\nuart_early=%d\nuart_len=%d\nuart_hex=%s\n", umsgs, ubad, uearly, ulen, ufirst.c_str());
  printf("sd_clocks=%ld\n", sd_clocks);
  printf("finished=%d\n", done_at >= 0 ? 1 : 0);
  printf("done_at=%ld\n", done_at);
  printf("pass=%d\nph=%d\nerr_data=%d\nhave_bad=%d\nbad_addr=0x%x\nbad_xor=0x%x\n", t->pass, t->ph, t->err_data, t->have_bad, t->bad_addr, t->bad_xor);
  printf("swa=0x%x\nswb=0x%x\nswc=0x%llx\nholes=%d\ndisagree=%d\nlock_lost=%d\ncap_c=%d\ncap_sel=%d\npsda=%d\nwin_len=%d\nmax_gap=%u\nmax_gap_pre=%u\nswh=0x%x\nhold_err=%d\n", t->swa, t->swb, (unsigned long long)t->swc, t->holes, t->disagree, t->lock_lost, t->cap_c, t->cap_sel, t->psda, t->win_len, t->max_gap, gapPre, t->swh, t->hold_err);
  printf("lat_hit=%d\nlat_empty=%d\nlat_miss=%d\nbl_hit=%d\nbl_empty=%d\nbl_miss=%d\n", t->lat_hit, t->lat_empty, t->lat_miss, t->bl_hit, t->bl_empty, t->bl_miss);
  printf("err_burst=%d\nkind_err=%d\nrefs=%d\nlat_max=%d\n", t->err_burst, t->kind_err, t->refs, t->lat_max);
  printf("viol_total=%u\nviol_mask=0x%x\nviol_A=%u\nviol_B=%u\nviol_C=%u\nviol_H=%u\nviol_D=%u\nnref=%u\ninited=%d\n", t->viol, t->viol_mask, vA, vB, vC, vH, vD, nrefD, t->inited);
  if (render) {
    printf("rendered_lines=%d\n", cap_lines);
    uint64_t h = 1469598103934665603ULL; for (auto p : img) { h ^= p; h *= 1099511628211ULL; }
    printf("frame_hash=%016llx\n", (unsigned long long)h);
    FILE *fp = fopen(ppm.c_str(), "wb");
    if (fp && !img.empty()) { fprintf(fp, "P6\n640 480\n255\n"); for (auto p : img) { fputc(p >> 16, fp); fputc((p >> 8) & 255, fp); fputc(p & 255, fp); } fclose(fp); }
  }
  delete t; return 0;
}
