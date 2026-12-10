/* The small coloured words the tabs put beside a primer or a pair.
   Reported: "idk what répétition 5 mean nor GC clamp, an info-bulle should be
   there. And also in the excel sheet, with associated colors."
   A chip was a colour and two words with nothing behind them. The colour said
   good or bad; nothing said WHY, and the exported workbook did not carry the
   terms at all - so a file opened six months later had lost the only part of
   the screen that was a judgement rather than a measurement.
   One entry per term, in both languages, used in three places:
     - the tooltip, through tips.js (the long text),
     - the chip itself, through chip() (the label and the colour),
     - the Excel legend, through legend() (the short text and the fill).
   Adding a term here puts it in all three at once, which is the point: the
   screen and the workbook cannot drift apart about what a word means.
   core/ is the bottom layer and imports nothing. The entries that need a
   threshold take it as an argument - tips.js and the exporters read the real
   constants from bio/primers.js and pass them in, so no number is retyped. */

/* Matched to .c-pass / .c-warn / .c-fail / .c-mut in css/app.css. Excel wants
   8-digit ARGB. These are the light-theme values: a workbook has no dark mode,
   and a fill chosen for a dark background is unreadable on white paper. */
export const XL_LEVEL={
  pass:{bg:"FFE4F3E9", fg:"FF14663C"},
  warn:{bg:"FFFCF0D4", fg:"FF8A5600"},
  fail:{bg:"FFFBE3E3", fg:"FF991B1B"},
  mut :{bg:"FFF1F2F4", fg:"FF4B5563"}
};
export const CHIP_CLASS={pass:"c-pass", warn:"c-warn", fail:"c-fail", mut:"c-mut"};

/* label: what the chip reads. A function, because "répétition 5" carries the
   measured run length - the chip must not state a number the caller did not
   measure.
   short: one sentence, for the Excel legend.
   long : the tooltip. Functions where a threshold belongs in the sentence. */
