export interface QuadratureRule {
  nodes: Float64Array;
  weights: Float64Array;
}

const quadratureCache = new Map<number, QuadratureRule>();
const compositeCache = new Map<string, QuadratureRule>();

/**
 * Computes Gauss-Legendre quadrature nodes and weights on [-1, 1]
 * using Newton-Raphson root finding on Legendre polynomials P_n(x).
 * Cached per order n for zero allocation overhead during real-time sweeps.
 */
export function gaussLegendre(n: number): QuadratureRule {
  const order = Math.max(1, Math.floor(n));
  const cached = quadratureCache.get(order);
  if (cached) return cached;

  const nodes = new Float64Array(order);
  const weights = new Float64Array(order);
  const m = Math.floor((order + 1) / 2);

  for (let i = 0; i < m; i++) {
    // Asymptotic initial guess for i-th root of P_order(x)
    let x = Math.cos((Math.PI * (i + 0.75)) / (order + 0.5));
    let dp = 1;

    for (let iter = 0; iter < 30; iter++) {
      let p0 = 1.0;
      let p1 = x;
      for (let k = 2; k <= order; k++) {
        const pk = ((2 * k - 1) * x * p1 - (k - 1) * p0) / k;
        p0 = p1;
        p1 = pk;
      }
      // Derivative P'_order(x) = order * (x * P_order(x) - P_{order-1}(x)) / (x^2 - 1)
      dp = (order * (x * p1 - p0)) / (x * x - 1);
      const dx = p1 / dp;
      x -= dx;
      if (Math.abs(dx) <= 1e-15) break;
    }

    const w = 2.0 / ((1 - x * x) * dp * dp);
    nodes[i] = -x;
    nodes[order - 1 - i] = x;
    weights[i] = w;
    weights[order - 1 - i] = w;
  }

  const rule: QuadratureRule = { nodes, weights };
  quadratureCache.set(order, rule);
  return rule;
}

/**
 * Composite Gauss-Legendre rule on [-1, 1] subdividing into `panels` uniform sub-intervals,
 * each integrated with `pointsPerPanel`-point Gauss-Legendre quadrature.
 * Scales linearly in cost while preventing aliasing for rapidly oscillating diffraction integrands.
 */
export function compositeGaussLegendre(panels: number, pointsPerPanel = 12): QuadratureRule {
  const p = Math.max(1, Math.floor(panels));
  const q = Math.max(2, Math.floor(pointsPerPanel));
  if (p === 1) return gaussLegendre(q);

  const key = `${p}x${q}`;
  const cached = compositeCache.get(key);
  if (cached) return cached;

  const base = gaussLegendre(q);
  const total = p * q;
  const nodes = new Float64Array(total);
  const weights = new Float64Array(total);
  const panelHalf = 1 / p;

  for (let panel = 0; panel < p; panel++) {
    const center = -1 + (2 * panel + 1) * panelHalf;
    const offset = panel * q;
    for (let j = 0; j < q; j++) {
      nodes[offset + j] = center + panelHalf * base.nodes[j];
      weights[offset + j] = panelHalf * base.weights[j];
    }
  }

  const rule: QuadratureRule = { nodes, weights };
  compositeCache.set(key, rule);
  return rule;
}

/**
 * Matrix-free Pivoted Cholesky coherent-mode decomposition for a real symmetric
 * positive-semidefinite kernel C(i, j):
 *   C(i, j) ≈ sum_{r=0..R-1} modes[r][i] * modes[r][j]
 * Evaluates only O(R * N) entries of C (one column per mode) and guarantees
 * non-negative quadratic forms u^H C u = sum_r |<v_r, u>|^2 >= 0 by construction.
 */
export function pivotedCholeskyModes(
  n: number,
  evalEntry: (i: number, j: number) => number,
  maxRank = 64,
  relTol = 1e-7,
): Float64Array[] {
  if (n <= 0) return [];
  const diag = new Float64Array(n);
  let maxInitDiag = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.max(0, evalEntry(i, i));
    diag[i] = d;
    if (d > maxInitDiag) maxInitDiag = d;
  }
  if (maxInitDiag <= 1e-30) return [];

  const stopThresh = relTol * maxInitDiag;
  const modes: Float64Array[] = [];
  const limit = Math.min(n, maxRank);

  for (let r = 0; r < limit; r++) {
    let pivot = -1;
    let bestD = 0;
    for (let i = 0; i < n; i++) {
      if (diag[i] > bestD) {
        bestD = diag[i];
        pivot = i;
      }
    }
    if (pivot < 0 || bestD <= stopThresh) break;

    const invSqrt = 1 / Math.sqrt(bestD);
    const vec = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      let val = evalEntry(i, pivot);
      for (let s = 0; s < r; s++) {
        val -= modes[s][i] * modes[s][pivot];
      }
      const v = val * invSqrt;
      vec[i] = v;
      const rem = diag[i] - v * v;
      diag[i] = rem > 0 ? rem : 0;
    }
    diag[pivot] = 0;
    modes.push(vec);
  }

  return modes;
}

/**
 * Unnormalized spherical Bessel function of the first kind j_0(x) = sin(x) / x,
 * numerically stable as x -> 0 via Taylor expansion 1 - x^2/6 + x^4/120.
 */
export function sphericalBesselJ0(x: number): number {
  const ax = Math.abs(x);
  if (ax < 1e-4) {
    const x2 = ax * ax;
    return 1 - x2 / 6 + (x2 * x2) / 120;
  }
  return Math.sin(ax) / ax;
}
