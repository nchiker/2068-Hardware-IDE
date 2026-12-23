
import { sim, copy, fill, seq, letter, pixels } from './ebuf.mjs';
const mk=(seed)=>{ let x=seed>>>0||1; return (n)=>{ x^=x<<13; x>>>=0; x^=x>>>17; x^=x<<5; x>>>=0; return x%n; }; };
const MEM=(s=12345)=>{ const m=new Uint32Array(1<<17); let x=s; for (let i=0;i<m.length;i++) { x=(Math.imul(x,1103515245)+12345)>>>0; m[i]=x; } return m; };
const merge=(o,n,be)=>{ let r=o; for (let i=0;i<4;i++) if (be>>i&1) r=(r&~(255<<(8*i)))|(n&(255<<(8*i))); return r>>>0; };
export function ideal(prog,m){ let sw0=0,sw1=0; for (const op of prog()) { const R=()=>{ const v=m[op.a]; if (op.dn) { sw1=sw0; sw0=v; } else { sw0=sw1; sw1=v; } }; if (op.k==='rd') R(); else if (op.k==='wr') { if (op.rf) R(); m[op.a]=merge(m[op.a],op.f(sw0,sw1)>>>0,op.be); } } return m; }
const bad=(a,b)=>{ let n=0; for (let i=0;i<a.length;i++) if (a[i]!==b[i]) n++; return n; };
const rnd=(seed)=>{ return function*(){ const r=mk(seed); const base=r(1000)*4, span=8+r(40); let a=base; const n=300+r(300); for (let i=0;i<n;i++) { const t=r(10); if (r(4)===0) a=base+r(span); else a=base+(((a-base)+(r(2)?1:-1))%span+span)%span;
  const k=i; if (t<4) yield {k:'rd',a,sq:r(2),dn:r(2)}; else if (t<8) yield {k:'wr',a,be:1+r(15),f:(x,y)=>(x^Math.imul(y,7)^k)>>>0}; else if (t<9) yield {k:'wr',a,rf:1,be:1<<r(4),f:(x,y)=>(x^y^k)>>>0}; else yield {k:'nop'}; } }; };
const speeds=['4','1h','1p'];
const run=(name,gen,N,plant='')=>{ let fails=0, first=''; for (let s=1;s<=N;s++) { const prog=gen(s); let b; try { const m=MEM(s); sim({design:'buf',speed:speeds[s%3],prog,mem:m,start:(s*977)%460000,plant,dburst:s%2===0,tmr:4,tq:true,j12:true,nopf:false,guess:true,disp:[0,32,64,128][s%4],limit:3e6}); b=bad(m,ideal(prog,MEM(s))); } catch (e) { b='ERR '+e.message; } if (b) { fails++; first=first||s+':'+b; } } console.log(name,plant||'clean',N,'runs, failing',fails,first); };
const cp=(s)=>{ const r=mk(s*7919); const x=r(60),y=20+r(10),dx=r(3)===0?r(200):r(41)-20, dy=r(4)===0?0:r(5)-2; const wb=1+r(120), rows=1+r(12); const back=dx>0; const S=(y*512+100+x), D=S+dy*512+dx; const down=dy>0; const s0=down?S+(rows-1)*512:S, d0=down?D+(rows-1)*512:D; return copy({s:s0,d:d0,wb,rows,step:down?-1:1,back,setup:3}); };
const px=(s)=>{ const r=mk(s*104729); const x=r(60),y=20,dx=r(3)===0?r(100):r(21)-10,dy=r(3)===0?0:r(3)-1; const n=1+r(80), rows=1+r(5); const S=y*512+100+x, D=S+dy*512+dx, down=dy>0; return pixels({s:down?S+(rows-1)*512:S,d:down?D+(rows-1)*512:D,n,rows,step:down?-1:1,back:dx>0,setup:3}); };
const N=+process.argv[2]||0; if (N) {
// check the reference: a copy equals memmove
{ let b=0; for (let s=1;s<=50;s++) { const r=mk(s*7919); const x=r(60),y=20+r(10),dx=r(3)===0?r(200):r(41)-20, dy=r(4)===0?0:r(5)-2; const wb=1+r(120), rows=1+r(12); const m=ideal(cp(s),MEM(s)), q=MEM(s), B=new Uint8Array(q.buffer), o=B.slice(); const S=y*512+100+x,D=S+dy*512+dx; for (let i=0;i<rows;i++) B.set(o.subarray(S+i*512,S+i*512+wb),D+i*512); if (bad(m,q)) b++; } console.log('reference copy against a byte move, wrong:',b); }
for (const [n,g] of [['random ops',rnd],['copies',cp],['pixel copies',px]]) { run(n,g,N); for (const p of ['NOHZ','NOKILL','NOFWD','PASS']) run(n,g,Math.min(N,150),p); }
}
