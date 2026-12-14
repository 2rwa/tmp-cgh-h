// Usage: node src/metal/compare-p09-objectives.mjs legacy.json focus.json
// Both files are objective-comparison.json from verify-objective-comparison.mjs.
// Compares independently rendered "after" maps, never predicted GPU intensity.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const positive = x => Number.isFinite(x) && x > 0;
const nonnegative = x => Number.isFinite(x) && x >= 0;
const same = (a,b) => Math.abs(a-b) <= 1e-12 * Math.max(1,Math.abs(a),Math.abs(b));
const fields = {core:6, pointPeak:6, pointEnergy:6, bgPeak:2, bg:2, wrong:2, roiFraction:2};
function validate(doc, branch) {
  if (doc?.branch !== branch || doc.verified !== true || !positive(doc.scale) ||
      !nonnegative(doc.retinaRelativeL2) || doc.retinaRelativeL2 >= .002) {
    throw new Error(branch + ': expected a verified independent replay');
  }
  for (const stage of ['before','after']) {
    const m = doc[stage];
    for (const [k,n] of Object.entries(fields)) {
      if (!Array.isArray(m?.[k]) || m[k].length !== n || !m[k].every(nonnegative)) {
        throw new Error(branch + ': invalid ' + stage + '.' + k);
      }
    }
    if (m.roiFraction.some(v => v > 1) ||
        !['oldLoss','focusLoss'].every(k => Number.isFinite(m[k]))) {
      throw new Error(branch + ': invalid ' + stage + ' loss or ROI fraction');
    }
  }
}

export function compare(legacy, focus) {
  validate(legacy,'legacy'); validate(focus,'focus');
  const b = legacy.before;
  if (!same(legacy.scale, focus.scale) || !Object.keys(fields).every(k =>
      b[k].every((v,i) => same(v,focus.before[k][i]))) ||
      !['oldLoss','focusLoss'].every(k => same(b[k],focus.before[k]))) {
    throw new Error('G8 baseline or common intensity scale mismatch');
  }
  if (!b.core.every(positive)) throw new Error('G8 has a zero target core');
  function metrics(m) {
    const points = m.core.map((core,i) => {
      const e = Math.floor(i/3);
      return {eye:e ? 'R' : 'L', target:i%3+1, core, coreDelta:core-b.core[i],
        coreGainFraction:core/b.core[i]-1, pointEnergy:m.pointEnergy[i],
        pointPeak:m.pointPeak[i], eyeBackgroundPeak:m.bgPeak[e],
        peakToBackgroundPeak:positive(m.bgPeak[e]) ? m.pointPeak[i]/m.bgPeak[e] : null,
        clearsBackgroundPeak:m.pointPeak[i]>m.bgPeak[e]};
    });
    return {points, weakestCoreDelta:Math.min(...points.map(p=>p.coreDelta)),
      weakestCoreGainFraction:Math.min(...points.map(p=>p.coreGainFraction)),
      allTargetsClearBackgroundPeak:points.every(p=>p.clearsBackgroundPeak),
      backgroundEnergy:m.bg, wrongEyeOnlyEnergy:m.wrong, roiFraction:m.roiFraction,
      oldLoss:m.oldLoss, focusLoss:m.focusLoss};
  }
  return {schemaVersion:1, scale:legacy.scale, baseline:'G8',
    note:'Simulated rendering: background veto is not a stereo or fabrication pass.',
    g8:metrics(b), legacy:metrics(legacy.after), focus:metrics(focus.after),
    replayRelativeL2:{legacy:legacy.retinaRelativeL2,focus:focus.retinaRelativeL2}};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args=process.argv.slice(2);
  if (args.length !== 2) {
    console.error('Usage: node src/metal/compare-p09-objectives.mjs legacy.json focus.json');
    process.exitCode=2;
  } else {
    try { console.log(JSON.stringify(compare(...args.map(p => JSON.parse(readFileSync(p,'utf8')))),null,2)); }
    catch (err) { console.error(err.message); process.exitCode=1; }
  }
}
