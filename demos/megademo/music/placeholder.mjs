// The name build.mjs still imports. The real score is music/score.mjs (step B1); once build.mjs imports that and
// passes each entry to part(bars, entry), this file goes.
"use strict";
export { part } from './score.mjs';
