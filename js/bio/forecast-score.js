/**
 * forecast-score.js — plain-JS port of FORECasT feature extraction + scoring.
 *
 * Bug-compatible port of (MIT licensed, Felicity Allen / SelfTarget):
 *   indel_prediction/predictor/features.py   (calculateFeatures, readFeaturesData)
 *   indel_prediction/predictor/model.py      (calcThetaX, computePredictedProfile)
 *   selftarget_pyutils/selftarget/profile.py (fetchIndelSizeCounts)
 *   selftarget_pyutils/selftarget/indel.py   (tokFullIndel)
 *
 * The goal is to reproduce the reference numbers EXACTLY, including the
 * reference's bugs. Nothing here is "fixed"; every surprising construct carries
 * the features.py line it mirrors.
 *
 * Consumes the output of ./forecast-gen.js. Per predict.py:57
 *     calculateFeaturesForGenIndelFile(tmp_genindels_file, target_seq, pam_idx-3, ...)
 * features are computed against uncut_seq = the ORIGINAL (untrimmed) target
 * sequence and cut_site = pam_idx - 3, NOT against the trimmed window that the
 * generator works in. forecast-gen.js already adds `leftTrim` back onto every
 * left/right, matching what writeGeneratedIndelsToFile emits, so left/right and
 * cut_site here are in the same (original) coordinate system.
 *
 * No dependencies, no build step, no node-only APIs: runs in a browser and node.
 */

/* ------------------------------------------------------------------------- *
 * Python semantics helpers
 * ------------------------------------------------------------------------- */

/** features.py:4 — note the order A,T,G,C (NOT alphabetical). */
const NTS = ['A', 'T', 'G', 'C'];

/**
 * Python `x in range(a, b)`: half-open, and EMPTY whenever b <= a.
 * JS has no range object, so this is spelled out. Several call sites in
 * features.py pass b < a and therefore can never be true — see feature_DelLoc.
 */
function inPyRange(x, a, b) {
  return x >= a && x < b;
}

/**
 * Python s[i], including the negative-index wrap (s[-1] is the last character).
 * features.py indexes uncut_seq without a lower-bound guard in several places;
 * Python would wrap there while a naive JS `s[i]` yields undefined, so the wrap
 * is reproduced. A genuinely out-of-range index raises in Python, so it throws
 * here too rather than silently producing a wrong feature.
 *
 * (For every input the generator can produce this is never actually exercised:
 * see the invariant check in verify-score.mjs, which proves cut_site+offset and
 * every other index stays inside [0, len) across the whole golden set.)
 */
function pyChar(s, i) {
  const j = i < 0 ? s.length + i : i;
  if (j < 0 || j >= s.length) {
    throw new RangeError('string index out of range: ' + i + ' (len ' + s.length + ')');
  }
  return s[j];
}

/*
 * Python s[a:b] is identical to JS s.slice(a, b) for every combination of
 * signs: both add len to a negative bound, clamp at 0, clamp the stop at len,
 * and yield '' when stop <= start. Verified exhaustively (841 (a,b) pairs over
 * a 10-char string, 0 mismatches), so hasLeftMH/hasRightMH below use .slice()
 * directly for features.py:131-132 and 140-141.
 */

/** Python len(s[1:]) / len(s[:-1]) — 0, never negative, for a 0- or 1-char s. */
function lenMinusOne(s) {
  return s.length > 1 ? s.length - 1 : 0;
}

/* ------------------------------------------------------------------------- *
 * Feature groups
 *
 * Each group mirrors one feature_* function in features.py. `labels` is built
 * once at module load in the exact order the Python appends them (the order is
 * load-bearing: it fixes the column order of the features file, which fixes the
 * row order of the theta file). `vals` is a reused 0/1 buffer filled per
 * (indel, loc) by `compute`.
 * ------------------------------------------------------------------------- */

function makeGroup(name, labels, compute) {
  return { name, labels, compute, vals: new Uint8Array(labels.length), base: -1 };
}

/* ---- feature_InsSize (features.py:18-24) ---- */
const G_InsSize = makeGroup(
  'feature_InsSize',
  ['Any Insertion', 'I1', 'I2'],
  (v, uncut, cutSite, left, right, ins) => {
    v[0] = ins.length > 0 ? 1 : 0;
    v[1] = ins.length === 1 ? 1 : 0;
    v[2] = ins.length === 2 ? 1 : 0;
  }
);

