// node --import ./tests/net-z80-hook.mjs: the machine's network part is net-z80-part.mjs.
"use strict";
import { registerHooks } from 'node:module';

const ROOT = new URL('..', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    if (found.url === ROOT + 'core/net-part.js' && context.parentURL === ROOT + 'core/config.js') return { ...found, url: ROOT + 'tests/net-z80-part.mjs' };
    return found;
  },
});
