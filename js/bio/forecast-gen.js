/**
 * forecast-gen.js — plain-JS port of the FORECasT candidate-indel generator.
 *
 * Bug-compatible port of (MIT licensed, Felicity Allen / SelfTarget):
 *   indel_analysis/indelmap/indelgentarget.cpp   (driver: trimming + cut_idx)
 *   indel_analysis/indelmap/gen.cpp              (generateAllIndels, inserts, writer)
 *   indel_analysis/indelmap/indel.cpp            (IndelXX::computeMatchScore aligner)
 *
 * The goal is byte-for-byte agreement with the reference binary
 * `indelgentarget <seq> <pam_idx> <out>`, INCLUDING its quirks. Nothing here is
 * "fixed"; every surprising construct is commented with the C++ path:line it
 * mirrors.
 *
 * Deliberately NOT ported:
 *   - readmap.cpp / getIndelForReadIfMappable: indelgentarget.cpp:65 passes
 *     check_mappable=false, so `mappable` is hard-true and that path is dead.
 *   - IndelXX::collectMutations (indel.cpp:136-201) and the `muts` string: the
 *     caller (gen.cpp:71,75) declares `muts` as a throw-away local and
 *     writeGeneratedIndelsToFile never emits it. collectMutations touches no
 *     member state, so dropping it cannot change the generated labels.
 *   - revCmp / revCmpSeq / generateI1to3Indels / microhomology helpers: not on
 *     the indelgentarget code path.
 *   - oligo.reverse is always false here (indelgentarget.cpp:64 passes false),
 *     so the `if (oligo.reverse)` branches in indel.cpp are omitted.
 *
 * No dependencies, no build step, no node-only APIs: runs in a browser and in node.
 */

/* ------------------------------------------------------------------------- *
 * Constants (indelgentarget.cpp:8-10,28-29 and indel.h:13-16)
 * ------------------------------------------------------------------------- */

const MAX_DEL_SIZE = 30;            // indelgentarget.cpp:8
const MAX_INS_SIZE = 2;             // indelgentarget.cpp:9
const MAX_DEL_TO_ALLOW_INS = 0;     // indelgentarget.cpp:10
const MAX_FLANK = 50;               // indelgentarget.cpp:28
const MIN_FLANK = 10;               // indelgentarget.cpp:29
const MAX_CUT_DIST = 4;             // indelgentarget.cpp:41

const MAX_T = 300;                  // indel.h:13
const MAX_R = 300;                  // indel.h:14
const MAX_INDEL = 2;                // indel.h:15
const GAP_PENALTY = 8;              // indel.h:16

const CODE_N = 78;                  // 'N'

/* ------------------------------------------------------------------------- *
 * The two DP tables: int y_left/y_right[MAX_T+2][MAX_R+2][MAX_INDEL+1][2]
 * (indel.h:32-33). Flat Int32Array with explicit strides; zero-initialised,
 * exactly like the file-scope `IndelXX gen_indel_xx;` global (gen.cpp:48) whose
 * members get static zero-initialisation before the constructor runs.
 *
 * Only the boundary cells are seeded (initY); every interior cell that is ever
 * read is written by populateY first (an independent experiment poisoning the
 * tables with 0x5A produced byte-identical output), but zero-init is kept.
 *
 * The tables are allocated once and reused across calls, mirroring the C++
 * global: initY() seeds boundaries that populateY never overwrites, so one
 * seeding is enough.
 * ------------------------------------------------------------------------- */

const DIM_J = MAX_R + 2;                      // 302
const STRIDE_LEN = 2;                         // trailing [2] axis
const STRIDE_J = (MAX_INDEL + 1) * STRIDE_LEN; // 6
const STRIDE_I = DIM_J * STRIDE_J;             // 1812
const Y_SIZE = (MAX_T + 2) * STRIDE_I;         // 302 * 1812

const yLeft = new Int32Array(Y_SIZE);
const yRight = new Int32Array(Y_SIZE);

/** flat index for y[i][j][len][k] */
function at(i, j, len, k) {
  return i * STRIDE_I + j * STRIDE_J + len * STRIDE_LEN + k;
}

let yInitialised = false;

