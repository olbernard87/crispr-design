import {GC, RC} from "./seq.js";

const NN_BRES={AA:[-9.1,-24.0],AT:[-8.6,-23.9],TA:[-6.0,-16.9],CA:[-5.8,-12.9],GT:[-6.5,-17.3],
               CT:[-7.8,-20.8],GA:[-5.6,-13.5],CG:[-11.9,-27.8],GC:[-11.1,-26.7],GG:[-11.0,-26.6]};

const DS_INIT=-10.8, GAS_R=1.987, NA_M=0.05, OLIGO_M=50e-9;

export function primerTm(s){
  let dH=0,dS=DS_INIT;
  for(let i=0;i<s.length-1;i++){
    const d=s.slice(i,i+2), v=NN_BRES[d]||NN_BRES[RC(d)];
    if(!v) return NaN;
    dH+=v[0]; dS+=v[1];
  }
  return (1000*dH)/(dS+GAS_R*Math.log(OLIGO_M/4))-273.15+16.6*Math.log10(NA_M);
}

const maxRun=s=>{let m=1,c=1;for(let i=1;i<s.length;i++){c=s[i]===s[i-1]?c+1:1;if(c>m)m=c;}return m;};

const gcClamp=s=>/[GC]$/.test(s);

const gcLast5=s=>(s.slice(-5).match(/[GC]/g)||[]).length;

export function dimer3(a,b){
  const t=a.slice(-5), u=RC(b.slice(-5));
  for(let k=4;k>=4;k--) for(let i=0;i+k<=5;i++) if(u.includes(t.slice(i,i+k))) return true;
  return false;
}

export function primerStats(s){
  const tm=primerTm(s), gc=GC(s), run=maxRun(s);
  const ok = s.length>=18 && s.length<=27 && tm>=57 && tm<=66 && gc>=35 && gc<=65 && run<=5 && !/N/.test(s);
  return {seq:s,tm,gc,run,clamp:gcClamp(s),last5:gcLast5(s),ok};
}
