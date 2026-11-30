// Recorded key presses, one script for each program of manifest.mjs. Every key goes through the keyboard matrix
// (or the joystick), never into BASIC's memory.
//
// depth: how far the script gets.  'title' start-up only; 'menu' the program answered keys but its main work was
//        not begun; 'started' the main screen runs, but we have not shown that it answers keys in play;
//        'running' the main thing (play, compile, disassemble, ...) was seen to answer our keys.
//        For games that move by themselves a changed screen proves nothing about keys: on 2026-11-30 "running"
//        games were also replayed with the in-play keys replaced by waits, and had to show something else.
// reached: what was seen on the screen, in words. It says no more than that.
//
// Steps:
//   load              type LOAD "" ENTER, then run until the tape is quiet
//   tape              run until the tape is quiet again (a later part)
//   wait(n)           n frames
//   type(text)        one key at a time, 6 frames down and 6 up ('\n' is ENTER; symbols use SYMBOL SHIFT)
//   press(chord, ...) the same, each chord a list of matrix key names
//   hold(keys, n)     keys held down for n frames
//   joy(value, n)     joystick 1 held at value (a 0 bit is pressed: 1 up, 2 down, 4 left, 8 right, 128 fire)
//   check(name, o)    compare here, at this frame. o.text: a RegExp the REFERENCE screen text must match.
//                     o.after: an earlier check whose screen must differ (proof that something answered).
// A cartridge script starts after the cartridge is put in and the machine is reset.
"use strict";

export const load = Object.freeze({ do: 'load' });
export const tape = Object.freeze({ do: 'tape' });
export const wait = (frames) => ({ do: 'wait', frames });
export const type = (text) => ({ do: 'type', text });
export const press = (...chords) => ({ do: 'press', chords });
export const hold = (keys, frames) => ({ do: 'hold', keys, frames });
export const joy = (value, frames) => ({ do: 'joy', value, frames });
export const check = (name, options = {}) => ({ do: 'check', name, ...options });

const ENTER = ['ENTER'], SPACE = ['SPACE'];
const RUN = press(['R'], ENTER);                       // for tapes saved without auto-run
const script = (depth, reached, steps) => Object.freeze({ depth, reached, steps });