export const TERMS={

 clamp:{level:"pass",
  label:{fr:()=>"GC clamp", en:()=>"GC clamp"},
  short:{fr:"L'amorce se termine par un G ou un C, ce qui stabilise l'extrémité que la polymérase allonge.",
         en:"The primer ends in G or C, which stabilises the end the polymerase extends."},
  long:{fr:o=>`<b>Favorable.</b> La dernière base de l'amorce, du côté 3′, est un G ou un C. C'est par cette extrémité que la polymérase démarre : un appariement G–C y tient par trois liaisons hydrogène contre deux pour A–T, donc l'amorce reste plaquée sur la matrice pendant que la synthèse s'amorce. Une extrémité A ou T respire, se décolle plus facilement et donne des amorçages partiels.<br><br>Un seul G ou C suffit. L'excès est contre-productif : au-delà de ${o.last5Max} G ou C dans les cinq dernières bases, l'extrémité devient assez collante pour s'accrocher ailleurs dans le génome, et le site compte alors une pénalité — celle-ci n'apparaît pas sous forme de pastille, elle agit sur le classement des paires.`,
        en:o=>`<b>Favourable.</b> The last base of the primer, at the 3′ end, is a G or a C. That end is where the polymerase starts: a G–C pair holds by three hydrogen bonds against two for A–T, so the primer stays pressed against the template while synthesis gets going. An A or T end breathes, lifts off more easily and gives partial priming.<br><br>One G or C is enough. More is counterproductive: beyond ${o.last5Max} G or C in the last five bases the end becomes sticky enough to catch elsewhere in the genome, and the site then counts a penalty — it shows as no chip, it acts on how the pairs are ranked.`}},

 noclamp:{level:"mut",
  label:{fr:()=>"pas de clamp", en:()=>"no clamp"},
  short:{fr:"L'amorce se termine par un A ou un T : extrémité 3′ moins stable, à surveiller sur gel.",
         en:"The primer ends in A or T: a less stable 3′ end, worth checking on a gel."},
  long:{fr:()=>"<b>Réserve, pas un rejet.</b> La dernière base de l'amorce est un A ou un T. L'appariement y tient par deux liaisons hydrogène au lieu de trois, donc l'extrémité que la polymérase doit allonger est plus labile : elle peut se décoller, ou s'apparier partiellement ailleurs, d'où un risque de bande supplémentaire.<br><br>Le site le compte comme une pénalité parmi d'autres et peut tout de même proposer la paire, parce que la position des amorces est contrainte — par la fenêtre de lecture Sanger ou par la jonction exon-exon — et qu'une géométrie correcte avec un A final vaut mieux qu'un G final mal placé. Contrôlez simplement la bande sur gel avant de séquencer.",
        en:()=>"<b>A reservation, not a rejection.</b> The last base of the primer is an A or a T. The pair holds by two hydrogen bonds instead of three, so the end the polymerase must extend is more labile: it can lift off, or pair partially elsewhere, hence a risk of an extra band.<br><br>The site counts it as one penalty among others and may still propose the pair, because where the primers can sit is constrained — by the Sanger read window or by the exon-exon junction — and sound geometry with a final A beats a final G in the wrong place. Just check the band on a gel before sequencing."}},

 run:{level:"warn",
  /* The legend row has no primer to measure, so it asks for the term with no
     argument and must not print "répétition null". */
  label:{fr:n=>n==null?"répétition N":`répétition ${n}`, en:n=>n==null?"run of N":`run of ${n}`},
  short:{fr:"Plus longue suite de bases identiques dans l'amorce ; au-delà du seuil, risque de glissement de la polymérase.",
         en:"Longest stretch of identical bases in the primer; past the threshold, the polymerase can slip."},
  long:{fr:o=>`<b>Réserve.</b> Le nombre affiché est la plus longue suite de bases identiques dans l'amorce — AAAAA compte pour 5 — n'importe où dans la séquence, pas nécessairement à l'extrémité 3′. La pastille apparaît à partir de ${o.runMin} bases identiques.<br><br>Sur une suite homogène, la matrice et l'amorce peuvent se recaler d'un cran l'une sur l'autre : la synthèse repart décalée et produit des molécules plus courtes ou plus longues d'une base. En PCR cela donne des produits de tailles voisines, et sur une trace Sanger un décalage de lecture qui ressemble exactement à un petit indel — c'est-à-dire au résultat que vous cherchez à mesurer. Les suites de G sont les plus gênantes, les guanines s'appariant volontiers entre elles.<br><br>Le site signale sans refuser : une répétition courte dans une amorce par ailleurs correcte reste utilisable. Mais si la PCR donne une bande double ou une trace bruitée dès les premières bases, c'est la première chose à soupçonner.`,
        en:o=>`<b>A reservation.</b> The figure shown is the longest stretch of identical bases in the primer — AAAAA counts as 5 — anywhere in the sequence, not necessarily at the 3′ end. The chip appears from ${o.runMin} identical bases.<br><br>Along a homogeneous stretch, template and primer can slide one notch against each other: synthesis restarts out of register and yields molecules one base shorter or longer. In PCR that gives products of near-identical size, and on a Sanger trace a reading shift that looks exactly like a small indel — that is, like the result you are trying to measure. Runs of G are the worst, guanines pairing readily with one another.<br><br>The site flags without refusing: a short run in an otherwise sound primer stays usable. But if the PCR gives a double band, or a trace that is noisy from the first bases, this is the first thing to suspect.`}},

 repeat:{level:"warn",
  /* The legend row has no primer to measure, so it must not print a number
     the caller did not give. */
  label:{fr:n=>n==null?"séquence répétée":`répétée ${n} %`,
         en:n=>n==null?"repeat sequence":`repeat ${n}%`},
  short:{fr:"Part de l'amorce que RepeatMasker a annotée comme répétition génomique ; au-delà du seuil, l'amorce est refusée.",
         en:"Share of the primer RepeatMasker annotated as genomic repeat; past the threshold the primer is refused."},
  long:{fr:o=>`<b>Réserve sérieuse.</b> Le pourcentage affiché est la part des bases de l'amorce que RepeatMasker a annotées comme appartenant à une répétition génomique — Alu, LINE, répétition simple. UCSC renvoie la séquence avec ces bases en minuscules, et le site les compte.<br><br>Une amorce posée dans un élément Alu n'a pas un site d'hybridation, elle en a des centaines de milliers : la famille Alu compte environ un million de copies dans le génome humain. La PCR fabrique alors un mélange de produits de tailles diverses, In-Silico PCR ne rend rien du tout ou trop, et la trace Sanger est illisible. C'est l'explication la plus fréquente d'une paire qui passe tous les critères de Tm et de GC et ne donne pourtant jamais une bande unique.<br><br>Au-delà de ${o.repRefuse} % de bases masquées, le site refuse l'amorce et ne la propose pas. En dessous, il l'affiche avec cette pastille : une répétition sous l'extrémité 5′ est souvent tolérable, la même sous l'extrémité 3′ ne l'est pas. Si la région entière est répétée, déplacez la fenêtre, ou séquencez depuis une amorce plus lointaine avec un amplicon plus long.`,
        en:o=>`<b>A serious reservation.</b> The percentage shown is the share of the primer's bases RepeatMasker annotated as belonging to a genomic repeat — Alu, LINE, simple repeat. UCSC returns the sequence with those bases in lower case, and the site counts them.<br><br>A primer sitting in an Alu element does not have one annealing site, it has hundreds of thousands: the Alu family runs to about a million copies in the human genome. The PCR then makes a mixture of products of various sizes, In-Silico PCR returns nothing at all or far too much, and the Sanger trace is unreadable. This is the commonest explanation for a pair that passes every Tm and GC criterion and yet never gives a single band.<br><br>Beyond ${o.repRefuse}% masked bases the site refuses the primer and does not propose it. Below that it shows it with this chip: a repeat under the 5′ end is often tolerable, the same under the 3′ end is not. If the whole region is repeated, move the window, or sequence from a more distant primer with a longer amplicon.`}},

 far:{level:"warn",
  /* The legend row has no pair to measure, so it must not print a distance
     the caller did not give. */
  label:{fr:n=>n==null?"amorce éloignée":`amorce à ${n} pb`,
         en:n=>n==null?"distant primer":`primer ${n} bp away`},
  short:{fr:"Le forward est plus loin de la coupure que d'habitude : la bande habituelle était entièrement répétée.",
         en:"The forward primer is further from the cut than usual: the usual band was wholly repeated."},
  long:{fr:o=>`<b>Un compromis, pas un défaut.</b> Le nombre affiché est la distance entre l'extrémité 5′ du forward et la coupure, c'est-à-dire le nombre de bases que la trace Sanger doit parcourir avant d'atteindre le site à lire. Le site place d'ordinaire cette distance entre ${o.toCutMin} et ${o.toCutMax} pb, là où la trace est au mieux de sa forme.<br><br>Cette paire est plus loin parce que la bande habituelle n'offrait aucune amorce utilisable : toutes celles qui passaient les critères de Tm et de GC étaient posées dans une répétition génomique. Ce n'est pas un hasard — un élément Alu est plus riche en GC et ressemble davantage à une amorce que la séquence environnante, donc sur un locus répétitif les seules fenêtres qui <i>semblent</i> bonnes sont précisément celles qu'il faut éviter. Plutôt que de ne rien proposer, le site a cherché jusqu'à ${o.farMax} pb en amont.<br><br>Ce que cela coûte : de la marge, pas de la spécificité. Une réaction propre se lit de façon fiable sur 700 à 900 bases, donc une amorce à ${o.farMax} pb lit encore la coupure, mais avec moins de réserve si la réaction est médiocre. Demandez une lecture longue au prestataire, et vérifiez la qualité de la trace avant de conclure sur un indel.`,
        en:o=>`<b>A trade-off, not a defect.</b> The figure shown is the distance from the forward primer's 5′ end to the cut — the number of bases the Sanger trace must cross before it reaches the site you want to read. The site normally places that distance between ${o.toCutMin} and ${o.toCutMax} bp, where the trace is at its best.<br><br>This pair is further out because the usual band offered no usable primer at all: every one that passed the Tm and GC criteria sat in a genomic repeat. That is not a coincidence — an Alu element is GC-richer and more primer-like than the sequence around it, so on a repetitive locus the only windows that <i>look</i> good are exactly the ones to avoid. Rather than offer nothing, the site searched out to ${o.farMax} bp upstream.<br><br>What it costs is margin, not specificity. A clean reaction reads reliably over 700 to 900 bases, so a primer ${o.farMax} bp out still reads the cut, but with less to spare if the reaction is poor. Ask the provider for a long read, and check the trace quality before calling an indel.`}},

 reco:{level:"pass",
  label:{fr:()=>"recommandée", en:()=>"recommended"},
  short:{fr:"Paire la mieux classée sur les critères mesurés ici — ce n'est pas un verdict de spécificité.",
         en:"Best-ranked pair on the criteria measured here — not a specificity verdict."},
  long:{fr:()=>"<b>Le meilleur compromis parmi les paires proposées</b>, sur ce que ce site sait mesurer : écart des Tm entre les deux amorces, taille de l'amplicon, position de la coupure dans la lecture, et la qualité des extrémités 3′ (clamp, répétitions, excès de G/C sur les cinq dernières bases).<br><br>Ce n'est pas un verdict de spécificité. Aucune des paires n'a été confrontée au génome entier : le classement ne dit pas laquelle n'amplifie qu'un seul endroit, seulement laquelle a la meilleure géométrie. Passez celle que vous commandez par UCSC In-Silico PCR avant de l'acheter. Si deux paires sont très proches, préférez celle dont les contraintes expérimentales vous arrangent le plus.",
        en:()=>"<b>The best compromise among the pairs proposed</b>, on what this site can measure: the Tm gap between the two primers, amplicon size, where the cut falls in the read, and the quality of the 3′ ends (clamp, runs, excess G/C over the last five bases).<br><br>It is not a specificity verdict. None of the pairs has been checked against the whole genome: the ranking does not say which amplifies a single place, only which has the best geometry. Run the one you order through UCSC In-Silico PCR before buying it. If two pairs are close, prefer whichever suits your experimental constraints."}},

 tocheck:{level:"warn",
  label:{fr:()=>"à vérifier", en:()=>"to check"},
  short:{fr:"Spécificité pas encore contrôlée : la recommandation est retenue tant qu'In-Silico PCR n'a pas répondu.",
         en:"Specificity not checked yet: the recommendation is withheld until In-Silico PCR has answered."},
  long:{fr:()=>"<b>Cette paire n'a pas encore été confrontée au génome.</b> Le site classe sur la géométrie et les Tm ; il ne peut pas savoir si une paire n'amplifie qu'un seul endroit, parce que BLAT et In-Silico PCR sont servis par un hôte UCSC qui refuse les requêtes inter-origines.<br><br>Tant que la réponse n'est pas donnée, aucune paire n'est dite « recommandée » : une recommandation décernée avant le seul contrôle qui peut disqualifier la paire n'est pas une recommandation. Ouvrez In-Silico PCR depuis cette paire, puis indiquez ici le verdict. Sur les transcrits, une ligne par isoforme du même gène est normale et ne fait qu'une bande ; c'est un autre gène, ou un second produit sur le génome, qui disqualifie.",
        en:()=>"<b>This pair has not been checked against the genome yet.</b> The site ranks on geometry and Tm; it cannot know whether a pair amplifies a single place, because BLAT and In-Silico PCR are served by a UCSC host that refuses cross-origin requests.<br><br>Until that is answered no pair is called \"recommended\": a recommendation awarded before the one check that could disqualify the pair is not a recommendation. Open In-Silico PCR from this pair, then record the verdict here. Against transcripts, one line per isoform of the same gene is normal and makes one band; it is another gene, or a second product on the genome, that disqualifies."}},

 multiband:{level:"fail",
  label:{fr:()=>"plusieurs bandes", en:()=>"several bands"},
  short:{fr:"In-Silico PCR en rend plus d'une : la paire amplifie ailleurs et la trace sera mixte.",
         en:"In-Silico PCR returns more than one: the pair amplifies elsewhere and the trace will be mixed."},
  long:{fr:()=>"<b>Vous avez relevé plus d'une bande attendue.</b> La paire amorce donc à un second endroit du génome — une duplication segmentaire, un paralogue, un pseudogène. Le produit de PCR sera un mélange, et la trace Sanger qui en sort se lit exactement comme un indel hétérozygote : c'est-à-dire comme le résultat que vous cherchez.<br><br>La paire est écartée de l'export pour cette raison. Vous pouvez la recocher si vous savez ce que vous faites — par exemple si la seconde bande est de taille très différente et sera séparée sur gel.",
        en:()=>"<b>You recorded more than one expected band.</b> The pair therefore primes at a second place in the genome — a segmental duplication, a paralogue, a pseudogene. The PCR product will be a mixture, and the Sanger trace it yields reads exactly like a heterozygous indel: that is, like the result you are looking for.<br><br>The pair is dropped from the export for that reason. You can tick it back if you know what you are doing — for instance if the second band is very different in size and will separate on a gel."}},

 fallback:{level:"mut",
  label:{fr:()=>"repli indépendant", en:()=>"independent fallback"},
  short:{fr:"Les amorces se posent assez loin de celles de la paire recommandée pour ne pas partager ses défauts.",
         en:"The primers sit far enough from the recommended pair's not to share its flaws."},
  long:{fr:()=>"<b>Un vrai repli.</b> Les sites d'hybridation de cette paire sont assez éloignés de ceux de la paire recommandée pour ne pas reposer sur la même séquence. Ce qui ferait échouer la première — un SNP de votre donneur sous une amorce, une répétition, un bloc riche en GC, une structure secondaire locale — n'a pas de raison particulière d'affecter celle-ci.<br><br>C'est la paire à commander en même temps que la première si l'échantillon est précieux ou si la manip ne peut pas être refaite. Commander deux variantes du même amplicon ne protège de rien ; deux paires indépendantes, si.",
        en:()=>"<b>A genuine fallback.</b> This pair's annealing sites are far enough from the recommended pair's not to rest on the same sequence. What would make the first fail — a donor SNP under a primer, a repeat, a GC-rich block, local secondary structure — has no particular reason to affect this one.<br><br>This is the pair to order alongside the first if the sample is precious or the experiment cannot be repeated. Ordering two variants of one amplicon protects against nothing; two independent pairs do."}},

 variant:{level:"warn",
  label:{fr:()=>"variante", en:()=>"variant"},
  short:{fr:"Couvre presque le même amplicon que la paire recommandée : ce n'est pas une assurance contre un échec.",
         en:"Covers nearly the same amplicon as the recommended pair: not insurance against failure."},
  long:{fr:()=>"<b>Ce n'est pas un repli.</b> Cette paire couvre presque le même amplicon que la paire recommandée, parce que la région laisse peu de place : la fenêtre de lecture Sanger, ou la seule jonction exon-exon située en aval de la coupure, impose où les amorces peuvent se poser.<br><br>Conséquence pratique : si la première échoue pour une raison liée à la région — répétition, bloc GC, SNP du donneur, duplication — celle-ci échouera très probablement aussi. Elle sert à ajuster une taille d'amplicon ou une Tm, pas à s'assurer contre un échec. Pour un vrai repli, visez une autre coupure ou une autre jonction.",
        en:()=>"<b>This is not a fallback.</b> This pair covers nearly the same amplicon as the recommended one, because the region leaves little room: the Sanger read window, or the single exon-exon junction downstream of the cut, fixes where the primers can sit.<br><br>In practice: if the first fails for a reason tied to the region — a repeat, a GC block, a donor SNP, a duplication — this one will very likely fail too. It is there to adjust an amplicon size or a Tm, not to insure against failure. For a real fallback, target another cut or another junction."}},

 /* Between fallback and variant: a VALID pair whose primers do not overlap the
    recommended pair's, but whose amplicon still largely coincides with it, so
    it shares most of the first pair's risk. The three-way split the review
    asked for - independent / alternative / very close - needs a word for the
    middle, which fallback (truly independent) and variant (overlapping sites)
    did not provide. Level warn, like variant: it is a usable option, not an
    insurance against a region-wide failure. */
 altpair:{level:"warn",
  label:{fr:()=>"alternative", en:()=>"alternative"},
  short:{fr:"Paire valide dont les amorces ne chevauchent pas celles de la paire recommandée, mais dont l'amplicon la recoupe largement.",
         en:"A valid pair whose primers do not overlap the recommended pair's, but whose amplicon largely coincides with it."},
  long:{fr:()=>"<b>Une option, pas un repli indépendant.</b> Les amorces de cette paire ne se posent pas sur les mêmes bases que celles de la paire recommandée — elles en sont séparées d'au moins une empreinte d'amorce — mais l'amplicon couvre presque la même région. Elle est donc utile pour ajuster une taille de produit, une Tm ou une position de coupure dans la lecture, et elle évite un défaut strictement local comme un SNP unique sous une amorce.<br><br>Ce qu'elle ne garantit pas : l'indépendance. Un défaut qui s'étend sur la région — une répétition, un bloc riche en GC, une duplication segmentaire — tombe sous les deux paires à la fois. Pour vous assurer contre un échec de la paire recommandée, préférez une paire « repli indépendant » si le locus en offre une ; sinon, visez une autre coupure.",
        en:()=>"<b>An option, not an independent fallback.</b> This pair's primers do not sit on the same bases as the recommended pair's — they are at least one primer footprint away — but the amplicon covers nearly the same region. It is therefore useful for adjusting a product size, a Tm or where the cut falls in the read, and it dodges a strictly local defect such as a single SNP under a primer.<br><br>What it does not guarantee is independence. A defect that spans the region — a repeat, a GC-rich block, a segmental duplication — falls under both pairs at once. To insure against the recommended pair failing, prefer an \"independent fallback\" pair if the locus offers one; otherwise target another cut."}},

 /* The mirror of `spans`, and the case you want. Short on purpose: the full
    thermodynamics of the 3' arm live in the q.arm3 tooltip, which is measured
    per primer; this one only has to make the word in the workbook mean
    something. */
 spansPrimer:{level:"pass",
  label:{fr:()=>"amorce à cheval", en:()=>"primer spans"},
  short:{fr:"Une amorce est posée à cheval sur la jonction : sur ADN génomique, elle n'a plus assez de prise pour amorcer.",
         en:"A primer sits astride the junction: on genomic DNA it no longer has enough grip to prime."},
  long:{fr:()=>"<b>La bonne configuration.</b> L'une des deux amorces chevauche la jonction exon-exon elle-même : une partie s'apparie sur l'exon amont, l'autre sur l'exon aval. Cette sequence n'existe que sur l'ARN messager épissé.<br><br>Sur de l'ADN génomique, l'intron sépare les deux moitiés : seule la portion située du côté de l'extrémité 3′ reste appariée, et si elle est trop courte la polymérase ne démarre pas. La protection ne dépend donc pas de la taille de l'intron, contrairement au cas où les deux amorces tiennent chacune dans un exon.<br><br>Elle n'est pas absolue : au-delà d'une quinzaine de bases appariées en 3′, l'amorce fonctionne quand même sur l'ADN génomique. Le site mesure cette longueur et sa Tm, et le dit sur la pastille de la paire. Un contrôle sans transcriptase inverse reste la seule preuve directe.",
        en:()=>"<b>The configuration you want.</b> One of the two primers straddles the exon-exon junction itself: part of it pairs on the upstream exon, part on the downstream one. That sequence exists only on the spliced messenger RNA.<br><br>On genomic DNA the intron separates the two halves: only the portion on the 3′ side stays paired, and if it is too short the polymerase does not start. The protection therefore does not depend on intron size, unlike the case where each primer sits inside one exon.<br><br>It is not absolute: beyond about fifteen paired bases at the 3′ end the primer works on genomic DNA anyway. The site measures that length and its Tm, and says so on the pair's chip. A no-reverse-transcriptase control remains the only direct proof."}},

 spans:{level:"warn",
  label:{fr:()=>"amplicon à cheval", en:()=>"amplicon spans"},
  short:{fr:"L'amplicon franchit une jonction, mais chaque amorce tient dans un seul exon : l'ADN génomique reste amplifiable.",
         en:"The amplicon crosses a junction, but each primer sits inside one exon: gDNA stays amplifiable."},
  long:{fr:()=>"<b>Protection partielle.</b> L'amplicon franchit bien une jonction exon-exon, mais aucune des deux amorces ne se pose à cheval sur la jonction elle-même : chacune tient entièrement à l'intérieur d'un exon. Toutes deux s'apparient donc aussi bien sur l'ADN génomique que sur l'ADNc.<br><br>Ce qui vous protège n'est alors plus l'amorce, c'est l'intron : le produit génomique est plus long de toute sa taille, et au-delà de quelques kilobases la qPCR ne le fabrique pas dans ses temps d'élongation. Cette protection disparaît si l'intron est court — le site vous le dit alors explicitement. Dans tous les cas, un contrôle sans transcriptase inverse reste la seule preuve directe qu'aucun ADN résiduel ne contribue au signal.",
        en:()=>"<b>Partial protection.</b> The amplicon does cross an exon-exon junction, but neither primer sits astride the junction itself: each lies entirely inside one exon. Both therefore anneal as well on genomic DNA as on cDNA.<br><br>What protects you is no longer the primer but the intron: the genomic product is longer by its whole length, and beyond a few kilobases qPCR does not make it within its extension times. That protection disappears if the intron is short — the site then says so explicitly. In every case, a no-reverse-transcriptase control remains the only direct proof that no residual DNA contributes to the signal."}}
};

/* The chip, ready to drop into markup. tabindex makes it reachable by keyboard,
   because the tooltip is the only place the term is explained. */
export function chip(key,fr,arg){
  const t=TERMS[key]; if(!t) return "";
  const lab=(fr?t.label.fr:t.label.en)(arg);
  return `<span class="chip ${CHIP_CLASS[t.level]}" data-tipkey="g.${key}" tabindex="0">${lab}</span>`;
}

/* Tooltip entries, keyed "g.<term>", for tips.js to merge into its dictionary.
   Thresholds come in from the caller so this file stays free of bio/ imports. */
export function tipEntries(opt){
  const o=opt||{}, out={};
  for(const k in TERMS){
    const L=TERMS[k].long;
    out["g."+k]={fr:()=>L.fr(o), en:()=>L.en(o)};
  }
  return out;
}

/* The Excel legend: [term, meaning, level] per row, in the order given.
   The exporters turn level into a fill through XL_LEVEL. */
export function legend(keys,fr,arg){
  return keys.filter(k=>TERMS[k]).map(k=>{
    const t=TERMS[k];
    return {key:k, level:t.level,
            term:(fr?t.label.fr:t.label.en)(arg&&arg[k]),
            means:fr?t.short.fr:t.short.en};
  });
}
