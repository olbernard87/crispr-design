import {$} from "./dom.js";
import {L} from "./i18n.js";
import {S} from "./state.js";
import {renderLiterature} from "../data/literature.js";
import {renderBase} from "../tabs/base.js";
import {renderExcision} from "../tabs/excision.js";
import {renderPrime} from "../tabs/prime.js";
import {renderPrimers} from "../tabs/primers.js";
import {renderQpcr} from "../tabs/qpcr.js";
import {renderCrispor, renderExons, renderFinal, renderGateTable, renderGuides} from "../ui/render.js";

const TIP={
 "c.gene":{fr:"Symbole officiel du gène : HGNC pour l'humain, MGI pour la souris, RGD pour le rat. Exemples : GSDMD, IFT88, CASP4.",
           en:"Official gene symbol: HGNC for human, MGI for mouse, RGD for rat. Examples: GSDMD, IFT88, CASP4."},
 "c.species":{fr:"Génome de référence utilisé pour les coordonnées, la séquence et, plus tard, la recherche d'off-targets.",
              en:"Reference genome used for coordinates, sequence and, later, the off-target search."},
 "c.deliv":{fr:"RNP : sgRNA synthétique nucléofecté, aucune contrainte sur la première base. U6 : expression depuis un plasmide ou un lentivirus — le guide doit commencer par un G et ne doit pas contenir TTTT, qui termine la transcription Pol-III.",
            en:"RNP: synthetic sgRNA, nucleofected, no constraint on the first base. U6: expression from a plasmid or lentivirus — the guide must start with a G and must not contain TTTT, which terminates Pol-III transcription."},
 "c.nuc":{fr:"Le choix de la nucléase décide quels sites existent, pas seulement leur score. SpCas9 (NGG) couvre le plus de cibles documentées. Les variants haute fidélité réduisent les off-targets au prix d'un peu d'activité. SpG (NGN) et SpRY (NRN) relâchent le PAM et atteignent des régions riches en A/T où NGG ne trouve rien, mais leur spécificité est moindre. SaCas9 et SaCas9-KKH sont assez compacts pour tenir dans un AAV avec leur promoteur. Cas12a lit un PAM TTTV placé en 5′, coupe loin du PAM en laissant des extrémités cohésives de 5 nt, et son ARN guide n'est pas soumis à la contrainte du G initial. Ce choix change aussi l'enzyme à sélectionner dans CRISPOR.",
          en:"The nuclease decides which sites exist at all, not just how they score. SpCas9 (NGG) covers the most documented targets. High-fidelity variants cut off-targets at some cost in activity. SpG (NGN) and SpRY (NRN) relax the PAM and reach A/T-rich regions where NGG finds nothing, at the price of specificity. SaCas9 and SaCas9-KKH are compact enough to fit in an AAV together with their promoter. Cas12a reads a TTTV PAM placed 5′, cuts far from the PAM leaving 5 nt cohesive ends, and its guide RNA is not subject to the initial-G constraint. This choice also changes which enzyme to select in CRISPOR."},
 "c.cells":{fr:"Sur des cellules primaires de plusieurs donneurs, un guide chevauchant un SNP commun peut fonctionner chez l'un et échouer chez l'autre. CRISPOR signale ces chevauchements.",
            en:"In primary cells from several donors, a guide overlapping a common SNP can work in one and fail in another. CRISPOR flags such overlaps."},
 "r.gene":{fr:"Gène où le spacer a été retrouvé, et brin génomique qu'il occupe. « Sens » ou « antisens » indique s'il suit l'orientation de transcription du gène — sans conséquence sur l'efficacité : Cas9 coupe les deux brins de l'ADN.",
           en:"Gene where the spacer was found, and the genomic strand it occupies. “Sense” or “antisense” says whether it follows the gene's transcription direction — with no bearing on efficiency: Cas9 cuts both DNA strands."},
 "r.pos":{fr:"Coordonnées génomiques du protospacer de 20 nt, en 1-based, sur l'assemblage choisi. Ces positions changent d'un assemblage à l'autre : hg19 et hg38 diffèrent de centaines de milliers de bases sur un même gène.",
          en:"Genomic coordinates of the 20 nt protospacer, 1-based, on the chosen assembly. These positions differ between assemblies: hg19 and hg38 differ by hundreds of thousands of bases on the same gene."},
 "r.pam":{fr:"PAM réellement présent dans le génome juste après le protospacer, et non celui que vous auriez saisi. Sans motif NGG, SpCas9 ne reconnaît pas la cible et ne coupe pas, quels que soient les autres critères.",
          en:"The PAM actually present in the genome just after the protospacer, not the one you may have typed. Without an NGG motif SpCas9 does not recognise the target and does not cut, whatever the other criteria say."},
 "r.cut":{fr:"Position de la cassure double brin. C'est autour d'elle que se forment les indels, et c'est elle qui détermine l'exon touché. Chez les Cas9 elle est 3 paires de bases en amont du PAM et franche ; chez Cas12a elle est distale et décalée, ce qui laisse des extrémités cohésives.",
          en:"Position of the double-strand break. Indels form around it, and it determines which exon is hit. For the Cas9 enzymes it sits 3 base pairs upstream of the PAM and is blunt; for Cas12a it is distal and staggered, leaving cohesive ends."},
 "r.exon":{fr:"Exon contenant le site de coupure, sa constitutivité, sa position dans la CDS et le test de longueur non multiple de 3. Un indel hors exon codant ne produit aucun décalage du cadre de lecture, donc aucun knock-out par frameshift.",
           en:"Exon containing the cut site, its constitutivity, its CDS position and the not-a-multiple-of-3 test. An indel outside a coding exon produces no frameshift, hence no frameshift knockout."},
 "r.gc":{fr:"Proportion de G et de C dans les 20 nt. En dessous de 35 % l'hybridation est trop faible, au-dessus de 75 % le guide s'hybride trop facilement, y compris hors cible. Les valeurs extrêmes de la fourchette restent acceptables mais fragilisent le design.",
         en:"Proportion of G and C across the 20 nt. Below 35% hybridisation is too weak, above 75% the guide hybridises too readily, off target included. Values at the edges of the range remain acceptable but weaken the design."},
 "r.tttt":{fr:"Quatre T consécutifs terminent la transcription par l'ARN polymérase III. Sous promoteur U6, le guide serait tronqué et inactif. En RNP avec un sgRNA synthétique, ce motif est sans effet.",
           en:"Four consecutive T's terminate transcription by RNA polymerase III. Under a U6 promoter the guide would be truncated and inactive. With synthetic sgRNA in RNP, the motif has no effect."},
 "r.first":{fr:"L'ARN polymérase III démarre mal si la première base n'est pas une guanine. Ajouter un G en 5′ donne un guide de 21 nt, toléré et couramment utilisé. En RNP synthétique, la contrainte n'existe pas.",
            en:"RNA polymerase III initiates poorly when the first base is not a guanine. Prepending a G gives a 21 nt guide, tolerated and commonly used. With synthetic RNP the constraint does not exist."},
 "r.oof":{fr:"Score out-of-frame de Bae : part des délétions prédites par microhomologie qui décalent le cadre de lecture. Un score bas signifie qu'une coupure efficace produira surtout des délétions en phase, donc une protéine amputée mais potentiellement fonctionnelle. Au-dessus de 60 c'est bon, en dessous de 40 c'est un vrai risque d'échec du knock-out.",
          en:"Bae out-of-frame score: the share of microhomology-predicted deletions that shift the reading frame. A low score means an efficient cut will mostly yield in-frame deletions, hence a shortened but potentially functional protein. Above 60 is good, below 40 is a real risk of knockout failure."},
 "b.strat":{fr:"iSTOP convertit un codon CAA, CAG ou CGA en codon stop, ou édite le brin antisens d'un codon TGG. Le stop est permanent et déterministe. La destruction d'un site d'épissage est moins sûre : la cellule peut recourir à un site cryptique ou sauter l'exon en conservant le cadre.",
            en:"iSTOP turns a CAA, CAG or CGA codon into a stop codon, or edits the antisense strand of a TGG codon. The stop is permanent and deterministic. Destroying a splice site is less certain: the cell may use a cryptic site or skip the exon in frame."},
 "b.editor":{fr:"CBE convertit C en T, ABE convertit A en G. Seul le CBE peut créer un codon stop. Les deux peuvent détruire un site d'épissage, le CBE en attaquant le G du donneur GT par le brin antisens, l'ABE en attaquant le A de l'accepteur AG.",
             en:"A CBE converts C to T, an ABE converts A to G. Only the CBE can create a stop codon. Both can destroy a splice site, the CBE by hitting the G of the GT donor from the antisense strand, the ABE by hitting the A of the AG acceptor."},
 "b.pam":{fr:"L'édition de base impose une contrainte bien plus dure que la coupure : la base à convertir doit tomber dans une fenêtre de quelques nucléotides, ce qui fixe la position du PAM au nucléotide près. Élargir le PAM avec SpG (NG) ou SpRY (NRN) est souvent le seul moyen d'atteindre une cible, au prix d'une spécificité moindre.",
          en:"Base editing imposes a far harsher constraint than cutting: the base to convert must fall inside a window of a few nucleotides, which fixes the PAM position to the nucleotide. Relaxing the PAM with SpG (NG) or SpRY (NRN) is often the only way to reach a target, at the cost of specificity."},
 "g.nucscan":{fr:"Le même exon scanné avec les sept nucléases du catalogue. « Sites » compte tous les protospacers trouvés, « Retenus » ceux qui passent les critères éliminatoires (GC entre 35 et 75 %, pas de TTTT). Les écarts viennent de la composition de la séquence, pas de la qualité de l'enzyme : un exon riche en G/C est plein de PAM NGG et presque vide de TTTV, et l'inverse est vrai dans l'ADN riche en A/T. Un chiffre élevé n'est pas un argument en soi — au-delà de trois ou quatre bons guides, c'est la spécificité qui décide.",
              en:"The same exon scanned with all seven nucleases in the catalogue. “Sites” counts every protospacer found, “Kept” those passing the gates (GC between 35 and 75 %, no TTTT). The differences come from sequence composition, not enzyme quality: a G/C-rich exon is full of NGG PAMs and nearly empty of TTTV, and the reverse holds in A/T-rich DNA. A high count is not an argument by itself — past three or four good guides, specificity decides."},
 "g.pam2":{fr:"Le PAM n'est pas commandé : c'est du contexte génomique que la nucléase lit à côté du protospacer. Chez les Cas9 il suit le spacer en 3′ ; chez Cas12a il le précède en 5′. Le coller au spacer dans la commande est l'erreur la plus fréquente.",
           en:"The PAM is not ordered: it is genomic context the nuclease reads next to the protospacer. For the Cas9 enzymes it follows the spacer at the 3′ end; for Cas12a it precedes it at the 5′ end. Pasting it onto the spacer in the order form is the most common mistake."},
 "f.handoff":{fr:"Envoie ce guide vers l'onglet de validation correspondant : « Sanger » pour les amorces PCR qui encadrent la coupure, à lire par ICE ou TIDE, « qPCR » pour les amorces RT-qPCR qui mesurent l'extinction du transcrit. Le gène, l'espèce et l'annotation déjà choisis sont repris, et la conception démarre seule — rien à recopier à la main, c'est là que les erreurs de transcription se glissent.",
              en:"Sends this guide to the matching validation tab: “Sanger” for the PCR primers that bracket the cut, to be read by ICE or TIDE, “qPCR” for the RT-qPCR primers that measure transcript knockdown. The gene, species and annotation already chosen are carried over and the design starts on its own — nothing to retype, which is where transcription errors creep in."},
 "g.map":{fr:"En haut, le modèle du gène : chaque bloc est un exon, les blocs fins sont non codants, et la flèche donne le sens de lecture. L'exon ciblé est en couleur, l'exon recommandé est entouré en pointillés. Cliquez un bloc pour cibler cet exon. En bas, le même exon à l'échelle réelle avec 50 pb de marge : chaque trait est un site de coupure, au-dessus pour le brin +, en dessous pour le brin −. Les traits épais surmontés d'un point sont les guides retenus au classement final.",
          en:"On top, the gene model: each block is an exon, thin blocks are non-coding, and the arrow gives the direction of transcription. The target exon is coloured, the recommended exon is outlined with dashes. Click a block to target that exon. Below, the same exon at true scale with 50 bp of margin: each tick is a cut site, above for the + strand, below for the − strand. Thick ticks topped with a dot are the guides kept in the final ranking."},
 "ex.how":{fr:"Aucun catalogue ne désigne de transcrit représentatif pour ce gène, donc le site a retenu celui dont la séquence codante est la plus longue. C'est le dernier recours : MANE Select n'existe que pour l'humain, Ensembl_canonical couvre la souris, RefSeq Select couvre l'humain et la souris, et le rat n'a aucun des trois. Vérifiez la numérotation des exons et les coordonnées c. avant de commander, elles dépendent entièrement de ce choix.",
          en:"No catalogue names a representative transcript for this gene, so the site kept the one with the longest coding sequence. That is the last resort: MANE Select is human-only, Ensembl_canonical covers mouse, RefSeq Select covers human and mouse, and rat has none of the three. Check the exon numbering and the c. coordinates before ordering anything — they depend entirely on this choice."},
 "x.edit":{fr:"La mutation à écrire, en nomenclature HGVS sur le transcrit de référence. c.400G>A substitue le nucléotide 400 du CDS ; p.R133H désigne l'acide aminé 133 et le site choisit le codon minimal ; c.400_401insATG insère, c.400_405del supprime. Le site vérifie que la base ou l'acide aminé de départ correspond vraiment à la séquence génomique : une erreur de numérotation est signalée au lieu d'être propagée.",
           en:"The mutation to write, in HGVS nomenclature on the reference transcript. c.400G>A substitutes CDS nucleotide 400; p.R133H names amino acid 133 and the site picks the minimal codon change; c.400_401insATG inserts, c.400_405del deletes. The site checks that the starting base or amino acid really matches the genomic sequence: a numbering error is reported instead of propagated."},
 "x.sys":{fr:"PE2 n'utilise que le pegRNA : c'est la version la plus propre, aucune coupure du brin non édité, mais l'efficacité est la plus basse. PE3 ajoute un sgRNA qui entaille le brin opposé pour pousser la cellule à réparer en faveur de l'édition ; l'efficacité monte nettement, au prix de quelques indels au site. PE3b, proposé automatiquement quand la géométrie le permet, n'entaille qu'après l'édition installée et ramène les indels près du niveau de PE2.",
          en:"PE2 uses the pegRNA alone: the cleanest version, no nick on the unedited strand, but the lowest efficiency. PE3 adds an sgRNA that nicks the opposite strand to push the cell to repair in favour of the edit; efficiency rises markedly, at the cost of some indels at the site. PE3b, offered automatically when the geometry allows, only nicks once the edit is installed and brings indels back near PE2 levels."},
 "e.exon":{fr:"Numéro de l'exon à supprimer, dans le transcrit de référence affiché par l'onglet Design. Laissez vide pour que le site prenne l'exon le mieux noté. Le premier et le dernier exon sont exclus : il leur manque un intron encadrant.",
           en:"Number of the exon to remove, in the reference transcript shown by the Design tab. Leave blank for the best-scoring exon. The first and last exons are excluded: they lack a flanking intron."},
 "q.chem":{fr:"SYBR Green : le site dessine lui-même les amorces, c'est la voie la moins chère et la plus souple, mais la spécificité repose entièrement sur elles — courbe de fusion obligatoire. Sonde d'hydrolyse type TaqMan : le site ne peut pas la concevoir, ces assays sont des produits catalogue aux séquences propriétaires. Il vous indique alors quelles jonctions exon-exon sont acceptables pour votre coupure.",
           en:"SYBR Green: the site designs the primers itself, the cheapest and most flexible route, but specificity rests entirely on them — a melt curve is mandatory. Hydrolysis probe such as TaqMan: the site cannot design one, those assays are catalogue products with proprietary sequences. It then tells you which exon-exon junctions are acceptable for your cut."},
 "q.vendor":{fr:"Catalogue vers lequel le lien de recherche pointe. Seuls les fournisseurs dont l'URL de recherche a été testée figurent ici : Bio-Rad et IDT en sont absents faute d'avoir pu vérifier la leur. Le site n'interroge aucun catalogue en direct, il pré-remplit la recherche.",
             en:"Catalogue the search link points to. Only vendors whose search URL was tested appear here: Bio-Rad and IDT are absent for lack of a verified one. The site queries no catalogue live, it pre-fills the search."},
 "p.pol":{fr:"Détermine la température d'hybridation conseillée : Q5 travaille à Tm la plus basse + 3 °C, Phusion à + 1 °C. Les deux sont haute fidélité, obligatoires ici — une polymérase Taq introduirait ses propres erreurs dans la trace Sanger et fausserait le calcul d'indels.",
          en:"Sets the recommended annealing temperature: Q5 runs at the lower Tm + 3 °C, Phusion at + 1 °C. Both are high-fidelity, which is required here — a Taq polymerase would add its own errors to the Sanger trace and distort the indel calculation."},
 "c.rev":{fr:"Spacer de 20 nucléotides, avec ou sans son PAM : les trois bases en trop sont ignorées, et comparées à ce que porte réellement le génome. La recherche se fait sur les deux brins, dans le locus du gène saisi à l'étape 1 étendu de 2 kb. Elle ne couvre pas le reste du génome : BLAT refuse les requêtes cross-origin, donc l'unicité d'un guide ne peut être établie que par CRISPOR.",
          en:"A 20-nucleotide spacer, with or without its PAM: the three extra bases are ignored, and compared against what the genome actually carries. The search runs on both strands, within the locus of the gene entered in step 1 extended by 2 kb. It does not cover the rest of the genome: BLAT refuses cross-origin requests, so a guide's uniqueness can only be established by CRISPOR."},
 "c.annot":{fr:"Catalogue de transcrits servant de référence. GENCODE est inclusif : il ajoute les isoformes reconstruites automatiquement à partir de RNA-seq, et surestime plutôt la diversité réelle. RefSeq Curated ne garde que ce qu'un annotateur a validé, et la sous-estime. Le choix change le transcrit de référence, la numérotation des exons et la constitutivité — donc l'exon ciblé. Il ne change ni les guides ni leurs off-targets.",
            en:"Transcript catalogue used as reference. GENCODE is inclusive: it adds isoforms reconstructed automatically from RNA-seq and tends to overstate real diversity. RefSeq Curated keeps only what an annotator validated, and understates it. The choice changes the reference transcript, exon numbering and constitutivity — hence the targeted exon. It changes neither the guides nor their off-targets."},
 "c.nkeep":{fr:"Nombre de guides retenus dans le fichier Excel. Trois au minimum : les prédicteurs d'efficacité ne corrèlent qu'autour de 0,4 avec le clivage réel, donc un seul guide est un pari.",
            en:"Number of guides kept in the Excel file. Three at least: efficiency predictors correlate only around 0.4 with real cleavage, so a single guide is a gamble."},

 "ex.reco":{fr:"Exon recommandé : le mieux noté de ce gène, sélectionné d'office au départ. Il le reste même si vous en ciblez un autre, pour que vous sachiez toujours de quoi vous vous écartez. La recommandation repose sur la constitutivité, la longueur et la position dans la CDS — pas sur le nombre de guides qu'on y trouvera.",
            en:"Recommended exon: the best-scoring one for this gene, selected by default. It stays marked even if you target another, so you always know what you are departing from. The recommendation rests on constitutivity, length and CDS position — not on how many guides will be found there."},
 "ex.src":{fr:"Catalogue d'annotation utilisé comme dénominateur. GENCODE recense beaucoup plus d'isoformes que RefSeq Curated (20 contre 2 pour GSDMD) : seuls les transcrits protéine-codants sont comptés, les retained-intron et non-stop-decay sont exclus. Aucun catalogue ne dit quels isoformes sont réellement exprimés dans vos cellules.",
           en:"Annotation catalogue used as the denominator. GENCODE lists far more isoforms than RefSeq Curated (20 against 2 for GSDMD); only protein-coding transcripts are counted, retained-intron and non-stop-decay are excluded. No catalogue tells you which isoforms are actually expressed in your cells."},
 "ex.n":{fr:"Numéro de l'exon dans le transcrit de référence, dans le sens de lecture du gène. Le symbole ⌁ marque le dernier exon.",
         en:"Exon number in the reference transcript, in the gene's reading direction. The ⌁ symbol marks the last exon."},
 "ex.tx":{fr:"Nombre de transcrits codants contenant cet exon, sur le total analysé. Un exon absent de la moitié des transcrits laisse la moitié du gène intacte.",
          en:"Number of coding transcripts containing this exon, out of the total analysed. An exon absent from half the transcripts leaves half the gene intact."},
 "ex.len":{fr:"Longueur totale de l'exon en paires de bases, régions non traduites comprises.",
           en:"Total exon length in base pairs, untranslated regions included."},
 "ex.cds":{fr:"Part de l'exon réellement traduite en protéine. Un exon à 0 est entièrement en UTR : y couper ne change rien à la protéine.",
           en:"Portion of the exon actually translated into protein. An exon at 0 is entirely UTR: cutting there changes nothing about the protein."},
 "ex.pct":{fr:"Position du milieu de l'exon le long de la séquence codante. Trop près de 0 %, un ATG alternatif situé en aval peut relancer la traduction et produire une protéine tronquée mais active.",
           en:"Position of the exon's midpoint along the coding sequence. Too close to 0%, a downstream alternative ATG can restart translation and yield a truncated but active protein."},
 "ex.mod3":{fr:"La longueur codante n'est pas un multiple de 3. « non » signale un danger : si cet exon est sauté, la délétion reste dans le cadre de lecture et la protéine peut rester fonctionnelle.",
            en:"The coding length is not a multiple of 3. “no” flags a danger: if this exon is skipped, the deletion stays in frame and the protein may remain functional."},
 "ex.nmd":{fr:"Risque d'échappement au nonsense-mediated decay. Le dernier exon, et la fin de l'avant-dernier, donnent des transcrits stables malgré un codon stop prématuré : l'ARN n'est pas dégradé.",
           en:"Risk of escaping nonsense-mediated decay. The last exon, and the end of the penultimate one, yield stable transcripts despite a premature stop codon: the RNA is not degraded."},
 "ex.dom":{fr:"Éléments fonctionnels de la protéine codés par cet exon, d'après UniProt : domaines, répétitions, sites actifs, segments transmembranaires, sites de liaison. « après tout » signale un exon situé entièrement en aval du dernier élément annoté — y tronquer la protéine laisse sa machinerie intacte, donc son score est multiplié par 0,6. La colonne reste vide si UniProt ne correspond pas au transcrit de référence : mieux vaut ne rien dire que dire faux.",
          en:"Functional elements of the protein encoded by this exon, from UniProt: domains, repeats, active sites, transmembrane segments, binding sites. “after all” marks an exon lying entirely downstream of the last annotated element — truncating the protein there leaves its machinery intact, so its score is multiplied by 0.6. The column stays empty when UniProt does not match the reference transcript: better silent than wrong."},
 "ex.score":{fr:"Score de l'exon, borné entre 0,00 et 1,00 : 0,5 × constitutivité + 0,3 × (longueur codante non multiple de 3) + 0,2 × position dans la CDS. Atteindre 1,00 exige les trois à la fois — exon présent dans tous les transcrits, longueur non multiple de 3, et milieu situé entre 15 % et 55 % de la CDS. Un score de 0,00 signifie exon non codant, dernier exon, ou zone d'échappement au NMD : ces exons sont exclus d'office.",
             en:"Exon score, bounded between 0.00 and 1.00: 0.5 × constitutivity + 0.3 × (coding length not a multiple of 3) + 0.2 × CDS position. Reaching 1.00 requires all three at once — present in every transcript, length not a multiple of 3, and midpoint between 15% and 55% of the CDS. A score of 0.00 means a non-coding exon, the last exon, or the NMD-escape zone: those are excluded outright."},

 "g.n":{fr:"Rang de présélection, avant toute analyse off-target. Fondé uniquement sur le score out-of-frame et le GC — il changera après CRISPOR.",
        en:"Pre-selection rank, before any off-target analysis. Based only on the out-of-frame score and GC — it will change after CRISPOR."},
 "g.strand":{fr:"Brin du génome portant le protospacer. + pour le brin sens, − pour l'antisens. Les deux sont scannés : ignorer l'antisens ferait perdre la moitié des guides.",
             en:"Genome strand carrying the protospacer. + for the sense strand, − for the antisense. Both are scanned: ignoring the antisense would lose half the guides."},
 "g.spacer":{fr:"Les 20 nucléotides à commander. C'est cette séquence, et elle seule, qui entre dans votre crRNA. Un g minuscule en tête signale le G à ajouter pour l'expression sous U6.",
             en:"The 20 nucleotides to order. This sequence, and only this one, goes into your crRNA. A leading lowercase g marks the G to prepend for U6 expression."},
 "g.pam":{fr:"Motif NGG adjacent au protospacer. Cas9 le reconnaît sur le génome, mais il ne fait pas partie du guide : ne le commandez jamais. C'est la première cause de commande d'un 23-mer par erreur.",
          en:"NGG motif adjacent to the protospacer. Cas9 recognises it on the genome, but it is not part of the guide: never order it. It is the leading cause of accidentally ordering a 23-mer."},
 "g.gc":{fr:"Proportion de G et de C dans le spacer. En dehors de 35–75 %, le guide est écarté : trop bas il s'hybride mal, trop haut il s'hybride partout.",
         en:"Proportion of G and C in the spacer. Outside 35–75% the guide is dropped: too low it hybridises poorly, too high it hybridises everywhere."},
 "g.oof":{fr:"Score out-of-frame de Bae. Proportion des délétions prédites par microhomologie qui décalent le cadre de lecture. Plus il est haut, plus la coupure a de chances de donner un vrai knock-out plutôt qu'une délétion in-frame.",
          en:"Bae out-of-frame score. Proportion of microhomology-predicted deletions that shift the reading frame. The higher it is, the more likely the cut yields a real knockout rather than an in-frame deletion."},
 "g.cut":{fr:"Position génomique de la coupure, en coordonnées 1-based. Pour les Cas9, elle tombe 3 paires de bases en amont du PAM. Pour Cas12a le PAM est en 5′ et la coupure est distale, après la position 18 du protospacer, avec un décalage de 5 nt entre les deux brins.",
          en:"Genomic position of the cut, in 1-based coordinates. For the Cas9 enzymes it falls 3 base pairs upstream of the PAM. For Cas12a the PAM is 5′ and the cut is distal, after protospacer position 18, with a 5 nt stagger between the two strands."},
 "g.gates":{fr:"Critères éliminatoires calculables sans génome : TTTT, terminateur Pol-III, et GC hors bornes. « +G 5′ » n'est pas un rejet mais une consigne de commande.",
            en:"Gates computable without a genome: TTTT, the Pol-III terminator, and out-of-range GC. “+G 5′” is not a rejection but an ordering instruction."},

 "f.rank":{fr:"Rang final parmi les seuls guides ayant passé tous les critères éliminatoires, y compris la spécificité off-target.",
           en:"Final rank among only those guides that passed every gate, off-target specificity included."},
 "f.S":{fr:"Score final, borné entre 0 et 100, calculé pour tout guide présent dans le tableau CRISPOR — y compris ceux qui sont écartés, pour que vous voyiez ce qu'un critère éliminatoire vous a évité. S = 40 × RS2 + 25 × CFD + 20 × OOF + 10 × EXON + 5 × CONC, chaque terme normalisé entre 0 et 1. Les poids sont défendables, pas validés : traitez ce score comme un tri, pas comme une vérité.",
        en:"Final score, bounded between 0 and 100, computed for every guide present in the CRISPOR table — rejected ones included, so you can see what a gate spared you. S = 40 × RS2 + 25 × CFD + 20 × OOF + 10 × EXON + 5 × CONC, each term normalised between 0 and 1. The weights are defensible, not validated: treat the score as a sort, not as truth."},
 "f.rs2":{fr:"Score Doench 2016, dit Rule Set 2, rendu par CRISPOR. Prédit l'activité de coupure. Entraîné sur des cribles lentiviraux U6 : il ne se transpose pas à la transcription in vitro.",
          en:"Doench 2016 score, known as Rule Set 2, returned by CRISPOR. Predicts cutting activity. Trained on U6 lentiviral screens: it does not transfer to in-vitro transcription."},
 "f.cfd":{fr:"CFD specificity score. Plus il est élevé, moins le guide risque de couper ailleurs dans le génome. Sous 50, le guide est éliminé quel que soit le reste.",
          en:"CFD specificity score. The higher it is, the less the guide risks cutting elsewhere in the genome. Below 50 the guide is eliminated whatever else it scores."},
 "f.mit":{fr:"MIT specificity score, mesure de spécificité plus ancienne. Affichée pour comparaison, elle n'entre pas dans le calcul de S.",
          en:"MIT specificity score, an older specificity measure. Shown for comparison; it does not enter the S calculation."},
 "f.mm":{fr:"Nombre d'off-targets à 0, 1, 2 et 3 mismatches, reconstruit depuis le fichier Off-targets de CRISPOR. Un seul off-target à 0, 1 ou 2 mismatches élimine le guide. À 3 mismatches, le clivage est rare : ils ne sont pas éliminatoires, mais ceux qui tombent dans un exon sont signalés à part. « Σ » signale un total sans ventilation, faute du fichier Off-targets : la spécificité n'a pas pu être vérifiée complètement.",
         en:"Off-target counts at 0, 1, 2 and 3 mismatches, rebuilt from CRISPOR's Off-targets file. A single off-target at 0, 1 or 2 mismatches eliminates the guide. At 3 mismatches cleavage is rare: those are not disqualifying, but the ones falling inside an exon are flagged separately. “Σ” marks a total with no breakdown, for lack of the Off-targets file: specificity could not be fully verified."},
 "f.verdict":{fr:"« Choix n° 1, 2, 3 » : passe tous les critères éliminatoires et figure dans l'Excel. « réserve » : passe aussi, mais classé plus bas. « écarté » : échoue un critère, quel que soit son score S. « non évalué » : absent du tableau CRISPOR, donc spécificité inconnue — ce n'est pas un rejet.",
              en:"“Choice #1, #2, #3”: passes every gate and appears in the Excel file. “backup”: also passes, ranked lower. “rejected”: fails a gate whatever its S score. “not assessed”: absent from the CRISPOR table, so specificity is unknown — this is not a rejection."}
};

