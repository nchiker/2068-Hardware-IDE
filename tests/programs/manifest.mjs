// The program set: where each file comes from and its fingerprint. The files are other people's work: they are
// NOT in git. `node tests/programs/fetch.mjs` puts them under out/programs/ID/.
//
// sha256: of the file as downloaded. For a .zip, `member` is the one file used from it (read in memory, never
// unpacked to disk) and memberSha256 its fingerprint.
// Licence: on 2026-11-30 none of the archive.org items below had a licence or rights field in its metadata.
// `notice` is what the program itself shows on the paths we ran ('' = no notice seen), which is not a licence.
// Author and year: from the tspico item's index.txt files or the program's own screens.
"use strict";

const TSPICO = 'tspico-2068-tapes', SOFTWARE = 'ts2068-software';
export const LICENCE_NONE = 'none found';

const tap = (id, folder, name, sha256, title, kind, about, notice = '') => ({
  id, item: TSPICO, file: `TAP/${folder}/${name}.tap`, sha256, format: 'tap', title, kind, about, notice, licence: LICENCE_NONE,
});
const zipped = (id, name, sha256, member, memberSha256, format, title, kind, about, notice = '') => ({
  id, item: SOFTWARE, file: `${name}.zip`, sha256, member, memberSha256, format, title, kind, about, notice, licence: LICENCE_NONE,
});

export const itemUrl = (entry) => `https://archive.org/details/${entry.item}`;
export const fileUrl = (entry) => `https://archive.org/download/${entry.item}/${entry.file.split('/').map(encodeURIComponent).join('/')}`;

