/* ============================================================================
   verify.js — independent regression harness for crispr-design
   ============================================================================

   WHAT THIS IS
   This file re-derives, from the UCSC genome and from scratch, what index.html
   computes. It deliberately does NOT reuse a single function from index.html:
   if both were wrong in the same way, agreement would prove nothing. Every
   check below compares two independent derivations of the same quantity.

   HOW TO RUN IT
     1. Serve the folder (any static server) and open index.html in a browser.
     2. Open DevTools -> Console.
     3. Paste:   const s=document.createElement("script"); s.src="verify.js";
                 document.body.appendChild(s);
     4. Then:    await VERIFY.all()
        or:      await VERIFY.prime()      // prime-editing geometry only
                 await VERIFY.transcripts() // reference-transcript choice only

   It prints a table and returns {passed, failed, results}. Anything other
   than failed === 0 is a regression.

   WHY IT EXISTS
   Four real bugs in the prime-editing engine were found by running exactly
   these checks: an RTT whose nick fell inside the stretch being deleted, a
   PE3b search constrained to PE3's distance window so it never fired, a PE3b
   spacer read from the reference instead of the edited allele, and paired
   nicks close enough to be a double-strand break. None of them were visible
   by reading the code. Keep this file running before every release.
   ========================================================================= */
(function (global) {
  "use strict";

  const API = "https://api.genome.ucsc.edu";
  const RC = s => s.split("").reverse()
    .map(c => ({ A: "T", T: "A", G: "C", C: "G", N: "N" }[c] || "N")).join("");

  async function jget(path, q) {
    const u = new URL(API + path);
    Object.entries(q).forEach(([k, v]) => u.searchParams.set(k, v));
    const r = await fetch(u);
    if (!r.ok) throw new Error(path + " -> HTTP " + r.status);
    return r.json();
  }

  /* --- independent gene model -------------------------------------------
     Builds chrom, genomic sequence, CDS and a CDS-index -> genomic-coord map
     for ONE named transcript. Named explicitly so a change in index.html's
     transcript-selection rule shows up as a transcript mismatch rather than
     silently shifting every coordinate underneath the comparison.          */
  async function loadGene(gene, genome, txName) {
    const s = await jget("/search", { search: gene, genome });
    let hit = null;
    for (const g of (s.positionMatches || [])) {
      for (const m of (g.matches || [])) {
        if (/^chr[\dXYM]+:/.test(m.position || "")) { hit = m; break; }
      }
      if (hit) break;
    }
    if (!hit) throw new Error("no locus for " + gene);

    const [chrom, rng] = hit.position.split(":");
    const [st, en] = rng.replace(/,/g, "").split("-").map(Number);
    const a = Math.max(0, st - 8000), b = en + 8000;
    const up = gene.toUpperCase();

    let ref = null, track = null;
    for (const tr of ["knownGene", "ncbiRefSeqCurated", "ncbiRefSeq", "refGene"]) {
      let j;
      try { j = await jget("/getData/track", { genome, track: tr, chrom, start: a, end: b }); }
      catch (e) { continue; }
      const arr = j[tr];
      if (!Array.isArray(arr) || !arr.length) continue;

      let rows;
      if (tr === "knownGene") {
        rows = arr
          .filter(r => String(r.geneName || "").toUpperCase() === up && r.thickEnd > r.thickStart)
          .map(r => ({
            name: r.name, strand: r.strand, cs: r.thickStart, ce: r.thickEnd, c0: r.chromStart,
            sizes: String(r.blockSizes).split(",").filter(Boolean).map(Number),
            rel: String(r.chromStarts).split(",").filter(Boolean).map(Number)
          }));
      } else {
        rows = arr
          .filter(r => String(r.name2 || "").toUpperCase() === up && r.cdsStart < r.cdsEnd)
          .map(r => {
            const es = String(r.exonStarts).split(",").filter(Boolean).map(Number);
            const ee = String(r.exonEnds).split(",").filter(Boolean).map(Number);
            return {
              name: r.name, strand: r.strand, cs: r.cdsStart, ce: r.cdsEnd, c0: es[0],
              sizes: ee.map((e, i) => e - es[i]), rel: es.map(x => x - es[0])
            };
          });
      }
      if (!rows.length) continue;
      const want = txName ? rows.find(r => r.name === txName) : null;
      if (txName && !want) continue;              // try the next track
      ref = want || rows.sort((x, y) => (y.ce - y.cs) - (x.ce - x.cs))[0];
      track = tr;
      break;
    }
    if (!ref) throw new Error("transcript not found: " + (txName || gene));

    const dna = String((await jget("/getData/sequence",
      { genome, chrom, start: a, end: b })).dna).toUpperCase();
    const minus = ref.strand === "-";

    let ex = ref.sizes.map((sz, i) => ({
      start: ref.c0 + ref.rel[i], end: ref.c0 + ref.rel[i] + sz, n: i + 1
    }));
    if (minus) ex = ex.map(e => ({ ...e, n: ex.length - e.n + 1 }));
    const order = minus ? [...ex].sort((x, y) => y.start - x.start) : ex;

    let cds = "", map = [];
    for (const e of order) {
      const s0 = Math.max(e.start, ref.cs), e0 = Math.min(e.end, ref.ce);
      if (e0 <= s0) continue;
      const idx = [];
      for (let g = s0; g < e0; g++) idx.push(g);
      if (minus) idx.reverse();
      for (const g of idx) { cds += minus ? RC(dna[g - a]) : dna[g - a]; map.push({ g, exon: e.n }); }
    }
    return { gene, genome, chrom, a, dna, minus, cds, map, tx: ref.name, track };
  }

  /* --- apply an edit to a genomic window, on the + strand ---------------- */
  function mutate(G, ed, lo, hi) {
    const i0 = ed.cdsPos - 1;
    const s = G.dna.slice(lo - G.a, hi - G.a).split("");
    const at = G.map[i0].g - lo;
    if (ed.kind === "sub") {
      s[at] = G.minus ? RC(ed.alt) : ed.alt;
    } else if (ed.kind === "codon") {
      const alt = G.minus ? RC(ed.alt) : ed.alt, start = G.minus ? at - 2 : at;
      for (let k = 0; k < 3; k++) s[start + k] = alt[k];
    } else if (ed.kind === "ins") {
      s.splice(G.minus ? at : at + 1, 0, G.minus ? RC(ed.ins) : ed.ins);
    } else if (ed.kind === "del") {
      const n = ed.cdsEnd - ed.cdsPos + 1, gs = [];
      for (let k = 0; k < n; k++) gs.push(G.map[i0 + k].g);
      gs.sort((x, y) => x - y);
      s.splice(gs[0] - lo, n);
    }
    return { seq: s.join(""), at };
  }

  /* --- independent pegRNA derivation ------------------------------------
     Geometry, stated once: on the protospacer strand positions 1-20 are the
     spacer and 21-23 the PAM. nCas9(H840A) nicks between 17 and 18, leaving a
     free 3' end at 17. The PBS is the reverse complement of (18-L .. 17) read
     on the UNEDITED genome. The RT then writes forward from 18 templated by
     the RTT, which is the reverse complement of the DESIRED sequence from 18.
     The RTT length follows from diffing edited against unedited, never from
     arithmetic on the CDS position -- the CDS may run opposite to this strand.
  */
  function derivePeg(G, spacer, strand, ed, pbsL, rttLen) {
    let p1;
    if (strand === "+") {
      const i = G.dna.indexOf(spacer);
      if (i < 0) return { err: "spacer not found on +" };
      p1 = G.a + i;
    } else {
      const i = G.dna.indexOf(RC(spacer));
      if (i < 0) return { err: "spacer not found on -" };
      p1 = G.a + i + 19;
    }
    const p17 = strand === "+" ? p1 + 16 : p1 - 16;
    const pam = strand === "+"
      ? G.dna.slice(p1 - G.a + 20, p1 - G.a + 23)
      : RC(G.dna.slice(p1 - G.a - 22, p1 - G.a - 19));

    const gEdit = G.map[ed.cdsPos - 1].g;
    const W = 150, lo = Math.min(p17, gEdit) - W, hi = Math.max(p17, gEdit) + W;
    const refWin = G.dna.slice(lo - G.a, hi - G.a);
    const edWin = mutate(G, ed, lo, hi).seq;
    const un = strand === "+" ? refWin : RC(refWin);
    const edS = strand === "+" ? edWin : RC(edWin);
    const nickIdx = strand === "+" ? (p17 - lo + 1) : (hi - p17);

    let fd = 0;
    const lim = Math.min(un.length, edS.length);
    while (fd < lim && un[fd] === edS[fd]) fd++;
    let k = 0;
    while (k < lim - fd && un[un.length - 1 - k] === edS[edS.length - 1 - k]) k++;
    const lastEd = edS.length - 1 - k;

    return {
      p17, pam,
      dEff: fd - nickIdx + 1,
      reach: lastEd + 1 - nickIdx,
      editAfterNick: fd >= nickIdx,
      PBS: RC(un.slice(nickIdx - pbsL, nickIdx)),
      RTT: RC(edS.slice(nickIdx, nickIdx + rttLen))
    };
  }

  /* --- does the written flap actually install the edit? ------------------
     For an edit that writes something new, the flap must be an exact, unique
     substring of the EXPECTED edited genome, must straddle the edited base,
     and must be absent from the reference. A pure deletion writes only
     homology, so those tests do not apply there and string equality with the
     independent derivation is the check.                                   */
  function flapCheck(G, ed, p) {
    const gEdit = G.map[ed.cdsPos - 1].g, lo = gEdit - 300, hi = gEdit + 300;
    const m = mutate(G, ed, lo, hi);
    const refPlus = G.dna.slice(lo - G.a, hi - G.a);
    const want = p.strand === "+" ? RC(p.RTT) : p.RTT;   // plus-strand form
    const idx = m.seq.indexOf(want);
    return {
      inEdited: idx >= 0,
      unique: idx === m.seq.lastIndexOf(want),
      absentFromRef: refPlus.indexOf(want) < 0,
      straddles: idx >= 0 && idx <= m.at && idx + want.length > m.at
    };
  }

  /* --- nicking-guide classification -------------------------------------
     A PE3b spacer must NOT match the unedited allele -- that is the whole
     point of PE3b. A plain PE3 spacer must match it.                       */
  function nickCheck(G, p) {
    return (p.nick2 || []).map(n => {
      const inRef = G.dna.indexOf(n.spacer) >= 0 || G.dna.indexOf(RC(n.spacer)) >= 0;
      return { pe3b: n.pe3b, dist: n.dist, inRef, ok: n.pe3b ? !inRef : inRef, spacer: n.spacer };
    });
  }

  /* --- driving the page -------------------------------------------------- */
  const $ = id => document.getElementById(id);

  /* The application is a module graph, so its state is module-scoped and not
     reachable as a bare identifier or as a window property. app.js publishes a
     deliberately small debug handle for exactly this purpose. Reading it here
     keeps the harness honest: it touches the same seam any other outside
     observer would, not the module internals. */
  function getS() {
    const h = window.__crisprDesign;
    if (!h || !h.S) throw new Error("the application is not loaded in this page (window.__crisprDesign missing)");
    return h.S;
  }

  async function runPrime(gene, species, edit, pam) {
    const S = getS();
    S.prime = null;
    $("xOut").innerHTML = "";
    $("xGene").value = gene;
    $("xSpecies").value = species;
    $("xEdit").value = edit;
    if (pam) $("xPam").value = pam;
    $("goPrime").click();
    const t0 = Date.now();
    while (Date.now() - t0 < 40000) {
      await new Promise(r => setTimeout(r, 400));
      if (S.prime) return true;
      if (!$("goPrime").disabled && $("xOut").innerHTML) return false;   // refused
    }
    throw new Error("timeout: " + gene + " " + edit);
  }

  async function runDesign(gene, species, annot) {
    const S = getS();
    document.querySelector('[data-tab="design"]').click();
    $("gene").value = gene;
    $("species").value = species;
    if (annot) $("annot").value = annot;
    S.exons = [];
    $("goGene").click();
    const t0 = Date.now();
    while (Date.now() - t0 < 45000) {
      await new Promise(r => setTimeout(r, 500));
      if (!$("goGene").disabled && S.exons && S.exons.length) return true;
    }
    throw new Error("timeout: design " + gene);
  }

  /* --- the cases ---------------------------------------------------------
     Three species, both genomic strands, all four edit kinds. TP53 is on the
     minus strand, which is where the CDS direction and the protospacer strand
     disagree and where the multi-base edits broke.                          */
  const PRIME_CASES = [
    { gene: "GSDMD", species: "hg38", tx: "ENST00000262580.9", edits: ["c.400C>T", "p.L134F", "c.400_402del", "c.400_401insTAG"] },
    { gene: "TP53",  species: "hg38", tx: "ENST00000269305.9", edits: ["p.R175H", "p.R248W", "c.524_525insGGG", "c.524_529del"] },
    { gene: "Gsdmd", species: "mm39", tx: "ENSMUST00000023238.7", edits: ["c.400A>G", "c.400_401insTT", "c.400_405del"] },
    { gene: "Ift88", species: "rn7",  tx: "NM_001107266.1", edits: ["c.400C>T", "c.400_401insAT"] }
  ];

  // Refusals the site SHOULD produce. A silent success here is a regression.
  const REFUSALS = [
    { gene: "Ift88", species: "rn7", edit: "c.90_91insAA", why: "crosses an exon-exon junction" },
    { gene: "Ift88", species: "rn7", edit: "c.88_93del",   why: "crosses an exon-exon junction" },
    { gene: "Ift88", species: "rn7", edit: "c.9999A>T",    why: "outside the coding sequence" },
    { gene: "GSDMD", species: "hg38", edit: "c.400G>C",    why: "reference base does not match" },
    { gene: "GSDMD", species: "hg38", edit: "p.Z100A",     why: "Z is not an amino acid" },
    { gene: "GSDMD", species: "hg38", edit: "blah",        why: "unparseable" }
  ];

  // Which rule should choose the reference transcript, per species/catalogue.
  // MANE is human-only; Ensembl_canonical covers mouse; RefSeq Select covers
  // human and mouse; rn7 has none of the three and falls back to longest CDS.
  const TRANSCRIPT_CASES = [
    { gene: "GSDMD", species: "hg38", annot: "gencode", how: "mane",    tx: "ENST00000262580.9", domOk: true },
    { gene: "GSDMD", species: "hg38", annot: "refseq",  how: "canon",   tx: "NM_024736.7",       domOk: true },
    { gene: "Gsdmd", species: "mm39", annot: "gencode", how: "canon",   tx: "ENSMUST00000023238.7", domOk: true },
    { gene: "Gsdmd", species: "mm39", annot: "refseq",  how: "canon",   tx: "NM_026960.4",       domOk: true },
    // rat: a genuine database disagreement (curated RefSeq 815 aa vs UniProt
    // 825 aa), so domains must stay OFF rather than be mapped onto the wrong
    // isoform. domOk:false here is the correct behaviour, not a failure.
    { gene: "Ift88", species: "rn7",  annot: "refseq",  how: "longest", tx: "NM_001107266.1",    domOk: false }
  ];

  const results = [];
  const record = (name, pass, detail) => { results.push({ name, pass, detail: detail || "" }); return pass; };


  /* --- nuclease geometry -------------------------------------------------
     Re-derives one reported guide from raw genomic sequence: that the spacer
     really sits at gStart, that the PAM is adjacent on the enzyme's side and
     matches its IUPAC pattern, and that the cut is `cut` nt from the spacer's
     5' end along the guide strand. Everything is recomputed here; nothing is
     imported from index.html, so agreement means two derivations agree.      */
  function iupacRe(p) {
    const M = { A:"A", C:"C", G:"G", T:"T", R:"[AG]", Y:"[CT]", S:"[GC]", W:"[AT]",
                K:"[GT]", M:"[AC]", B:"[CGT]", D:"[AGT]", H:"[ACT]", V:"[ACG]", N:"[ACGT]" };
    return new RegExp("^" + p.split("").map(c => M[c] || c).join("") + "$");
  }
  function checkGuide(dna, a, g, z) {
    const plus = g.strand === "+";
    const unitLen = z.spacer + z.pam.length;
    const unit = dna.slice(g.gStart - a, g.gStart - a + unitLen);
    const read = plus ? unit : RC(unit);                 // 5'->3' along the guide strand
    const spacer = z.side === 3 ? read.slice(0, z.spacer) : read.slice(z.pam.length);
    const pam    = z.side === 3 ? read.slice(z.spacer)    : read.slice(0, z.pam.length);
    const psFwd = plus
      ? (z.side === 3 ? g.gStart : g.gStart + z.pam.length)
      : (z.side === 3 ? g.gStart + unitLen - 1 : g.gStart + unitLen - 1 - z.pam.length);
    /* psFwd is the forward coordinate of the protospacer's 5' base. The cut
       is the boundary before protospacer base z.cut, which on the minus
       strand sits between forward psFwd-z.cut and psFwd-z.cut+1: the +1 is
       what makes a boundary rather than the base below it, and matches the
       plus branch. Without it this harness reproduced js/bio/nucleases.js's
       own off-by-one and confirmed it. */
    const cutFwd = plus ? psFwd + z.cut : psFwd - z.cut + 1;
    return spacer === g.spacer && pam === g.pam && cutFwd === g.cut
        && iupacRe(z.pam).test(g.pam)
        && g.spacer.length === z.spacer && g.pam.length === z.pam.length;
  }
  async function fetchSeq(genome, chrom, a, b) {
    return String((await jget("/getData/sequence", { genome, chrom, start: a, end: b })).dna).toUpperCase();
  }

  // Expected geometry, written out independently of index.html's catalogue so
  // a typo there is caught rather than mirrored.
  const NUC_SPEC = {
    wt:     { pam:"NGG",    side:3, spacer:20, cut:17, u6G:true  },
    hf:     { pam:"NGG",    side:3, spacer:20, cut:17, u6G:true  },
    spg:    { pam:"NGN",    side:3, spacer:20, cut:17, u6G:true  },
    spry:   { pam:"NRN",    side:3, spacer:20, cut:17, u6G:true  },
    sa:     { pam:"NNGRRT", side:3, spacer:21, cut:18, u6G:true  },
    sakkh:  { pam:"NNNRRT", side:3, spacer:21, cut:18, u6G:true  },
    cas12a: { pam:"TTTV",   side:5, spacer:23, cut:18, u6G:false }
  };

  async function runDesignNuc(gene, species, nuc, deliv) {
    const S = getS();
    document.querySelector('[data-tab="design"]').click();
    $("gene").value = gene;
    $("species").value = species;
    $("nuc").value = nuc;
    if (deliv) $("deliv").value = deliv;
    S.exons = []; S.guides = [];
    $("goGene").click();
    const t0 = Date.now();
    while (Date.now() - t0 < 45000) {
      await new Promise(r => setTimeout(r, 500));
      if (!$("goGene").disabled && S.exons && S.exons.length) return true;
    }
    throw new Error("timeout: design " + gene + "/" + nuc);
  }

  async function nucleases() {
    const S = getS();
    for (const nuc of Object.keys(NUC_SPEC)) {
      const z = NUC_SPEC[nuc];
      await runDesignNuc("GSDMD", "hg38", nuc, "u6");
      const gs = S.guides || [];
      if (!gs.length) { record(`nuclease ${nuc}`, false, "no guides returned"); continue; }

      const a = Math.min(...gs.map(g => g.gStart)) - 50;
      const b = Math.max(...gs.map(g => g.gStart)) + z.spacer + z.pam.length + 50;
      const dna = await fetchSeq("hg38", S.ref.chrom, a, b);

      const bad = gs.filter(g => !checkGuide(dna, a, g, z));
      // The U6 5'-G flag must follow the guide-RNA architecture, not the enzyme name.
      const gFlagWrong = z.u6G
        ? gs.some(g => (g.spacer[0] !== "G") !== !!g.needG)
        : gs.some(g => g.needG);
      record(
        `nuclease ${nuc}`,
        bad.length === 0 && !gFlagWrong,
        bad.length ? `${bad.length}/${gs.length} guides fail geometry`
                   : gFlagWrong ? "U6 G-flag wrong for this guide architecture"
                   : `${gs.length} guides, geometry and U6 flag correct`
      );
    }
    // Both strands must be represented, or the reverse-strand mapping is dead code.
    await runDesignNuc("GSDMD", "hg38", "cas12a", "rnp");
    const strands = [...new Set((S.guides || []).map(g => g.strand))].sort();
    record("nuclease cas12a both strands", strands.length === 2, "strands: " + strands.join(","));
  }

  async function transcripts() {
    for (const c of TRANSCRIPT_CASES) {
      await runDesign(c.gene, c.species, c.annot);
      const S = getS();
      const got = { tx: (S.ref || {}).name, how: S.refHow, domOk: !!(S.dom || {}).ok };
      record(
        `transcript ${c.gene}/${c.species}/${c.annot}`,
        got.tx === c.tx && got.how === c.how && got.domOk === c.domOk,
        `want ${c.tx}/${c.how}/dom=${c.domOk} got ${got.tx}/${got.how}/dom=${got.domOk}`
      );
    }
  }

  async function prime() {
    for (const c of PRIME_CASES) {
      const G = await loadGene(c.gene, c.species, c.tx);
      for (const edit of c.edits) {
        const ok = await runPrime(c.gene, c.species, edit);
        if (!ok) { record(`prime ${c.gene} ${edit}`, false, "site refused: " + ($("xOut").innerText || "").slice(0, 90)); continue; }
        const P = getS().prime;
        if (P.ref !== c.tx) { record(`prime ${c.gene} ${edit}`, false, `transcript drift: ${P.ref} != ${c.tx}`); continue; }

        let pass = true, notes = [];
        for (const p of P.picked) {
          const v = derivePeg(G, p.spacer, p.strand, P.ed, p.pbsL, p.rttLen);
          const geom = !v.err && v.pam === p.pam && v.p17 === p.nickPlus
            && v.dEff === p.d && v.PBS === p.PBS && v.RTT === p.RTT && v.editAfterNick;
          if (!geom) { pass = false; notes.push(`${p.spacer.slice(0, 8)} geometry`); continue; }
          if (v.reach > 0) {
            const f = flapCheck(G, P.ed, p);
            if (!(f.inEdited && f.unique && f.straddles && f.absentFromRef)) {
              pass = false; notes.push(`${p.spacer.slice(0, 8)} flap`);
            }
          }
          for (const n of nickCheck(G, p)) {
            if (!n.ok) { pass = false; notes.push(`${n.pe3b ? "PE3b" : "PE3"} spacer class`); }
            if (n.dist < 15) { pass = false; notes.push(`nick ${n.dist}nt = DSB`); }
          }
        }
        record(`prime ${c.gene} ${edit}`, pass, notes.join("; ") || `${P.picked.length} pegRNA ok`);
      }
    }
    for (const r of REFUSALS) {
      const produced = await runPrime(r.gene, r.species, r.edit);
      record(`refuse ${r.gene} ${r.edit}`, !produced, produced ? "SITE ACCEPTED IT — " + r.why : r.why);
    }
  }

  async function all() {
    results.length = 0;
    await transcripts();
    await nucleases();
    await prime();
    const failed = results.filter(r => !r.pass);
    console.table(results.map(r => ({ check: r.name, pass: r.pass ? "PASS" : "FAIL", detail: r.detail })));
    console.log(`%c${results.length - failed.length}/${results.length} passed`,
      `font-weight:bold;color:${failed.length ? "#c10007" : "#007e46"}`);
    return { passed: results.length - failed.length, failed: failed.length, results: results.slice() };
  }

  global.VERIFY = {
    all, prime, transcripts, nucleases, results,
    // exported so a one-off check can be written in the console
    loadGene, derivePeg, flapCheck, nickCheck, mutate, RC
  };
})(window);
