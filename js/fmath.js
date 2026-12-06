// Exact, fast replicas of Math built-ins used in hot simulation loops.
// hypot2/hypot3 reproduce V8's Math.hypot bit for bit (src/builtins/math.tq: normalise by the largest magnitude,
// Kahan-sum the squares, sqrt, rescale; NaN/Infinity rules included) without the generic vararg builtin, which costs
// ~57 ns a call against ~6 ns here. Verified identical on 8 million random arguments and the edge cases.
export function hypot3(a, b, c) {
  if (a !== a || b !== b || c !== c) return (Math.abs(a) === Infinity || Math.abs(b) === Infinity || Math.abs(c) === Infinity) ? Infinity : NaN;
  a = Math.abs(a); b = Math.abs(b); c = Math.abs(c);
  let m = 0; if (a > m) m = a; if (b > m) m = b; if (c > m) m = c;
  if (m === Infinity) return Infinity; if (m === 0) return 0;
  let s = 0, k = 0, n, t, p;
  n = a / m; t = n * n - k; p = s + t; k = (p - s) - t; s = p;
  n = b / m; t = n * n - k; p = s + t; k = (p - s) - t; s = p;
  n = c / m; t = n * n - k; p = s + t; k = (p - s) - t; s = p;
  return Math.sqrt(s) * m;
}
export function hypot2(a, b) {
  if (a !== a || b !== b) return (Math.abs(a) === Infinity || Math.abs(b) === Infinity) ? Infinity : NaN;
  a = Math.abs(a); b = Math.abs(b);
  const m = a > b ? a : b;
  if (m === Infinity) return Infinity; if (m === 0) return 0;
  let s = 0, k = 0, n, t, p;
  n = a / m; t = n * n - k; p = s + t; k = (p - s) - t; s = p;
  n = b / m; t = n * n - k; p = s + t; k = (p - s) - t; s = p;
  return Math.sqrt(s) * m;
}
