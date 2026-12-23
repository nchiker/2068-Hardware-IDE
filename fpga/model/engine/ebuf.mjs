
"use strict";
// Scratch model, SDRAM-clock steps. design: 'now' (J1 + port as built) or 'buf' (scld2_ebuf proposal). Not RTL.
export function sim({ design, prog, mem, speed='4', disp=128, dburst=false, start=0, limit=4e6, bl=4, plant='', nopf=false, tmr=0, one=false, j12=false, guess=false, tq=false }) {
  const NB = bl, LB = Math.log2(bl);            // words a line
  const G = { clk: start*4 };                   // absolute SDRAM clock; tick = clk>>2
  let clk = start*4;
  // ---- SDRAM side
  let jc=0, own=0, jlen=12, jobWe=0, jobAddr=0, jobH=0, jobN=1; let etk=0, dtk=0, ert=0, drt=0, uSel=0, sPend=0, rsel=0, rcnt=0, due=0, ovd=0, slotD=0; let scq=0, ervt=0;
  let cpuPend=0; let stats={eng:0,engw:0,dis:0,ref:0,cpu:0,late:0,busy:0};
  // ---- display (machine side)
  let sdt=0, dtk_m=0, dleft=0, dgot=0, dout=0, drv_s=0;
  // ---- slots
  let slotM=0;
  // ---- engine
  const it = prog(); let op=null, outst=0, phase=0, done=false, sw0=0, sw1=0; const next=(v)=>{ const r=it.next(v); if (r.done) { op={k:'done'}; } else op=r.value; };
  let rv=0, rd=0; // m_rvalid, m_rdata registers
  // now-design regs
  let jf=0,jwe=0,ja=0,jbe=0,jwd=0, set_t=0, etk_m=0, erdOut=0, sea=0,sew=0,seb=0,sewe=0, erv_s=0, ej_rv=0, ej_rd=0;
  // buf-design regs
  const B={ jv:0, ja:0, jbe:0, jwd:0, js:[0,0], c:0, wo:0, wt:[0,0], be:[Array(NB).fill(0),Array(NB).fill(0)], wd:[Array(NB).fill(0),Array(NB).fill(0)], wq:[0,0], wb:[0,0], tv:[0,0], tag:[0,0], here:[0,0], vk:[0,0], np:[0,0], lk:0,
    rp:0, rz:0, rsq:0, rdn:0, fs:0, fl:0, fk:0, fdem:0, ejt:0, ejWe:0, ejH:0, ejLine:0, wiss:-1, ert_m:0, ert_s:0, rram:[Array(NB).fill(0),Array(NB).fill(0)] };
  const FULL=(1<<NB)-1; const lineOf=(a)=>a>>LB, wOf=(a)=>a&(NB-1);
  const merge=(o,n,be)=>{ let r=o; for (let i=0;i<4;i++) if (be>>i&1) r=(r&~(255<<(8*i)))|(n&(255<<(8*i))); return r>>>0; };
  let late13=0; let ticks0=clk>>2, runTicks=0, idleWait=0;
  next();
  const T=()=>clk>>2;
  for (;;) {
    if ((clk>>2)-ticks0>limit) throw new Error('limit '+design+' op '+JSON.stringify(op)+' '+JSON.stringify(B));
    // ======== SDRAM side comb
    const phs=clk%32, idle=jc===0;
    const fast=speed!=='1p' && speed!=='1h';
    const eWait = design==='now' ? set_t!==etk : B.ejt!==etk, dWait=sdt!==dtk;
    const slotEv = speed==='1h' ? 1 : (slotM && !slotD);
    let go=null;
    if (cpuPend && idle) { go={o:0,n:1}; }
    else if (sPend && idle && (rsel || uSel)) go = rsel ? {o:2,n:1} : uSel===2 ? {o:7,n:dburst?4:1} : design==='now' ? {o:8+sewe,n:1,a:sea} : {o:8+B.ejWe,n:NB,h:B.ejH,l:B.ejLine};
    // captures
    let N={}; // next values for SD regs
    let njc = jc===0 ? 0 : (jc===jlen-1?0:jc+1);
    if (jc>0) {
      if (own===8 && design==='now' && jc===4) jobData=mem[jobAddr];
      if (own===8 && design==='buf') { if (j12) { if (jc===11) for (let i=0;i<NB;i++) B.rram[jobH][i]=mem[jobL*NB+i]; } else if (jc>=10 && jc<10+NB) B.rram[jobH][jc-10]=mem[jobL*NB+jc-10]; }
      if (own===9 && design==='buf' && jc>=3 && jc<3+NB) { const i=jc-3; const a=jobL*NB+i; if(!plantW) mem[a]=merge(mem[a],B.wd[jobH][i],B.be[jobH][i]); }
    }
    var jobData, jobL, plantW;
    const nert = (own===8 && design==='buf' && !j12 && jc===9+NB) ? ert^1 : (j12 && late13===1) ? ert^1 : ert; late13 = late13>0?late13-1:0; if (own===8 && design==='buf' && j12 && jc===11) late13=2;
    const nervt = (own===8 && design==='now' && jc===10) ? ervt^1 : ervt;
    const ndrt = (own===7 && jc===(dburst?13:10)) ? drt^1 : drt;
    if (own===8 && design==='now' && jc===10) scq=jobData;
    let netk=etk, ndtk=dtk, nrcnt=rcnt+1, ndue=due|(rcnt>=639), nown=own, nlen=jlen;
    if (go) { njc=1; nown=go.o; nlen=j12?12:11+go.n; 
      if (go.o===2) { nrcnt=0; ndue=0; stats.ref++; } if (go.o===7) { ndtk=sdt; stats.dis++; } if (go.o===0) stats.cpu++;
      if (go.o>=8) { stats.eng++; if (go.o===9) stats.engw++; netk = design==='now'?set_t:B.ejt; if (design==='now') { if (go.o===9) mem[sea]=merge(mem[sea],sew,seb); jobAddr=sea; } else { jobH=go.h; jobL=go.l; } } }
    const nuSel = dWait?2:eWait?3:0; const nsPend = slotEv||ovd||(fast&&(dWait||eWait)); const dueNx = due||rcnt>=639;
    const nrsel = ovd||(dueNx&&slotEv); const novd=fast&&rcnt>=1151; const nslotD=slotM;
    // CPU at 1x polled: reads at clock 5 of 5 of 27 T-states
    let ncpu=cpuPend; if (go&&go.o===0) ncpu=0; if (speed==='1p' && phs===4) { const t=Math.floor(clk/32)%27; if ([0,4,7,11,15].includes(t)) ncpu=1; }
    // ======== machine side at the last clock of the tick
    if ((clk&3)===3) {
      const tick=clk>>2, x=tick%1792, line=Math.floor(tick/1792)%262;
      const nslotM = speed==='1p' ? (tick%8===1?1:0) : speed==='1h' ? 0 : (tick%8===1?1:0);
      // display: request handover
      let nsdt=sdt; 
      const ddone = drt!==drv_s; if (ddone) { dgot+=dburst?4:1; }
      if (dleft>0 && sdt===dtk_m) { nsdt=sdt^1; dleft-=dburst?4:1; }
      drv_s=drt; const ndtk_m=dtk;
      if (disp && x===0 && line>=39 && line<=230) { if (dleft>0) stats.late++; dleft=disp; }
      // ---- engine request (comb)
      let mreq=0,mwe=0,ma=0,mbe=0,mwd=0,stall=0, drain=op.k==='done';
      if (op.k==='rd'||op.k==='wr') { mreq=!outst; ma=op.a; mwe = op.k==='wr' && (!op.rf || phase===2) ?1:0; if (mwe) { mbe=op.be; mwd=op.f(sw0,sw1)>>>0; } }
      let ack=0, nrv=0, nrd=rd;
      if (design==='now') {
        ack=!jf; const take=jf&&set_t===etk_m&&!erdOut;
        nrv=ej_rv; nrd=ej_rd; let nej_rv=0;
        if (ervt!==erv_s) { nej_rv=1; ej_rd=scq; erdOut=0; } erv_s=ervt; ej_rv=nej_rv;
        const mIdle = !jf && set_t===etk_m;
        if (take) { sea=ja;seb=jbe;sew=jwd;sewe=jwe; set_t^=1; if (!jwe) erdOut=1; }
        const njf = jf ? !take : (mreq?1:0); if (mreq&&!jf) { jwe=mwe;ja=ma;jbe=mbe;jwd=mwd; } jf=njf?1:0; etk_m=etk;
        stall = drain && (outst||!mIdle);
      } else {
        // ---- scld2_ebuf, one tick. Everything on the right side is the value before the edge.
        const b=B, arr = b.ert_m!==b.ert_s;      // the fetch has arrived
        const hereC=[b.here[0]|(arr&&b.fk===0), b.here[1]|(arr&&b.fk===1)];
        const jl=lineOf(b.ja);
        const jmv = b.wo ? (b.wt[b.c]===jl || !b.wb[b.c^1]) : !b.wb[b.c];
        const jok = !b.jv || jmv; ack=jok;
        const wacc = mreq&&mwe&&jok, racc=mreq&&!mwe&&jok;
        const hz = b.fs===1 && ((b.jv && jl===b.fl) || (b.wo && b.wt[b.c]===b.fl)) && plant!=='NOHZ';
        const quiet=tmr? b.qc>=tmr : drain; const flush = quiet || hz;
        b.qc=((mreq&&jok)||(tq&&b.rp))?0:Math.min((b.qc|0)+1,63); const same = b.jv && b.ja===ma;
        const move = b.jv && jmv && ((wacc && !same) || (flush && !wacc));
        const mIdle = !b.jv && !b.wo && !b.wb[0] && !b.wb[1];
        stall = drain && (outst||!mIdle);
        const n={}; const clr=[];
        // read look-up
        const look = b.rp || racc, za=b.rp?b.rz:ma, gu=lineOf(b.lr??-9)===lineOf(za)&&(wOf(za)===wOf(b.lr)+1||wOf(za)===wOf(b.lr)-1), sq=nopf?0:guess?(gu?1:0):b.rp?b.rsq:op.sq|0, dn=guess?(wOf(za)<wOf(b.lr??0)?1:0):b.rp?b.rdn:op.dn|0; let zl=lineOf(za), zw=wOf(za);
        const pres=[0,1].map(k=>b.tv[k]&&b.tag[k]===zl), hit=[0,1].map(k=>pres[k]&&hereC[k]&&(b.vk[k]>>zw&1));
        let fsN=b.fs, flN=b.fl, fkN=b.fk, fdN=b.fdem; const can = b.fs===0 || (b.fs===2&&arr); if (b.fs===2&&arr) fsN=0;
        const op_=op; let rpN=b.rp;
        if (look) {
          if (hit[0]||hit[1]) { const k=hit[1]?1:0; nrv=1; b.lrn=za; nrd=b.rram[k][zw]; if (b.jv&&b.ja===za&&plant!=='NOFWD') nrd=merge(nrd,b.jwd,b.jbe); rpN=0; n.lk=k;
            if (sq&&b.np[k]&&can) { fsN=1; flN=(zl+(dn?-1:1))&((1<<(17-LB))-1); fkN=k^1; fdN=0; n.npclr=k; } }
          else { rpN=1; if (!b.rp) { n.rz=za; n.rsq=sq; n.rdn=dn; }
            const infl=[0,1].some(k=>pres[k]&&!hereC[k]);
            if (can && !infl) { fsN=1; flN=zl; fkN = pres[0]?0:pres[1]?1:(one?0:b.lk^1); fdN=1; }
            else if (b.fs===1 && !b.fdem && b.fl!==zl) { flN=zl; fkN=pres[0]?0:pres[1]?1:(one?0:b.lk^1); fdN=1; } // a waiting prefetch gives way
            else if (b.fs===1) fdN=1; }
        }
        // write halves
        let c=b.c, wo=b.wo; const wq=[...b.wq], wbN=[...b.wb];
        if (b.wiss>=0 && b.ejt===b.etk_m) { wbN[b.wiss]=0; n.wiss=-1; }
        const full = b.wo && b.be[b.c].every(v=>v===15);
        const mvInto = move ? (b.wo ? (b.wt[b.c]===jl ? b.c : b.c^1) : b.c) : -1;
        const close = b.wo && (full || (move && mvInto!==b.c) || (flush && !b.jv));
        if (close) { wq[b.c]=1; wbN[b.c]=1; c=b.c^1; wo=0; }
        if (move) { const h=mvInto; if (!(b.wo&&h===b.c)) { for (let i=0;i<NB;i++) b.be[h][i]=0; b.wt[h]=jl; wo=1; c=h; } 
          b.wd[h][wOf(b.ja)]=merge(b.wd[h][wOf(b.ja)],b.jwd,b.jbe); b.be[h][wOf(b.ja)]|=b.jbe; if (close&&h===b.c) { wo=0; c=b.c^1; }
          if (plant!=='NOKILL') for (const k of [0,1]) if (b.js[k]) clr.push([k,wOf(b.ja)]); }
        // the job register
        const jfree = b.ejt===b.etk_m; let ejt=b.ejt;
        const anyq=b.wq[0]||b.wq[1];
        if (jfree && anyq && !(plant==='PASS'&&b.fs===1&&!wacc) && (b.wiss<0||n.wiss===-1)) { const ih=b.wq[b.c]?b.c:b.c^1; b.ejWe=1; b.ejH=ih; b.ejLine=b.wt[ih]; ejt^=1; wq[ih]=0; n.wiss=ih; }
        else if (jfree && (!anyq||plant==='PASS') && b.fs===1 && !hz && !wacc && (b.fdem||!drain) && fsN===1 && flN===b.fl && !close) { const k=b.fk; b.ejWe=0; b.ejH=k; b.ejLine=b.fl; ejt^=1; b.tag[k]=b.fl; b.tv[k]=1; b.here[k]=0; hereC[k]=0; b.vk[k]=FULL; n.npset=k; b.js[k]=0; fsN=2; }
        if (drain && b.fs===1 && fsN===1) fsN=0;
        // J
        const js2=[0,1].map(k=>b.tv[k]&&b.tag[k]===lineOf(ma)?1:0);
        if (wacc) { if (same) { b.jwd=merge(b.jwd,mwd,mbe); b.jbe|=mbe; } else { b.jv=1; b.ja=ma; b.jwd=mwd; b.jbe=mbe; b.js=js2; } } else if (move) b.jv=0;
        for (const [k,w] of clr) b.vk[k]&=~(1<<w);
        if (n.npset!==undefined) b.np[n.npset]=1; if (n.npclr!==undefined) b.np[n.npclr]=0;
        if (n.lk!==undefined) b.lk=n.lk; if (n.rz!==undefined) { b.rz=n.rz;b.rsq=n.rsq;b.rdn=n.rdn; } if (n.wiss!==undefined) b.wiss=n.wiss;
        if (b.lrn!==undefined) b.lr=b.lrn; b.rp=rpN; b.fs=fsN; b.fl=flN; b.fk=fkN; b.fdem=fdN; b.c=c; b.wo=wo; b.wq=wq; b.wb=wbN; b.ejt=ejt; b.here=hereC.map(v=>v?1:0); b.ert_s=b.ert_m; b.ert_m=nert===ert?ert:ert; b.etk_m=etk;
      }
      // ---- engine registers
      let adv=false; const isM=op.k==='rd'||op.k==='wr';
      if (rv) { if (dnLast) { sw1=sw0; sw0=rd; } else { sw0=sw1; sw1=rd; } }
      var dnLast;
      const accept=mreq&&ack; if (accept&&!mwe) dnLast=op.dn|0;
      const wasOut=outst;
      if (accept&&!mwe) outst=1; else if (rv) outst=0;
      if (op.k==='wr'&&op.rf) { if (accept&&!mwe) phase=1; else if (rv&&phase===1) phase=2; else if (accept&&mwe) phase=0; }
      if (op.k==='nop') adv=true; else if (op.k==='rd') adv=accept; else if (op.k==='wr') adv=accept&&mwe; else if (op.k==='done'&&!stall) { stats.ticks=(clk>>2)+1-ticks0; stats.disEnd=dleft; return stats; }
      rv=nrv; rd=nrd; dtk_m=ndtk_m; sdt=nsdt; slotM=nslotM;
      if (adv) next();
    }
    // commit SD
    jc=njc; own=nown; jlen=nlen; etk=netk; dtk=ndtk; ert=nert; ervt=nervt; drt=ndrt; rcnt=nrcnt; due=ndue; ovd=novd; uSel=nuSel; sPend=nsPend; rsel=nrsel; slotD=nslotD; cpuPend=ncpu;
    clk++;
  }
}
// ---- programs (tick by tick as the microcode's loops)
const NOP={k:'nop'};
export function* nops(n){ for(let i=0;i<n;i++) yield NOP; }
// copy: byte addresses in 256 colours; widths any; ascending or descending in the row, rows either way (as r_copy)
export function copy({ s, d, wb, rows, step, back=false, setup=100, lb=512 }) { return function*(){
  yield* nops(setup);
  for (let r=0;r<rows;r++) { const S=s+r*step*lb, D=d+r*step*lb;
    const dw0=D>>2, dw1=(D+wb-1)>>2, n=dw1-dw0+1, rsh=((S-(D&3))%4+4)%4, fm=(15<<(D&3))&15, lm=15>>(3-((D+wb-1)&3));
    const src=(S-(D&3))>>2;  // word of the funnel's low word for dst word 0
    yield* nops(4);
    const f=(lo,hi)=>rsh?((lo>>>(8*rsh))|(hi<<(32-8*rsh)))>>>0:lo>>>0;
    if (!back) { yield {k:'rd',a:src,sq:1,dn:0}; for (let i=0;i<n;i++) { yield {k:'rd',a:src+i+1,sq:1,dn:0}; yield NOP; let be=15; if(i===0)be&=fm; if(i===n-1)be&=lm; yield {k:'wr',a:dw0+i,be,f}; } }
    else { yield {k:'rd',a:src+n,sq:1,dn:1}; for (let i=n-1;i>=0;i--) { yield {k:'rd',a:src+i,sq:1,dn:1}; yield NOP; let be=15; if(i===0)be&=fm; if(i===n-1)be&=lm; yield {k:'wr',a:dw0+i,be,f}; } }
    yield* nops(4); } }; }