/* ---- feature_DelSize (features.py:6-16) ---- */
const G_DelSize = makeGroup(
  'feature_DelSize',
  ['Any Deletion', 'D1', 'D2-3', 'D4-7', 'D8-12', 'D>12'],
  (v, uncut, cutSite, left, right, ins) => {
    const dsize = right - left - 1;
    const isDel = ins.length === 0;
    v[0] = isDel ? 1 : 0;
    v[1] = isDel && dsize === 1 ? 1 : 0;
    v[2] = isDel && inPyRange(dsize, 2, 4) ? 1 : 0;
    // BUG (features.py:13-14), reproduced: the two buckets OVERLAP. D4-7 is
    // range(4,8) = 4..7 and D8-12 is range(7,13) = 7..12, so dsize == 7 sets
    // BOTH features (and D8-12 never fires for dsize == 8 alone being special
    // — it simply starts one early). Writing 8..12 changes the scores.
    v[3] = isDel && inPyRange(dsize, 4, 8) ? 1 : 0;
    v[4] = isDel && inPyRange(dsize, 7, 13) ? 1 : 0;
    v[5] = isDel && dsize > 12 ? 1 : 0;
  }
);

/* ---- feature_DelLoc (features.py:26-39) ---- */
// features.py:29. The last four pairs are DESCENDING, so the Python
// `range(lmin, lmax+1)` they feed is range(-4,-5), range(-7,-9), range(-11,-14),
// range(-16,-29) — all EMPTY. See the BUG note in the compute function.
const DELLOC_L = [[-1, -1], [-2, -2], [-3, -3], [-4, -6], [-7, -10], [-11, -15], [-16, -30]];
const DELLOC_R = [[0, 0], [1, 1], [2, 2], [3, 5], [6, 9], [10, 14], [15, 29]];

const G_DelLoc = makeGroup(
  'feature_DelLoc',
  [
    ...DELLOC_L.map(([a, b]) => 'DL' + a + '-' + b),
    'DL<-30',
    'DL>=0',
    ...DELLOC_R.map(([a, b]) => 'DR' + a + '-' + b),
    'DR<0',
    'DR=>30',
  ],
  (v, uncut, cutSite, left, right, ins) => {
    const dl = left - cutSite;
    const dr = right - cutSite;
    let k = 0;
    // BUG (features.py:29-30), reproduced: for (-4,-6), (-7,-10), (-11,-15) and
    // (-16,-30) the bounds are descending, so range(lmin, lmax+1) is empty and
    // DL-4--6, DL-7--10, DL-11--15 and DL-16--30 are ALWAYS 0 — no matter where
    // the deletion starts. 304 theta entries reference them through PW_ pairs,
    // all of which are therefore dead weight. Writing the obviously intended
    // `lmax <= dl <= lmin` comparison instead reorders the top 10 outcomes on
    // 13 of 22 targets, i.e. it changes published results. inPyRange keeps the
    // half-open, possibly-empty semantics so the emptiness falls out naturally.
    for (const [lmin, lmax] of DELLOC_L) v[k++] = inPyRange(dl, lmin, lmax + 1) ? 1 : 0;
    v[k++] = dl < -30 ? 1 : 0;
    v[k++] = dl >= 0 ? 1 : 0;
    // The DR bounds are ascending, so these behave as intended.
    for (const [rmin, rmax] of DELLOC_R) v[k++] = inPyRange(dr, rmin, rmax + 1) ? 1 : 0;
    v[k++] = dr < 0 ? 1 : 0;
    v[k++] = dr > 30 ? 1 : 0;
    // features.py:37-38 — deletions only.
    if (ins.length > 0) v.fill(0);
  }
);

