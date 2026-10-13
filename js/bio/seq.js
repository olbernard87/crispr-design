export const RC=s=>s.split("").reverse().map(c=>({A:"T",T:"A",G:"C",C:"G",N:"N"}[c]||"N")).join("");

export const GC=s=>100*((s.match(/[GC]/g)||[]).length)/s.length;

export function baeOOF(seq,cutIdx){
  const W=30;
  const a=Math.max(0,cutIdx-W), b=Math.min(seq.length,cutIdx+W);
  const s=seq.slice(a,b), cut=cutIdx-a;
  if(s.length<30||cut<6||cut>s.length-6) return null;
  let tot=0,oof=0;
  for(let i=0;i<cut;i++){
    for(let j=cut;j<s.length;j++){
      if(i>0&&j>0&&s[i-1]===s[j-1]) continue;
      let k=0;
      while(i+k<cut&&j+k<s.length&&s[i+k]===s[j+k]) k++;
      if(k<3) continue;
      const del=j-i, mh=s.slice(i,i+k);
      const gc=(mh.match(/[GC]/g)||[]).length;
      const sc=100*Math.exp(-del/20)*((mh.length-gc)+2*gc);
      tot+=sc; if(del%3!==0) oof+=sc;
    }
  }
  return tot>0?100*oof/tot:null;
}
