/* The PCR thermodynamic conditions, as controls the reader sets rather than
   constants.

   Tm depends on all four of them (js/bio/primers.js says how, and cites the
   methods): the primer concentration, the monovalent salt, the Mg2+ and the
   dNTP that chelates it. The number the reader is shown decides the annealing
   temperature the site prints, which goes straight into a thermocycler, so a
   value that moves the answer has to be visible, has to travel with the result
   - which is why condWords exists for the workbooks - and has to be the SAME
   on every tab that designs primers. Two controls that disagreed would be two
   annealing temperatures for one experiment.

   One set of values for the whole site, held in S (primerNM, pcrNa, pcrMg,
   pcrDntp, pcrProfile), with the same block of controls drawn in each tab.
   Each field is null until the reader touches it, so the default lives in ONE
   place - js/bio/primers.js - and never drifts.

   Reading a form field belongs to this layer, js/ui/, not to the module that
   consumes the value: the tabs call primerCond() and hand the object to
   js/bio/primers.js, which never reads the DOM. */
import {$} from "../core/dom.js";
import {S} from "../core/state.js";
import {PRIMER_NM, PRIMER_NM_CHOICES, NA_DEFAULT, MG_DEFAULT, DNTP_DEFAULT,
        PCR_PROFILES, freeMg} from "../bio/primers.js";

/* The tabs that carry a conditions block. The prefix is the tab's id stem, so
   the Sanger forward-concentration control is "pConc" and the RT-qPCR one is
   "qConc"; the block adds "Profile", "Na", "Mg", "Dntp", "CondReset" and the
   "MgFree" hint under the same stem. Named once so a sync touches every copy
   and none is forgotten - the bug a second hand-written control always is. */
export const COND_PREFIXES=["p","q"];

/* ---- values in force (null => the documented default, read from bio/) ---- */
export const primerNmNow=()=>{
  const v=S.primerNM;
  return (v==null||!isFinite(+v)||+v<=0)?PRIMER_NM:+v;
};
const naNow  =()=>{ const v=S.pcrNa;   return (v==null||!isFinite(+v)||+v<=0)?NA_DEFAULT:+v; };
const mgNow  =()=>{ const v=S.pcrMg;   return (v==null||!isFinite(+v)||+v<0) ?MG_DEFAULT:+v; };
const dntpNow=()=>{ const v=S.pcrDntp; return (v==null||!isFinite(+v)||+v<0) ?DNTP_DEFAULT:+v; };

/** The full PCR conditions in force, in the shape primerTm / primerStats /
 *  dimerRisk read: {nM, na, mg, dntp}. nM in nM, the other three in mM. Stored
 *  on each design (as cond) so the result and its export carry the conditions
 *  the numbers were computed at. */
export const primerCond=()=>({nM:primerNmNow(), na:naNow(), mg:mgNow(), dntp:dntpNow()});

/** How to name a concentration in a workbook header or a table cell. A Tm
 *  without the concentration it was computed at is not reproducible.
 *
 *  `v` is the value the RESULT was computed at, stored on the design when it
 *  ran. It matters because this control takes effect at the next design, not
 *  at the next render: change it after designing and export without
 *  re-running, and the sheet used to print the NEW concentration beside the
 *  OLD Tm - so the one number that makes a Tm checkable said the wrong thing,
 *  and the annealing temperature derived from it with it. About 2 C across
 *  the offered range, which is the whole reason this control exists. Found
 *  by an outside review. Absent, the value in force is used, which is right
 *  for a caption about a design that has not run yet. */
export const nmWords=(v,fr)=>{
  const n=(v==null||!isFinite(+v)||+v<=0)?primerNmNow():+v;
  return `${n} nM${n===PRIMER_NM?(fr?" (défaut)":" (default)"):""}`;
};

/* A number the way a scientist writes it: no trailing zeros it did not mean,
   a comma for the decimal in French. 2 -> "2", 2.0 -> "2", 1.5 -> "1,5". */
const num=(x,fr)=>{
  const s=(Math.round(x*1000)/1000).toString();
  return fr?s.replace(".",","):s;
};

/** Every condition in one phrase, for a result footnote or a workbook cell.
 *  `cond` is what the RESULT was computed at (stored on the design), so it
 *  cannot drift from the controls after the reader changes them without
 *  re-running. Free Mg2+ is spelled out beside total only when both Mg2+ and
 *  dNTP are present, because that is exactly when total and free diverge and
 *  the reader needs to see it - a Tm computed on total Mg2+ would read high. */