/* ---- feature_InsLoc (features.py:50-59) ---- */
const INSLOC_L = [[-1, -1], [-2, -2], [-3, -3]];
const G_InsLoc = makeGroup(
  'feature_InsLoc',
  [...INSLOC_L.map(([a, b]) => 'IL' + a + '-' + b), 'IL<-3', 'IL>=0'],
  (v, uncut, cutSite, left, right, ins) => {
    const dl = left - cutSite;
    let k = 0;
    // These three pairs are (-1,-1), (-2,-2), (-3,-3): range(lmin, lmax+1) is a
    // single element each, so unlike feature_DelLoc they all work as intended.
    for (const [lmin, lmax] of INSLOC_L) v[k++] = inPyRange(dl, lmin, lmax + 1) ? 1 : 0;
    v[k++] = dl < -3 ? 1 : 0;
    v[k++] = dl >= 0 ? 1 : 0;
    // features.py:57-58 — insertions only.
    if (ins.length === 0) v.fill(0);
  }
);

/* ---- feature_I1or2Rpt (features.py:119-128) ---- */
const G_I1or2Rpt = makeGroup(
  'feature_I1or2Rpt',
  ['I1Rpt', 'I1NonRpt', 'I2Rpt', 'I2NonRpt'],
  (v, uncut, cutSite, left, right, ins) => {
    const atCut = pyChar(uncut, cutSite - 1);
    const atCut2 = atCut + atCut;
    const adjacent = left - cutSite === -1;
    v[0] = ins === atCut && adjacent ? 1 : 0;
    v[1] = ins.length === 1 && ins !== atCut && adjacent ? 1 : 0;
    v[2] = ins === atCut2 && adjacent ? 1 : 0;
    v[3] = ins.length === 2 && ins !== atCut2 && adjacent ? 1 : 0;
    // features.py:126-127 — insertions only.
    if (ins.length === 0) v.fill(0);
  }
);

/* ---- feature_InsSeq (features.py:41-48) ---- */
const G_InsSeq = (() => {
  const labels = [];
  const specs = [];
  for (const nt of NTS) {
    labels.push('I1_' + nt);
    specs.push(nt);
    for (const nt2 of NTS) {
      labels.push('I2_' + nt + nt2);
      specs.push(nt + nt2);
    }
  }
  return makeGroup('feature_InsSeq', labels, (v, uncut, cutSite, left, right, ins) => {
    for (let i = 0; i < specs.length; i++) v[i] = ins === specs[i] ? 1 : 0;
  });
})();

/* ---- feature_LocalCutSiteSequence, lims=(-5,4) (features.py:61-67) ---- */
const G_LocalCutSiteSequence = (() => {
  const labels = [];
  const offsets = [];
  for (let offset = -5; offset < 4; offset++) {   // Python range(-5, 4)
    for (const nt of NTS) {
      labels.push('CS' + offset + '_NT=' + nt);
      offsets.push(offset);
    }
  }
  return makeGroup('feature_LocalCutSiteSequence', labels, (v, uncut, cutSite) => {
    for (let i = 0; i < labels.length; i += NTS.length) {
      const c = pyChar(uncut, cutSite + offsets[i]);
      for (let k = 0; k < NTS.length; k++) v[i + k] = c === NTS[k] ? 1 : 0;
    }
  });
})();

/* ---- feature_LocalCutSiteSeqMatches, lims=(-3,2) (features.py:69-77) ---- */
const G_LocalCutSiteSeqMatches = (() => {
  const labels = [];
  const pairs = [];
  // Python range(-3,2) then range(-3, offset1): offset1 = -3 contributes
  // NOTHING (range(-3,-3) is empty), giving 10 offset pairs, not 15.
  for (let o1 = -3; o1 < 2; o1++) {
    for (let o2 = -3; o2 < o1; o2++) {
      pairs.push([o1, o2]);
      for (const nt of NTS) labels.push('M_CS' + o1 + '_' + o2 + '_NT=' + nt);
    }
  }
  return makeGroup('feature_LocalCutSiteSeqMatches', labels, (v, uncut, cutSite) => {
    for (let p = 0; p < pairs.length; p++) {
      const c1 = pyChar(uncut, cutSite + pairs[p][0]);
      const c2 = pyChar(uncut, cutSite + pairs[p][1]);
      const same = c1 === c2;
      const o = p * NTS.length;
      for (let k = 0; k < NTS.length; k++) v[o + k] = same && c1 === NTS[k] ? 1 : 0;
    }
  });
})();

