
import { sim, copy, fill, letter, pixels } from './ebuf.mjs'; import { ideal } from './stress.mjs';
const V=[['4',{nopf:false,guess:true,tq:true,tmr:4}],['1h',{nopf:false,guess:true,tq:true,tmr:4}],['4',{tq:true,tmr:4}]]; console.log('wb shape lab | guess 4x | guess 1h | noguess 4x');
const MEM=()=>{ const m=new Uint32Array(1<<17); let x=9; for (let i=0;i<m.length;i++) { x=(Math.imul(x,1103515245)+12345)>>>0; m[i]=x; } return m; };
const hv=(a,n)=>((a+n-1)>>1)-(a>>1)+1, T=(sl)=>Math.ceil(sl*252/125), at=(y,x)=>y*512+x;
for (const wb of [32,48,64,128,256]) for (const [n,dx,dy] of [['up8',0,-8],['left8',-8,0],['left3',-3,0],['right3',3,0],['right8',8,0],['down1',0,1],['left4',-4,0]]) { const y=48,x=112,rows=64, S=at(y,x),D=at(y+dy,x+dx),down=dy>0; const g=()=>copy({s:down?S+63*512:S,d:down?D+63*512:D,wb,rows,step:down?-1:1,back:dx>0});
  const lab=T(64*(hv(x,wb)+hv(x+dx,wb))); const r=[]; for (const [sp,o] of V) { let mx=0,bad=''; for (const l of [50,81.3,117.7,140.2]) { const m=MEM(); const st=sim({design:'buf',speed:sp,prog:g(),mem:m,start:Math.floor(l*1792),disp:128,nopf:true,tmr:8,j12:true,...o}); const q=ideal(g(),MEM()); for (let i=0;i<m.length;i++) if (m[i]!==q[i]) { bad='BAD'; break; } if (st.late) bad+='LATE'; mx=Math.max(mx,st.ticks); } r.push(mx+bad); } console.log(wb,n,lab,r.map((v,i)=>v+(i<5?'('+(parseInt(v)/lab).toFixed(2)+')':'')).join(' ')); }
