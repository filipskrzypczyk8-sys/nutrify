// Własny dekoder EAN-13 / EAN-8 — działa offline, gdy biblioteka ZXing nie jest dostępna.
// Wejście: tablica jasności (0–255) jednej linii obrazu. Wyjście: kod lub null.
(function (root) {
  const L = [[3,2,1,1],[2,2,2,1],[2,1,2,2],[1,4,1,1],[1,1,3,2],[1,2,3,1],[1,1,1,4],[1,3,1,2],[1,2,1,3],[3,1,1,2]];
  const G = L.map(p => p.slice().reverse());
  const PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];

  function checksumOk(code) {
    if (!/^\d{8}$|^\d{12,13}$/.test(code)) return false;
    const d = code.split('').map(Number), last = d.pop();
    let sum = 0;
    for (let i = d.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += d[i] * w;
    return (10 - (sum % 10)) % 10 === last;
  }

  function best(widths, table) {
    const s = widths[0] + widths[1] + widths[2] + widths[3];
    let bi = -1, bd = 9;
    for (let i = 0; i < 10; i++) {
      let d = 0;
      for (let k = 0; k < 4; k++) d += Math.abs(widths[k] * 7 / s - table[i][k]);
      if (d < bd) { bd = d; bi = i; }
    }
    return bd < 1.6 ? { digit: bi, dist: bd } : null;
  }

  function guardOk(runs, from, n, mod) {
    for (let k = 0; k < n; k++) { const r = runs[from + k] / mod; if (r < 0.4 || r > 2.2) return false; }
    return true;
  }

  function tryDecode(runs, startBlack, digitsPerHalf) {
    const total = 3 + digitsPerHalf * 4 * 2 + 5 + 3;
    const modules = 3 + digitsPerHalf * 7 * 2 + 5 + 3;
    for (let i = startBlack; i + total <= runs.length; i += 2) {
      let w = 0; for (let k = 0; k < total; k++) w += runs[i + k];
      const mod = w / modules;
      if (i > 0 && runs[i - 1] < mod * 3) continue; // brak cichej strefy przed kodem
      if (!guardOk(runs, i, 3, mod)) continue;
      const mid = i + 3 + digitsPerHalf * 4;
      if (!guardOk(runs, mid, 5, mod) || !guardOk(runs, i + total - 3, 3, mod)) continue;
      let parity = '', left = [], right = [], ok = true;
      for (let k = 0; k < digitsPerHalf && ok; k++) {
        const ws = runs.slice(i + 3 + k * 4, i + 7 + k * 4);
        const l = best(ws, L), g = digitsPerHalf === 6 ? best(ws, G) : null;
        if (l && (!g || l.dist <= g.dist)) { left.push(l.digit); parity += 'L'; }
        else if (g) { left.push(g.digit); parity += 'G'; }
        else ok = false;
      }
      for (let k = 0; k < digitsPerHalf && ok; k++) {
        const r = best(runs.slice(mid + 5 + k * 4, mid + 9 + k * 4), L);
        if (r) right.push(r.digit); else ok = false;
      }
      if (!ok) continue;
      let code;
      if (digitsPerHalf === 6) {
        const first = PARITY.indexOf(parity);
        if (first < 0) continue;
        code = first + left.join('') + right.join('');
      } else {
        if (parity !== 'LLLL') continue;
        code = left.join('') + right.join('');
      }
      if (checksumOk(code)) return code;
    }
    return null;
  }

  function runsOf(lum) {
    let min = 255, max = 0;
    const s = new Float32Array(lum.length);
    for (let i = 0; i < lum.length; i++) {
      s[i] = (lum[Math.max(0, i - 1)] + 2 * lum[i] + lum[Math.min(lum.length - 1, i + 1)]) / 4;
      if (s[i] < min) min = s[i]; if (s[i] > max) max = s[i];
    }
    if (max - min < 40) return null; // za mały kontrast
    // Krawędzie = ekstrema pochodnej (odporne na rozmycie cienkich kresek), pozycja subpikselowa
    const n = s.length, d = new Float32Array(n);
    let dmax = 0;
    for (let i = 1; i < n - 1; i++) { d[i] = (s[i + 1] - s[i - 1]) / 2; dmax = Math.max(dmax, Math.abs(d[i])); }
    const minEdge = Math.max(8, dmax * 0.3), edges = [];
    for (let i = 2; i < n - 2; i++) {
      const a = Math.abs(d[i]);
      if (a < minEdge || a < Math.abs(d[i - 1]) || a <= Math.abs(d[i + 1])) continue;
      const den = d[i - 1] - 2 * d[i] + d[i + 1];
      const pos = i + (den ? 0.5 * (d[i - 1] - d[i + 1]) / den : 0);
      const sign = d[i] < 0 ? -1 : 1; // -1: wejście w ciemną kreskę
      const prev = edges[edges.length - 1];
      if (prev && prev.sign === sign) { if (a > prev.a) edges[edges.length - 1] = { pos, sign, a }; }
      else edges.push({ pos, sign, a });
    }
    if (edges.length < 20) return null;
    const runs = [edges[0].pos];
    for (let i = 1; i < edges.length; i++) runs.push(edges[i].pos - edges[i - 1].pos);
    runs.push(n - edges[edges.length - 1].pos);
    // runs[0] ma kolor przeciwny do tego, w który wchodzi pierwsza krawędź
    return { runs, firstBlackIndex: edges[0].sign < 0 ? 1 : 0 };
  }

  function decodeLine(lum) {
    const r = runsOf(lum);
    if (!r) return null;
    const fwd = r.runs, rev = fwd.slice().reverse();
    const revFirst = (fwd.length - 1 - r.firstBlackIndex) % 2 === 0 ? 0 : 1;
    return tryDecode(fwd, r.firstBlackIndex, 6) || tryDecode(rev, revFirst, 6) ||
           tryDecode(fwd, r.firstBlackIndex, 4) || tryDecode(rev, revFirst, 4);
  }

  // Skanuje kilka poziomych linii ze środka obrazu (gray = jasność, w×h)
  function decodeImage(gray, w, h) {
    for (let k = 0; k < 15; k++) {
      const y = Math.floor(h * (0.3 + 0.4 * k / 14));
      const code = decodeLine(gray.subarray(y * w, y * w + w));
      if (code) return code;
    }
    return null;
  }

  const api = { checksumOk, decodeLine, decodeImage };
  if (typeof module !== 'undefined') module.exports = api; else root.EAN = api;
})(this);