/* ---- feature_LocalRelativeSequence, lims=(-3,3) (features.py:79-88) ---- */
const G_LocalRelativeSequence = (() => {
  const labels = [];
  const offsets = [];
  for (let offset = -3; offset < 3; offset++) {   // Python range(-3, 3)
    for (const nt of NTS) {
      // L and R are INTERLEAVED per nucleotide, in this order.
      labels.push('L' + offset + '_NT=' + nt);
      labels.push('R' + offset + '_NT=' + nt);
      offsets.push(offset);
    }
  }
  return makeGroup(
    'feature_LocalRelativeSequence',
    labels,
    (v, uncut, cutSite, left, right, ins) => {
      let i = 0;
      for (let oi = 0; oi < offsets.length; oi++) {
        const offset = offsets[oi];
        const nt = NTS[oi % NTS.length];
        // features.py:84 — guarded on the LOW side only (no upper bound).
        const lOk = left + offset + 1 >= 0;
        v[i++] = lOk && pyChar(uncut, left + 1 + offset) === nt ? 1 : 0;
        // features.py:85 — guarded on the HIGH side only (no lower bound).
        const rOk = right + offset < uncut.length;
        v[i++] = rOk && pyChar(uncut, right + offset) === nt ? 1 : 0;
      }
      // features.py:86-87 — deletions only.
      if (ins.length > 0) v.fill(0);
    }
  );
})();

/* ---- features_SeqMatches, lims=(-3,3) (features.py:90-103) ---- */
const G_SeqMatches = (() => {
  const labels = [];
  const pairs = [];
  for (let lo = -3; lo < 3; lo++) {
    for (let ro = -3; ro < 3; ro++) {
      pairs.push([lo, ro]);
      labels.push('M_L' + lo + '_R' + ro);
      labels.push('X_L' + lo + '_R' + ro);
    }
  }
  return makeGroup('features_SeqMatches', labels, (v, uncut, cutSite, left, right, ins) => {
    const n = uncut.length;
    for (let p = 0; p < pairs.length; p++) {
      const lo = pairs[p][0];
      const ro = pairs[p][1];
      const o = p * 2;
      // BUG (features.py:97), reproduced: the guard is `left+loffset > 0`, but
      // the index actually used on the next line is left+loffset+1. So when
      // left+loffset == 0 the read at index 1 would be perfectly valid, yet both
      // M_L*_R* and X_L*_R* are silently forced to 0 — the pair is dropped
      // rather than evaluated. `>= 0` is clearly what was meant; using it
      // changes the scores, so the strict `> 0` stays.
      if (left + lo > 0 && right + ro < n) {
        const a = pyChar(uncut, left + lo + 1);
        const b = pyChar(uncut, right + ro);
        v[o] = a === b ? 1 : 0;
        v[o + 1] = a !== b ? 1 : 0;
      } else {
        v[o] = 0;
        v[o + 1] = 0;
      }
    }
    // features.py:101-102 — deletions only.
    if (ins.length > 0) v.fill(0);
  });
})();

/*
 * NOT PORTED, deliberately: features_InsSeqMatches (features.py:105-117).
 * It is absent from `feature_list` at features.py:176, so calculateFeatures
 * never calls it, none of its I1M_, I2M_, I1X_ or I2X_ labels reach the
 * features file, and no theta entry names them. (It would also crash on 1-nt
 * insertions at features.py:111, ins_seq[1].)
 */

/* ---- feature_microhomology (features.py:148-164) ---- */

/** features.py:130-137. */
function hasLeftMH(left, right, uncut, mhLen, mismatch) {
  const leftSeq = uncut.slice(left - mhLen, left + 1);
  const rightSeq = uncut.slice(right - mhLen - 1, right);
  // len(left_seq[1:]) / len(right_seq[1:]) — never negative in Python.
  const ll = lenMinusOne(leftSeq);
  const rl = lenMinusOne(rightSeq);
  if (ll !== rl || rl === 0) return 0;
  if (leftSeq[0] === rightSeq[0]) return 0;                                   // longer MH
  if (leftSeq[leftSeq.length - 1] !== rightSeq[rightSeq.length - 1]) return 0; // last must match
  if (leftSeq[1] !== rightSeq[1]) return 0;                                    // first must match
  let m = 0;
  for (let i = 1; i < leftSeq.length; i++) if (leftSeq[i] === rightSeq[i]) m++;
  return m === mhLen - mismatch ? 1 : 0;
}

