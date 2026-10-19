import {S} from "./state.js";

export const T={
 fr:{brandSub:"conception de guides ARN",tabDesign:"Design",tabGuide:"Vérification de guide",tabPrimers:"Primers",tabExc:"Excision",tabBase:"Base editing",tabPrime:"Prime editing",tabQpcr:"RT-qPCR",tabMethod:"Méthode",tabDonate:"Dons",themeAria:"Thème clair ou sombre",
  t1h:"Votre expérience",t1p:"Ces réponses changent les règles appliquées, pas seulement l'affichage. Le mode de délivrance décide notamment si le guide doit commencer par un G.",
  "l-gene":"Gène","l-species":"Espèce","l-deliv":"Délivrance","l-nuc":"Nucléase","l-cells":"Système cellulaire","l-annot":"Annotation","l-n":"Guides à retenir",trh:"Analyser un guide existant",trp:"Collez le spacer, avec ou sans son PAM. Le site le localise dans le gène indiqué et vous dit ce qu'il cible réellement. La longueur attendue dépend de la nucléase : 20 nt pour SpCas9, 21 pour SaCas9, 23 pour Cas12a.","l-rev":"Séquence du guide",goRev:"Localiser ce guide","l-rgene":"Gène","l-rsp":"Espèce","l-rnuc":"Nucléase","l-rdeliv":"Délivrance","l-rannot":"Annotation",tph:"Primers PCR pour séquençage Sanger",tpp:"Après édition, pour mesurer le pourcentage d'indels par ICE ou TIDE. L'amplicon encadre le site de coupure de façon asymétrique : la lecture Sanger atteint la coupure tôt et garde une longue trace propre ensuite. Aucune nucléase n'est demandée ici : elle est déduite de la longueur du spacer collé et du PAM qui le borde dans le locus. Si rien ne la désigne, le calcul s'arrête plutôt que de supposer SpCas9.","l-pgene":"Gène","l-psp":"Espèce","l-pseq":"sgRNA utilisé","l-ppol":"Polymérase",goPrimers:"Dessiner les primers",tqh:"Amorces RT-qPCR pour valider l'extinction",tqp:"Conçues sur l'ARNm épissé, en aval du codon stop prématuré créé par le sgRNA, et à cheval sur une jonction exon-exon pour qu'un reliquat d'ADN génomique ne soit pas amplifié. Aucune nucléase n'est demandée ici : elle est déduite de la longueur du spacer collé et du PAM qui le borde dans le locus. Si rien ne la désigne, le calcul s'arrête plutôt que de supposer SpCas9.","l-qgene":"Gène","l-qsp":"Espèce","l-qseq":"sgRNA utilisé","l-qchem":"Chimie","l-qvend":"Fournisseur du catalogue",goQpcr:"Dessiner les amorces",tvh:"Vérifier vos propres amorces",tvp:"Vous avez déjà une paire — d'un collègue, d'un article, ou retouchée à la main ? Collez-la : le site la localise sur l'ARNm épissé, mesure ce qu'un reliquat d'ADN génomique en ferait, et rend le même verdict que pour ses propres paires. Aucun sgRNA n'est nécessaire ici.","l-vgene":"Gène","l-vsp":"Espèce","l-vf":"Amorce sens 5′→3′","l-vr":"Amorce inverse 5′→3′",goVerify:"Vérifier ces amorces",teh:"Excision d'exon par deux guides",tep:"L'issue de secours quand aucun guide unique ne convient. Deux coupures dans les introns encadrants suppriment l'exon entier : le résultat est déterministe au lieu d'être un spectre d'indels, et se crible par une simple PCR.","l-egene":"Gène","l-esp":"Espèce","l-eexon":"Exon à exciser","l-enuc":"Nucléase","l-edeliv":"Délivrance",goExc:"Proposer des paires",tbh:"Édition de base — knock-out sans cassure double brin",tbp:"Un éditeur de base convertit une seule paire sans couper l'ADN. Deux façons d'éteindre un gène : installer un codon stop prématuré (iSTOP, par CBE), ou détruire un site d'épissage. Pas d'indels, pas de translocations, résultat déterministe.","l-bgene":"Gène","l-bsp":"Espèce","l-bstrat":"Stratégie","l-bed":"Éditeur","l-bdeliv":"Délivrance","l-bpam":"PAM accepté",goBase:"Chercher les cibles",
  tph2:"Édition prime — écrire une mutation précise",tpp2:"Une Cas9 nickase fusionnée à une transcriptase inverse recopie dans le génome la séquence portée par le pegRNA. Contrairement à l'éditeur de base, l'édition est <b>écrite</b> : les douze substitutions sont possibles, ainsi que de petites insertions et délétions.","l-xgene":"Gène","l-xsp":"Espèce","l-xedit":"Édition voulue","l-xsys":"Système","l-xpam":"PAM accepté",goPrime:"Concevoir les pegRNA",
  "f-licence":"Code sous licence Apache 2.0. Les portages FORECasT restent sous licence MIT.","f-credit":"Crédit - le site crispr-design a été conçu par Olivier Bernard, PhD en JS, avec l'API REST de l'UCSC Genome Browser, SheetJS et IBM Plex.","f-cite":"Pour toute publication, merci d'indiquer la version utilisée :","f-contact-lead":"Pour toute remarque, n'hésitez pas à me contacter :","f-contact":"Contact",
  "opt-rnp":"RNP (nucléofection, sgRNA synthétique)","opt-u6":"Plasmide / lentivirus (promoteur U6)","opt-primary":"Cellules primaires, plusieurs donneurs","opt-line":"Lignée cellulaire établie","opt-gencode":"GENCODE — inclusif","opt-refseq":"RefSeq Curated — conservateur","opt-istop":"iSTOP — codon stop prématuré (CBE)","opt-splice":"Site d'épissage détruit","opt-cbe":"CBE — C vers T (BE4max)","opt-abe":"ABE — A vers G (ABE8e)","opt-pe2":"PE2 — pegRNA seul","opt-pe3":"PE3 — nick secondaire","opt-sybr":"SYBR Green — amorces conçues ici","opt-probe":"Sonde d'hydrolyse — assay catalogue",
  goGene:"Analyser les transcrits",
  t2h:"Choix de l'exon cible",t2p:"L'exon est choisi sur sa biologie, pas sur sa position. Cliquez une ligne pour forcer un autre exon que celui recommandé.",
  t3h:"Guides candidats",t3p:"Tous les PAM NGG des deux brins, filtrés par les critères éliminatoires calculables sans génome. La spécificité off-target n'est pas encore évaluée.",
  t4h:"Off-targets — passage par CRISPOR",t4p:"Aucun navigateur ne peut chercher les off-targets sur un génome entier. Collez la séquence dans CRISPOR, puis ramenez son tableau ici.",
  t5h:"Classement final",t5p:"Les critères éliminatoires écartent, le score classe ce qui reste.",
  dlXlsx:"Télécharger le fichier Excel",cpTsv:"Copier le tableau",
  f:{searching:"Recherche du gène…",tracks:"Lecture des transcrits…",seq:"Récupération de la séquence…",scan:"Scan des PAM…",
     noGene:"Gène introuvable dans cette espèce. Vérifiez le symbole officiel.",noCoding:"Aucun transcrit codant trouvé pour ce symbole.",
     net:"L'API UCSC n'a pas répondu. Réessayez dans un instant.",
     found:(n,src)=>`${n} transcrits protéine-codants analysés (${src}).`,
     exonSel:(n,k)=>`Exon ${n} sélectionné — ${k} pb de séquence codante.`,
     guides:(k,n)=>`${k} guides retenus sur ${n} sites PAM trouvés.`,
     noGuide:"Aucun guide ne passe les critères éliminatoires dans cet exon. Choisissez un autre exon.",
     parsed:n=>`${n} guides appariés avec le tableau CRISPOR.`,
     fileLoaded:n=>`Fichier « ${n} » lu.`,
     fileReady:n=>`Fichier « ${n} » lu. Chargez aussi les off-targets si vous les avez, puis cliquez sur « Calculer le classement ».`,
     offtReady:n=>`Off-targets chargés pour ${n} guides. Cliquez sur « Calculer le classement » quand vos fichiers sont les bons.`,
     reading:n=>`Lecture de « ${n} »…`,
     offtOk:n=>`Off-targets chargés pour ${n} guides. Critère G1 complet : mismatches et CFD vérifiés.`,
     offtWait:n=>`Off-targets chargés pour ${n} guides. Importez maintenant le fichier Guides.`,
     offtLoaded:n=>`Chargé — ventilation des mismatches disponible pour ${n} guides.`,
     offtFail:"Fichier d'off-targets illisible. Attendu : le fichier « Off-targets » de CRISPOR, avec ses colonnes guideSeq et mismatchCount.",
     fileFail:"Fichier illisible. Attendu : le fichier Guides de CRISPOR (.xls, .xlsx, .tsv ou .txt).",
     parsedOk:(n,g)=>`${n} guides appariés. Génome ${g} et locus vérifiés.`,
     wrongGenome:(got,want)=>`Fichier rejeté : il a été calculé sur ${got}, votre design est en ${want}. Les off-targets viennent d'un autre assemblage et ne sont pas valides ici. Relancez CRISPOR en sélectionnant ${want}.`,
     wrongLocus:(got,want)=>`Fichier rejeté : il porte sur ${got}, votre exon est en ${want}. Ce n'est pas la même région — le fichier vient d'une autre recherche.`,
     parseFail:"Aucune colonne reconnue. Importez le fichier Guides de CRISPOR, ou collez le tableau avec sa ligne d'en-tête.",
     ownExport:n=>`${n?`« ${n} » : ce fichier est `:"Ce tableau est "}un export de crispr-design, pas le fichier Guides de CRISPOR. Les deux portaient presque le même nom. Dans CRISPOR, cliquez « Download as Excel tables », puis « Guides ».`,
     noRows:"En-têtes reconnus, mais aucune ligne de guide exploitable. Le fichier ne contient peut-être que l'en-tête.",
     noMatch:"Le tableau ne contient aucun des guides sélectionnés ici. Vérifiez que la séquence collée dans CRISPOR est bien celle de l'étape 4.",
     copied:"Copié dans le presse-papier.",copiedBtn:"✓ Copié",
     copyFail:"La copie a échoué. Sélectionnez le texte et faites Ctrl+C.",dlBlocked:"Le téléchargement est bloqué dans cet aperçu. Il fonctionne sur le site déployé — sinon utilisez « Copier le tableau »."}},
 en:{brandSub:"guide RNA design",tabDesign:"Design",tabGuide:"Guide check",tabPrimers:"Primers",tabExc:"Excision",tabBase:"Base editing",tabPrime:"Prime editing",tabQpcr:"RT-qPCR",tabMethod:"Method",tabDonate:"Donate",themeAria:"Light or dark theme",
  t1h:"Your experiment",t1p:"These answers change the rules applied, not just the display. Delivery mode decides, among other things, whether the guide must start with a G.",
  "l-gene":"Gene","l-species":"Species","l-deliv":"Delivery","l-nuc":"Nuclease","l-cells":"Cell system","l-annot":"Annotation","l-n":"Guides to keep",trh:"Analyse an existing guide",trp:"Paste the spacer, with or without its PAM. The site locates it in the gene you enter and tells you what it actually targets. The expected length depends on the nuclease: 20 nt for SpCas9, 21 for SaCas9, 23 for Cas12a.","l-rev":"Guide sequence",goRev:"Locate this guide","l-rgene":"Gene","l-rsp":"Species","l-rnuc":"Nuclease","l-rdeliv":"Delivery","l-rannot":"Annotation",tph:"PCR primers for Sanger sequencing",tpp:"After editing, to measure the indel percentage with ICE or TIDE. The amplicon brackets the cut site asymmetrically: the Sanger read reaches the cut early and keeps a long clean trace afterwards. No nuclease is asked for here: it is inferred from the pasted spacer's length and the PAM flanking it in the locus. If nothing identifies it, the run stops rather than assume SpCas9.","l-pgene":"Gene","l-psp":"Species","l-pseq":"sgRNA used","l-ppol":"Polymerase",goPrimers:"Design the primers",tqh:"RT-qPCR primers to validate silencing",tqp:"Designed on the spliced mRNA, downstream of the premature stop the sgRNA creates, and across an exon-exon junction so residual genomic DNA is not amplified. No nuclease is asked for here: it is inferred from the pasted spacer's length and the PAM flanking it in the locus. If nothing identifies it, the run stops rather than assume SpCas9.","l-qgene":"Gene","l-qsp":"Species","l-qseq":"sgRNA used","l-qchem":"Chemistry","l-qvend":"Catalogue vendor",goQpcr:"Design the primers",tvh:"Check your own primers",tvp:"Already holding a pair — from a colleague, from a paper, or edited by hand? Paste it: the site locates it on the spliced mRNA, measures what residual genomic DNA would do with it, and returns the same verdict as for its own pairs. No sgRNA is needed here.","l-vgene":"Gene","l-vsp":"Species","l-vf":"Forward primer 5′→3′","l-vr":"Reverse primer 5′→3′",goVerify:"Check these primers",teh:"Exon excision with two guides",tep:"The fallback when no single guide will do. Two cuts in the flanking introns remove the whole exon: the outcome is deterministic instead of an indel spectrum, and a single PCR screens it.","l-egene":"Gene","l-esp":"Species","l-eexon":"Exon to excise","l-enuc":"Nuclease","l-edeliv":"Delivery",goExc:"Propose pairs",tbh:"Base editing — knockout without a double-strand break",tbp:"A base editor converts a single pair without cutting the DNA. Two ways to silence a gene: install a premature stop codon (iSTOP, with a CBE), or destroy a splice site. No indels, no translocations, a deterministic outcome.","l-bgene":"Gene","l-bsp":"Species","l-bstrat":"Strategy","l-bed":"Editor","l-bdeliv":"Delivery","l-bpam":"Accepted PAM",goBase:"Find targets",
  tph2:"Prime editing — writing a precise mutation",tpp2:"A Cas9 nickase fused to a reverse transcriptase copies the sequence carried by the pegRNA into the genome. Unlike a base editor, the edit is <b>written</b>: all twelve substitutions are possible, as are small insertions and deletions.","l-xgene":"Gene","l-xsp":"Species","l-xedit":"Desired edit","l-xsys":"System","l-xpam":"Accepted PAM",goPrime:"Design the pegRNAs",
  "f-licence":"Code licensed under Apache 2.0. The FORECasT ports stay under the MIT licence.","f-credit":"Credit - the crispr-design website was built by Olivier Bernard, PhD in JS, using the UCSC Genome Browser REST API, SheetJS and IBM Plex.","f-cite":"For any publication, please state the version used:","f-contact-lead":"For any remark, feel free to get in touch:","f-contact":"Contact",
  "opt-rnp":"RNP (nucleofection, synthetic sgRNA)","opt-u6":"Plasmid / lentivirus (U6 promoter)","opt-primary":"Primary cells, several donors","opt-line":"Established cell line","opt-gencode":"GENCODE — inclusive","opt-refseq":"RefSeq Curated — conservative","opt-istop":"iSTOP — premature stop codon (CBE)","opt-splice":"Splice site destroyed","opt-cbe":"CBE — C to T (BE4max)","opt-abe":"ABE — A to G (ABE8e)","opt-pe2":"PE2 — pegRNA alone","opt-pe3":"PE3 — secondary nick","opt-sybr":"SYBR Green — primers designed here","opt-probe":"Hydrolysis probe — catalogue assay",
  goGene:"Analyse transcripts",
  t2h:"Target exon",t2p:"The exon is chosen on its biology, not its position. Click a row to override the recommendation.",
  t3h:"Candidate guides",t3p:"Every NGG PAM on both strands, filtered by the gates computable without a genome. Off-target specificity is not yet assessed.",
  t4h:"Off-targets — via CRISPOR",t4p:"No browser can search off-targets across a whole genome. Paste the sequence into CRISPOR, then bring its table back here.",
  t5h:"Final ranking",t5p:"Gates eliminate; the score ranks what survives.",
  dlXlsx:"Download Excel file",cpTsv:"Copy table",
  f:{searching:"Looking up gene…",tracks:"Reading transcripts…",seq:"Fetching sequence…",scan:"Scanning PAMs…",
     noGene:"Gene not found in this species. Check the official symbol.",noCoding:"No coding transcript found for this symbol.",
     net:"The UCSC API did not respond. Try again shortly.",
     found:(n,src)=>`${n} protein-coding transcripts analysed (${src}).`,
     exonSel:(n,k)=>`Exon ${n} selected — ${k} bp of coding sequence.`,
     guides:(k,n)=>`${k} guides kept out of ${n} PAM sites found.`,
     noGuide:"No guide passes the gates in this exon. Pick another exon.",
     parsed:n=>`${n} guides matched against the CRISPOR table.`,
     fileLoaded:n=>`File “${n}” read.`,
     fileReady:n=>`File “${n}” read. Load the off-targets too if you have them, then press “Compute ranking”.`,
     offtReady:n=>`Off-targets loaded for ${n} guides. Press “Compute ranking” once your files are the ones you meant.`,
     reading:n=>`Reading “${n}”…`,
     offtOk:n=>`Off-targets loaded for ${n} guides. Gate G1 complete: mismatches and CFD both checked.`,
     offtWait:n=>`Off-targets loaded for ${n} guides. Now import the Guides file.`,
     offtLoaded:n=>`Loaded — mismatch breakdown available for ${n} guides.`,
     offtFail:"Unreadable off-targets file. Expected CRISPOR's “Off-targets” file, with its guideSeq and mismatchCount columns.",
     fileFail:"Unreadable file. Expected the CRISPOR Guides file (.xls, .xlsx, .tsv or .txt).",
     parsedOk:(n,g)=>`${n} guides matched. Genome ${g} and locus verified.`,
     wrongGenome:(got,want)=>`File rejected: it was computed on ${got}, your design is on ${want}. The off-targets come from another assembly and are not valid here. Re-run CRISPOR selecting ${want}.`,
     wrongLocus:(got,want)=>`File rejected: it covers ${got}, your exon is at ${want}. Not the same region — this file comes from a different search.`,
     parseFail:"No column recognised. Import the CRISPOR Guides file, or paste the table with its header row.",
     ownExport:n=>`${n?`“${n}”: this file is `:"This table is "}a crispr-design export, not the CRISPOR Guides file. The two had almost the same name. In CRISPOR, click “Download as Excel tables”, then “Guides”.`,
     noRows:"Headers recognised, but no usable guide rows. The file may contain only the header.",
     noMatch:"The table contains none of the guides selected here. Check that the sequence pasted into CRISPOR is the one from step 4.",
     copied:"Copied to clipboard.",copiedBtn:"✓ Copied",
     copyFail:"Copy failed. Select the text and press Ctrl+C.",dlBlocked:"Downloads are blocked in this preview. It works on the deployed site — otherwise use “Copy table”."}}
};