/** IndelXX::initY — indel.cpp:43-76 */
function initY() {
  yLeft[at(0, 0, 0, 0)] = 0;
  yLeft[at(0, 0, 0, 1)] = -1000;
  for (let len = 1; len <= MAX_INDEL; len++) {
    yLeft[at(0, 0, len, 1)] = -1000;
    yLeft[at(0, 0, len, 0)] = -1000;
  }
  yRight[at(MAX_T + 1, MAX_R + 1, 0, 0)] = 0;
  yRight[at(MAX_T + 1, MAX_R + 1, 0, 1)] = -1000;
  for (let len = 1; len <= MAX_INDEL; len++) {
    yRight[at(MAX_T + 1, MAX_R + 1, len, 1)] = -1000;
    yRight[at(MAX_T + 1, MAX_R + 1, len, 0)] = -1000;
  }
  for (let i = 1; i < MAX_T + 2; i++) {
    for (let len = 0; len <= MAX_INDEL; len++) {
      yLeft[at(i, 0, len, 0)] = -GAP_PENALTY;
      yLeft[at(i, 0, len, 1)] = -GAP_PENALTY;
    }
  }
  for (let j = 1; j < MAX_R + 2; j++) {
    for (let len = 0; len <= MAX_INDEL; len++) {
      yLeft[at(0, j, len, 0)] = -GAP_PENALTY;
      yLeft[at(0, j, len, 1)] = -GAP_PENALTY;
    }
  }
  // NOTE the asymmetric bounds: these two loops stop one short of MAX+1, which
  // is what keeps y_right[301][301] at the 0/-1000 seed set above (indel.cpp:65-75).
  for (let j = 0; j < MAX_R + 1; j++) {
    for (let len = 0; len <= MAX_INDEL; len++) {
      yRight[at(MAX_T + 1, j, len, 0)] = -GAP_PENALTY;
      yRight[at(MAX_T + 1, j, len, 1)] = -GAP_PENALTY;
    }
  }
  for (let i = 0; i < MAX_T + 1; i++) {
    for (let len = 0; len <= MAX_INDEL; len++) {
      yRight[at(i, MAX_R + 1, len, 0)] = -GAP_PENALTY;
      yRight[at(i, MAX_R + 1, len, 1)] = -GAP_PENALTY;
    }
  }
  yInitialised = true;
}

/* Scratch for populateSummary: `int y_*_summary[MAX_R+1][2]` (indel.cpp:274-275).
 * In C++ these are *uninitialised* stack arrays; populateSummary fills indices
 * 1..R and computeMatchScore only ever reads indices 1..R, so no garbage is
 * consumed. Reused buffers here for the same reason. */
const sumLeft = new Int32Array((MAX_R + 1) * 2);
const sumRight = new Int32Array((MAX_R + 1) * 2);

/* IndelXX members min/max_{left,right}_{i,j} (indel.h:35-36). In C++ they
 * persist across computeMatchScore calls within one process and start at 0.
 * Reset to 0 at the top of each generateIndels() call, which reproduces a fresh
 * `indelgentarget` process exactly. (A prior 409-target experiment found reset
 * and no-reset byte-identical; the verify harness re-confirms.) */
let minLeftI = 0, maxLeftI = 0, minRightI = 0, maxRightI = 0;
let minLeftJ = 0, maxLeftJ = 0, minRightJ = 0, maxRightJ = 0;

/* ------------------------------------------------------------------------- *
 * IndelXX::populateY — indel.cpp:87-134
 *
 * The C++ takes a pointer-to-whole-array (`int (*y_ptr)[302][302][3][2]`) and
 * indexes `(*y_ptr)[i][j][len][k]`, i.e. plain 4-D indexing into one of the two
 * tables. The right pass walks BACKWARDS (adj=-1) from i=MAX_T/j=MAX_R and
 * reaches the sequences through T_off/R_off so that index MAX_T maps to the last
 * template base: oligo.seq[i-1-T_off] with T_off = MAX_T-T (indel.cpp:97-99,108).
 * ------------------------------------------------------------------------- */