/** features.py:139-146. */
function hasRightMH(left, right, uncut, mhLen, mismatch) {
  const leftSeq = uncut.slice(left + 1, left + mhLen + 2);
  const rightSeq = uncut.slice(right, right + mhLen + 1);
  const ll = lenMinusOne(leftSeq);
  const rl = lenMinusOne(rightSeq);
  if (ll !== rl || ll === 0) return 0;
  if (leftSeq[leftSeq.length - 1] === rightSeq[rightSeq.length - 1]) return 0;
  if (leftSeq[leftSeq.length - 2] !== rightSeq[rightSeq.length - 2]) return 0;
  if (leftSeq[0] !== rightSeq[0]) return 0;
  let m = 0;
  for (let i = 0; i < ll; i++) if (leftSeq[i] === rightSeq[i]) m++;
  return m === mhLen - mismatch ? 1 : 0;
}

const MH_RANGES = [[1, 1], [2, 2], [3, 3], [4, 6], [7, 10], [11, 15]];

const G_microhomology = (() => {
  const labels = [];
  const specs = [];   // {side:'L'|'R', mismatch:0|1, lens:[...]}
  for (const [mhMin, mhMax] of MH_RANGES) {
    const lens = [];
    for (let x = mhMin; x <= mhMax; x++) lens.push(x);   // range(mh_min, mh_max+1), ascending: fine
    labels.push('L_MH' + mhMin + '-' + mhMax);
    specs.push({ side: 'L', mismatch: 0, lens });
    labels.push('R_MH' + mhMin + '-' + mhMax);
    specs.push({ side: 'R', mismatch: 0, lens });
    if (mhMax > 2) {
      labels.push('L_MM1_MH' + mhMin + '-' + mhMax);
      specs.push({ side: 'L', mismatch: 1, lens });
      labels.push('R_MM1_MH' + mhMin + '-' + mhMax);
      specs.push({ side: 'R', mismatch: 1, lens });
    }
  }
  labels.push('No MH');
  return makeGroup('feature_microhomology', labels, (v, uncut, cutSite, left, right, ins) => {
    let anyOn = 0;
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      let on = 0;
      for (const L of s.lens) {
        const r = s.side === 'L'
          ? hasLeftMH(left, right, uncut, L, s.mismatch)
          : hasRightMH(left, right, uncut, L, s.mismatch);
        if (r) { on = 1; break; }   // Python any()
      }
      v[i] = on;
      anyOn |= on;
    }
    // features.py:161 — 'No MH' is sum(features)==0 over the 20 features above,
    // and it is computed BEFORE the insertion zeroing below.
    v[specs.length] = anyOn ? 0 : 1;
    // features.py:162-163 — deletions only.
    if (ins.length > 0) v.fill(0);
  });
})();

/* ------------------------------------------------------------------------- *
 * calculateFeatures (features.py:174-189)
 *
 * The full vector is the 13 pairwise blocks first (in pairwise_list order),
 * then the 11 linear blocks (in feature_list order, which is the insertion
 * order of the `lin_fts` dict iterated at features.py:186). That order fixes
 * the features-file column order, which fixes the theta-file row order, so it
 * must be exact.
 * ------------------------------------------------------------------------- */

const LINEAR_ORDER = [
  G_InsSize,
  G_DelSize,
  G_DelLoc,
  G_InsLoc,
  G_I1or2Rpt,
  G_InsSeq,
  G_LocalCutSiteSequence,
  G_LocalCutSiteSeqMatches,
  G_LocalRelativeSequence,
  G_SeqMatches,
  G_microhomology,
];

// features.py:178-182. Note entry 9 and entry 11 are the SAME pair,
// ('feature_LocalCutSiteSequence','feature_DelSize') — see the duplicate-column
// note below.
const PAIRWISE_SPEC = [
  [G_DelSize, G_DelLoc],
  [G_InsSeq, G_I1or2Rpt],
  [G_microhomology, G_DelSize],
  [G_microhomology, G_DelLoc],
  [G_LocalRelativeSequence, G_DelSize],
  [G_LocalCutSiteSequence, G_InsSize],
  [G_SeqMatches, G_DelSize],
  [G_LocalRelativeSequence, G_DelLoc],
  [G_LocalCutSiteSequence, G_DelSize],
  [G_LocalCutSiteSeqMatches, G_DelSize],
  [G_LocalCutSiteSequence, G_DelSize],   // exact duplicate of index 8
  [G_LocalCutSiteSequence, G_I1or2Rpt],
  [G_LocalCutSiteSeqMatches, G_I1or2Rpt],
];