export const tipEl=document.createElement("div");

export function showTip(el){
  const d=TIP[el.getAttribute("data-tipkey")];
  if(!d){hideTip();return;}
  tipEl.textContent=d[S.lang]||d.fr;
  tipEl.hidden=false; tipEl.style.left="0px"; tipEl.style.top="0px";
  const r=el.getBoundingClientRect(), t=tipEl.getBoundingClientRect();
  let x=r.left+r.width/2-t.width/2;
  x=Math.max(8,Math.min(x,window.innerWidth-t.width-8));
  let y=r.top-t.height-9;
  if(y<8) y=r.bottom+9;
  tipEl.style.left=x+"px"; tipEl.style.top=y+"px";
}

export function hideTip(){tipEl.hidden=true;}

export const METHOD_IDS=["m-h1","m-p1","m-h2","m-p2","m-p3","m-h2b","m-p2b","m-r1","m-r2","m-r3","m-r4","m-h3","m-p4","m-h4","m-p5","m-p6","m-h5","m-p7","m-p8","m-h6","m-p9","m-h7","m-m1","m-m2","m-m3","m-h9","m-p10","m-p11","m-p12","m-p13","m-h8","m-src2","m-src","d-h1","d-p1","d-t1","d-t2","d-t3","d-nb","d-nt","d-sb","d-st","d-p2","f-txt","f-spon"];