export function fill({ d, wb, rows, v=0x55555555, setup=70, lb=512 }) { return function*(){ yield* nops(setup);
  for (let r=0;r<rows;r++) { const D=d+r*lb, dw0=D>>2, dw1=(D+wb-1)>>2; yield* nops(2); for (let w=dw0;w<=dw1;w++) { let be=15; if (w===dw0) be&=(15<<(D&3))&15; if (w===dw1) be&=15>>(3-((D+wb-1)&3)); yield {k:'wr',a:w,be,f:()=>v}; } yield* nops(3);} }; }
export function seq(...gs) { return function*(){ for (const g of gs) yield* g(); }; }
export function letter({ d, over=false, lb=512, setup=66 }) { return function*(){ yield* nops(setup); for (let r=0;r<8;r++) { const w=(d+r*lb)>>2; yield* nops(4); if (over) { yield {k:'rd',a:w}; } yield {k:'wr',a:w,be:15,f:()=>r}; yield* nops(2); if (over) yield {k:'rd',a:w+1}; yield {k:'wr',a:w+1,be:15,f:()=>r}; yield* nops(1);} yield* nops(3); }; }
// 16-colour pixel path: half-byte addresses; one pixel = RDS1 then WRX with a read before
export function pixels({ s, d, n, rows, step, back=false, hlb=512, setup=130 }) { return function*(){ yield* nops(setup);   // s,d in pixels (half-bytes), hlb pixels a row
  for (let r=0;r<rows;r++) { yield* nops(9); for (let q=0;q<n;q++) { const i=back?n-1-q:q, sa=s+r*step*hlb+i, da=d+r*step*hlb+i; let got;
    yield {k:'rd',a:sa>>3,px:1}; const cap={}; yield {k:'wr',a:da>>3,rf:1,be:1<<((da&7)>>1),src:sa,f:(lo,hi)=>{ /* hi = dst word (last read), lo = src word */ const nib=(x,p)=>{ const by=(p&7)>>1; return (x>>>(8*by+((p&1)?0:4)))&15; }; const v=nib(lo,sa), by=(da&7)>>1, sh=8*by+((da&1)?0:4); return ((hi&~(15<<sh))|(v<<sh))>>>0; }}; }
    yield* nops(4); } }; }