/* Build the flat feature layout and the raw (pre-mangling) label list. */
const PAIRWISE = [];
const RAW_NAMES = [];
{
  let base = 0;
  for (const [g1, g2] of PAIRWISE_SPEC) {
    PAIRWISE.push({ g1, g2, base, n2: g2.labels.length });
    for (const l1 of g1.labels) {
      for (const l2 of g2.labels) RAW_NAMES.push('PW_' + l1 + '_vs_' + l2);
    }
    base += g1.labels.length * g2.labels.length;
  }
  for (const g of LINEAR_ORDER) {
    g.base = base;
    for (const l of g.labels) RAW_NAMES.push(l);
    base += g.labels.length;
  }
}

/**
 * pandas de-duplicates repeated CSV header names by suffixing `.1`, `.2`, ...
 * readFeaturesData (features.py:222) reads the features file with
 * pandas.read_csv, so the 216 columns produced twice by PAIRWISE_SPEC[8] and
 * PAIRWISE_SPEC[10] arrive as `PW_CS-5_NT=A_vs_Any Deletion` and
 * `PW_CS-5_NT=A_vs_Any Deletion.1` — and the theta file, written from those
 * same pandas columns, carries BOTH names with DIFFERENT weights. So the model
 * effectively applies theta[name] + theta[name + '.1'] to that one feature.
 * Reproducing the mangling is what makes those 216 weights land at all.
 */
const FEATURE_NAMES = (() => {
  const seen = new Map();
  return RAW_NAMES.map((n) => {
    const c = seen.get(n);
    if (c === undefined) {
      seen.set(n, 0);
      return n;
    }
    seen.set(n, c + 1);
    return n + '.' + (c + 1);
  });
})();

const NFEAT = FEATURE_NAMES.length;   // 3633

/** The feature names, in theta-file order. Exported for verification. */
export function featureNames() {
  return FEATURE_NAMES.slice();
}

/**
 * OR one (indel, loc)'s feature vector into `bits`.
 *
 * readFeaturesData (features.py:221-225) does
 *     1*feature_data[['Indel'] + feature_cols].groupby('Indel').any()
 * i.e. for each indel LABEL, every feature is the logical OR across ALL of that
 * label's locs, flattened back to 0/1. Crucially the OR is applied to the
 * PAIRWISE columns too, so the products must be formed per loc and ORed after —
 * OR-ing the linear features first and multiplying afterwards would give
 * different (larger) pairwise features.
 */
function orFeaturesForLoc(bits, uncut, cutSite, left, right, ins) {
  for (const g of LINEAR_ORDER) {
    g.compute(g.vals, uncut, cutSite, left, right, ins);
  }
  // features_pairwise (features.py:166-172): val1*val2 over the cross product,
  // in (outer = group1, inner = group2) order.
  for (const pw of PAIRWISE) {
    const v1 = pw.g1.vals;
    const v2 = pw.g2.vals;
    for (let i = 0; i < v1.length; i++) {
      if (!v1[i]) continue;                 // 0 * anything == 0
      const row = pw.base + i * pw.n2;
      for (let j = 0; j < pw.n2; j++) if (v2[j]) bits[row + j] = 1;
    }
  }
  for (const g of LINEAR_ORDER) {
    const v = g.vals;
    const b = g.base;
    for (let i = 0; i < v.length; i++) if (v[i]) bits[b + i] = 1;
  }
}

/* theta objects are reused across calls; cache the ordered vector. */
const THETA_CACHE = new WeakMap();

