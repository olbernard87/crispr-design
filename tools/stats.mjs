/* The two statistics the validation rests on, in a module of their own.
 *
 * They were written inside tools/validate-eff.mjs, which `npm run check` does
 * not run: that harness needs an external dataset that is deliberately not
 * vendored here. So the arithmetic behind every figure on the Method page sat
 * outside every test in the repository. An edit to the tie handling would
 * have changed a published number with nothing to catch it.
 *
 * Here they are importable, and tools/test.mjs pins them to values that can
 * be worked out by hand. The harness keeps its own, stronger check: it
 * reproduces nine already-published correlations before reporting anything.
 */

/** Ranks, with tied values sharing their average rank - which is what makes
 *  this Spearman and not a rank correlation that quietly disagrees with every
 *  published one on any dataset containing a repeated value. */
export function ranks(v){
  const idx=v.map((x,i)=>[x,i]).sort((a,b)=>a[0]-b[0]);
  const r=new Array(v.length);
  for(let i=0;i<idx.length;){
    let j=i; while(j+1<idx.length&&idx[j+1][0]===idx[i][0]) j++;
    const avg=(i+j)/2+1;
    for(let k=i;k<=j;k++) r[idx[k][1]]=avg;
    i=j+1;
  }
  return r;
}

/** Spearman's rho over the pairs where BOTH values are finite. Pairs with a
 *  missing value are dropped rather than imputed: a guide the file carries no
 *  score for is not a guide scored zero, and n is reported so a reader can
 *  see how many were actually compared. Null below 8 pairs, where the figure
 *  would be noise dressed as a measurement. */
/* NOT isFinite: isFinite(null) is true, because null coerces to 0. Every
   value this harness could not read - a blank cell, a context too short for
   the out-of-frame window - arrives as null, and each one was silently
   entering the correlation as a zero, which is the bottom of one ranking and
   a value the other never had. Found by a unit test, not by the data: on the
   18,568 guides the published figures come from, every column was populated
   and every context long enough, so not one value ever took this path -
   measured, not assumed, and no published figure moved. A latent defect,
   which is the kind that surfaces on somebody else's dataset. */
const real=v=>typeof v==="number"&&Number.isFinite(v);

export function spearman(a,b){
  const pair=a.map((x,i)=>[x,b[i]]).filter(([x,y])=>real(x)&&real(y));
  if(pair.length<8) return null;
  const ra=ranks(pair.map(p=>p[0])), rb=ranks(pair.map(p=>p[1]));
  const n=ra.length, mean=k=>k.reduce((s,x)=>s+x,0)/n;
  const ma=mean(ra), mb=mean(rb);
  let num=0,da=0,db=0;
  for(let i=0;i<n;i++){ const x=ra[i]-ma, y=rb[i]-mb; num+=x*y; da+=x*x; db+=y*y; }
  return (da&&db)?{rho:num/Math.sqrt(da*db),n}:null;
}

/** How often a value drawn from `a` beats one drawn from `b`, over every
 *  pair - the common-language effect size behind Mann-Whitney U. 0.5 means
 *  the two are not separated at all, which a comparison of medians cannot
 *  say. Ties count as half, which is what the statistic does. */
export function auc(a,b){
  if(!a.length||!b.length) return null;
  const rk=ranks(a.concat(b));
  const sa=rk.slice(0,a.length).reduce((s,x)=>s+x,0);
  return (sa-a.length*(a.length+1)/2)/(a.length*b.length);
}
