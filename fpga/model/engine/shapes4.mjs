
import { sim, copy, fill, seq, letter, pixels } from './ebuf.mjs';
import { ideal } from './stress.mjs';
const MEM=(s=12345)=>{ const m=new Uint32Array(1<<17); let x=s; for (let i=0;i<m.length;i++) { x=(Math.imul(x,1103515245)+12345)>>>0; m[i]=x; } return m; };
const hv=(a,n)=>((a+n-1)>>1)-(a>>1)+1, T=(sl)=>Math.ceil(sl*252/125);
const at=(y,x,lb=512)=>y*lb+x;
const S={
 'scroll, mode 4':[()=>seq(copy({s:4096,d:0,wb:512,rows:184,step:1}),fill({d:184*512,wb:512,rows:8,setup:60})),194053,128],
 'scroll, mode 2 (256 px)':[()=>seq(copy({s:8*256,d:0,wb:256,rows:184,step:1,lb:256}),fill({d:184*256,wb:256,rows:8,setup:60,lb:256})),T(184*256+8*128),64],
 'clear screen, mode 4':[()=>fill({d:0,wb:512,rows:192}),T(192*256),128],
 'box fill 64x64':[()=>fill({d:at(40,96),wb:64,rows:64}),T(64*32),128],
 'letter':[()=>letter({d:at(40,96)}),65,128],
 'letter with OVER':[()=>letter({d:at(40,96),over:true}),129,128],
 'copy 64x64, 8 lines up':[()=>copy({s:at(48,96),d:at(40,96),wb:64,rows:64,step:1}),T(64*64),128],
 'copy 64x64, 1 line down':[()=>copy({s:at(103,96),d:at(104,96),wb:64,rows:64,step:-1}),T(64*64),128],
 'copy 64x64, 8 dots left':[()=>copy({s:at(48,104),d:at(48,96),wb:64,rows:64,step:1}),T(64*64),128],
 'copy 64x64, 3 dots left':[()=>copy({s:at(48,99),d:at(48,96),wb:64,rows:64,step:1}),T(64*(32+hv(99,64))),128],
 'copy 64x64, 3 dots right':[()=>copy({s:at(48,96),d:at(48,99),wb:64,rows:64,step:1,back:true}),T(64*(32+hv(99,64))),128],
 'copy 8x8 (a letter cell)':[()=>copy({s:at(48,104),d:at(40,96),wb:8,rows:8,step:1}),T(64),128],
 'pixel copy 63x64, 16 colours, 1 dot left':[()=>pixels({s:at(48,97),d:at(48,96),n:63,rows:64,step:1}),T(63*64*3),64],
 'pixel copy 63x64, 16 colours, far':[()=>pixels({s:at(120,97),d:at(48,96),n:63,rows:64,step:1}),T(63*64*3),64],
};
const G={tmr:4,tq:true,j12:true,guess:true}; const cols=[['now 4x','now','4',{}],['now 1h','now','1h',{}],['now 1p','now','1p',{}],['G 4x','buf','4',G],['G 1h','buf','1h',G],['G 1p','buf','1p',G],['noguess 4x','buf','4',{...G,nopf:true}],['noguess 1p','buf','1p',{...G,nopf:true}],['G+R3 4x','buf','4',{...G,dburst:true}],['G+R3 1p','buf','1p',{...G,dburst:true}]];
console.log('shape | lab | '+cols.map(c=>c[0]).join(' | '));
for (const [n,[g,lab,disp]] of Object.entries(S)) { const row=[]; for (const [,design,speed,ex] of cols) { let sum=0,k=0,bad='',mx=0; for (const l of n.startsWith('scroll')||n.startsWith('clear')?[45,120,200]:[50,81.3,117.7,140.2]) { const m=MEM(); const st=sim({design,speed,prog:g(),mem:m,start:Math.floor(l*1792),disp,...ex}); const r=ideal(g(),MEM()); for (let i=0;i<m.length;i++) if (m[i]!==r[i]) { bad=' BAD'; break; } if (st.late) bad+=' LATE'+st.late; sum+=st.ticks;k++; mx=Math.max(mx,st.ticks);} row.push(Math.round(sum/k)+(bad)); } console.log(n+' | '+lab+' | '+row.join(' | ')); }
