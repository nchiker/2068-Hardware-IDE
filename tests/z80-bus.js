// A recording bus for the vector tests: flat memory, one row [address, data, pins] per T-state.
"use strict";

export function recorder(ramPairs, portList) {
  const ram = new Map(ramPairs), rows = [], ports = [...(portList ?? [])];
  const row = (a, d = null, pins = '----') => rows.push([a, d, pins]);
  const port = (p, dir) => {
    const x = ports.shift();
    if (!x || x[0] !== p || x[2] !== dir) throw new Error(`port ${dir} ${p}, expected ${JSON.stringify(x)}`);
    return x[1];
  };
  return {
    ram, rows, portsLeft: () => ports.length,
    fetch(a, ir) { const v = ram.get(a) ?? 0; row(a); row(a, null, 'r-m-'); row(ir, v); row(ir); return v; },
    read(a) { const v = ram.get(a) ?? 0; row(a); row(a, null, 'r-m-'); row(a, v); return v; },
    write(a, v) { ram.set(a, v); row(a); row(a, v, '-wm-'); row(a); },
    idle(a, n) { while (n--) row(a); },
    in(p) { const v = port(p, 'r'); row(p); row(p); row(p, null, 'r--i'); row(p, v); return v; },
    out(p, v) { if (port(p, 'w') !== v) throw new Error(`port data ${v}`); row(p); row(p); row(p, v, '-w-i'); row(p); },
  };
}