export const PROGRAMS = Object.freeze([
  // ---- BASIC -------------------------------------------------------------------------------------------
  tap('hangman', 'GAMES', 'hangman', '00ea94df4e63bc1ea45dd8f3955b63cb913328e1b2e7eb9de5c6f186aa1d73c8',
    'Hang-Man', 'BASIC game', 'word guessing, drawn figure'),
  tap('mastermind', 'GAMES', 'mastermi', '908b960fec3999ec88b440b5109791b5380be93ac43841c09ef994b67c46ca31',
    'Mastermind', 'BASIC game', 'code breaking, INPUT'),
  tap('startrek', 'GAMES', 'startrek', 'd095f792c8a8e96de3efac328a6387342f10332e295f52db861ecba48d51d36d',
    'Star Trek: the Klingon Encounter', 'BASIC game', 'large text game', '(c) T. S. Services'),
  tap('checkers', 'GAMES', 'checkers', '1169d703dea6423e7faa926bf254084cc94167bdf8e0d5c862f492f7724082b4',
    'Checkers', 'BASIC game', 'board game against the computer'),
  tap('frogger', 'ARCADE', 'frogger', '261f856ba67db49d4f48ff673a5c81ad9cc3f901c5f79fe9f4a652836ef8e1aa',
    'Frogger (BASIC version)', 'BASIC game', 'arcade game in BASIC'),
  tap('plot3d', 'GRAPHICS', '3dplot', '8c801a16fa72294d64898fc636824e6fc4583f5882cc3aec14843625c8b0302c',
    '3D-PLOT', 'BASIC graphics', 'plots a surface with PLOT and the calculator'),
  // ---- games with machine code ---------------------------------------------------------------------------
  tap('androids', 'ARCADE', 'androids', '140a4facb76bb264ea31267790cb4cbee9e3bd73f6f28972444cf3fe8620e99e',
    'Androids (1984, Timex Computer Corp; screen says Sunshine)', 'machine code game', 'maze shooter', '(c) 1982 Peter Aked'),
  tap('crazybugs', 'ARCADE', 'crazybug', 'c9347005d08e1fa139c3bb6ec98d1036d4b601fcc94d0bbac8cb063f7fc33230',
    'Crazy Bugs (1983)', 'machine code game', 'maze chase', '(c) Stephen Hughes 1983'),
  tap('pinball', 'GAMES', 'pinball', 'd78e631749e92bcf3e264a1aa54f267ac5e17ccac413596403d2dbbcf4145e49',
    'Pro Pinball (1983, Timex)', 'machine code game', 'pinball', '(c) R.E.D. 1983'),
  tap('cyberzone', 'ARCADE', 'cyberzon', 'e1524adff81535f34a434dd60876e681293e842828e0e9ac92b9331bed728e68',
    'Cyber Zone (1983, Softsync)', 'machine code game', 'shooter', '(c) 1983 Raymond Fowkes'),
  tap('minesweeper', 'GAMES', 'mineswee', '5c871c7c2a4785a79828dd7887710fdc80fc092325c48c65293888ab9d48f1f6',
    'Minesweeper (2003, Alvin Albrecht)', 'machine code game, written in C', 'uses the TS2068 joystick', '(c) 2003 AA'),
  tap('dragmaster', 'GAMES', 'dragmast', 'f5b9e924d9d4bf707053af6e495f9c39c7150beb04600d0db710a0fcc50cb407',
    'Dragmaster 2000 (1983, Timex)', 'game', 'drag racing with gauges', 'Copyright TIMEX 1982'),
  zipped('gulpman', 'Gulpman.tzx', '951822b0d4ce0fba388cc26d3a6338c649c3b11c017217cbb62073646ee9e640',
    'Gulpman.tzx', '367b56008b33e3d2768e72a4bd3abb04d0d98558a29e6480e77e306484aec122', 'tzx',
    'Gulpman', 'machine code game (TZX)', 'maze eating game', '(c) 1983 Campbell Systems'),
  zipped('timegate', 'Timegate.tzx', '084b3b89ec7fd4556850a8f1ed5ecdb546e2688d3f920bdd9bc018325f9cf65f',
    'Timegate - Side B.tzx', 'e34bbf62548ab2d431824525598ef2de8cfea4adcc00dc1fe9022bb283b742d3', 'tzx',
    'Time-Gate', 'machine code game (TZX)', 'space game; side B of the tape', '(c) Quicksilva 1982'),
  // ---- utilities and languages --------------------------------------------------------------------------
  tap('disassembler', 'UTILITY', 'disassem', 'e2a46a377e1561cc03df33b5e3b2e5741e27c36d4f6940087e65bb29bd598e5b',
    'Disassembler', 'utility', 'disassembles memory, the ROM included'),
  tap('zeus', 'UTILITY', 'zeusdis1', '247bc4da246f5cdf40c2b206e8add3d788da22e5e27abcc3f2441ce2a67eead9',
    'TS 2068 Hi-mem Monitor and Disassembler', 'machine code utility', 'started with PRINT USR, after the loader resets BASIC',
    '(c) 1982 Crystal Computing'),
  tap('renumber', 'UTILITY', 'renumber', '82660da0ecea3fd898abe245b6089bcac773917decbc952ba4cfa50ae1011685',
    'Renumber utility', 'BASIC with machine code', 'renumbers the BASIC program in memory, here itself',
    'from a 1982 Hardman and Hewson book; adapted by Charles Stelding'),
  tap('hotz', 'UTILITY', 'hotz251', '1915485f11a0096113a8aa332f2fcb277e4bd55a0c2691a8588a2fab10d37db6',
    'Super Hot Z disassembler 2.51', 'machine code utility', 'two-stage load', '(c) 1984 Ray Kingsley'),
  tap('pascal', 'UTILITY', 'hisoftpa', '3f2f2d998a141de7ac92e00d5bf029c55c2588586d484f845af17cff731796e8',
    'HiSoft Pascal (1984)', 'compiler', 'we type a program, compile it and run it', 'Copyright Hisoft 1983,84'),
  tap('figforth', 'UTILITY', 'figforth', '9d81cbb4d1de79b58e586a4479ad28773b67a61ccd2e40b66c1630939c592445',
    '2068 fig-Forth (1985, Hawg Wild Software)', 'language: BASIC front end and machine code', 'Forth', '(c) E A Worden'),
  zipped('musicola', 'Musicola.tzx', '7abda5b4f000fadd39ecab8255f7b00e1500e7b65f2eaaabe11387c15fc2fe36',
    'Musicola (TS2068).tzx', 'bbe9f5949ea3f57358169058b4763ab5d1188926e7c57f82abf1e4c8ab65d088', 'tzx',
    'Musicola', 'music program (TZX)', 'composer; we open its practice keyboard', '(c) 1983 T. A. David, Canaan'),
  // ---- cartridges (the simulator reads .dck) ------------------------------------------------------------
  zipped('cart-flight', 'FlightSimulator.dck', '072fa1385e902397740a10a8ff3970d52ba2a7ca6af0a9af0c251b1b6e5ff379',
    'Flight Simulator.dck', '1d48e04333a3d0bd537367d053a4581e3ff01d2c4fc8317062483e6dbcd77531', 'dck',
    'Flight Simulator', 'cartridge game', 'Psion flight simulation'),
  zipped('cart-chess', 'Chess.dck', '2284dfbfe9bc51abed80564f0497d697c80c06e1918d1f393543efde741011e7',
    'Chess.dck', '7cf304044ffc58e4bb363f491c28ebe64ed777b82b472efea14fbd45e5e1bb6d', 'dck',
    'Masterchess', 'cartridge game', 'we make a move and the program answers'),
  zipped('cart-toolkit', 'eToolkit.dck', 'fb9fe048e7206b36963fd0a3f75cfea4b53d967eb302757ea5cc373fff5ae0da',
    'eToolkit.dck', '4ecf141caae8ab3e4696f8e549927a5fdc1945f2f1474dab05d90204f54a640d', 'dck',
    'Toolkit EPROM', 'cartridge utility', 'menu of programmer tools; we use the base converter'),
  zipped('cart-budgeter', 'Budgeter.dck', 'ba6fe553fc0cdba71bab6803d1215c93531a845fbd8e19a1775dd44d287cc175',
    'Budgeter.dck', '633a4e238937fbe9e3ee74237567895abfc616a121f3f9be7ae69e0a7b4d3e14', 'dck',
    'Budgeter (Home Accounts)', 'cartridge application', 'we add an account', 'Copyright TIMEX 1982'),
  zipped('cart-mterm', 'mterm-II.dck', '714ece7d46a4f4ad576b42e57481c2de5e49fb37d6db5efe5a52ff48b7eedd37',
    'mterm-II.dck', '211f2c9717c1a64b139f7ec796078abcae690b27de90e48c692e1e812ded7750', 'dck',
    'MTERM II', 'cartridge utility', 'terminal program; menu and a setting only, no modem', '(c) 1983 Micro-Systems Software'),
]);