/* A weight that does not resolve used to become 0, on the reasoning that a
 * feature with no theta entry contributes nothing. That is true of ONE
 * missing weight and false of a mismatched weight FILE, which is the case
 * that actually happens: regenerate the weights from a newer SelfTarget
 * release, rename a feature, truncate the JSON, and every lookup misses. The
 * score vector is then all zeros, softmax over equal values is uniform, and
 * predictProfile returns a smooth profile over several hundred outcomes with
 * a perfectly stable frameshift fraction. Nothing is out of range, nothing
 * throws, and the panel presents it as a prediction.
 *
 * The reference refuses the mirror case outright - predict.py:62-63 raises
 * when a theta column names no feature - so refusing is the upstream
 * behaviour as well as the safe one. The shipped file matches FEATURE_NAMES
 * exactly, both ways, 3633 of 3633, so the invariant asserted here is the one
 * that holds today and the one a replacement file has to keep. */
function thetaVector(theta) {
  if (theta instanceof Map) {
    const a = new Float64Array(NFEAT);
    let seen = 0;
    for (let i = 0; i < NFEAT; i++) {
      const w = theta.get(FEATURE_NAMES[i]);
      if (typeof w === 'number') { a[i] = w; seen++; }
    }
    checkTheta(seen, theta.size);
    return a;
  }
  if (theta === null || typeof theta !== 'object') {
    throw new TypeError('theta must be an object or Map of {featureName: weight}');
  }
  const hit = THETA_CACHE.get(theta);
  if (hit) return hit;
  const a = new Float64Array(NFEAT);
  let seen = 0;
  for (let i = 0; i < NFEAT; i++) {
    const w = theta[FEATURE_NAMES[i]];
    if (typeof w === 'number') { a[i] = w; seen++; }
  }
  checkTheta(seen, Object.keys(theta).length);
  THETA_CACHE.set(theta, a);
  return a;
}

/* Thrown, not logged: forecast.js already has a path for a weights file it
   could not load, and a wrong file has to take the same one. The counts are
   in the message because they say WHICH way it is wrong - a short file, or a
   file about another feature set. */
function checkTheta(seen, given) {
  if (seen === NFEAT && given === NFEAT) return;
  throw new Error(
    `theta does not match this model: ${seen} of ${NFEAT} features carry a ` +
    `numeric weight, and the object holds ${given} entries. FORECasT weights ` +
    `must name exactly the ${NFEAT} features featureNames() lists.`);
}

/* ------------------------------------------------------------------------- *
 * Scoring — model.py calcThetaX (102-103) + computePredictedProfile (156-161)
 * ------------------------------------------------------------------------- */

/**
 * Predicted indel profile, as counts per 1000 (softmax * 1000).
 *
 * @param {string} targetSeq ORIGINAL (untrimmed) target sequence
 * @param {number} pamIdx    index of the first PAM base in targetSeq
 * @param {{indels: Array<{label:string, locs:Array<{left:number,right:number,ins:string}>}>}} generated
 *        output of generateIndels() from ./forecast-gen.js
 * @param {Object<string,number>|Map<string,number>} theta feature name -> weight
 * @returns {Object<string,number>} indel label -> predicted count per 1000
 */
export function predictProfile(targetSeq, pamIdx, generated, theta) {
  const uncut = String(targetSeq);
  const cutSite = (pamIdx | 0) - 3;     // predict.py:57 passes pam_idx-3
  const th = thetaVector(theta);

  const labels = [];
  const expVals = [];
  const bits = new Uint8Array(NFEAT);

  for (const indel of generated.indels) {
    // An empty label is possible (see forecast-gen.js computeMatchScore), and
    // pandas.read_csv turns an empty 'Indel' cell into NaN, which
    // groupby('Indel') then DROPS (dropna defaults to True). So the reference
    // silently discards such rows and they never reach the profile; dropped
    // here too rather than "fixed" into a real outcome.
    if (indel.label === '' || indel.label === null || indel.label === undefined) continue;

    bits.fill(0);
    for (const loc of indel.locs) {
      orFeaturesForLoc(bits, uncut, cutSite, loc.left, loc.right, loc.ins || '');
    }

    // calcThetaX: sum(theta * row[feature_columns]) — a plain left-to-right sum
    // in feature-column order. Zero features are skipped, which is EXACTLY
    // equivalent in IEEE-754 double arithmetic (x + 0.0 === x for finite x), and
    // ascending iteration preserves the summation order.
    let tx = 0;
    for (let i = 0; i < NFEAT; i++) if (bits[i]) tx += th[i];

    labels.push(indel.label);
    expVals.push(Math.exp(tx));
  }

  let sumExp = 0;
  for (let i = 0; i < expVals.length; i++) sumExp += expVals[i];

  // computePredictedProfile (model.py:159): expthetax*1000/sum_exp.
  // Object.create(null) so that labels can never collide with Object.prototype.
  const profile = Object.create(null);
  for (let i = 0; i < labels.length; i++) {
    profile[labels[i]] = (expVals[i] * 1000) / sumExp;
  }
  return profile;
}