function populateY(tCodes, T, rCodes, R, left, cutIdx, maxCutDist) {
  let y, startI, endI, adj, startJ, endJ, tOff, rOff;
  if (left) {
    y = yLeft;
    startI = 1; endI = cutIdx + maxCutDist + 1; adj = 1;
    startJ = 1; endJ = R + 1; tOff = 0; rOff = 0;
  } else {
    y = yRight;
    tOff = MAX_T - T; rOff = MAX_R - R;
    startI = MAX_T; endI = tOff + cutIdx - maxCutDist - 1; adj = -1;
    startJ = MAX_R; endJ = rOff;
  }

  for (let i = startI; i !== endI; i += adj) {
    const tc = tCodes[i - 1 - tOff];
    const isN = tc === CODE_N;
    const rowI = i * STRIDE_I;
    const rowIm = (i - adj) * STRIDE_I;
    for (let j = startJ; j !== endJ; j += adj) {
      const rc = rCodes[j - 1 - rOff];
      // match = 2*(equal) - (not equal); 'N' in the template scores +1
      // (indel.cpp:108-109)
      const match = isN ? 1 : (tc === rc ? 2 : -1);

      const cur = rowI + j * STRIDE_J;              // [i][j][0][0]
      const diag = rowIm + (j - adj) * STRIDE_J;    // [i-adj][j-adj][0][0]

      // Non-gap: start from -1000 and take the best of (diag, closing a 1-2bp
      // deletion, closing a 1-2bp insertion). indel.cpp:110-120
      let best = -1000;
      let v = y[diag] + match;
      if (v > best) best = v;
      for (let dlen = 1; dlen <= MAX_INDEL; dlen++) {
        v = y[diag + dlen * STRIDE_LEN] + match;
        if (v > best) best = v;
      }
      for (let ilen = 1; ilen <= MAX_INDEL; ilen++) {
        v = y[diag + ilen * STRIDE_LEN + 1] + match;
        if (v > best) best = v;
      }
      y[cur] = best;

      // Deletions (indel.cpp:123-125). len>=2 copies the PREVIOUS row's len-1
      // cell, not the cell just written.
      const up = rowIm + j * STRIDE_J;              // [i-adj][j][0][0]
      y[cur + 1 * STRIDE_LEN] = y[up] - GAP_PENALTY;
      for (let dlen = 2; dlen <= MAX_INDEL; dlen++) {
        y[cur + dlen * STRIDE_LEN] = y[up + (dlen - 1) * STRIDE_LEN];
      }

      // Insertions (indel.cpp:128-130)
      const back = rowI + (j - adj) * STRIDE_J;     // [i][j-adj][0][0]
      y[cur + 1 * STRIDE_LEN + 1] = y[back] - GAP_PENALTY;
      for (let ilen = 2; ilen <= MAX_INDEL; ilen++) {
        y[cur + ilen * STRIDE_LEN + 1] = y[back + (ilen - 1) * STRIDE_LEN + 1];
      }
    }
  }
}

/* ------------------------------------------------------------------------- *
 * IndelXX::populateSummary — indel.cpp:205-226
 * For each read position j, the best template position i away from the cut site.
 * Writes summary[j - R_off] = {score, best_i - T_off}; best_i is -1 (and score
 * -1000) when the i-range is empty, which is kept.
 * ------------------------------------------------------------------------- */
function populateSummary(sum, left, R, T, cutIdx, maxCutDist) {
  let y = yLeft, tOff = 0, rOff = 0;
  let startI = 1, endI = cutIdx - maxCutDist, startJ = 1, endJ = R + 1;
  if (!left) {
    tOff = MAX_T - T; rOff = MAX_R - R;
    y = yRight;
    startI = cutIdx + maxCutDist + 1 + tOff; endI = MAX_T + 1;
    startJ = rOff + 1; endJ = MAX_R + 1;
  }
  for (let j = startJ; j < endJ; j++) {
    let score = -1000, bestI = -1;
    const colJ = j * STRIDE_J;
    for (let i = startI; i < endI; i++) {
      const v = y[i * STRIDE_I + colJ];
      if (v > score) { score = v; bestI = i; }
    }
    const o = (j - rOff) * 2;
    sum[o] = score;
    sum[o + 1] = bestI - tOff;
  }
}

/* ------------------------------------------------------------------------- *
 * IndelXX::updateMinMaxIJ — indel.cpp:228-249
 * Ties EXPAND the min/max envelope; a strictly better score RESETS it. Callers
 * skip this entirely when score < bestScore, which is exactly the C++ no-op.
 * ------------------------------------------------------------------------- */
function updateMinMaxIJ(leftI, leftJ, rightI, rightJ, score, bestScore) {
  if (score === bestScore) {
    if (leftI < minLeftI) minLeftI = leftI;
    if (leftJ < minLeftJ) minLeftJ = leftJ;
    if (leftI > maxLeftI) maxLeftI = leftI;
    if (leftJ > maxLeftJ) maxLeftJ = leftJ;
    if (rightI < minRightI) minRightI = rightI;
    if (rightJ < minRightJ) minRightJ = rightJ;
    if (rightI > maxRightI) maxRightI = rightI;
    if (rightJ > maxRightJ) maxRightJ = rightJ;
  } else if (score > bestScore) {
    minLeftI = leftI; maxLeftI = leftI;
    minLeftJ = leftJ; maxLeftJ = leftJ;
    minRightI = rightI; maxRightI = rightI;
    minRightJ = rightJ; maxRightJ = rightJ;
    bestScore = score;
  }
  return bestScore;
}