export const L=()=>T[S.lang], F=()=>T[S.lang].f;

/* The base-pair unit, which thirteen places wrote as a literal "pb" - correct
 * in French, wrong in English, and invisible because the label beside it was
 * translated while the unit was not. One definition, so a new readout cannot
 * reintroduce it. Dictionary strings keep their own "pb"/"bp": they already
 * exist once per language. */
export const bp=()=>S.lang==="fr"?"pb":"bp";

/* Numbers. Three kinds, and they do NOT format the same way. Eighteen call
 * sites were written as a bare toLocaleString("en-US"), which left no way to
 * tell a deliberate coordinate from a forgotten quantity - and that is how a
 * French interface came to print "ARNm 3,149 nt" one line below a message
 * that already said "3 149".
 *
 * coord() - a genomic coordinate. Keeps the English comma in BOTH languages,
 * on purpose: UCSC, Ensembl and IGV print and accept chr12:6,123,456, and a
 * French narrow no-break space does not paste back into their search boxes.
 * Interoperability beats typography here, and that was Olivier's call.
 *
 * qty() - a length or a count: nt, bp, guides, pairs examined. Nobody pastes
 * those anywhere, so they follow the interface language. */
/* Why a pasted spacer could not be placed, and what the reader should change.
   Both the Sanger and the RT-qPCR tab take a spacer with no nuclease
   selector, so both refuse in the same words - one sentence, one pair of
   translations, instead of the four near-copies that would otherwise appear.
   Takes the refusal object from identifySite, not a code, so a new refusal
   reason cannot be added without this function noticing it has no sentence.
   Plain text, not markup: it goes through say(), which writes textContent and
   REMEMBERS the thunk, so the refusal retranslates on a language switch like
   every other status. The Sanger tab used to paint its "sgRNA absent" into
   pOut as HTML instead, where applyLang could not reach it - the message then
   stayed French under an English interface. Every branch names sgRNA, so the
   reader sees at a glance which field is at fault. */
