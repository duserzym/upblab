/** Copied from UPbRPy UPbRPy/constants.py and results.py citations via the
 * lab-builds port. Source commit 9b590873b24db1bb80946f8399cd0ec54dd39c1b.
 * Maths/constants unchanged: first-order fixed-x 2σ, independent lambda errors,
 * U238/U235 held fixed. UPbRPy notebook uses Monte Carlo 95% instead.
 */
import type { Point } from './concordia';
const decaySource = 'Jaffey et al. (1971); https://doi.org/10.1103/PhysRevC.4.1889';
const uraniumSource = 'Hiess et al. (2012); https://doi.org/10.1126/science.1215507';
export const DECAY_CONSTANTS = Object.freeze({
  // constants.py:11-12, per year; the source uncertainties are ONE sigma.
  lambda238: Object.freeze({value: 1.55125e-10, sigma1: 1.55125e-10 * 0.11 / 100 / 2,
    sigma2: 1.55125e-10 * 0.11 / 100, unit: 'yr^-1', source: decaySource}),
  // constants.py:9-10.
  lambda235: Object.freeze({value: 9.8485e-10, sigma1: 9.8485e-10 * 0.14 / 100 / 2,
    sigma2: 9.8485e-10 * 0.14 / 100, unit: 'yr^-1', source: decaySource}),
  // constants.py:4-5. The old 137.88 (line 6) is NOT the default ratio.
  u238u235: Object.freeze({value: 137.818, sigma1: 0.045 / 2, sigma2: 0.045,
    unit: 'ratio', source: uraniumSource, uncertaintyIncluded: false})
});
const L8 = DECAY_CONSTANTS.lambda238.value;
const L5 = DECAY_CONSTANTS.lambda235.value;
const S8 = DECAY_CONSTANTS.lambda238.sigma1;
const S5 = DECAY_CONSTANTS.lambda235.sigma1;
const U = DECAY_CONSTANTS.u238u235.value;

function checkAge(tMa: number, positive: boolean) {
  if (typeof tMa !== 'number' || !Number.isFinite(tMa) || tMa < 0 || (positive && tMa === 0)) {
    throw new RangeError(positive ? 'Age must be finite and > 0 Ma' : 'Age must be finite and >= 0 Ma');
  }
  if (!Number.isFinite(Math.expm1(L5 * tMa * 1e6))) {
    throw new RangeError('Age overflows concordia coordinates');
  }
}

/** [207Pb/235U, 206Pb/238U], age in Ma; zero age is [0,0]. */
export function wetherill(tMa: number): Point {
  checkAge(tMa, false);
  const t = tMa * 1e6;
  return [Math.expm1(L5 * t), Math.expm1(L8 * t)];
}

/** [238U/206Pb, 207Pb/206Pb], age in Ma; zero is singular. */
export function teraWasserburg(tMa: number): Point {
  checkAge(tMa, true);
  const [a, b] = wetherill(tMa);
  const point: Point = [1 / b, a / (b * U)];
  if (!point.every(Number.isFinite)) throw new RangeError('Age gives non-finite Tera–Wasserburg coordinates');
  return point;
}

function normalizeSystem(system: string) {
  if (typeof system !== 'string') throw new TypeError('System must be a string');
  const key = system.toLowerCase().replace(/[\s-]/g, '_');
  if (['wetherill', 'w', 'wc'].includes(key)) return 'wetherill';
  if (['tera_wasserburg', 'terawasserburg', 'tw'].includes(key)) return 'tera_wasserburg';
  throw new RangeError("System must be 'wetherill' or 'tera_wasserburg'");
}

/**
 * Return {system,sigmaLevel,agesMa,curve,upper,lower,polygon}.
 * Points are [x,y], in increasing AGE order (TW x therefore decreases).
 * Polygon traverses upper forward, then lower backward; close on drawing.
 * Upper/lower mean y +/- sigmaLevel*sigmaY at the same nominal x.
 * Use a positive age interval and n>=2. sigmaLevel=0 collapses to the curve.
 */