/* ------------------------------------------------------------------------- *
 * IndelXX::computeMatchScore — indel.cpp:253-363
 *
 * Returns the indel LABEL (the C++ `output_indel_str`). Two cases leave that
 * string untouched, and because gen.cpp:71 re-declares it empty on every
 * iteration, the observable value is the empty string "":
 *   - template/read longer than MAX_T/MAX_R (indel.cpp:257-264), and
 *   - best_score < 0.5*read length (indel.cpp:322).
 * "" is NOT "-", so gen.cpp:77 still records it: an empty label can legitimately
 * appear in the output. That is reproduced, not fixed.
 * ------------------------------------------------------------------------- */
function computeMatchScore(tCodes, T, rCodes, R, cutIdx, maxCutDist) {
  const tOff = MAX_T - T;
  const rOff = MAX_R - R;
  if (tOff < 0 || rOff < 0) return '';   // indel.cpp:257-264: prints, returns -1

  populateY(tCodes, T, rCodes, R, true, cutIdx, maxCutDist);
  populateY(tCodes, T, rCodes, R, false, cutIdx, maxCutDist);

  let bestScore = -1;                    // indel.cpp:271

  populateSummary(sumLeft, true, R, T, cutIdx, maxCutDist);
  populateSummary(sumRight, false, R, T, cutIdx, maxCutDist);

  const loI = cutIdx - maxCutDist;
  const hiI = cutIdx + maxCutDist;

  // (1) best score away from the cut site — indel.cpp:278-285
  for (let leftJ = 1; leftJ <= R; leftJ++) {
    const ls = sumLeft[leftJ * 2];
    const leftI = sumLeft[leftJ * 2 + 1];
    for (let rightJ = leftJ + 1; rightJ <= R; rightJ++) {
      const score = ls + sumRight[rightJ * 2];
      if (score < bestScore) continue;
      bestScore = updateMinMaxIJ(leftI, leftJ, sumRight[rightJ * 2 + 1], rightJ, score, bestScore);
    }
  }

  // (2) left_i summarised, right_i inside the ambiguous region — indel.cpp:288-296
  for (let rightI = loI; rightI <= hiI; rightI++) {
    const rowR = (rightI + tOff) * STRIDE_I;
    for (let leftJ = 1; leftJ <= R; leftJ++) {
      const leftI = sumLeft[leftJ * 2 + 1];
      const ls = sumLeft[leftJ * 2];
      for (let rightJ = leftJ + 1; rightJ <= R; rightJ++) {
        const score = ls + yRight[rowR + (rightJ + rOff) * STRIDE_J];
        if (score < bestScore) continue;
        bestScore = updateMinMaxIJ(leftI, leftJ, rightI, rightJ, score, bestScore);
      }
    }
  }

  // (3) left_i inside the ambiguous region, right_i summarised — indel.cpp:299-307
  for (let rightJ = 1; rightJ <= R; rightJ++) {
    const rightI = sumRight[rightJ * 2 + 1];
    const rs = sumRight[rightJ * 2];
    for (let leftI = loI; leftI <= hiI; leftI++) {
      const rowL = leftI * STRIDE_I;
      for (let leftJ = 1; leftJ < rightJ; leftJ++) {
        const score = rs + yLeft[rowL + leftJ * STRIDE_J];
        if (score < bestScore) continue;
        bestScore = updateMinMaxIJ(leftI, leftJ, rightI, rightJ, score, bestScore);
      }
    }
  }

  // (4) both i inside the ambiguous region — indel.cpp:310-319
  for (let leftI = loI; leftI <= hiI; leftI++) {
    const rowL = leftI * STRIDE_I;
    for (let rightI = leftI + 1; rightI <= hiI; rightI++) {
      const rowR = (rightI + tOff) * STRIDE_I;
      for (let leftJ = 1; leftJ <= R; leftJ++) {
        const lv = yLeft[rowL + leftJ * STRIDE_J];
        for (let rightJ = leftJ + 1; rightJ <= R; rightJ++) {
          const score = lv + yRight[rowR + (rightJ + rOff) * STRIDE_J];
          if (score < bestScore) continue;
          bestScore = updateMinMaxIJ(leftI, leftJ, rightI, rightJ, score, bestScore);
        }
      }
    }
  }

  if (bestScore < 0.5 * R) return '';    // indel.cpp:322, label left untouched

  // Interpret what happened — indel.cpp:325-355 (oligo.reverse is false here)
  const delSize = minRightI - minLeftI - 1;
  const insSize = minRightJ - minLeftJ - 1;
  const centralDsize = maxLeftI - minLeftI;
  // central_isize (max_left_j - min_left_j) is computed in the C++ but its only
  // use is commented out (indel.cpp:345,352), so it is omitted here.
  const left = minLeftI - cutIdx - 1;
  const right = maxRightI - cutIdx - 1;

  // Note the `del_size < 4` arm fires for NEGATIVE equal sizes too; kept as is.
  if (delSize === insSize && delSize < 4) return '-';
  if (delSize >= insSize && delSize > 0) {
    let s = 'D' + delSize + '_L' + left;
    if (insSize > 0) s += 'I' + insSize;
    if (centralDsize > 0) s += 'C' + centralDsize;
    return s + 'R' + right;
  }
  if (insSize > delSize && insSize > 0) {
    let s = 'I' + insSize + '_L' + left;
    if (delSize > 0) s += 'D' + delSize;
    if (centralDsize > 0) s += 'C' + centralDsize;
    return s + 'R' + right;
  }
  return '-';
}