const METHOD_EN={
 "m-h1":"What this site does, and what it does not",
 "m-p1":"The site computes everything that can honestly be computed in a browser: transcript models, constitutive exons, PAM scanning on both strands, sequence filters, out-of-frame score. It does not compute off-targets: that requires alignment against a whole genome. That step goes through CRISPOR, and the final ranking only appears once its results come back.",
 "m-h2":"Choosing the exon",
 "m-p2":"Targeting the first exon is the most widespread heuristic and one of the most costly. An early indel often leaves an alternative ATG downstream: translation reinitiates and produces an N-terminally truncated but partly active protein. Exon 1 also frequently falls in a CpG island, so it is GC-rich — poor guides and difficult validation PCR.",
 "m-p3":"The rules applied here:",
 "m-r1":"<b>Constitutivity</b> — fraction of coding transcripts containing the exon. An exon absent from half the transcripts leaves half the gene intact.",
 "m-r2":"<b>Length not a multiple of 3</b> — if the exon is skipped, a documented escape mechanism, an exon that is a multiple of 3 gives an in-frame deletion and a still-functional protein. Not a multiple of 3, skipping remains a frameshift. Trivial to compute, almost never applied.",
 "m-r3":"<b>CDS position</b> — a graded term, maximal between 15% and 55%. Far enough downstream that an alternative ATG cannot restart translation, far enough upstream to truncate functional domains. The very first coding exon is not forbidden but heavily penalised: that is where reinitiation is most likely.",
 "m-r4":"<b>Outside the NMD-escape zone</b> — the last exon, and the last 50 nucleotides of the penultimate one, yield stable transcripts that escape nonsense-mediated decay.",
 "m-h2b":"Which transcript catalogue?",
 "m-p2b":"A transcript catalogue is a model, not a measurement. RefSeq Curated keeps only what an NCBI annotator validated: conservative, it understates diversity. GENCODE adds isoforms reconstructed automatically from RNA-seq: inclusive, it overstates it. For GSDMD that is 2 transcripts against 20. Neither tells you which are actually expressed in your cells — only your own data can, and short reads do that poorly. The site computes both and tells you when they point at different exons. The catalogue changes the reference transcript, the numbering and constitutivity; it changes neither the guides nor their off-targets.",
 "m-h3":"The gates",
 "m-p4":"A guide failing any gate is eliminated whatever its score. The gates do the real work; the score only sorts the survivors.",
 "m-h4":"The score",
 "m-p5":"Each term is normalised between 0 and 1. <code>RS2</code> is the Doench 2016 / Rule Set 2 score returned by CRISPOR, replaced by DeepHF if you use a high-fidelity Cas9. <code>CFD</code> is the CFD specificity score. <code>OOF</code> is the Bae out-of-frame score. <code>EXON</code> comes from the formula above. <code>CONC</code> is 1 if the guide also appears in the pre-selection made here before CRISPOR, and serves only as a tie-breaker.",
 "m-p6":"<b>What this score is not worth.</b> On-target models correlate with measured cleavage at a Spearman of about 0.4 in realistic contexts, and do not transfer between delivery contexts. The weights above are defensible, not validated. Treat the ranking as a shortlist and order at least three guides per gene.",
 "m-h5":"Why the model depends on your delivery",
 "m-p7":"Rule Set 2 was trained on U6 lentiviral screens in mammalian cells. CRISPRscan was trained on in-vitro T7 transcription in fish embryos. Using one for the other is a category error, not an approximation. If you work with RNP, neither fits perfectly; Rule Set 2 remains the least bad.",
 "m-p8":"Delivery also changes a gate: under a U6 promoter, transcription starts poorly if the first base is not a G, and a <code>TTTT</code> in the spacer acts as a Pol-III terminator. With synthetic RNP, the initial-G constraint disappears.",
 "m-h6":"The PAM is not ordered",
 "m-p9":"The NGG is genomic context, not part of the crRNA. It appears throughout this site in a separate column, in red, and the Excel file keeps it separate from the spacer. Putting both in one cell is the most common way to order a 23-mer by mistake.",
 "m-h7":"Still missing",
 "m-m1":"A feedback loop: no measured efficiency ever reaches the score. Until the site compares its predictions against indels actually observed, the weights in the formula stay defensible without being validated.",
 "m-m2":"The literature search runs by gene, never by sequence: a 20 nt spacer lives in supplementary tables that PubMed does not index. PubMed answers through E-utilities, preprints through Europe PMC, bioRxiv's own API offering no keyword search.",
 "m-m3":"Automatic design of validation primers for TIDE / ICE around the cut site.",
 "m-h8":"Sources",
 "m-src":"Doench et al., <i>Nat Biotechnol</i> 2016, 34:184 — Rule Set 2. Bae et al., <i>Nat Methods</i> 2014, 11:705 — microhomology and out-of-frame score. Haeussler et al., <i>Genome Biol</i> 2016, 17:148 — CRISPOR and predictor evaluation. Transcript models and sequences: UCSC Genome Browser API, ncbiRefSeqCurated track.",
 "m-h9":"How the Prime editing tab computes the pegRNA",
 "m-p10":"The geometry is deterministic; it rests on no predictive model. On the protospacer strand, positions 1 to 20 are the spacer and 21 to 23 the PAM; the Cas9 nickase (H840A) nicks between 17 and 18, leaving a free 3\u2032 end at 17. The <b>PBS</b> is the reverse complement of positions (18\u2212L \u2026 17), read on the <i>unedited</i> genome: those are the bases the free end re-anneals to. The reverse transcriptase then writes forward from position 18, and the <b>RTT</b> is the reverse complement of the <i>desired</i> sequence from 18 onwards. The pegRNA 3\u2032 extension, read 5\u2032\u21923\u2032, is therefore RTT followed by PBS.",
 "m-p11":"The RTT length is not derived from arithmetic on the CDS position: the site diffs the edited and reference sequences on the protospacer strand and takes the first and last changed base from that. It matters, because the CDS runs in the gene\u2019s direction, which may be opposite to the protospacer strand: a multi-base edit \u2014 a whole codon, a deletion \u2014 can then straddle the nick even though its first base looks downstream. When it does, the PBS would anneal to bases the edit removes, and the candidate is discarded.",
 "m-p12":"A candidate is also discarded if the edit crosses an exon-exon junction, if the RTT starts with a C, or if the total length exceeds 40 nt. The secondary nick is searched under two distinct regimes: PE3 between 40 and 90 nt from the pegRNA nick, PE3b wherever its spacer covers the edited base \u2014 and there, the spacer shown is read from the <i>edited</i> sequence and checked to be absent from the reference allele, failing which it also cuts the unedited allele and is no longer a PE3b guide. Two nicks on opposite strands less than 15 nt apart form a double-strand break, and are excluded.",
 "m-p13":"<b>What the site does not produce.</b> The epegRNA: the stabilising 3\u2032 motif must be joined to the PBS by a computed linker, which PegLIT determines. Nor does the site predict prime-editing efficiency, because no published model transfers between cell types with useful reliability.",
 "m-src2":"Prime editing: Anzalone et al., <i>Nature</i> 2019, 576:149 \u2014 PE1 to PE3b, PBS/RTT geometry, the 40\u201390 nt secondary-nick window. Nelson et al., <i>Nat Biotechnol</i> 2022, 40:402 \u2014 epegRNAs and structured 3\u2032 motifs. Chen et al., <i>Cell</i> 2021, 184:5635 \u2014 PE4 / PE5 and dominant-negative MLH1. Base editing: Komor et al., <i>Nature</i> 2016, 533:420 \u2014 CBE. Gaudelli et al., <i>Nature</i> 2017, 551:464 \u2014 ABE. Richter et al., <i>Nat Biotechnol</i> 2020, 38:883 \u2014 ABE8e.",
 "d-h1":"Keeping the site alive",
 "d-p1":"The site is free, with no account and no tracking. There is no server and no database: every calculation runs in your browser, and the only outbound requests go to the public UCSC Genome Browser API. Donations cover the domain name and hosting.",
 "d-t1":"The domain name for one year.","d-t2":"Hosting and the certificate for one year.","d-t3":"A year of domain name, hosting and certificate, and the development time that goes with it.",
 "d-nb":"Not active yet.","d-nt":"The donation platform is not in place yet. Nothing is collected on this page and no payment is possible for now.",
 "d-p2":"If you use this site in published work, a line in the acknowledgements helps more than a donation.",
 "d-sb":"Sponsored by Stat'astic.","d-st":"Development of this site is supported by Stat'astic, whose design system it reuses. The two remain separate products: nothing is shared between them, neither accounts nor data.",
 "f-txt":"No data is stored. Calculations run in your browser. Genomic data: UCSC Genome Browser.",
 "f-spon":"Sponsored by Stat'astic."
};