/* ------------------------------------------------------------------------- *
 * Frame shift
 * ------------------------------------------------------------------------- */

/**
 * tokFullIndel, restricted to what the frame-shift calculation needs
 * (selftarget/indel.py:4-23). Returns {itype, isize, I, D}.
 */
function tokFullIndel(indel) {
  const toks = String(indel).split('_');
  const indelType = toks[0];
  const details = toks.length > 1 ? toks[1] : '';
  // selftarget/indel.py:9 — r'([CLRDI]+)(-?\d+)'
  const d = { I: 0, D: 0, C: 0 };
  const re = /([CLRDI]+)(-?\d+)/g;
  let m;
  while ((m = re.exec(details)) !== null) d[m[1]] = parseInt(m[2], 10);
  // selftarget/indel.py:19-22
  const isize = indelType[0] === '-' ? 0 : parseInt(indelType.slice(1), 10);
  return { itype: indelType[0], isize, I: d.I, D: d.D };
}

/**
 * Fraction (0-100) of the predicted outcomes that shift the reading frame.
 *
 * HOW THE FRAME SHIFT IS DECIDED — straight from the reference, not invented:
 *   selftarget/profile.py:393-410 (fetchIndelSizeCounts) is the only place the
 *   reference splits a profile into in-frame and out-of-frame. For each label
 *   other than '-' it takes
 *        itype, isize, details, _ = tokFullIndel(indel)
 *        net_isize = isize - details['I'] - details['D']
 *        in-frame iff net_isize % 3 == 0
 *   and accumulates the profile weight into inframe / outframe. predict.py:71-72
 *   then reports in_frame_perc = in_frame*100/(in_frame+out_frame).
 *   This function returns the complement, out_frame*100/(in_frame+out_frame).
 *
 *   `net_isize` is the primary size from the label prefix (D<n> / I<n>) minus
 *   the secondary sizes carried in the label's cigar: a 'D5_L-3I2R2' outcome
 *   deletes 5 and inserts 2, net 3, and counts as IN frame. The label's I and D
 *   fields (not its L/R/C positions) are what matter, so the frame shift is read
 *   off the label and the locs are not consulted — which also means a deletion
 *   of 3 and an insertion of 3 are both treated as in-frame, exactly as the
 *   reference does.
 *
 *   The constant FRAME_SHIFT (selftarget/profile.py:12, used at predict.py:83)
 *   is unrelated to this computation: it is just the dict key 'frame_shift'
 *   under which a pre-measured percentage is stashed when reading a profile
 *   FILE (profile.py:371). It defines no formula.
 *
 * @param {Object<string,number>|Map<string,number>} profile output of predictProfile
 * @returns {number} percentage (0-100); NaN if there is nothing to score
 */
export function frameshiftFraction(profile) {
  const entries = profile instanceof Map ? profile.entries() : Object.entries(profile);
  let inFrame = 0;
  let outFrame = 0;
  for (const [label, weight] of entries) {
    if (label === '-') continue;                      // profile.py:399-400
    const t = tokFullIndel(label);
    const net = t.isize - t.I - t.D;
    // Python's % on a negative operand returns a non-negative result for a
    // positive modulus; net is never negative for generator output, but the
    // Python-compatible form is used so the two can never diverge.
    if (((net % 3) + 3) % 3 === 0) inFrame += weight;
    else outFrame += weight;
  }
  const total = inFrame + outFrame;
  // predict.py:72 computes in_frame*100/(in+out) and would ZeroDivisionError on
  // an empty profile; NaN is returned here instead of inventing a value.
  return (outFrame * 100.0) / total;
}
