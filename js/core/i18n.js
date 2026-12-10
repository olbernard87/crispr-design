import {S} from "./state.js";

/* Plural agreement. The status line read "1 transcrits proteine-codants
   analyses" on every rat gene - RefSeq Curated holds a single coding
   transcript for Tp53 - and "1 protein-coding transcripts analysed" in
   English. The two languages do not agree on where the plural starts:
   French pluralises from 2, so "0 transcrit" and "1 transcrit" are both
   singular, while English pluralises everything but 1, "0 transcripts"
   included. One helper per language rather than one shared rule, because
   a shared rule would have to be wrong in one of them. */
export const sF=n=>n>1?"s":"", sE=n=>n===1?"":"s";

export const T={
 fr:{brandSub:"conception de guides ARN",tabDesign:"Design",tabGuide:"Vérification de guide",tabPrimers:"Primers",tabExc:"Excision",tabBase:"Base editing",tabPrime:"Prime editing",tabQpcr:"RT-qPCR",tabMethod:"Méthode",tabDonate:"Dons",themeAria:"Thème clair ou sombre",
  t1h:"Votre expérience",t1p:"Ces réponses changent les règles appliquées, pas seulement l'affichage. Le mode de délivrance décide notamment si le guide doit commencer par un G.",
  "l-gene":"Gène","l-species":"Espèce","l-deliv":"Délivrance","l-nuc":"Nucléase","l-annot":"Annotation","l-n":"Guides à retenir",trh:"Étape 1 — Analyser un guide existant",trp:"Collez le spacer, avec ou sans son PAM. Le site le localise dans le gène indiqué et vous dit ce qu'il cible réellement. La longueur attendue dépend de la nucléase : 20 nt pour SpCas9, 21 pour SaCas9, 23 pour Cas12a.","l-rev":"Séquence du guide",goRev:"Localiser ce guide","l-rgene":"Gène","l-rsp":"Espèce","l-rnuc":"Nucléase","l-rdeliv":"Délivrance","l-rannot":"Annotation",tph:"Primers PCR pour séquençage Sanger",tpp:"Après édition, pour mesurer le pourcentage d'indels par ICE ou TIDE. L'amplicon encadre le site de coupure de façon asymétrique : la lecture Sanger atteint la coupure tôt et garde une longue trace propre ensuite. Aucune nucléase n'est demandée ici : elle est déduite de la longueur du spacer collé et du PAM qui le borde dans le locus. Si rien ne la désigne, le calcul s'arrête plutôt que de supposer SpCas9.","l-pgene":"Gène","l-psp":"Espèce","l-pseq":"sgRNA utilisé","l-ppol":"Polymérase","l-pcond":"Conditions thermodynamiques PCR","l-pprofile":"Tampon (Mg²⁺/dNTP)","l-pconc":"Concentration d'amorce","l-pna":"Na⁺ monovalent (mM)","l-pmg":"Mg²⁺ du tampon (mM)","l-pdntp":"dNTP total (mM)",pCondReset:"Réinitialiser","l-qcond":"Conditions thermodynamiques PCR","l-qprofile":"Tampon (Mg²⁺/dNTP)","l-qconc":"Concentration d'amorce","l-qna":"Na⁺ monovalent (mM)","l-qmg":"Mg²⁺ du tampon (mM)","l-qdntp":"dNTP total (mM)",qCondReset:"Réinitialiser",goPrimers:"Dessiner les primers",tqh:"Amorces RT-qPCR pour valider l'extinction",tqp:"Conçues sur l'ARNm épissé, en aval du codon stop prématuré créé par le sgRNA, et à cheval sur une jonction exon-exon, puis le site mesure ce qu’un reliquat d’ADN génomique ferait de chaque paire. Aucune nucléase n'est demandée ici : elle est déduite de la longueur du spacer collé et du PAM qui le borde dans le locus. Si rien ne la désigne, le calcul s'arrête plutôt que de supposer SpCas9.","l-qgene":"Gène","l-qsp":"Espèce","l-qseq":"sgRNA utilisé","l-qchem":"Chimie","l-qvend":"Fournisseur du catalogue","l-pcount":"Nombre de paires","l-qcount":"Nombre de paires",goQpcr:"Dessiner les amorces",tvh:"Vérifier vos propres amorces",tvp:"Vous avez déjà une paire — d'un collègue, d'un article, ou retouchée à la main ? Collez-la : le site la localise sur l'ARNm épissé, mesure ce qu'un reliquat d'ADN génomique en ferait, et rend le même verdict que pour ses propres paires. Aucun sgRNA n'est nécessaire ici.","l-vgene":"Gène","l-vsp":"Espèce","l-vf":"Amorce sens 5′→3′","l-vr":"Amorce inverse 5′→3′",goVerify:"Vérifier ces amorces",teh:"Excision d'exon par deux guides",tep:"L'issue de secours quand aucun guide unique ne convient. Deux coupures dans les introns encadrants suppriment l'exon entier : le résultat est déterministe au lieu d'être un spectre d'indels, et se crible par une simple PCR.","l-egene":"Gène","l-esp":"Espèce","l-eexon":"Exon à exciser","l-enuc":"Nucléase","l-edeliv":"Délivrance",goExc:"Proposer des paires",tbh:"Édition de base — knock-out sans cassure double brin",tbp:"Un éditeur de base convertit une seule paire de bases sans programmer de cassure double brin : une nickase guidée ouvre l'ADN et une désaminase fusionnée modifie une base du brin déplacé. Deux façons d'éteindre un gène ici — installer un codon stop prématuré (iSTOP, par CBE) ou détruire un site d'épissage. Pour écrire une mutation qu'un éditeur de base ne sait pas faire, passez à l'onglet Édition prime.","tb-more":"<details class=\"more\"><summary>Comment ça marche, et ce qu'un éditeur de base ne peut pas écrire</summary><p>L'ARN guide s'apparie au brin cible ; l'autre brin est déplacé en simple brin, et c'est celui-là que la désaminase modifie — seulement sur la portion qu'elle atteint, une fenêtre étroite du protospacer, du côté opposé au PAM. La nickase entaille le brin <i>opposé</i> à l'édition, pour que la réparation recopie le brin édité.</p><p>CBE : C·G devient T·A. ABE : A·T devient G·C. Ce sont les transitions ; les transversions sont hors de portée, comme toute insertion ou délétion voulue — c'est le domaine de l'édition prime.</p><p>Trois contraintes pratiques. La désaminase ne lit pas les codons : tout autre C (ou A) tombant dans la fenêtre est édité aussi. La base visée doit tomber dans cette fenêtre, ce qui impose où le PAM doit se trouver. Et l'édition n'est jamais complète : la lecture est une fréquence d'allèles sur une population, pas un génotype.</p><p>Un éditeur de base employé à côté d'une nucléase Cas9 n'est pas non plus exempt de réarrangements : Glaser et al. 2023 (Genome Biol 24:89) relèvent encore des translocations dans 1,4 % des lymphocytes CAR T édités, et les indels aux sites d'édition de base y viennent d'un échange d'ARN guides entre les deux enzymes Cas9 — les deux disparaissent quand l'étape nucléase passe à Cas12a. Séquencez l'amplicon : une trace Sanger ne suffit pas pour une édition de base.</p></details>","l-bgene":"Gène","l-bsp":"Espèce","l-bstrat":"Stratégie","l-bed":"Éditeur","l-bdeliv":"Délivrance","l-bpam":"PAM accepté",goBase:"Chercher les cibles",
  tph2:"Édition prime — écrire une mutation précise",tpp2:"Une Cas9 nickase fusionnée à une transcriptase inverse recopie dans le génome la séquence portée par le pegRNA. Contrairement à l'éditeur de base, l'édition est <b>écrite</b> depuis une matrice : les douze substitutions sont possibles, ainsi que de petites insertions et délétions. Si le changement voulu est une transition et qu'aucune base voisine ne gêne, l'onglet Édition de base y arrive en général plus simplement.","tx-more":"<details class=\"more\"><summary>Comment ça marche, et quand le préférer à l'édition de base</summary><p>Le pegRNA porte, après son spacer, un site d'appariement (PBS) et une matrice. La nickase est ici H840A : elle entaille le brin <i>portant</i> le protospacer, l'inverse de l'éditeur de base. L'extrémité libérée s'apparie au PBS, la transcriptase inverse recopie la matrice, le volet d'origine est excisé et le nouveau brin est ligaturé.</p><p>L'édition est donc écrite depuis une matrice plutôt qu'obtenue par modification chimique : pas de fenêtre, aucune base voisine éditée par accident, et le choix n'est pas limité aux transitions.</p><p>Le prix est une efficacité en général plus basse et davantage de paramètres à régler — longueur du PBS, longueur du RTT, nick secondaire. Le site les calcule et les classe ; ces choix se vérifient ensuite au banc.</p><p>Règle courte : transition sans voisin gênant, l'édition de base ; transversion, insertion, délétion, ou transition avec un second C dans la fenêtre, l'édition prime.</p></details>","l-xgene":"Gène","l-xsp":"Espèce","l-xedit":"Édition voulue","l-xsys":"Système","l-xpam":"PAM accepté",goPrime:"Concevoir les pegRNA",
  "stale-msg":"Une nouvelle version de l'outil est en ligne. Cette page utilise encore l'ancienne.","stale-go":"Recharger",
  "d-p3":"Les contributions sont bienvenues, sous la licence du projet. Les dons vont au mainteneur : ils couvrent le domaine, l'hébergement et le temps passé, et ne sont pas partagés entre les contributeurs. Le fichier CONTRIBUTING.md du dépôt le dit en entier.",
  "f-licence":"Code sous licence Apache 2.0. Les portages FORECasT restent sous licence MIT.","f-credit":"Crédit - le site crispr-design a été conçu par Olivier Bernard, PhD en JS, avec les API REST de l'UCSC Genome Browser et d'UniProt, xlsx-js-style (SheetJS) et IBM Plex.","f-cite":"Pour toute publication, merci d'indiquer la version utilisée :","f-contact-lead":"Pour toute remarque, n'hésitez pas à me contacter :","f-contact":"Contact","f-cite-copy":"Copier le crédit","f-ref-copy":"Copier la référence complète",
  "opt-rnp":"RNP (nucléofection, sgRNA synthétique)","opt-u6":"Plasmide / lentivirus (promoteur U6)","opt-gencode":"GENCODE","opt-refseq":"RefSeq Curated","opt-istop":"iSTOP — codon stop prématuré (CBE)","opt-splice":"Site d'épissage détruit","opt-cbe":"CBE — C vers T (BE4max)","opt-abe":"ABE — A vers G (ABE8e)","opt-pe2":"PE2 — pegRNA seul","opt-pe3":"PE3 — nick secondaire","opt-sybr":"SYBR Green — amorces conçues ici","opt-probe":"Sonde d'hydrolyse — assay catalogue",
  goGene:"Analyser les transcrits",
  /* goRev had no entry at all: the English page kept the French label on this
     button for as long as the tab has existed. */
  goRev:"Étape 2",
  t2h:"Choix de l'exon cible",t2p:"L'exon est choisi sur sa biologie, pas sur sa position. Cliquez une ligne pour forcer un autre exon que celui recommandé.",
  t3h:"Guides candidats",t3p:"Tous les PAM NGG des deux brins, filtrés par les critères éliminatoires calculables sans génome. La spécificité off-target n'est pas encore évaluée : c'est l'étape 4 qui s'en charge. Un pré-contrôle UCSC signale seulement, ici, les guides dont le protospacer n'est pas unique dans le génome ; il ne couvre que les nucléases NGG.",
  t4h:"Off-targets — passage par CRISPOR",t4p:"Chercher les off-targets demande un alignement sur le génome entier, ce qu'aucun navigateur ne peut faire. Cette étape passe donc par CRISPOR et revient avec son tableau. C'est la fenêtre exonique entière qui lui est soumise en une fois, parce que le classement a besoin d'un score pour chaque candidat, pas seulement pour un.",
  t5h:"Classement final",t5p:"Les critères éliminatoires écartent, le score classe ce qui reste.",
  dlXlsx:"Télécharger le fichier Excel",cpTsv:"Copier le tableau",
  f:{searching:"Recherche du gène…",tracks:"Lecture des transcrits…",seq:"Récupération de la séquence…",scan:"Scan des PAM…",
     noGene:"Gène introuvable dans cette espèce. Vérifiez le symbole officiel.",noCoding:"Aucun transcrit codant trouvé pour ce symbole.",
     net:"L'API UCSC n'a pas répondu. Réessayez dans un instant.",
     found:(n,src)=>`${n} transcrit${sF(n)} protéine-codant${sF(n)} analysé${sF(n)} (${src}).`,
     srcFell:(asked,used)=>`${asked} n'annote aucun transcrit codant pour ce gène dans cette espèce : l'analyse bascule sur ${used}. Le menu Annotation garde votre choix.`,
     exonSel:(n,k)=>`Exon ${n} sélectionné — ${k} pb de séquence codante.`,
     guides:(k,n)=>`${k} guide${sF(k)} retenu${sF(k)} sur ${n} site${sF(n)} PAM trouvé${sF(n)}.`,
     noGuide:"Aucun guide ne passe les critères éliminatoires dans cet exon. Choisissez un autre exon.",
     /* Une ressource a manqué alors que la page a quand même démarré. Sans
        cette ligne, le lecteur voit une page sans style ou un export qui
        refuse, et rien ne dit pourquoi : le bouton de rapport qui le disait
        a été retiré. */
     resFail:names=>`Un fichier du site n'a pas pu être chargé : ${names}. La page fonctionne peut-être en partie seulement — rechargez, et si cela persiste, signalez-le avec cette ligne.`,
     /* Le cas où bestExon ne renvoie rien. Ce n'est PAS noGuide : aucun exon
        n'a été chargé, aucun PAM n'a été scanné, et sur un gène mono-exon il
        n'y a pas d'« autre exon » à choisir. La règle qui écarte tout est
        celle du NMD (model.js : le dernier exon toujours, l'avant-dernier s'il
        est court) ou l'absence de séquence codante, donc la phrase la nomme. */
     noReco:"Aucun exon n'est recommandé pour ce transcrit : chacun échappe à la dégradation NMD (le dernier exon toujours, l'avant-dernier quand sa partie codante est courte) ou ne contient aucune séquence codante. Choisissez un exon dans le tableau ou sur la carte pour y dessiner des guides quand même.",
     parsed:n=>`${n} guide${sF(n)} apparié${sF(n)} avec le tableau CRISPOR.`,
     fileLoaded:n=>`Fichier « ${n} » lu.`,
     fileReady:n=>`Fichier « ${n} » lu. Chargez aussi les off-targets si vous les avez, puis cliquez sur « Calculer le classement ».`,
     offtReady:n=>`Off-targets chargés pour ${n} guide${sF(n)}. Cliquez sur « Calculer le classement » quand vos fichiers sont les bons.`,
     reading:n=>`Lecture de « ${n} »…`,
     offtOk:n=>`Off-targets chargés pour ${n} guide${sF(n)}. Critère G1 complet : mismatches et CFD vérifiés.`,
     offtWait:n=>`Off-targets chargés pour ${n} guide${sF(n)}. Importez maintenant le fichier Guides.`,
     offtLoaded:n=>`Chargé — ventilation des mismatches disponible pour ${n} guide${sF(n)}.`,
     offtFail:"Fichier d'off-targets illisible. Attendu : le fichier « Off-targets » de CRISPOR, avec ses colonnes guideSeq et mismatchCount.",
     fileFail:"Fichier illisible. Attendu : le fichier Guides de CRISPOR (.xls, .xlsx, .tsv, .csv ou .txt).",
     parsedOk:(n,g)=>`${n} guide${sF(n)} apparié${sF(n)}. Génome ${g} et locus vérifiés.`,
     wrongGenome:(got,want)=>`Fichier rejeté : il a été calculé sur ${got}, votre design est en ${want}. Les off-targets viennent d'un autre assemblage et ne sont pas valides ici. Relancez CRISPOR en sélectionnant ${want}.`,
     wrongLocus:(got,want)=>`Fichier rejeté : il porte sur ${got}, votre exon est en ${want}. Ce n'est pas la même région — le fichier vient d'une autre recherche.`,
     wrongPam:(got,want,label)=>`Fichier rejeté : CRISPOR l'a calculé pour le PAM ${got}, et votre nucléase (${label}) lit ${want}. La recherche d'off-targets n'a donc pas couvert tout ce que cette nucléase peut couper : un site ${want} qui n'est pas un site ${got} n'a jamais été examiné. Le guide lui-même passe la comparaison de séquence — un site ${got} est aussi un site ${want} — ce qui est exactement pourquoi l'erreur ne se voit pas autrement. Relancez CRISPOR en choisissant le PAM ${want}.`,
     parseFail:"Aucune colonne reconnue. Importez le fichier Guides de CRISPOR, ou collez le tableau avec sa ligne d'en-tête.",
     ownExport:n=>`${n?`« ${n} » : ce fichier est `:"Ce tableau est "}un export de crispr-design, pas le fichier Guides de CRISPOR. Les deux portaient presque le même nom. Dans CRISPOR, cliquez « Download as Excel tables », puis « Guides ».`,
     noRows:"En-têtes reconnus, mais aucune ligne de guide exploitable. Le fichier ne contient peut-être que l'en-tête.",
     slotOt:"C'est le fichier Off-targets de CRISPOR, pas le fichier Guides. Ses colonnes décrivent un site hors cible à la fois, pas la spécificité du guide. Déposez-le dans la case du dessous, et mettez ici le fichier Guides.",
     slotGuides:"C'est le fichier Guides de CRISPOR, pas le fichier Off-targets. Déposez-le dans la case du dessus, et mettez ici le fichier Off-targets.",
     noMatch:"Le tableau ne contient aucun des guides sélectionnés ici. Vérifiez que la séquence collée dans CRISPOR est bien celle de l'étape 4.",
     copied:"Copié dans le presse-papiers.",copiedBtn:"✓ Copié",
     copyFail:"La copie a échoué. Sélectionnez le texte et faites Ctrl+C.",dlBlocked:"Le téléchargement est bloqué dans cet aperçu. Il fonctionne sur le site déployé — sinon utilisez « Copier le tableau »."}},
 en:{brandSub:"guide RNA design",tabDesign:"Design",tabGuide:"Guide check",tabPrimers:"Primers",tabExc:"Excision",tabBase:"Base editing",tabPrime:"Prime editing",tabQpcr:"RT-qPCR",tabMethod:"Method",tabDonate:"Donate",themeAria:"Light or dark theme",
  t1h:"Your experiment",t1p:"These answers change the rules applied, not just the display. Delivery mode decides, among other things, whether the guide must start with a G.",
  "l-gene":"Gene","l-species":"Species","l-deliv":"Delivery","l-nuc":"Nuclease","l-annot":"Annotation","l-n":"Guides to keep",trh:"Step 1 — Analyse an existing guide",trp:"Paste the spacer, with or without its PAM. The site locates it in the gene you enter and tells you what it actually targets. The expected length depends on the nuclease: 20 nt for SpCas9, 21 for SaCas9, 23 for Cas12a.","l-rev":"Guide sequence",goRev:"Locate this guide","l-rgene":"Gene","l-rsp":"Species","l-rnuc":"Nuclease","l-rdeliv":"Delivery","l-rannot":"Annotation",tph:"PCR primers for Sanger sequencing",tpp:"After editing, to measure the indel percentage with ICE or TIDE. The amplicon brackets the cut site asymmetrically: the Sanger read reaches the cut early and keeps a long clean trace afterwards. No nuclease is asked for here: it is inferred from the pasted spacer's length and the PAM flanking it in the locus. If nothing identifies it, the run stops rather than assume SpCas9.","l-pgene":"Gene","l-psp":"Species","l-pseq":"sgRNA used","l-ppol":"Polymerase","l-pcond":"PCR thermodynamic conditions","l-pprofile":"Buffer (Mg²⁺/dNTP)","l-pconc":"Primer concentration","l-pna":"Monovalent Na⁺ (mM)","l-pmg":"Buffer Mg²⁺ (mM)","l-pdntp":"Total dNTP (mM)",pCondReset:"Reset","l-qcond":"PCR thermodynamic conditions","l-qprofile":"Buffer (Mg²⁺/dNTP)","l-qconc":"Primer concentration","l-qna":"Monovalent Na⁺ (mM)","l-qmg":"Buffer Mg²⁺ (mM)","l-qdntp":"Total dNTP (mM)",qCondReset:"Reset",goPrimers:"Design the primers",tqh:"RT-qPCR primers to validate silencing",tqp:"Designed on the spliced mRNA, downstream of the premature stop the sgRNA creates, and across an exon-exon junction, and the site then measures what residual genomic DNA would do with each pair. No nuclease is asked for here: it is inferred from the pasted spacer's length and the PAM flanking it in the locus. If nothing identifies it, the run stops rather than assume SpCas9.","l-qgene":"Gene","l-qsp":"Species","l-qseq":"sgRNA used","l-qchem":"Chemistry","l-qvend":"Catalogue vendor","l-pcount":"Pairs wanted","l-qcount":"Pairs wanted",goQpcr:"Design the primers",tvh:"Check your own primers",tvp:"Already holding a pair — from a colleague, from a paper, or edited by hand? Paste it: the site locates it on the spliced mRNA, measures what residual genomic DNA would do with it, and returns the same verdict as for its own pairs. No sgRNA is needed here.","l-vgene":"Gene","l-vsp":"Species","l-vf":"Forward primer 5′→3′","l-vr":"Reverse primer 5′→3′",goVerify:"Check these primers",teh:"Exon excision with two guides",tep:"The fallback when no single guide will do. Two cuts in the flanking introns remove the whole exon: the outcome is deterministic instead of an indel spectrum, and a single PCR screens it.","l-egene":"Gene","l-esp":"Species","l-eexon":"Exon to excise","l-enuc":"Nuclease","l-edeliv":"Delivery",goExc:"Propose pairs",tbh:"Base editing — knockout without a double-strand break",tbp:"A base editor converts a single base pair without programming a double-strand break: a guided nickase opens the DNA and a fused deaminase alters one base of the displaced strand. Two ways to silence a gene here — install a premature stop codon (iSTOP, with a CBE) or destroy a splice site. To write a mutation a base editor cannot make, go to the Prime editing tab.","tb-more":"<details class=\"more\"><summary>How it works, and what a base editor cannot write</summary><p>The guide RNA pairs with the target strand; the other strand is displaced as single-stranded DNA, and that is the one the deaminase alters — only over the stretch it can reach, a narrow window of the protospacer, at the end away from the PAM. The nickase cuts the strand <i>opposite</i> the edit, so that repair copies from the edited strand.</p><p>CBE: C·G becomes T·A. ABE: A·T becomes G·C. Those are the transitions; the transversions are out of reach, as is any intended insertion or deletion — that is prime editing's territory.</p><p>Three practical constraints. The deaminase cannot read codons: every other C (or A) falling in the window is edited too. The base you want must fall inside that window, which fixes where the PAM has to be. And editing is never complete: the readout is an allele frequency across a population, not a genotype.</p><p>A base editor run beside a Cas9 nuclease is not free of rearrangements either: Glaser et al. 2023 (Genome Biol 24:89) still found translocations in 1.4 % of edited CAR T cells, and the indels at the base-editing sites there came from guide RNA exchange between the two Cas9 enzymes — both disappear when the nuclease step moves to Cas12a. Sequence the amplicon: a Sanger trace is not enough for a base edit.</p></details>","l-bgene":"Gene","l-bsp":"Species","l-bstrat":"Strategy","l-bed":"Editor","l-bdeliv":"Delivery","l-bpam":"Accepted PAM",goBase:"Find targets",
  tph2:"Prime editing — writing a precise mutation",tpp2:"A Cas9 nickase fused to a reverse transcriptase copies the sequence carried on the pegRNA into the genome. Unlike a base editor, the edit is <b>written</b> from a template: all twelve substitutions are possible, along with small insertions and deletions. If the change you need is a transition and no neighbouring base gets in the way, the Base editing tab usually gets there more simply.","tx-more":"<details class=\"more\"><summary>How it works, and when to prefer it to base editing</summary><p>After its spacer the pegRNA carries a primer binding site (PBS) and a template. The nickase here is H840A: it cuts the strand <i>carrying</i> the protospacer, the opposite of a base editor. The freed end anneals to the PBS, reverse transcriptase copies the template, the original flap is excised and the new strand is ligated in.</p><p>The edit is therefore written from a template rather than obtained by chemical modification: no window, no neighbouring base edited by accident, and the choice is not limited to transitions.</p><p>The price is lower efficiency in general and more parameters to settle — PBS length, RTT length, the secondary nick. The site computes and ranks them; those choices are then confirmed at the bench.</p><p>Short rule: a transition with no awkward neighbour, base editing; a transversion, an insertion, a deletion, or a transition with a second C in the window, prime editing.</p></details>","l-xgene":"Gene","l-xsp":"Species","l-xedit":"Desired edit","l-xsys":"System","l-xpam":"Accepted PAM",goPrime:"Design the pegRNAs",
  "stale-msg":"A newer version of the tool is online. This page is still running the old one.","stale-go":"Reload",
  "d-p3":"Contributions are welcome, under the project's licence. Donations go to the maintainer: they cover the domain, the hosting and the time spent, and they are not shared between contributors. CONTRIBUTING.md in the repository says it in full.",
  "f-licence":"Code licensed under Apache 2.0. The FORECasT ports stay under the MIT licence.","f-credit":"Credit - the crispr-design website was built by Olivier Bernard, PhD in JS, using the UCSC Genome Browser and UniProt REST APIs, xlsx-js-style (SheetJS) and IBM Plex.","f-cite":"For any publication, please state the version used:","f-contact-lead":"For any remark, feel free to get in touch:","f-contact":"Contact","f-cite-copy":"Copy the credit line","f-ref-copy":"Copy the full reference",
  "opt-rnp":"RNP (nucleofection, synthetic sgRNA)","opt-u6":"Plasmid / lentivirus (U6 promoter)","opt-gencode":"GENCODE","opt-refseq":"RefSeq Curated","opt-istop":"iSTOP — premature stop codon (CBE)","opt-splice":"Splice site destroyed","opt-cbe":"CBE — C to T (BE4max)","opt-abe":"ABE — A to G (ABE8e)","opt-pe2":"PE2 — pegRNA alone","opt-pe3":"PE3 — secondary nick","opt-sybr":"SYBR Green — primers designed here","opt-probe":"Hydrolysis probe — catalogue assay",
  goGene:"Analyse transcripts",
  goRev:"Step 2",

  t2h:"Target exon",t2p:"The exon is chosen on its biology, not its position. Click a row to override the recommendation.",
  t3h:"Candidate guides",t3p:"Every NGG PAM on both strands, filtered by the gates computable without a genome. Off-target specificity is not yet assessed — step 4 does that. A UCSC pre-check flags only, here, the guides whose protospacer is not unique in the genome; it covers NGG nucleases only.",
  t4h:"Off-targets — via CRISPOR",t4p:"Searching off-targets needs an alignment against the whole genome, which no browser can do. This step therefore goes through CRISPOR and comes back with its table. It is the whole exon window that is submitted in one go, because the ranking needs a score for every candidate, not just one.",
  t5h:"Final ranking",t5p:"Gates eliminate; the score ranks what survives.",
  dlXlsx:"Download Excel file",cpTsv:"Copy table",
  f:{searching:"Looking up gene…",tracks:"Reading transcripts…",seq:"Fetching sequence…",scan:"Scanning PAMs…",
     noGene:"Gene not found in this species. Check the official symbol.",noCoding:"No coding transcript found for this symbol.",
     net:"The UCSC API did not respond. Try again shortly.",
     found:(n,src)=>`${n} protein-coding transcript${sE(n)} analysed (${src}).`,
     srcFell:(asked,used)=>`${asked} annotates no coding transcript for this gene in this species: the analysis falls back to ${used}. The Annotation menu keeps your choice.`,
     exonSel:(n,k)=>`Exon ${n} selected — ${k} bp of coding sequence.`,
     guides:(k,n)=>`${k} guide${sE(k)} kept out of ${n} PAM site${sE(n)} found.`,
     noGuide:"No guide passes the gates in this exon. Pick another exon.",
     resFail:names=>`A file of the site failed to load: ${names}. The page may only partly work — reload, and if it persists, report it with this line.`,
     noReco:"No exon is recommended for this transcript: each one either escapes NMD degradation (the last exon always does, the penultimate one when its coding part is short) or carries no coding sequence. Pick an exon in the table or on the map to design guides there anyway.",
     parsed:n=>`${n} guide${sE(n)} matched against the CRISPOR table.`,
     fileLoaded:n=>`File “${n}” read.`,
     fileReady:n=>`File “${n}” read. Load the off-targets too if you have them, then press “Compute ranking”.`,
     offtReady:n=>`Off-targets loaded for ${n} guide${sE(n)}. Press “Compute ranking” once your files are the ones you meant.`,
     reading:n=>`Reading “${n}”…`,
     offtOk:n=>`Off-targets loaded for ${n} guide${sE(n)}. Gate G1 complete: mismatches and CFD both checked.`,
     offtWait:n=>`Off-targets loaded for ${n} guide${sE(n)}. Now import the Guides file.`,
     offtLoaded:n=>`Loaded — mismatch breakdown available for ${n} guide${sE(n)}.`,
     offtFail:"Unreadable off-targets file. Expected CRISPOR's “Off-targets” file, with its guideSeq and mismatchCount columns.",
     fileFail:"Unreadable file. Expected the CRISPOR Guides file (.xls, .xlsx, .tsv, .csv or .txt).",
     parsedOk:(n,g)=>`${n} guide${sE(n)} matched. Genome ${g} and locus verified.`,
     wrongGenome:(got,want)=>`File rejected: it was computed on ${got}, your design is on ${want}. The off-targets come from another assembly and are not valid here. Re-run CRISPOR selecting ${want}.`,
     wrongLocus:(got,want)=>`File rejected: it covers ${got}, your exon is at ${want}. Not the same region — this file comes from a different search.`,
     wrongPam:(got,want,label)=>`File rejected: CRISPOR computed it for PAM ${got}, and your nuclease (${label}) reads ${want}. The off-target search therefore did not cover everything this nuclease can cut: a ${want} site that is not a ${got} site was never looked at. The guide itself passes the sequence comparison — a ${got} site is also a ${want} site — which is exactly why the mistake is invisible otherwise. Re-run CRISPOR choosing PAM ${want}.`,
     parseFail:"No column recognised. Import the CRISPOR Guides file, or paste the table with its header row.",
     ownExport:n=>`${n?`“${n}”: this file is `:"This table is "}a crispr-design export, not the CRISPOR Guides file. The two had almost the same name. In CRISPOR, click “Download as Excel tables”, then “Guides”.`,
     noRows:"Headers recognised, but no usable guide rows. The file may contain only the header.",
     slotOt:"That is CRISPOR's Off-targets file, not the Guides file. Its columns describe one off-target site at a time, not the guide's specificity. Drop it in the slot below, and put the Guides file here.",
     slotGuides:"That is CRISPOR's Guides file, not the Off-targets file. Drop it in the slot above, and put the Off-targets file here.",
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
 * Interoperability beats typography here, and that was the user's call.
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
/* Letters a pasted sequence cannot contain, said in one place because four
   fields take a sequence and all four used to delete the offending letter
   instead of naming it. `what` picks the noun: a spacer and a primer are
   refused for the same reason and the reader is sent to a different box.
   siteWhy keeps its own "letters" branch, which says more about why a spacer
   in particular cannot carry an N. */
export function badLetters(fr,bad,what){
  const L=(Array.isArray(bad)?bad:[bad]).join(" ");
  const noun = what==="primer" ? (fr?"Amorce":"Primer") : (fr?"S\u00e9quence":"Sequence");
  return fr
    ? `${noun} contenant des lettres qui ne sont pas des bases : ${L}. Seuls A, C, G et T sont des bases \u2014 le U de l'ARN est accept\u00e9 et lu comme un T. Un N ou un code IUPAC ne peut pas \u00eatre plac\u00e9 sur le g\u00e9nome : ces lettres \u00e9taient autrefois supprim\u00e9es en silence, et leurs voisines recoll\u00e9es, ce qui faisait chercher une s\u00e9quence que personne n'avait coll\u00e9e. Corrigez la s\u00e9quence plut\u00f4t que de la laisser deviner.`
    : `${noun} contains letters that are not bases: ${L}. Only A, C, G and T are bases \u2014 RNA U is accepted and read as T. An N or an IUPAC code cannot be placed on the genome: these letters used to be deleted silently and their neighbours spliced together, so the search ran on a sequence nobody had pasted. Fix the sequence rather than leave it to be guessed.`;
}

export function siteWhy(r,gene,fr){
  if(r.why==="short")
    return fr
      ? `sgRNA trop court : ${r.len} nt, ${r.lens[0]} minimum.`
      : `sgRNA too short: ${r.len} nt, ${r.lens[0]} required.`;
  if(r.why==="length")
    return fr
      ? `sgRNA de longueur inattendue : ${r.len} nt. Un spacer fait ${r.lens.join(", ")} nt selon la nucl\u00e9ase \u2014 ${r.lens.join("/")} pour SpCas9, SaCas9 et Cas12a respectivement. Collez le spacer seul, sans son PAM.`
      : `sgRNA of unexpected length: ${r.len} nt. A spacer is ${r.lens.join(", ")} nt depending on the nuclease \u2014 ${r.lens.join("/")} for SpCas9, SaCas9 and Cas12a respectively. Paste the spacer alone, without its PAM.`;
  if(r.why==="letters")
    return fr
      ? `sgRNA contenant des lettres qui ne sont pas des bases : ${r.bad}. Un spacer ne s'\u00e9crit qu'avec A, C, G et T \u2014 le U de l'ARN est accept\u00e9 et lu comme un T. Un N ou un code IUPAC ne peut pas \u00eatre plac\u00e9 sur le g\u00e9nome : ces lettres \u00e9taient autrefois supprim\u00e9es en silence, ce qui raccourcissait le spacer et en faisait un autre guide. Collez la s\u00e9quence exacte du protospacer.`
      : `sgRNA contains letters that are not bases: ${r.bad}. A spacer is written with A, C, G and T only \u2014 RNA U is accepted and read as T. An N or an IUPAC code cannot be placed on the genome: these letters used to be deleted silently, which shortened the spacer into a different guide. Paste the exact protospacer sequence.`;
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

/* What a CRISPOR file says about ONE guide.

   The Design flow asks a different question of the same data - which of these
   candidates survive gate G1 - and phrases it as a ranking. Here there is one
   guide and nothing to rank, so the same facts are read out as a statement.

   Three states, and the third is the one worth writing carefully. A guide
   ABSENT from a file that was loaded is, in the Design flow, "not assessed,
   never rejected": a partial paste must not look like a wall of failures.
   For a single pasted spacer it almost always means something else - CRISPOR
   was run on another sequence, or on another assembly - and saying nothing
   would let a reader believe the silence was a clean result. */

/* The exon-level judgements, written once and read by both tabs.
 *
 * These were inline in js/tabs/guide.js and nowhere else. The Design tab
 * chose an exon, ranked the guides inside it, and said nothing about the
 * exon - so a guide in the NMD-escape zone came out "Choix n\u00b0 1" there
 * while the same guide, pasted into the guide-check tab, came back
 * "Inutilisable tel quel". Reported on HMMR exon 18: the last exon, at the
 * far end of the CDS, flagged risky in the exon table at step 2 and then
 * unmentioned in the conclusion at step 5.
 * They apply identically to every guide inside one exon, which is why they
 * never belonged in the ranking - and is no reason to leave them unsaid.
 *
 * Pure: it takes the exon row as data, so core/ still imports nothing from
 * bio/, and each caller phrases the result its own way.
 */
export function exonWords(exon,fr){
  const B=[], R=[];
  if(!exon){ B.push(fr?"La coupure tombe hors exon : un indel intronique ne décale aucun cadre de lecture.":"The cut falls outside any exon: an intronic indel shifts no reading frame."); return {blocking:B,reservations:R}; }
    if(exon.cl===0) B.push(fr?"La coupure tombe en région non traduite : la protéine n'est pas affectée.":"The cut falls in an untranslated region: the protein is unaffected.");
    if(exon.nmdRisk) B.push(fr?"Exon en zone d'échappement au NMD : le transcrit muté reste stable malgré le codon stop prématuré.":"Exon in the NMD-escape zone: the mutant transcript stays stable despite the premature stop.");
    if(exon.cl>0&&!exon.mod3) R.push(fr?`Longueur codante de l'exon multiple de 3 : si l'exon est sauté, la délétion reste en phase et la protéine peut rester fonctionnelle.`:`Exon coding length is a multiple of 3: if the exon is skipped, the deletion stays in frame and the protein may remain functional.`);
    if(exon.cl>0&&exon.frac<0.7) R.push(fr?`Exon présent dans seulement ${exon.nTx}/${exon.nTot} transcrits : une partie des isoformes échappe à l'édition.`:`Exon present in only ${exon.nTx}/${exon.nTot} transcripts: some isoforms escape editing.`);
    if(exon.cl>0&&exon.pos<0.10) R.push(fr?`Coupure à ${Math.round(100*exon.pos)} % de la CDS : un ATG alternatif en aval peut relancer la traduction.`:`Cut at ${Math.round(100*exon.pos)}% of the CDS: a downstream alternative ATG may restart translation.`);
    if(exon.cl>0&&exon.pos>0.65) R.push(fr?`Coupure à ${Math.round(100*exon.pos)} % de la CDS : la protéine tronquée conserve l'essentiel de ses domaines.`:`Cut at ${Math.round(100*exon.pos)}% of the CDS: the truncated protein keeps most of its domains.`);
  return {blocking:B, reservations:R};
}

/* The CFD floor arrives in the spec rather than being imported: core/ is the
   bottom layer and must not reach up into bio/, which is where the threshold
   is defined and where the gate applies it. The audit only forbids cycles, so
   it would not have caught the import - ARCHITECTURE.md would. */
export function specWords(spec,fr){
  /* The acronym carries its tooltip wherever it appears in this
     paragraph - the hover handler is delegated on document, so markup
     inserted here is enough - and the readout line spells it out. It was
     bare in both places: no full name, no tooltip, in the one paragraph a
     reader actually stops to read. */
  const CFDT=`<span data-tipkey="f.cfd" tabindex="0">CFD</span>`;
  const MITT=`<span data-tipkey="f.mit" tabindex="0">MIT</span>`;
  const CFD_MIN=spec&&spec.cfdMin;
  if(!spec||!spec.loaded) return null;
  if(!spec.row&&!spec.ot) return {level:"warn",
    lead:fr?"Ce guide n'est pas dans le fichier CRISPOR charg\u00e9 \u2014 la sp\u00e9cificit\u00e9 reste inconnue."
          :"This guide is not in the CRISPOR file you loaded \u2014 specificity is still unknown.",
    html:fr
    ? `<b>Ce guide n'est pas dans le fichier charg\u00e9.</b> Aucune ligne n'y porte ce spacer, ni sur un brin ni sur l'autre. Le plus souvent, CRISPOR a tourn\u00e9 sur une autre s\u00e9quence que celle-ci, ou sur un autre assemblage \u2014 v\u00e9rifiez l'encadr\u00e9 ci-dessus. Tant que ce point n'est pas r\u00e9gl\u00e9, la sp\u00e9cificit\u00e9 de ce guide reste <b>inconnue</b> : ce n'est pas un bon r\u00e9sultat, c'est une absence de r\u00e9sultat.`
    : `<b>This guide is not in the file you loaded.</b> No row carries this spacer, on either strand. Most often CRISPOR was run on a different sequence from this one, or on a different assembly \u2014 check the box above. Until that is settled the specificity of this guide is <b>unknown</b>: that is not a clean result, it is the absence of one.`};

  const r=spec.row||{}, ot=spec.ot||null;
  const mm=ot?ot.counts.slice(0,4):(r.mm||null);
  const cfd=r.cfd, mit=r.mit;
  /* The TOTAL is in the Guides file - offtargetCount, one number - while the
     breakdown by mismatch is only in the Off-targets file. Measured on a real
     CRISPOR 5.2 export for an HMMR guide: the Guides file alone gave 161, and
     the page said "the breakdown is missing" without ever showing the 161 it
     was holding. A number the reader can weigh beats a statement that one
     exists. */
  const offTotal=ot&&ot.total!=null?ot.total:(r.offTotal!=null?r.offTotal:null);
  const bits=[];
  if(cfd!=null) bits.push(`${CFDT} (<i>Cutting Frequency Determination</i>) ${cfd}`);
  if(mit!=null) bits.push(`${MITT} ${mit}`);
  if(mm) bits.push((fr?"off-targets \u00e0 0/1/2/3 d\u00e9sappariements\u00a0: ":"off-targets at 0/1/2/3 mismatches: ")+mm.join(" / "));
  /* NOT repeated in this readout: the branch that has no breakdown states the
     total in its own sentence, where it carries the warning. Saying 161 twice
     in one paragraph is noise, not emphasis. */
  const read=bits.length?" "+bits.join(" \u00b7 ")+"." : "";

  /* The exonic hit is a SUFFIX, not a branch. Measured on a real ACTB
     run: three sites at two mismatches AND one exonic three-mismatch site in
     ACTG1 - the paralogue. The old code only mentioned the exon when nothing
     else was wrong, so the one fact that could wreck a ACTB-versus-ACTG1
     comparison was dropped precisely when the guide had other problems too. */
  /* Exonic sites at ANY mismatch distance, and named by the CFD of the worst
     one rather than by a count: the distance is a proxy, the CFD is the
     measurement. What a reader can act on is "the worst one scores 0.55", not
     "there are nine". */
  const ex=ot&&ot.exonN>0;
  const exW=ex&&ot.exonWorst!=null
    ? (fr?String(ot.exonWorst.toFixed(2)).replace(".",","):ot.exonWorst.toFixed(2)) : null;
  const exTail=!ex?"":(fr
    ? ` <b>\u00c0 noter\u00a0:</b> ${ot.exonN} site${ot.exonN>1?"s":""} hors cible tombe${ot.exonN>1?"nt":""} dans un exon${ot.exonGenes&&ot.exonGenes.length?" ("+ot.exonGenes.join(", ")+")":""}${exW?`, le pire scor\u00e9 ${exW}`:""}. La coupure y est rare, mais si elle a lieu elle touche une s\u00e9quence codante \u2014 et un paralogue \u00e9dit\u00e9 en m\u00eame temps que la cible ruine toute comparaison entre les deux.`
    : ` <b>Worth noting:</b> ${ot.exonN} off-target site${ot.exonN>1?"s":""} fall${ot.exonN>1?"":"s"} inside an exon${ot.exonGenes&&ot.exonGenes.length?" ("+ot.exonGenes.join(", ")+")":""}${exW?`, the worst scoring ${exW}`:""}. Cleavage there is rare, but if it happens it hits a coding sequence \u2014 and a paralogue edited alongside the target ruins any comparison between the two.`);

  /* Zero and one mismatch are not the same thing as two, and the sentence used
     to lump all three together as "a cut there is expected". Reported on
     a real run: CFD 93, MIT 86, and three sites at TWO mismatches -
     called unusable, which the numbers do not support. A site at 0 or 1
     mismatch is cut, near enough. At 2 it depends entirely on WHERE the
     mismatches fall, which is exactly what CFD weighs and a raw count does
     not. When the two disagree the honest move is to say so, not to pick one. */
  const sure=mm?(mm[0]||0)+(mm[1]||0):null;
  const two=mm?(mm[2]||0):null;

  if(cfd==null&&!mm) return {level:"warn",
    lead:fr?"Guide trouv\u00e9 dans le fichier CRISPOR, mais aucune colonne de sp\u00e9cificit\u00e9 n'y a \u00e9t\u00e9 reconnue."
          :"Guide found in the CRISPOR file, but no specificity column was recognised in it.",
    html:(fr
    ? `<b>Guide trouv\u00e9 dans le fichier</b>, mais aucune colonne de sp\u00e9cificit\u00e9 n'y a \u00e9t\u00e9 reconnue. Chargez aussi le fichier Off-targets : lui seul porte la ventilation par d\u00e9sappariement.`
    : `<b>Guide found in the file</b>, but no specificity column was recognised in it. Load the Off-targets file as well: only it carries the per-mismatch breakdown.`)};
  if(sure!=null&&sure>0) return {level:"fail",
    lead:fr?`CRISPOR\u00a0: ${sure} site${sure>1?"s":""} ailleurs dans le g\u00e9nome \u00e0 z\u00e9ro ou un d\u00e9sappariement. D\u00e9tail sous le tableau.`
          :`CRISPOR: ${sure} site${sure>1?"s":""} elsewhere in the genome at zero or one mismatch. Detail below the table.`,
    html:(fr
    ? `<b>Inutilisable tel quel.</b> ${sure} site${sure>1?"s":""} ailleurs dans le g\u00e9nome \u00e0 z\u00e9ro ou un d\u00e9sappariement : la coupure y est aussi probable que sur la cible.`
    : `<b>Unusable as is.</b> ${sure} site${sure>1?"s":""} elsewhere in the genome at zero or one mismatch: a cut there is as likely as on target.`)+read+exTail};

  if(cfd!=null&&cfd<CFD_MIN) return {level:"fail",
    lead:fr?`CRISPOR\u00a0: score CFD de ${cfd}, sous le seuil de ${CFD_MIN} retenu ici. D\u00e9tail sous le tableau.`
          :`CRISPOR: CFD score of ${cfd}, below the ${CFD_MIN} floor used here. Detail below the table.`,
    html:(fr
    ? `<b>Sp\u00e9cificit\u00e9 insuffisante.</b> Le score ${CFDT} est sous le seuil de ${CFD_MIN} retenu ici, m\u00eame sans site tr\u00e8s proche : l'activit\u00e9 hors cible se r\u00e9partit sur beaucoup de sites.`
    : `<b>Specificity too low.</b> The ${CFDT} score is below the ${CFD_MIN} floor used here, even with no very near site: off-target activity is spread over many sites.`)+read+exTail};

  /* The mismatch counts come from the Off-targets file. A real CRISPOR Guides
     TSV carries offtargetCount as a single total, so r.mm stays null and this
     function used to fall through to "pass" - announcing "aucun site \u00e0 moins de
     trois d\u00e9sappariements" about data it had never read. The drop zone a few
     lines above says the opposite in the same breath: "Sans lui, le verdict ne
     pourra pas compter les sites \u00e0 z\u00e9ro, un et deux m\u00e9sappariements." The page
     contradicted itself, and the gate added today made this the FIRST verdict
     a reader ever sees on this tab. Same defect as the CFD one below it, on a
     different field: a value that was never read is not a value that passed. */
  if(!mm) return {level:"warn",
    /* The total goes here too. This line lands in the Conclusion list, a
       different block from the paragraph below, and it is the one a reader
       scans first - "161 off-targets" is a reason to go and fetch the second
       file; "the counts were not read" is a fact about the software. */
    lead:fr?`CRISPOR\u00a0: ${offTotal!=null?`${offTotal} off-target${offTotal>1?"s":""} au total, mais s`:"s"}ans le fichier Off-targets, combien tombent \u00e0 z\u00e9ro, un ou deux d\u00e9sappariements reste inconnu.`
          :`CRISPOR: ${offTotal!=null?`${offTotal} off-target${offTotal>1?"s":""} in total, but w`:"W"}ithout the Off-targets file, how many fall at zero, one or two mismatches is unknown.`,
    html:(fr
    ? `<b>Sp\u00e9cificit\u00e9 v\u00e9rifi\u00e9e \u00e0 moiti\u00e9.</b> Le ${CFDT} est lu${cfd!=null&&cfd>=CFD_MIN?` et passe le seuil de ${CFD_MIN}`:""}, mais le fichier Off-targets manque\u00a0: ${offTotal!=null?`CRISPOR en annonce <b>${offTotal}</b> au total et ce fichier n'en dit pas plus \u2014 combien tombent \u00e0 z\u00e9ro, un ou deux d\u00e9sappariements reste inconnu`:`le nombre de sites \u00e0 z\u00e9ro, un et deux d\u00e9sappariements n'a pas \u00e9t\u00e9 lu`}. Un ${CFDT} \u00e9lev\u00e9 dit \u00ab peu d'activit\u00e9 hors cible au total \u00bb, pas \u00ab aucun site proche \u00bb\u00a0\u2014 c'est pr\u00e9cis\u00e9ment ce que ce d\u00e9compte apporte.`
    : `<b>Specificity half checked.</b> The ${CFDT} has been read${cfd!=null&&cfd>=CFD_MIN?` and clears the ${CFD_MIN} floor`:""}, but the Off-targets file is missing: ${offTotal!=null?`CRISPOR reports <b>${offTotal}</b> of them in total and this file says no more \u2014 how many fall at zero, one or two mismatches is unknown`:`the number of sites at zero, one and two mismatches has not been read`}. A high ${CFDT} says "little off-target activity in total", not "no near site" \u2014 which is exactly what that count adds.`)+read};

  /* "The count and the model disagree" needs a MODEL. This branch interpolated
     ${cfd} and concluded "off-target activity is low" without checking that a
     CFD had been read at all - and `loaded` is set by either file, so a reader
     who drops only the Off-targets one, which the second zone explicitly
     invites, was told "a CFD of undefined" and then handed the conclusion
     anyway. The same defect the two branches below it had already been fixed
     for, on the same field. Found by an outside review. */
  if(two!=null&&two>0&&cfd==null) return {level:"warn",
    lead:fr?`CRISPOR\u00a0: ${two} site${two>1?"s":""} \u00e0 deux d\u00e9sappariements, et aucun ${""}CFD pour les peser \u2014 chargez aussi le fichier Guides.`
          :`CRISPOR: ${two} site${two>1?"s":""} at two mismatches, and no CFD to weigh them \u2014 load the Guides file as well.`,
    html:(fr
    ? `<b>Des sites proches, et rien pour les peser.</b> ${two} site${two>1?"s":""} \u00e0 deux d\u00e9sappariements. Le ${CFDT} n'a pas \u00e9t\u00e9 lu : il vient du fichier Guides, et seul le fichier Off-targets a \u00e9t\u00e9 charg\u00e9. Le d\u00e9compte traite tous les sites \u00e0 deux d\u00e9sappariements \u00e0 l'identique ; c'est pr\u00e9cis\u00e9ment ce que le ${CFDT} corrige, en pesant la position et la nature de chaque d\u00e9sappariement. Chargez le fichier Guides, ou s\u00e9quencez ces ${two} site${two>1?"s":""}.`
    : `<b>Near sites, and nothing to weigh them with.</b> ${two} site${two>1?"s":""} at two mismatches. The ${CFDT} has not been read: it comes from the Guides file, and only the Off-targets file was loaded. The count treats every two-mismatch site alike, which is exactly what ${CFDT} corrects, by weighing where each mismatch falls and what it is. Load the Guides file, or sequence those ${two} site${two>1?"s":""}.`)+read+exTail};

  if(two!=null&&two>0) return {level:"warn",
    lead:fr?`CRISPOR\u00a0: ${two} site${two>1?"s":""} \u00e0 deux d\u00e9sappariements, mais un CFD de ${cfd}. Le d\u00e9compte et le mod\u00e8le ne disent pas la m\u00eame chose \u2014 d\u00e9tail sous le tableau.`
          :`CRISPOR: ${two} site${two>1?"s":""} at two mismatches, but a CFD of ${cfd}. The count and the model disagree \u2014 detail below the table.`,
    html:(fr
    ? `<b>\u00c0 trancher exp\u00e9rimentalement.</b> ${two} site${two>1?"s":""} \u00e0 deux d\u00e9sappariements, mais un ${CFDT} de ${cfd} : le d\u00e9compte et le mod\u00e8le ne disent pas la m\u00eame chose. Le d\u00e9compte traite tous les sites \u00e0 deux d\u00e9sappariements \u00e0 l'identique ; le ${CFDT} p\u00e8se la position et la nature de chaque d\u00e9sappariement, et conclut ici \u00e0 une activit\u00e9 hors cible faible. La r\u00e8gle de s\u00e9lection de l'onglet Design \u00e9carterait ce guide, parce qu'elle choisit parmi des dizaines de candidats ; vous, vous avez celui-ci en main. Le d\u00e9partage se fait en s\u00e9quen\u00e7ant ces ${two} site${two>1?"s":""}.`
    : `<b>To be settled at the bench.</b> ${two} site${two>1?"s":""} at two mismatches, but a ${CFDT} of ${cfd}: the count and the model disagree. The count treats every two-mismatch site alike; ${CFDT} weighs where each mismatch falls and what it is, and here concludes off-target activity is low. The Design tab's selection rule would set this guide aside, because it is choosing among dozens of candidates; you have this one in hand. Sequencing those ${two} site${two>1?"s":""} settles it.`)+read+exTail};

  if(ex) return {level:"warn",
    lead:fr?`CRISPOR\u00a0: rien \u00e0 moins de trois d\u00e9sappariements, mais ${ot.exonN} site${ot.exonN>1?"s":""} hors cible tombe${ot.exonN>1?"nt":""} dans un exon${exW?`, le pire scor\u00e9 ${exW}`:""}. D\u00e9tail sous le tableau.`
          :`CRISPOR: nothing below three mismatches, but ${ot.exonN} off-target site${ot.exonN>1?"s":""} fall${ot.exonN>1?"":"s"} inside an exon${exW?`, the worst scoring ${exW}`:""}. Detail below the table.`,
    html:(fr
    ? `<b>Propre, \u00e0 une r\u00e9serve pr\u00e8s.</b> Rien \u00e0 moins de trois d\u00e9sappariements${cfd!=null?` et le ${CFDT} passe le seuil de ${CFD_MIN}`:`\u00a0; le ${CFDT} n\u2019a pas \u00e9t\u00e9 lu`}.`
    : `<b>Clean, with one reservation.</b> Nothing below three mismatches${cfd!=null?` and the ${CFDT} clears the ${CFD_MIN} floor`:`; the ${CFDT} was not read`}.`)+read+exTail};



  return {level:"pass",
    /* The CFD clause only when there IS a CFD. It comes from the Guides
       file, and `loaded` is set by either file, so a reader who drops only
       the Off-targets one - which the second zone explicitly invites - used
       to be told "CFD de undefined" and, in the note below, that a score
       that was never read "passes the floor". */
    lead:fr?`Sp\u00e9cificit\u00e9 v\u00e9rifi\u00e9e sur CRISPOR\u00a0: aucun site \u00e0 moins de trois d\u00e9sappariements${cfd!=null?`, CFD de ${cfd}`:""}.`
          :`Specificity checked on CRISPOR: no site below three mismatches${cfd!=null?`, CFD of ${cfd}`:""}.`,
    html:(fr
    ? `<b>Sp\u00e9cificit\u00e9 satisfaisante.</b> Aucun site \u00e0 moins de trois d\u00e9sappariements${cfd!=null?`, et le ${CFDT} passe le seuil de ${CFD_MIN}`:`. Le ${CFDT} n\u2019a pas \u00e9t\u00e9 lu\u00a0: chargez aussi le fichier Guides`}.`
    : `<b>Specificity is good.</b> No site below three mismatches${cfd!=null?`, and the ${CFDT} clears the ${CFD_MIN} floor`:`. The ${CFDT} was not read: load the Guides file as well`}.`)+read};
}

/* The assembly box, which used to be shown on every guide check whatever the
   state. It read as an alarm and nothing was wrong - a warning that is always
   up is a warning nobody reads, and it sat in amber above a panel that had
   not been given a single file yet.

   It has three jobs, not one, and only the third is a warning:
     - no file yet: an INSTRUCTION for when the reader gets to CRISPOR;
     - a file whose header says hg38 and a locus that overlaps: we checked, so
       say we checked and stop asking;
     - a file with no "# Genome" or "# Position" header at all: we could NOT
       check. Hiding the box here would claim a verification that never
       happened, because metaMismatch answers null both when the file matches
       and when there is nothing in it to match against.
   A mismatching file never reaches this function: it is refused on load with
   a message naming what it describes. */
export function assemblyWords(spec,want,fr){
  const sp=spec||null, g=want&&want.species, loc=want&&want.locus;
  if(!sp||!sp.loaded) return {warn:false, instruction:true, html:fr
    ? `Quand vous serez sur CRISPOR, v\u00e9rifiez qu'il indique bien <b>${g}</b> et un locus proche de <b>${loc}</b>. Un r\u00e9sultat calcul\u00e9 sur un autre assemblage ne concerne pas ce guide : les coordonn\u00e9es diff\u00e8rent de plusieurs centaines de milliers de bases.`
    : `Once on CRISPOR, check that it shows <b>${g}</b> and a locus close to <b>${loc}</b>. A result computed on another assembly does not describe this guide: coordinates differ by hundreds of thousands of bases.`};
  const c=sp.checked||{};
  /* Say WHICH of the two was checked. The branch fired on either and then
     printed "the right genome" whatever c.genome said, so a file carrying a
     # Position line and no # Genome was reported as "Assembly checked. The
     file header states the right genome" - a verification that never
     happened, about the one thing this box exists to verify. An overlapping
     coordinate string cannot establish its assembly: the same chr1:100-200
     exists in hg19 and hg38 and means different bases. Found by an outside
     review. Three cases, three sentences, and the locus-only one keeps the
     instruction to go and look. */
  if(c.genome||c.locus) return {warn:!c.genome, html:fr
    ? (c.genome&&c.locus
        ? `<b>Assemblage v\u00e9rifi\u00e9.</b> L'en-t\u00eate du fichier annonce <b>${g}</b> et un locus qui recouvre ce guide.`
      : c.genome
        ? `<b>Assemblage v\u00e9rifi\u00e9.</b> L'en-t\u00eate du fichier annonce <b>${g}</b>. Il ne porte pas de ligne <code>#&nbsp;Position</code>, donc le locus n'a pas pu \u00eatre compar\u00e9 \u2014 mais l'assemblage, lui, est le bon.`
        : `<b>Locus v\u00e9rifi\u00e9, assemblage non.</b> L'en-t\u00eate annonce un locus qui recouvre ce guide, mais aucune ligne <code>#&nbsp;Genome</code> : rien ici ne dit sur quel assemblage le calcul a tourn\u00e9, et les m\u00eames coordonn\u00e9es existent dans hg19 et dans hg38 en d\u00e9signant d'autres bases. V\u00e9rifiez sur la page CRISPOR qu'il s'agit bien de <b>${g}</b>.`)
    : (c.genome&&c.locus
        ? `<b>Assembly checked.</b> The file header states <b>${g}</b> and a locus that overlaps this guide.`
      : c.genome
        ? `<b>Assembly checked.</b> The file header states <b>${g}</b>. It carries no <code>#&nbsp;Position</code> line, so the locus could not be compared \u2014 but the assembly is the right one.`
        : `<b>Locus checked, assembly not.</b> The header states a locus that overlaps this guide, but carries no <code>#&nbsp;Genome</code> line: nothing here says which assembly the run used, and the same coordinates exist in hg19 and in hg38 naming different bases. Check on the CRISPOR page that it is <b>${g}</b>.`)};
  return {warn:true, html:fr
    ? `<b>Assemblage non v\u00e9rifiable.</b> Ce fichier ne porte ni ligne <code>#&nbsp;Genome</code> ni ligne <code>#&nbsp;Position</code>, donc rien ici n'a pu confirmer qu'il a \u00e9t\u00e9 calcul\u00e9 sur <b>${g}</b> ni sur un locus proche de <b>${loc}</b>. V\u00e9rifiez-le sur la page CRISPOR : un r\u00e9sultat issu d'un autre assemblage ne concerne pas ce guide.`
    : `<b>Assembly could not be checked.</b> This file carries neither a <code>#&nbsp;Genome</code> nor a <code>#&nbsp;Position</code> line, so nothing here could confirm it was computed on <b>${g}</b>, or on a locus close to <b>${loc}</b>. Check it on the CRISPOR page: a result from another assembly does not describe this guide.`};
}

export const coord=n=>Number(n).toLocaleString("en-US");
export const qty=n=>Number(n).toLocaleString(S.lang==="fr"?"fr-FR":"en-US");

/* A count inside a dictionary entry that is ENGLISH by construction. qty()
   reads S.lang, which is right for anything rendered on demand and wrong for
   anything built once: METHOD_EN in js/core/tips.js is a plain object of
   template strings evaluated at module load, when S.lang is still its initial
   "fr", so a qty() there froze in French grouping and the English Method page
   printed "18 568" instead of "18,568". The tooltip entries that call qty()
   are functions and are evaluated at render time, which is why they were
   fine. Defined here, beside qty() and coord(), because this is the one file
   allowed to name a locale. */
export const qtyEn=n=>Number(n).toLocaleString("en-US");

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
