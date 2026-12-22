// Ours, MIT. Model of the board's memory with the rules of fpga/MEMORY_WAIT_DESIGN.md, run on LeapNext's own benchmarks. Reads the LeapNext project (LEAPNEXT, default beside this one), writes nothing.
// node fpga/model/memwait.mjs int-for,float-arith fpga/model/memwait.json : one JSON line a benchmark; x = speed against the same program at 1x (run), cx = the same for its compile.
// Not modelled: the engine's and the DMA's memory jobs, the buffer flush at a DMA.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const LN=process.env.LEAPNEXT||join(import.meta.dirname,'../../../LeapNext');
const M=await import(LN+'/tools/machine.mjs');
const B=await import(LN+'/tests/t5/bench.mjs');
const rd=(n)=>new Uint8Array(readFileSync(LN+'/out/build/'+n));
const img={home:rd('leapnext-0.rom'),ex:rd('leapnext-1.rom'),banks:rd('leapnext-banks.bin')};
const SY=M.syms(LN+'/out/build/home.sym');
const S=(n)=>{const v=SY.get(n); if(v===undefined) throw new Error('no symbol '+n); return v;};
const prog=(id)=>JSON.parse(readFileSync(LN+'/tests/t5/programs/'+id+'.json','utf8'));
const LINE=1792*4, REFI=640;                       // SDRAM clocks a line; refresh interval