export const SCRIPTS = Object.freeze({
  hangman: script('running', 'two letters guessed: one appears in the word, one adds to the drawing', [
    load, wait(1500), check('start', { text: /Guess \(only 1 letter\)/ }),
    hold(['E'], 20), wait(600), check('guess-e', { after: 'start', text: /E/ }),
    hold(['A'], 20), wait(600), check('guess-a', { after: 'guess-e' }),
  ]),
  mastermind: script('running', 'two guesses entered and scored', [
    load, wait(100), RUN, wait(400), check('prompt', { text: /Press a key/ }),
    hold(SPACE, 20), wait(800), type('1234\n'), wait(600), check('guess-1', { after: 'prompt', text: /guess number 2/ }),
    type('5566\n'), wait(600), check('guess-2', { after: 'guess-1', text: /guess number 3/ }),
  ]),
  startrek: script('running', 'instructions declined, orders shown, command 1 shows the quadrant status', [
    load, wait(1400), check('title', { text: /DO YOU NEED INSTRUCTIONS/ }),
    type('N\n'), wait(1500), press(ENTER), wait(1500), check('orders', { after: 'title', text: /YOUR ORDERS/ }),
    type('1\n'), wait(900), check('status', { after: 'orders', text: /KLINGONS LEFT/ }),
  ]),
  checkers: script('menu', 'the board is drawn and the program asks for the first move; no move was made', [
    load, wait(100), RUN, wait(1000), check('early'), wait(3000), check('board', { after: 'early', text: /ENTER YOUR MOVE/ }),
  ]),
  frogger: script('running', 'game with score and timer; a frog appears when a movement key is held, not without; no crossing seen', [
    load, wait(100), RUN, wait(600), press(ENTER), wait(900), check('game', { text: /SCORE=/ }),
    hold(['7'], 60), wait(100), check('after-7', { after: 'game' }),
    hold(['5'], 60), wait(100), check('after-5', { after: 'after-7' }),
  ]),
  plot3d: script('running', 'draws the surface to the end; the program takes no keys', [
    load, wait(300), check('partly'), wait(6000), check('drawn', { after: 'partly' }),
  ]),

  androids: script('running', 'game started with keyboard control; the maze scrolls with the keys and fire uses laser energy', [
    load, wait(100), check('title', { text: /TO PLAY/ }),
    type('p'), wait(150), type('k'), wait(300), check('maze', { after: 'title', text: /SCORE=/ }),
    hold(['C'], 60), check('right', { after: 'maze' }), hold(['Z'], 60), check('down', { after: 'right' }),
    hold(['V'], 6), check('fire', { after: 'down', text: /LASER ENERGY=6/ }),
  ]),
  crazybugs: script('running', 'maze game at level 1; the player moves with our keys (it stays put without them)', [
    load, wait(100), check('title', { text: /SELECT DIFFICULTY/ }),
    type('1'), wait(300), check('maze', { after: 'title' }),
    hold(['P'], 60), check('after-p', { after: 'maze' }), hold(['Q'], 60), hold(['8'], 60), check('after-keys', { after: 'after-p' }),
  ]),
  pinball: script('started', 'menu, then the table with a ball served; no flipper, launch or score was shown to work', [
    load, wait(300), check('title', { text: /PRESS ENTER/ }),
    press(ENTER), wait(200), check('menu', { after: 'title', text: /MENU/ }),
    press(ENTER), wait(300), hold(ENTER, 40), wait(100), check('table', { after: 'menu' }),
    wait(100), check('ball', { after: 'table' }),
  ]),
  cyberzone: script('started', 'its demo, then a key starts a real game (level and high score screen); steering and firing not shown to work', [
    load, wait(100), press(ENTER), wait(300), press(SPACE), wait(200), check('demo', { text: /PRESS ANY KEY/ }),
    hold(['8'], 50), check('new-game', { after: 'demo', text: /HIGH SCORE/ }), hold(SPACE, 30), wait(300), check('later', { after: 'new-game' }),
  ]),
  minesweeper: script('started', 'joystick control chosen; the pointer follows the joystick and the screen goes between menu and empty board; no square opened', [
    load, wait(100), check('menu'),
    hold(['4'], 100), wait(200), joy(127, 20), wait(600), check('board', { after: 'menu' }),
    joy(247, 30), joy(127, 20), wait(600), check('pointer', { after: 'board' }),
  ]),
  dragmaster: script('running', 'at the start line, G moves the rev counter (not without G); the car never moved off', [
    load, wait(200), press(SPACE), wait(300), press(SPACE), wait(500), check('ready'),
    hold(['G'], 120), check('revs', { after: 'ready' }),
    hold(['G', '1'], 60), hold(['G'], 100), check('gear-1', { after: 'revs' }),
    hold(['G', '2'], 60), hold(['G'], 100), check('gear-2'),
  ]),
  gulpman: script('started', 'instructions paged through, a game started with chasers on the maze; steering not shown to work', [
    load, wait(200), press(SPACE), wait(200), press(SPACE), wait(200), press(SPACE), wait(300), press(SPACE), wait(300),
    check('menu', { text: /P=PLAY/ }),
    hold(['P'], 20), wait(200), check('start', { after: 'menu' }),
    hold(['5'], 60), hold(['8'], 60), wait(200), check('play', { after: 'start', text: /LASERS20/ }),
  ]),
  timegate: script('started', 'skill level chosen; the cockpit view with scanner is drawn; no flight control was tried', [
    load, wait(600), hold(SPACE, 20), wait(100), check('scores'),
    hold(['1'], 20), wait(600), check('select', { after: 'scores' }),
    hold(ENTER, 20), wait(600), hold(['8'], 60), hold(['5'], 60), check('cockpit', { after: 'select' }),
  ]),

  disassembler: script('running', 'an address range is entered and the start of the ROM is disassembled', [
    load, wait(200), check('menu', { text: /DISASSEMBLER COMMANDS/ }),
    type('f'), wait(100), type('0\n'), wait(100), type('t'), wait(100), type('40\n'), wait(100),
    check('range', { after: 'menu', text: /0028H/ }),
    type('d'), wait(500), check('listing', { after: 'range', text: /JP +0D31H/ }),
  ]),
  zeus: script('running', 'entered with PRINT USR 62137; the D command disassembles the ROM', [
    load, wait(200), press(ENTER), wait(300),
    press(['P'], ['CS', 'SS'], ['L'], ['6'], ['2'], ['1'], ['3'], ['7'], ENTER), wait(300), check('ready', { text: /READY/ }),
    type('D 0000\n'), wait(300), check('listing', { after: 'ready', text: /ld hl,\(5C5D\)/ }),
  ]),
  renumber: script('running', 'its machine code is made from DATA, then renumbers the program: line 10 becomes 100', [
    load, wait(100), RUN, wait(1500), press(ENTER), wait(900), press(['N']), wait(300),
    press(['G'], ['9'], ['9'], ['9'], ['8'], ENTER), wait(900), type('100\n'), wait(300), type('10\n'), wait(600),
    check('done', { text: /0 OK, 9998/ }),
    press(['K'], ENTER), wait(300), check('listed', { after: 'done', text: /100 REM +RENUMBER/ }),
  ]),
  hotz: script('running', 'second stage loaded, then the ROM disassembled from address 0', [
    load, wait(200), type('h\n'), wait(100), tape, wait(600), press(ENTER), wait(400), check('printer', { text: /Printer interface/ }),
    type('1'), wait(600), press(ENTER), wait(400), type('d'), wait(400), check('listing', { after: 'printer', text: /JP init/ }),
  ]),
  pascal: script('running', 'a four-line Pascal program is typed, compiled and run: it prints 42', [
    load, wait(200), press(ENTER), wait(200), press(ENTER), wait(200), press(ENTER), wait(500),
    type('i10,10\n'), wait(200), type('program t;\n'), wait(100), type('begin\n'), wait(100),
    type('writeln(6*7)\n'), wait(100), type('end.\n'), wait(200), press(['CS', '1']), wait(200),
    type('c\n'), wait(600), check('compiled', { text: /Run\?/ }),
    type('y'), wait(600), check('ran', { after: 'compiled', text: /\n42\n/ }),
  ]),
  figforth: script('running', 'cold start, then 2 3 + . answers 5 ok', [
    load, wait(400), check('prompt', { text: /Enter COLD/ }),
    type('C\n'), wait(900), press(ENTER), wait(300), type('2 3 + .\n'), wait(300), check('sum', { after: 'prompt', text: /2 3 \+ \. 5 ok/ }),
  ]),
  musicola: script('menu', 'main menu, then the practice keyboard page; whether the note keys sounded was not judged', [
    load, wait(300), check('menu'),                    // its own letter shapes: the text cannot be read
    type('5'), wait(600), check('practice', { after: 'menu' }),
    hold(['Q'], 40), wait(40), hold(['W'], 40), wait(40), hold(['E'], 40), wait(300), check('notes'),
  ]),

  'cart-flight': script('running', 'take off chosen; the cockpit is drawn and the power key raises the power bar', [
    wait(200), hold(['3'], 20), wait(200), hold(['N'], 20), wait(800), check('cockpit'),
    hold(['P'], 150), check('power', { after: 'cockpit' }), hold(['8'], 100), wait(700), check('later'),
  ]),
  'cart-chess': script('running', 'we play E2-E4 and the program answers with a move', [
    wait(200), type('p'), wait(200), type('w'), wait(200), type('1'), wait(300), check('level', { text: /Level 1/ }),
    hold(['E'], 15), wait(20), hold(['2'], 15), wait(20), hold(['E'], 15), wait(20), hold(['4'], 15), wait(50),
    hold(ENTER, 20), wait(200), check('reply', { after: 'level', text: /E2-E4 E7-E/ }),
  ]),
  'cart-toolkit': script('running', 'base converter chosen; 100 and 10 are converted to hexadecimal and binary', [
    wait(200), check('menu', { text: /TOOLKIT EPROM/ }),
    type('4\n'), wait(400), type('100\n'), wait(300), check('first', { after: 'menu', text: /0064/ }),
    type('10\n'), wait(300), check('second', { after: 'first', text: /000A/ }),
  ]),
  'cart-budgeter': script('running', 'an account named rent is added with a January budget of 500', [
    wait(800), check('title', { text: /HOME ACCOUNTS/ }),
    press(ENTER), wait(300), check('menu', { after: 'title', text: /ADD ACCOUNT/ }),
    type('1\n'), wait(300), type('n\n'), wait(300), type('rent\n'), wait(300), type('500\n'), wait(300),
    check('entered', { after: 'menu', text: /500/ }),
  ]),
  'cart-mterm': script('menu', 'main menu reached and the ink colour setting changes the screen; no modem is emulated', [
    wait(200), press(ENTER), wait(200), check('menu', { text: /MTERM Main menu/ }),
    type('i'), wait(200), check('ink', { after: 'menu' }),
  ]),
});
