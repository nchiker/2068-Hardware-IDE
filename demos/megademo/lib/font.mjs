// Our own 8 x 16 letters for the captions: 5 x 8 dots, each row twice, one dot of space at the left and two at the right.
// A glyph is a string of base-32 digits, one a row from the top (bit 4 the left dot); 7 rows, an 8th for descenders.
"use strict";
const GLYPHS = ["0000000", "4444404", "aa00000", "aavavaa", "4fke5u4", "op248j3", "cik8lid", "4400000", "2488842", "8422248", "04lel40", "044v440", "00000448", "000v000", "0000004", "01248g0", "ehjlphe", "4c4444e", "eh1248v", "v2421he", "26aiv22", "vgu11he", "68guhhe", "v124888", "ehhehhe", "ehhf12c", "0040040", "00400448", "248g842", "00v0v00", "8421248", "eh12404", "ehnlnge", "ehhvhhh", "uhhuhhu", "ehggghe", "sihhhis", "vgguggv", "vgguggg", "ehgnhhf", "hhhvhhh", "e44444e", "72222ic", "hikokih", "ggggggv", "hrllhhh", "hhpljhh", "ehhhhhe", "uhhuggg", "ehhhlid", "uhhukih", "fgge11u", "v444444", "hhhhhhe", "hhhhha4", "hhhllla", "hha4ahh", "hhha444", "v1248gv", "e88888e", "0g84210", "e22222e", "4ah0000", "000000v", "8400000", "00e1fhf", "ggmphhu", "00egghe", "11djhhf", "00ehvge", "698s888", "00fhhf1e", "ggmphhh", "40c444e", "206222ic", "ggikoki", "c44444e", "00qllhh", "00mphhh", "00ehhhe", "00uhhugg", "00djhf11", "00mpggg", "00fge1u", "88s8896", "00hhhjd", "00hhha4", "00hhlla", "00ha4ah", "00hhhf1e", "00v248v", "2448442", "4444444", "8442448", "008l200"];
// 96 letters (codes 32-127) x 16 bytes.
export function fontBank() {
  const out = new Uint8Array(96 * 16);
  GLYPHS.forEach((g, i) => [...g].forEach((c, row) => {
    const bits = parseInt(c, 32) << 2;
    out[i * 16 + 2 * row] = bits; out[i * 16 + 2 * row + 1] = bits;
  }));
  return out;
}