export function envelope(system: string, tMinMa: number, tMaxMa: number, n: number, sigmaLevel = 2) {
  system = normalizeSystem(system);
  checkAge(tMinMa, true);
  checkAge(tMaxMa, true);
  if (tMaxMa <= tMinMa) throw new RangeError('tMaxMa must exceed tMinMa');
  if (!Number.isSafeInteger(n) || n < 2) throw new RangeError('n must be an integer >= 2');
  if (typeof sigmaLevel !== 'number' || !Number.isFinite(sigmaLevel) || sigmaLevel < 0) {
    throw new RangeError('sigmaLevel must be finite and >= 0');
  }
  const agesMa: number[] = [], curve: Point[] = [], upper: Point[] = [], lower: Point[] = [];
  for (let i = 0; i < n; i++) {
    const age = i === n - 1 ? tMaxMa : tMinMa + (tMaxMa - tMinMa) * i / (n - 1);
    const t = age * 1e6;
    const point = system === 'wetherill' ? wetherill(age) : teraWasserburg(age);
    // Implicit age adjustment at fixed x, not just uncertainty in y at fixed t.
    // W: dy/dl8=t*exp(l8*t); dy/dl5=-t*exp(l8*t)*l8/l5.
    // TW: dy/dl5=t*exp(l5*t)*x/U; dy/dl8=-that*l5/l8.
    const sigmaY = system === 'wetherill'
      ? t * Math.exp(L8 * t) * Math.hypot(S8, L8 / L5 * S5)
      : t * Math.exp(L5 * t) * (point[0] / U) * Math.hypot(S5, L5 / L8 * S8);
    const width = sigmaLevel * sigmaY;
    if (!Number.isFinite(width) || !Number.isFinite(point[1] + width)) {
      throw new RangeError('Envelope overflows at this age or sigma level');
    }
    agesMa.push(age);
    curve.push(point);
    upper.push([point[0], point[1] + width]);
    lower.push([point[0], point[1] - width]);
  }
  return {system, sigmaLevel, agesMa, curve, upper, lower,
    polygon: [...upper, ...lower.slice().reverse()]};
}

/** Legend always describes the requested default 2-sigma, decay-only band. */
export function basisText(sigmaLevel = 2) {
  if (typeof sigmaLevel !== 'number' || !Number.isFinite(sigmaLevel) || sigmaLevel < 0) {
    throw new RangeError('sigmaLevel must be finite and >= 0');
  }
  const s8 = (sigmaLevel * S8).toExponential(6);
  const s5 = (sigmaLevel * S5).toExponential(6);
  return `Decay-constant ${sigmaLevel}σ envelope: λ238 = ${L8} ± ${s8} yr⁻¹, ` +
    `λ235 = ${L5} ± ${s5} yr⁻¹ (Jaffey et al., 1971); ` +
    `238U/235U = ${U} (Hiess et al., 2012; held fixed).`;
}

/** Readable disclosure derived from the same metadata as the geometry. */
export function readableBasis() {
  const superscript = (value: string) => value.replace(/[-+0-9]/g, c => ({'-':'⁻','+':'⁺','0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹'}[c]!));
  const decay = (label: string, c: {value:number;sigma2:number}) => {
    const [mantissa, exponent] = c.value.toExponential().split('e');
    return `λ${label} = ${mantissa} × 10${superscript(String(Number(exponent)))} yr⁻¹ ± ${Number((100*c.sigma2/c.value).toPrecision(6))} % (2σ)`;
  };
  return `${decay('238', DECAY_CONSTANTS.lambda238)}; ${decay('235', DECAY_CONSTANTS.lambda235)} (Jaffey et al., 1971); ²³⁸U/²³⁵U = ${DECAY_CONSTANTS.u238u235.value} held fixed (Hiess et al., 2012). First-order at fixed x.`;
}
/** Visible X range, including band crossings when the nominal curve is offscreen. */
export function envelopeForX(mode: 'wetherill' | 'tw', x: Point) {
  const age = (v: number) => mode === 'tw' ? Math.log1p(1 / Math.max(v, 1e-12)) / L8 / 1e6 : Math.log1p(Math.max(v, 0)) / L5 / 1e6;
  const a = age(x[0]), b = age(x[1]);
  const lo = Math.max(1e-6, Math.min(a, b)), hi = Math.min(4540, Math.max(a, b));
  return hi > lo ? envelope(mode, lo, hi, 1001) : null;
}