export const condWords=(cond,fr)=>{
  const c=cond||primerCond();
  const nM=(isFinite(+c.nM)&&+c.nM>0)?+c.nM:PRIMER_NM;
  const na=(isFinite(+c.na)&&+c.na>0)?+c.na:NA_DEFAULT;
  const mg=(isFinite(+c.mg)&&+c.mg>=0)?+c.mg:MG_DEFAULT;
  const dntp=(isFinite(+c.dntp)&&+c.dntp>=0)?+c.dntp:DNTP_DEFAULT;
  const base=`${nM} nM ${fr?"amorce":"primer"}, ${num(na,fr)} mM Na⁺, ${num(mg,fr)} mM Mg²⁺, ${num(dntp,fr)} mM dNTP`;
  if(mg>0&&dntp>0){
    const free=freeMg(mg*1e-3,dntp*1e-3)*1e3;
    return base+` (${fr?"Mg²⁺ libre":"free Mg²⁺"} ≈ ${num(free,fr)} mM)`;
  }
  return base;
};

/* The profile keys and their visible names. The enzyme names read the same in
   both languages, so only "custom" needs a dictionary of its own here. */
const profileLabel=(k,fr)=>({custom:fr?"Personnalisé":"Custom",
                             q5:"Q5 (NEB)", phusion:"Phusion",
                             gotaq:"GoTaq (Promega)"})[k]||k;

/* ---- drawing and wiring, per tab ---- */

/** Fill one select with the concentration choices and select the value in
 *  force. Internal to this layer now - fillConditions below draws the whole
 *  block, concentration included, so nothing outside wires the select alone. */
function fillPrimerConc(id){
  const sel=$(id); if(!sel) return;
  const cur=primerNmNow();
  sel.innerHTML=PRIMER_NM_CHOICES
    .map(v=>`<option value="${v}"${v===cur?" selected":""}>${v} nM</option>`).join("");
}

/* The free-Mg2+ hint under the Mg input, in the language in force. Empty when
   there is no divalent ion to speak of, so the line does not clutter the
   monovalent-only default. */
function mgHint(fr){
  const mg=mgNow(), dntp=dntpNow();
  if(!(mg>0)) return "";
  const free=freeMg(mg*1e-3,dntp*1e-3)*1e3;
  return dntp>0
    ? (fr?`Mg²⁺ libre ≈ ${num(free,true)} mM après chélation par les dNTP`
         :`free Mg²⁺ ≈ ${num(free,false)} mM after dNTP chelation`)
    : (fr?`Mg²⁺ libre ≈ ${num(free,true)} mM (aucun dNTP saisi)`
         :`free Mg²⁺ ≈ ${num(free,false)} mM (no dNTP entered)`);
}

/* Finding A, found in a live-browser review. The Sanger tab carries two
   controls that read almost the same and do different jobs: "Polymérase"
   (id pPol) names the enzyme, and drives the cycling and the Ta boost, while
   this block's preset only fills the buffer ions. They share the keys q5 and
   phusion and gotaq but are wired apart, so a reader who picks the Q5 enzyme
   and leaves
   the buffer preset on Custom gets a Tm computed at 0 mM Mg2+ - not Q5's
   buffer - with nothing said. MG_DEFAULT=0 is deliberate (see js/bio/primers.js
   and the p.mg tip) and is not touched; the defect was the silent
   disagreement. The preset's LABEL is renamed to read as a buffer, and this
   line appears whenever the chosen enzyme's documented buffer (PCR_PROFILES)
   does not match the Mg2+/dNTP the Tm is actually computed at. It keys on the
   VALUES, not on the profile name, so typing Q5's numbers by hand clears it
   too. pPol exists only on the Sanger tab, so the line is drawn there alone. */
/** The enzyme key whose documented buffer the Tm conditions do NOT match, or
 *  "" when they match or the enzyme has no documented buffer. Keyed on the
 *  Mg2+/dNTP VALUES, not on which profile is selected, so typing Q5's numbers
 *  by hand silences it as surely as picking the Q5 buffer does. Pure, so the
 *  rule is testable without a DOM. */