export const METHOD_FR={};

export function applyLang(){
  const d=L();
  document.querySelectorAll(".lang button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.lang===S.lang)));
  document.documentElement.lang=S.lang;
  ["brandSub","shareBtn","exportBtn","tabDesign","tabMethod","tabDonate","t1h","t1p","l-gene","l-species","l-deliv","l-nuc","l-cells","l-annot","l-n","goGene","tabGuide","tabPrimers","trh","trp","l-rev","goRev","l-rgene","l-rsp","tph","tpp","l-pgene","l-psp","l-pseq","l-ppol","goPrimers","tabQpcr","tqh","tqp","l-qgene","l-qsp","l-qseq","l-qchem","l-qvend","goQpcr","tabExc","teh","tep","l-egene","l-esp","l-eexon","l-edeliv","goExc","tabBase","tbh","tbp","l-bgene","l-bsp","l-bstrat","l-bed","l-bpam","goBase","tabPrime","tph2","tpp2","l-xgene","l-xsp","l-xedit","l-xsys","l-xpam","goPrime","t2h","t2p","t3h","t3p","t4h","t4p","t5h","t5p","dlXlsx","cpTsv"]
    .forEach(k=>{const e=$(k); if(e&&d[k]!==undefined){ if(k==="tpp2") e.innerHTML=d[k]; else e.textContent=d[k]; }});
  const src=S.lang==="fr"?METHOD_FR:METHOD_EN;
  METHOD_IDS.forEach(id=>{const e=$(id); if(e&&src[id]!==undefined) e.innerHTML=src[id];});
  renderGateTable();
  if(S.exons.length) renderExons();
  if(S.guides.length) renderGuides();
  if(S.exon) renderCrispor();
  if(S.final.length){ renderFinal(); if(S.lit) renderLiterature(S.lit); }
  // Every tab that holds a result must redraw it, or switching language leaves
  // the output in the old language while the chrome around it changes.
  if(S.primers) renderPrimers();
  if(S.exc)     renderExcision();
  if(S.base)    renderBase();
  if(S.prime)   renderPrime();
  if(S.qpcr)    renderQpcr();
}