function attach(m,c){
  const bus=m.bus, cb=bus.cpuBus, v=m.added.video, ram=m.memory.ram;
  const s={reads:0,sd:0,hits:0,waitTicks:0,maxWait:0,late:0,lines:0,modes:{},bg:0,wwait:0,refgap:0};
  let free=0,line=-1,pend=0,dNext=0,lastCpu=false,refDue=REFI,refLast=0,wPendGo=-1;
  const JOB=12,BJOB=c.burst>1?15:12,RT=c.rt??16;            // RT: SDRAM clocks from a display job's start to the next word's request being there
  const ids=new Map(); const idOf=(b)=>{let i=ids.get(b); if(i===undefined){i=ids.size+1; ids.set(b,i);} return i;};
  const demand=()=>c.words!==undefined?c.words:[0,32,64,64,128,128,256][v.mode]??0;
  const newLine=(ln)=>{ if(pend>0) s.late++; line=ln; pend=(ln%262<192)?Math.ceil(demand()/c.burst):0; if(pend){s.lines++; dNext=Math.max(dNext,ln*LINE);} };
  const roll=(at)=>{ const l=Math.floor(at/LINE); if(l>line) newLine(l); };
  const disp=(at)=>{ pend--; dNext=at+Math.max(RT,BJOB); free=at+BJOB; lastCpu=false; s.bg++; };
  const refr=(at)=>{ s.refgap=Math.max(s.refgap,at-refLast); refLast=at; refDue+=REFI; free=at+JOB; lastCpu=false; s.bg++; };
  function advance(t){                                   // non-CPU jobs that start before clock t: the display at any free clock, a refresh only when it is long overdue (its slot is in the fetch)
    for(;;){ let at=free; roll(at); if(at>=t) return;
      if(refDue+512<=at){refr(at); continue;}
      if(pend>0&&dNext<=at){disp(at); continue;}
      let n=Math.min(t,(line+1)*LINE,refDue+512); if(pend>0) n=Math.min(n,Math.max(dNext,at+1)); free=Math.max(at,n); } }
  function cpuJob(req){ advance(req); let go=Math.max(free,req); roll(go);
    if(refDue+512<=go){refr(go); go=free;} 
    if(pend>0&&dNext<=go&&(lastCpu||go>req)&&c.fair!==false&&lastCpu){disp(go); go=free;}       // never two CPU jobs in a row while a display word waits
    free=go+JOB; lastCpu=true; return go; }
  const L=c.lines||0; const tag=new Float64Array(Math.max(L,1)).fill(-1);
  const phys=(arr,a)=>idOf(arr.buffer)*0x4000000+arr.byteOffset+(a&0x1FFF);
  const kind=(arr,a)=>{ if(arr===bus.open||arr===bus.sink) return 0; const o=arr.byteOffset+(a&0x1FFF)-ram.byteOffset; if(arr.buffer===ram.buffer&&o>=0x4000&&o<0x8000) return 1; if(arr.buffer===v.ram.buffer) return 3; return 2; };
  function rdAcc(addr,arr,len){
    const div=bus.clockDiv,t1=bus.ticks-len*div; s.reads++; const k=kind(arr,addr); let w=0;
    if(k>=2&&div<8){ s.sd++; const wd=Math.floor(phys(arr,addr)/4),i=wd%Math.max(L,1);
      if(L&&k===2&&tag[i]===wd) s.hits++;
      else { if(L&&k===2) tag[i]=wd;
        const go=cpuJob(Math.max(4*t1+5,wPendGo+1)); const soon=go+6+(c.reg?4:0); const cen=Math.floor(soon/4)*4+4+(soon%4?0:0)+4;       // soon is seen by the machine at the next machine edge (strictly later), the clock enable ends that tick
        const edge=(Math.floor((soon)/4)+1)*4+4; w=Math.max(0,(edge-4*(t1+2*div))/4); } }
    if(len===4&&refDue<=4*(t1+2*div)){ const at=4*(bus.ticks-2*div+w)+6; if(free<=at){advance(at); if(free<=at) refr(at);} }
    bus.ticks+=w; s.waitTicks+=w; if(w>s.maxWait) s.maxWait=w; }
  const f=cb.fetch,r=cb.read,wr=cb.write;
  cb.fetch=(a)=>{ const x=f(a); const arr=bus.map.read[a>>>13]; s.modes[v.mode]=(s.modes[v.mode]||0)+1; rdAcc(a,arr,4); return x; };
  cb.read=(a)=>{ const x=r(a); rdAcc(a,bus.map.read[a>>>13],3); return x; };
  cb.write=(a,x)=>{ wr(a,x); const arr=bus.map.write[a>>>13],k=kind(arr,a); if(k>=2){ const div=bus.clockDiv,t1=bus.ticks-3*div; let req=4*(t1+div+1)+2;
      if(div<8&&wPendGo>=req-6){ const w=Math.ceil((wPendGo+1-(req-6))/4)+1; bus.ticks+=w; s.wwait+=w; req+=4*w; }
      wPendGo=cpuJob(req); } };                               // write-through; a present line gets the byte in place, so its tag stays right
  return s;
}
export function runOne(id,speed,cfg){
  const m=M.fullMachine({home:img.home,ex:img.ex,banks:img.banks,speed});
  let s=null; const o=B.measure(m,S,prog(id),{mark:(n)=>{ if(n==='start'&&cfg) s=attach(m,cfg); }});
  if(!o.ok) throw new Error(id+': '+o.why);
  const good=B.findExact(o.rows,prog(id).expect);
  return {run:o.run,compile:o.compile,good,s};
}
const [,,benches,which]=process.argv;
if(benches){
  const CFG=JSON.parse(readFileSync(which,'utf8'));
  for(const id of benches.split(',')){
    const base=runOne(id,1,null); const row={id,base:base.run,good:base.good,res:{}};
    for(const [name,{speed,cfg}] of Object.entries(CFG)){ const r=runOne(id,speed,cfg);
      row.res[name]={x:+(base.run/r.run).toFixed(2),cx:+(base.compile/r.compile).toFixed(2),good:r.good,...(r.s?{hit:+(r.s.hits/Math.max(1,r.s.sd)).toFixed(3),late:r.s.late,lines:r.s.lines,maxW:r.s.maxWait,ww:r.s.wwait,refgap:r.s.refgap,mode:Object.keys(r.s.modes).join('/')}:{})}; }
    console.log(JSON.stringify(row));
  }
}