export function siteWhy(r,gene,fr){
  if(r.why==="short")
    return fr
      ? `sgRNA trop court : ${r.len} nt, ${r.lens[0]} minimum.`
      : `sgRNA too short: ${r.len} nt, ${r.lens[0]} required.`;
  if(r.why==="length")
    return fr
      ? `sgRNA de longueur inattendue : ${r.len} nt. Un spacer fait ${r.lens.join(", ")} nt selon la nucl\u00e9ase \u2014 ${r.lens.join("/")} pour SpCas9, SaCas9 et Cas12a respectivement. Collez le spacer seul, sans son PAM.`
      : `sgRNA of unexpected length: ${r.len} nt. A spacer is ${r.lens.join(", ")} nt depending on the nuclease \u2014 ${r.lens.join("/")} for SpCas9, SaCas9 and Cas12a respectively. Paste the spacer alone, without its PAM.`;
  if(r.why==="absent")
    return fr
      ? `sgRNA absent de ${gene}. La coupure ne peut pas \u00eatre plac\u00e9e. V\u00e9rifiez le g\u00e8ne, l'esp\u00e8ce et la s\u00e9quence.`
      : `sgRNA not found in ${gene}. The cut cannot be placed. Check the gene, species and sequence.`;
  if(r.why==="nopam")
    return fr
      ? `sgRNA trouv\u00e9 dans ${gene}, mais aucun PAM connu ne le borde : ni NGG, NGN ou NRN en 3\u2032, ni NNGRRT, ni TTTV en 5\u2032. Sans PAM, la nucl\u00e9ase est inconnue et la coupure ne peut pas \u00eatre plac\u00e9e. Collez le brin du protospacer, 5\u2032\u21923\u2032, sans son PAM.`
      : `sgRNA found in ${gene}, but no known PAM borders it: neither NGG, NGN or NRN at the 3\u2032 end, nor NNGRRT, nor TTTV at the 5\u2032 end. Without a PAM the nuclease is unknown and the cut cannot be placed. Paste the protospacer strand, 5\u2032\u21923\u2032, without its PAM.`;
  return fr
    ? `sgRNA pr\u00e9sent \u00e0 ${r.n} endroits distincts de ${gene}. Rien dans la s\u00e9quence coll\u00e9e ne dit lequel a \u00e9t\u00e9 \u00e9dit\u00e9, donc la coupure ne peut pas \u00eatre plac\u00e9e. C'est la signature d'une r\u00e9p\u00e9tition : choisissez un guide unique dans le locus.`
    : `sgRNA present at ${r.n} distinct places in ${gene}. Nothing in the pasted sequence says which one was edited, so the cut cannot be placed. That is the signature of a repeat: pick a guide that is unique in the locus.`;
}

