import {NUC} from "../bio/nucleases.js";
import {S} from "../core/state.js";

export function tableRows(){
  const fr=S.lang==="fr";
  const hdr=fr
   ?["Rang","Score S","Gène","Espèce","Génome","Exon","Transcrits ciblés","Longueur exon","% CDS","Brin","Chrom","Coupure (1-based)","Spacer 20 nt À COMMANDER","PAM NGG — NE PAS COMMANDER","GC %","Doench RS2","CFD spec","MIT spec","Out-of-frame","Off-targets 0/1/2/3 MM","Off-targets exoniques à 3 MM","Délivrance","Nucléase","Source des scores"]
   :["Rank","Score S","Gene","Species","Genome","Exon","Transcripts hit","Exon length","% CDS","Strand","Chrom","Cut (1-based)","Spacer 20 nt TO ORDER","PAM NGG — DO NOT ORDER","GC %","Doench RS2","CFD spec","MIT spec","Out-of-frame","Off-targets 0/1/2/3 MM","Exonic off-targets at 3 MM","Delivery","Nuclease","Score source"];
  const keep=S.final.filter(g=>g.finalRank&&g.finalRank<=S.cfg.n).sort((a,b)=>a.finalRank-b.finalRank);
  const rows=keep.map((g,i)=>[
    i+1, +g.S.toFixed(1), S.cfg.gene, {hg38:"Homo sapiens",mm39:"Mus musculus",rn7:"Rattus norvegicus"}[S.cfg.species], S.cfg.species,
    S.exon.n, `${S.exon.nTx}/${S.exon.nTot}`, S.exon.len, Math.round(100*S.exon.pos)+"%",
    g.strand, S.ref.chrom, g.cut+1,
    (g.needG?"g":"")+g.spacer, g.pam, Math.round(g.gc),
    g.rs2==null?"":Math.round(g.rs2), g.cfd==null?"":Math.round(g.cfd), g.mit==null?"":Math.round(g.mit),
    g.oofFinal==null?"":Math.round(g.oofFinal), g.mm?g.mm.join("/"):(g.offTotal!=null?"total "+g.offTotal:""),
    g.exon3==null?"":g.exon3,
    S.cfg.deliv==="u6"?"U6 (plasmide/lentivirus)":"RNP", NUC(S.cfg.nuc).label,
    "CRISPOR + crispr-design.fr"
  ]);
  return [hdr].concat(rows);
}