export const bufMismatch=(polKey,mg,dntp)=>{
  const prof=PCR_PROFILES[polKey];
  if(!prof) return "";
  return (mg===prof.mg&&dntp===prof.dntp)?"":polKey;
};
/** The same mismatch, written for a WORKBOOK rather than for the screen.
 *  Found in a real export, 2026-12-11: a GSDMD run recorded "GoTaq / Taq,
 *  sans relecture" on one row and "0 mM Mg2+, 0 mM dNTP" on the next, with
 *  nothing saying those two cannot both describe one tube - a GoTaq buffer
 *  carries 1.5 mM. The Tm was therefore 5 C low, and so was the annealing
 *  temperature printed under it, which is the number that goes into a
 *  thermocycler. The caution existed on screen and died at the export, and
 *  the workbook is precisely what is read six months later: the same defect
 *  class an earlier review found on this sheet, where "the numbers survived;
 *  the reasons to distrust them did not".
 *    Longer than bufNote because nothing else is beside it: on screen the
 *  profile selector sits directly under the line, in a workbook there is only
 *  the row. Both route through bufMismatch, so they can differ in how much
 *  they say and never in WHETHER there is something to say.
 *    The direction is computed, not assumed. The reader can set Mg2+ either
 *  side of the buffer's, and the Owczarzy term is monotonic in FREE Mg2+ -
 *  which is what dNTP chelation moves - so the two free values decide whether
 *  the real Tm is above the printed one or below it. Saying only "they
 *  disagree" would leave the reader unable to tell which way their PCR will
 *  fail. */
export const bufMismatchWords=(polKey,cond,fr)=>{
  const bad=bufMismatch(polKey,+((cond||{}).mg),+((cond||{}).dntp));
  if(!bad) return "";
  const p=PCR_PROFILES[bad], name=profileLabel(bad,fr);
  const free=(mg,dntp)=>freeMg(mg*1e-3,dntp*1e-3)*1e3;
  const low=free(+cond.mg,+cond.dntp)<free(p.mg,p.dntp);
  return fr
    ? `Tm calculé à ${num(+cond.mg,fr)} mM Mg²⁺ / ${num(+cond.dntp,fr)} mM dNTP, alors que le tampon ${name} en apporte ${num(p.mg,fr)} / ${num(p.dntp,fr)}. La température d'hybridation ci-dessous découle de ce Tm : elle sera ${low?"TROP BASSE":"TROP HAUTE"} pour la réaction réelle. Reprenez la conception avec le profil de tampon ${name}.`
    : `Tm computed at ${num(+cond.mg,fr)} mM Mg²⁺ / ${num(+cond.dntp,fr)} mM dNTP, while the ${name} buffer carries ${num(p.mg,fr)} / ${num(p.dntp,fr)}. The annealing temperature below follows from that Tm: it will be ${low?"TOO LOW":"TOO HIGH"} for the real reaction. Re-run the design with the ${name} buffer profile.`;
};

function bufNote(fr){
  const pol=$("pPol"); if(!pol) return "";
  const bad=bufMismatch(pol.value,mgNow(),dntpNow());
  if(!bad) return "";
  const name=profileLabel(bad,fr);
  return fr
    ? `Tm calculé aux conditions ci-dessus, pas au tampon ${name}.`
    : `Tm computed at the conditions above, not ${name}'s buffer.`;
}

/* Finding B, same review. This block is global: both tabs read the same
   S.pcrNa / S.pcrMg / S.pcrDntp / S.pcrProfile, so editing Na+ on the Sanger
   tab silently re-runs the qPCR design too. The sharing is correct and kept;
   it was only never said, so the reader could not know one box drove both. */
const sharedNote=fr=>fr
  ? "Ce réglage vaut pour les onglets Sanger et RT-qPCR."
  : "This setting applies to the Sanger and RT-qPCR tabs.";

/** Redraw one tab's whole conditions block from S. Called on every tab draw
 *  and on every language switch, and after any change here, so the two tabs'
 *  blocks and the labels beside them always agree. */