/* What the tool DECIDED, said out loud. These two tabs infer the nuclease
   instead of asking for it, so the inference has to be visible or the reader
   cannot check it. Geometry first - it is what places the cut - and the
   enzyme named only when one enzyme fits: an NGG site is also an SpG and an
   SpRY site, and claiming "SpCas9 WT" there would be inventing a fact. */
export function siteGeom(r,fr){
  const d=r.fromPam;
  const where=r.side===3
    ? (fr?`coupure ${d} nt avant le PAM`:`cut ${d} nt before the PAM`)
    : (fr?`coupure ${d} nt apr\u00e8s le PAM`:`cut ${d} nt after the PAM`);
  return `${r.len} nt \u00b7 PAM ${r.pam} \u00b7 ${where}${r.stagger?(fr?", d\u00e9cal\u00e9e":", staggered"):""}`;
}
export const siteCompat=(r,fr)=>(fr?"Compatible\u00a0: ":"Compatible with: ")+r.labels.join(", ");

export const coord=n=>Number(n).toLocaleString("en-US");
export const qty=n=>Number(n).toLocaleString(S.lang==="fr"?"fr-FR":"en-US");

/* cell() - a number on its way into a spreadsheet cell THROUGH THE CLIPBOARD.
 *
 * The .xlsx path does not come through here and must not: it writes real
 * JavaScript numbers, and Excel renders them in the user's own locale. The
 * clipboard has no such luxury. It is text, and Excel parses that text with
 * the decimal separator of its own locale, so a French Excel read every Tm
 * and GC pasted from "Copier le tableau" as text rather than as a number.
 *
 * Thousands grouping is NEVER applied here, in either language: a cell
 * holding "3 149" or "3,149" is text too, which would break the paste this
 * is meant to fix. Only the decimal mark changes. */
export const cell=v=>(typeof v!=="number"||!isFinite(v))
  ? (v==null?"":String(v))
  : (S.lang==="fr"?String(v).replace(".",","):String(v));
export const toTsv=aoa=>aoa.map(r=>r.map(cell).join("\t")).join("\n");