/* ------------------------------------------------------------------------- *
 * getAllInsertionsOfSize — gen.cpp:35-46
 * nts = "ATGC", least-significant base first, so for isize=2 the order is
 * AA,TA,GA,CA,AT,... Size 0 yields exactly one element: the empty string.
 * ------------------------------------------------------------------------- */
function getAllInsertionsOfSize(isize) {
  const nts = 'ATGC';
  const out = [];
  const n = Math.pow(4, isize);
  for (let i = 0; i < n; i++) {
    let ins = '';
    let tmp = i;
    for (let j = 0; j < isize; j++) {
      ins += nts[tmp % 4];
      tmp = Math.floor(tmp / 4);
    }
    out.push(ins);
  }
  return out;
}

/** std::string operator< : byte-wise (memcmp) then shorter-first.
 *  Labels are pure ASCII, so comparing UTF-16 code units is equivalent. */
function cmpStdString(a, b) {
  const n = a.length < b.length ? a.length : b.length;
  for (let i = 0; i < n; i++) {
    const d = a.charCodeAt(i) - b.charCodeAt(i);
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

function toCodes(s) {
  const a = new Int32Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}

/* ------------------------------------------------------------------------- *
 * Public API
 * ------------------------------------------------------------------------- */

/**
 * Port of indelgentarget.cpp main() + generateAllIndels + writeGeneratedIndelsToFile.
 *
 * @param {string} targetSeq upper-case ACGT target sequence
 * @param {number} pamIdx    index of the first PAM base in targetSeq
 * @returns {{leftTrim:number, cutIdx:number, seq:string,
 *            indels: Array<{label:string, locs:Array<{left:number,right:number,ins:string}>}>}}
 *   `indels` is ordered exactly as the C++ std::map iterates (byte-wise by
 *   label), and left/right already carry the +leftTrim offset that
 *   writeGeneratedIndelsToFile applies (gen.cpp:159-161).
 */
export function generateIndels(targetSeq, pamIdx) {
  if (!yInitialised) initY();

  // Fresh-process state: the C++ global IndelXX starts zeroed (gen.cpp:48).
  minLeftI = 0; maxLeftI = 0; minRightI = 0; maxRightI = 0;
  minLeftJ = 0; maxLeftJ = 0; minRightJ = 0; maxRightJ = 0;

  let seq = String(targetSeq);
  let pam = pamIdx | 0;

  // Trim if too long — indelgentarget.cpp:46-55.
  // `seq.size() - pam_idx` is SIZE_T arithmetic in the C++, so a pam_idx past
  // the end of the sequence wraps to a huge value and the branch is taken.
  let leftTrim = 0;
  const tailDiff = seq.length - pam;
  if (tailDiff < 0 || tailDiff > MAX_FLANK) {
    seq = seq.substring(0, Math.max(0, pam + 50));  // literal 50, as in the C++
  }
  if (pam > MAX_FLANK) {
    seq = seq.substring(pam - MAX_FLANK);
    leftTrim = pam - MAX_FLANK;
    pam = MAX_FLANK;
  }

  // indelgentarget.cpp:58-60 asserts live in validateTarget(), not here.

  const cutIdx = pam - 3;                           // indelgentarget.cpp:64
  const T = seq.length;
  const tCodes = toCodes(seq);

  // generateAllIndels — gen.cpp:50-88
  const byLabel = new Map();
  const leftMin = Math.max(0, cutIdx - MAX_DEL_SIZE - 1);
  const rightMax = Math.min(T, cutIdx + MAX_DEL_SIZE + 1);

  for (let left = leftMin; left < cutIdx; left++) {
    const prefix = seq.substring(0, left + 1);
    for (let right = cutIdx; right < rightMax; right++) {
      const dsize = right - left - 1;
      if (dsize > MAX_DEL_SIZE) continue;
      // Insertions are only enumerated when dsize <= MAX_DEL_TO_ALLOW_INS (0),
      // i.e. only for the single adjacent pair (cut_idx-1, cut_idx). gen.cpp:64
      const maxIns = MAX_INS_SIZE * (dsize <= MAX_DEL_TO_ALLOW_INS ? 1 : 0);
      const suffix = seq.substring(right);
      for (let isize = 0; isize <= maxIns; isize++) {
        const inserts = getAllInsertionsOfSize(isize);
        for (let k = 0; k < inserts.length; k++) {
          const ins = inserts[k];
          const readSeq = prefix + ins + suffix;
          if (readSeq.length < 2) continue;          // gen.cpp:70
          const label = computeMatchScore(
            tCodes, T, toCodes(readSeq), readSeq.length, cutIdx, MAX_CUT_DIST);
          // check_mappable is false, so `mappable` is always true. gen.cpp:77
          if (label !== '-') {
            let locs = byLabel.get(label);
            if (locs === undefined) { locs = []; byLabel.set(label, locs); }
            locs.push({ left, right, ins });
          }
        }
      }
    }
  }

  // std::map iteration order: byte-wise by label. A JS Map is insertion
  // ordered, so sort explicitly (gen.h:21, gen.cpp:153-165).
  const labels = Array.from(byLabel.keys()).sort(cmpStdString);

  const indels = labels.map((label) => ({
    label,
    locs: byLabel.get(label).map((l) => ({
      left: l.left + leftTrim,
      right: l.right + leftTrim,
      ins: l.ins,
    })),
  }));

  return { leftTrim, cutIdx, seq, indels };
}

/**
 * Standalone input validation. The three asserts at indelgentarget.cpp:58-60
 * are compiled out of a Release build (-DNDEBUG), so generateIndels() does not
 * enforce them; callers use this instead.
 *
 * The asserts apply to the sequence AFTER trimming, which is reproduced here.
 * Non-ACGT is also rejected: the C++ silently accepts 'N' (indel.cpp:109 scores
 * it +1) and would yield a feature vector the FORECasT model never saw. The
 * whole input is checked, not just the retained window, so a caller never gets
 * a silent pass on a sequence it believes was validated.
 *
 * @returns {string|null} null if acceptable, else a short reason
 */
export function validateTarget(targetSeq, pamIdx) {
  if (typeof targetSeq !== 'string' || targetSeq.length === 0) {
    return 'sequence must be a non-empty string';
  }
  if (!Number.isInteger(pamIdx)) return 'pam_idx must be an integer';
  if (!/^[ACGT]+$/.test(targetSeq)) {
    return 'sequence must contain only upper-case A, C, G or T';
  }
  if (pamIdx < 0 || pamIdx >= targetSeq.length) {
    return 'pam_idx out of range for sequence';
  }

  // Mirror the trimming (indelgentarget.cpp:46-55) before checking.
  let seq = targetSeq;
  let pam = pamIdx;
  const tailDiff = seq.length - pam;
  if (tailDiff < 0 || tailDiff > MAX_FLANK) seq = seq.substring(0, pam + 50);
  if (pam > MAX_FLANK) { seq = seq.substring(pam - MAX_FLANK); pam = MAX_FLANK; }

  if (!(pam > MIN_FLANK)) {
    return 'pam_idx must be more than ' + MIN_FLANK + ' bases from the start';
  }
  if (!(seq.length - pam > MIN_FLANK)) {
    return 'pam_idx must be more than ' + MIN_FLANK + ' bases from the end';
  }
  if (seq.substring(pam + 1, pam + 3) !== 'GG') {
    return 'no GG at pam_idx+1..pam_idx+2 (not an SpCas9 NGG site)';
  }
  return null;
}