export function fillConditions(prefix){
  const fr=S.lang==="fr";
  const prof=$(prefix+"Profile");
  if(prof) prof.innerHTML=["custom","q5","phusion","gotaq"]
    .map(k=>`<option value="${k}"${(S.pcrProfile||"custom")===k?" selected":""}>${profileLabel(k,fr)}</option>`).join("");
  fillPrimerConc(prefix+"Conc");
  const put=(id,v)=>{ const e=$(id); if(e) e.value=v; };
  put(prefix+"Na",  naNow());
  put(prefix+"Mg",  mgNow());
  put(prefix+"Dntp",dntpNow());
  const hint=$(prefix+"MgFree"); if(hint) hint.textContent=mgHint(fr);
  /* The enzyme/buffer caution is Sanger-only (the only tab with pPol), so the
     element is absent on the qPCR tab and this is a no-op there. Hidden when
     empty so an empty line leaves no gap. */
  const buf=$(prefix+"CondBuf");
  if(buf){ const t=bufNote(fr); buf.textContent=t; buf.style.display=t?"":"none"; }
  const shared=$(prefix+"CondShared"); if(shared) shared.textContent=sharedNote(fr);
}

const fillAll=()=>COND_PREFIXES.forEach(fillConditions);

/** Redraw both tabs' conditions blocks. For a language switch: the profile
 *  option names and the free-Mg2+ hint are computed, not dictionary-driven, so
 *  applyLang cannot reach them and they would keep the old language's words. */
export const redrawConditions=fillAll;

/* Applying a profile writes its documented values into state and marks which
   profile is in force. The reader can still edit any field afterwards, which
   flips the profile back to "custom" - the values stay, only the label says
   they are no longer a named buffer. */
function applyProfile(k){
  const p=PCR_PROFILES[k]||PCR_PROFILES.custom;
  S.pcrProfile=k in PCR_PROFILES?k:"custom";
  S.pcrNa=p.na; S.pcrMg=p.mg; S.pcrDntp=p.dntp;
}

/* Reset puts every field back to "untouched" (null) and the profile to custom,
   so the block shows the documented defaults again. */
function resetConditions(){
  S.primerNM=null; S.pcrNa=null; S.pcrMg=null; S.pcrDntp=null; S.pcrProfile="custom";
}

/** Wire one tab's conditions block once. `after` is the tab's own reaction to
 *  a change - re-running its design so the Tm on screen follows the new
 *  conditions, which is the automatic update the reader expects from a
 *  thermodynamic control (and the reason this control, unlike the plain form
 *  fields, does not wait for the design button). The tab guards `after` so it
 *  re-runs only when a result is already on screen. */
export function wireConditions(prefix,after){
  const changed=()=>{ fillAll(); if(after) after(); };
  const prof=$(prefix+"Profile");
  if(prof) prof.onchange=()=>{ applyProfile(prof.value); changed(); };
  const conc=$(prefix+"Conc");
  if(conc) conc.onchange=()=>{ const v=parseFloat(conc.value); S.primerNM=isFinite(v)&&v>0?v:null; changed(); };
  const wireNum=(id,field,allowZero)=>{
    const e=$(id); if(!e) return;
    e.onchange=()=>{
      const v=parseFloat(e.value);
      const okv=isFinite(v)&&(allowZero?v>=0:v>0);
      S[field]=okv?v:null;
      /* Editing a number by hand means these are no longer a named buffer. */
      S.pcrProfile="custom";
      changed();
    };
  };
  wireNum(prefix+"Na","pcrNa",false);   // monovalent of 0 is non-physical and breaks ln()
  wireNum(prefix+"Mg","pcrMg",true);
  wireNum(prefix+"Dntp","pcrDntp",true);
  /* The enzyme, on the tab that has one. It was the only control in this
     block left unwired, so bufNote - the line whose whole job is to say that
     the Tm was NOT computed at the chosen enzyme's buffer - was drawn once at
     boot, under the default enzyme, and never redrawn. Pick GoTaq and the
     caution went on naming Q5's buffer: the silent disagreement this note
     exists to break, reappearing inside the note itself.
       It belongs here rather than beside the design button for the same
     reason the four numbers do: the enzyme sets the annealing temperature and
     the whole cycling programme, so it is a thermodynamic control and the
     reader expects the figures to follow it without asking again. `after` is
     guarded by the tab, so nothing is re-run when no result is on screen. */
  const pol=$(prefix+"Pol");
  if(pol) pol.onchange=changed;
  const rst=$(prefix+"CondReset");
  if(rst) rst.onclick=()=>{ resetConditions(); changed(); };
  fillConditions(prefix);
}
