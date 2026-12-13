/* Γεωτεμάχια Mobile — κοινή λογική (τρέχει στο κινητό και σε Node για έλεγχο).
   Μετατροπές WGS84 ↔ ΕΓΣΑ'87, ανάγνωση πακέτου ΚΑΕΚ, συντεταγμένες από κείμενο PDF,
   εμβαδά / μήκη πλευρών, KML / KMZ, αρχείο έργου συμβατό με το Γεωτεμάχια Studio. */
(function (root) {
  'use strict';

  /* ---------- ΕΓΣΑ'87 (EPSG:2100) ↔ WGS84 ----------
     GGRS87: ελλειψοειδές GRS80, μετάθεση προς WGS84 (-199.87, 74.79, 246.62) m,
     Εγκάρσια Μερκατορική λ0=24°, k0=0.9996, FE=500000 (σειρές Krüger 4ης τάξης). */
  const RAD = Math.PI / 180;
  const WGS = { a: 6378137, f: 1 / 298.257223563 };
  const GRS = { a: 6378137, f: 1 / 298.257222101 };
  const SHIFT = [-199.87, 74.79, 246.62];
  const TM = (() => {
    const { a, f } = GRS, n = f / (2 - f), n2 = n * n, n3 = n2 * n, n4 = n3 * n;
    return {
      e: 2 * Math.sqrt(n) / (1 + n), k0: 0.9996, lon0: 24 * RAD, FE: 500000, FN: 0,
      A: a / (1 + n) * (1 + n2 / 4 + n4 / 64),
      al: [n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180, 13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440,
        61 * n3 / 240 - 103 * n4 / 140, 49561 * n4 / 161280],
      be: [n / 2 - 2 * n2 / 3 + 37 * n3 / 96 - n4 / 360, n2 / 48 + n3 / 15 - 437 * n4 / 1440,
        17 * n3 / 480 - 37 * n4 / 840, 4397 * n4 / 161280],
      de: [2 * n - 2 * n2 / 3 - 2 * n3 + 116 * n4 / 45, 7 * n2 / 3 - 8 * n3 / 5 - 227 * n4 / 45,
        56 * n3 / 15 - 136 * n4 / 35, 4279 * n4 / 630],
    };
  })();

  function toEcef(lat, lon, h, el) {
    const e2 = el.f * (2 - el.f), s = Math.sin(lat), N = el.a / Math.sqrt(1 - e2 * s * s);
    return [(N + h) * Math.cos(lat) * Math.cos(lon), (N + h) * Math.cos(lat) * Math.sin(lon), (N * (1 - e2) + h) * s];
  }
  function fromEcef(X, Y, Z, el) {
    const e2 = el.f * (2 - el.f), p = Math.hypot(X, Y), lon = Math.atan2(Y, X);
    let lat = Math.atan2(Z, p * (1 - e2)), h = 0;
    for (let i = 0; i < 8; i++) {
      const s = Math.sin(lat), N = el.a / Math.sqrt(1 - e2 * s * s);
      h = p / Math.cos(lat) - N;
      lat = Math.atan2(Z, p * (1 - e2 * N / (N + h)));
    }
    return [lat, lon, h];
  }
  function tmForward(lat, lon) {
    const { e, k0, lon0, FE, FN, A, al } = TM, dl = lon - lon0, s = Math.sin(lat);
    const t = Math.sinh(Math.atanh(s) - e * Math.atanh(e * s));
    const xi0 = Math.atan2(t, Math.cos(dl)), eta0 = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
    let xi = xi0, eta = eta0;
    for (let j = 1; j <= 4; j++) {
      xi += al[j - 1] * Math.sin(2 * j * xi0) * Math.cosh(2 * j * eta0);
      eta += al[j - 1] * Math.cos(2 * j * xi0) * Math.sinh(2 * j * eta0);
    }
    return [FE + k0 * A * eta, FN + k0 * A * xi];
  }
  function tmInverse(E, N) {
    const { k0, lon0, FE, FN, A, be, de } = TM;
    const xi = (N - FN) / (k0 * A), eta = (E - FE) / (k0 * A);
    let xi1 = xi, eta1 = eta;
    for (let j = 1; j <= 4; j++) {
      xi1 -= be[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      eta1 -= be[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    }
    const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1));
    let lat = chi;
    for (let j = 1; j <= 4; j++) lat += de[j - 1] * Math.sin(2 * j * chi);
    return [lat, lon0 + Math.atan2(Math.sinh(eta1), Math.cos(xi1))];
  }
  /** WGS84 (μοίρες) → ΕΓΣΑ'87 [X, Y] σε μέτρα. */
  function wgs84ToEgsa(lat, lon) {
    const [X, Y, Z] = toEcef(lat * RAD, lon * RAD, 0, WGS);
    const [la, lo] = fromEcef(X - SHIFT[0], Y - SHIFT[1], Z - SHIFT[2], GRS);
    return tmForward(la, lo);
  }
  /** ΕΓΣΑ'87 [X, Y] → WGS84 [lat, lon] σε μοίρες. */
  function egsaToWgs84(x, y) {
    const [la, lo] = tmInverse(x, y);
    const [X, Y, Z] = toEcef(la, lo, 0, GRS);
    const [lat, lon] = fromEcef(X + SHIFT[0], Y + SHIFT[1], Z + SHIFT[2], WGS);
    return [lat / RAD, lon / RAD];
  }

  /* ---------- Γεωμετρία ---------- */
  function signedArea(ring) {
    let s = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    return s / 2;
  }
  const ringArea = r => Math.abs(signedArea(r));
  function pointInRing(x, y, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  /** Κανόνας even-odd σε όλους τους δακτυλίους (τρύπες εξαιρούνται). */
  function pointInRings(x, y, rings) {
    let inside = false;
    for (const r of rings) if (pointInRing(x, y, r)) inside = !inside;
    return inside;
  }
  function distToSegment(px, py, [ax, ay], [bx, by]) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  function distToRings(x, y, rings) {
    let d = Infinity;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, distToSegment(x, y, r[j], r[i]));
    return d;
  }
  /** Δακτύλιοι → τμήματα {outer, holes}: σύμβαση shapefile (εξωτερικός δεξιόστροφα). */
  function splitParts(rings) {
    if (rings.length === 1) return [{ outer: rings[0], holes: [] }];
    const outers = rings.filter(r => signedArea(r) <= 0), holes = rings.filter(r => signedArea(r) > 0);
    const list = outers.length ? outers : rings;
    const parts = list.map(r => ({ outer: r, holes: [] }));
    if (outers.length) for (const h of holes) {
      const p = parts.find(part => pointInRing(h[0][0], h[0][1], part.outer)) || parts[0];
      p.holes.push(h);
    }
    return parts;
  }
  function partArea(part) { return ringArea(part.outer) - part.holes.reduce((s, h) => s + ringArea(h), 0); }
  function sideLengths(ring) {
    return ring.map((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  }
  /** Σημείο σίγουρα μέσα στο σχήμα (και εκτός τρυπών), όπως το map_anchor του Studio. */
  function interiorPoint(outer, holes = []) {
    const rings = [outer, ...holes];
    const ys = outer.map(p => p[1]), ymin = Math.min(...ys), ymax = Math.max(...ys);
    let best = null;
    for (const f of [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9]) {
      const y = ymin + (ymax - ymin) * f, xs = [];
      for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [x1, y1] = r[j], [x2, y2] = r[i];
        if ((y1 > y) !== (y2 > y)) xs.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const w = xs[k + 1] - xs[k];
        if (!best || w > best.w) best = { w, x: (xs[k] + xs[k + 1]) / 2, y };
      }
      if (best && f === 0.5 && best.w > 0) break;
    }
    if (best) return [best.x, best.y];
    const n = outer.length;
    return [outer.reduce((s, p) => s + p[0], 0) / n, outer.reduce((s, p) => s + p[1], 0) / n];
  }
  function samePoint(a, b) { return Math.abs(a[0] - b[0]) < 0.0005 && Math.abs(a[1] - b[1]) < 0.0005; }
  /** Ίδιοι έλεγχοι με το cleaned_points του Studio. */
  function cleanedPoints(points) {
    const out = [];
    for (const p of points) {
      const x = Number(p[0]), y = Number(p[1]);
      if (!(isFinite(x) && isFinite(y) && x >= 100000 && x <= 950000 && y >= 3000000 && y <= 5000000))
        throw new Error(`Μη έγκυρη συντεταγμένη: ${p}. Αναμένονται Χ/Υ σε ΕΓΣΑ 87.`);
      if (!out.length || !samePoint(out[out.length - 1], [x, y])) out.push([x, y]);
    }
    if (out.length > 1 && samePoint(out[0], out[out.length - 1])) out.pop();
    if (out.length < 3) throw new Error('Απαιτούνται τουλάχιστον 3 διαφορετικές κορυφές.');
    const keys = new Set(out.map(p => p[0].toFixed(3) + ',' + p[1].toFixed(3)));
    if (keys.size !== out.length) throw new Error('Βρέθηκαν επαναλαμβανόμενες κορυφές στο ενδιάμεσο.');
    if (ringArea(out) < 0.01) throw new Error('Οι κορυφές δίνουν μηδενικό ή σχεδόν μηδενικό εμβαδόν.');
    return out;
  }

  /* ---------- Συντεταγμένες από κείμενο (μεταφορά του pdf_coords.py) ---------- */
  const COORD = /(?<!\d)(?:\d{1,3}(?:[ \t]\d{3})+|\d+)(?:[.,]\d+)?(?!\d)/g;
  const LABELED = /^\s*([^\s;:|,\t]{1,4})\s*[;:|,\t ]\s*([\d?]{5,7}(?:[.,][\d?]{1,4})?)\s*[;:|,\t ]\s*([\d?]{6,8}(?:[.,][\d?]{1,4})?)/;
  const AREA_LINE = /(?:ΕΜΒΑΔ[^\s=]*|Εμβαδ[^\s=]*)[^=\n]{0,80}=\s*([\d.,]+)/gi;
  const LABEL_TOKEN = /^[A-Za-zΑ-Ωα-ωΆ-Ώά-ώ]{1,2}\d{1,3}$|^\d{1,3}$/;
  const X_TOKEN = /^\d{6}(?:[.,]\d{1,4})?$/, Y_TOKEN = /^\d{7}(?:[.,]\d{1,4})?$/;
  const num = s => Number(String(s).replace(',', '.'));

  function parsePairs(text) {
    const toks = [];
    for (const m of text.replace(/,/g, '.').matchAll(COORD)) {
      const t = m[0].replace(/[ \t]/g, ''), ip = t.split('.')[0];
      if (ip.length >= 5 && ip.length <= 8) toks.push([ip.length, Number(t)]);
    }
    const pairs = [];
    for (let i = 0; i < toks.length - 1;) {
      if (toks[i][0] === 6 && toks[i + 1][0] === 7) { pairs.push([toks[i][1], toks[i + 1][1]]); i += 2; } else i += 1;
    }
    return pairs;
  }
  function parseLabeled(text) {
    const out = [];
    for (let line of text.split(/\r?\n/)) {
      line = line.trim().replace(/^[|*`]+|[|*`]+$/g, '');
      const m = LABELED.exec(line);
      if (!m) continue;
      const x = m[2].replace(',', '.'), y = m[3].replace(',', '.');
      if (x.split('.')[0].length !== 6 || y.split('.')[0].length !== 7) continue;
      out.push([m[1], x, y, !(x + y).includes('?')]);
    }
    return out;
  }
  function parseLabelLines(text) {
    const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean), out = [];
    for (let i = 0; i < lines.length - 2;) {
      if (LABEL_TOKEN.test(lines[i]) && X_TOKEN.test(lines[i + 1]) && Y_TOKEN.test(lines[i + 2])) {
        out.push([lines[i], num(lines[i + 1]), num(lines[i + 2])]); i += 3;
      } else i += 1;
    }
    return out;
  }
  /** → {pairs:[[κορυφή|null, x, y]], how:'κατά γραμμές'|'κατά στήλες'} */
  function pairsFromText(text) {
    const lab = parseLabeled(text);
    if (lab.length >= 3) return { pairs: lab.filter(r => r[3]).map(r => [r[0], Number(r[1]), Number(r[2])]), how: 'κατά γραμμές' };
    const seq = parsePairs(text), xs = [], ys = [];
    for (const m of text.matchAll(/\b(\d{6}[.,]\d{1,4})\b|\b(\d{7}[.,]\d{1,4})\b/g)) (m[1] ? xs.push(num(m[1])) : ys.push(num(m[2])));
    if (seq.length >= 3 && seq.length >= Math.min(xs.length, ys.length)) {
      const named = parseLabelLines(text);
      if (named.length === seq.length && named.every((r, i) => Math.abs(r[1] - seq[i][0]) < 1e-6 && Math.abs(r[2] - seq[i][1]) < 1e-6))
        return { pairs: named, how: 'κατά γραμμές' };
      return { pairs: seq.map(([x, y]) => [null, x, y]), how: 'κατά γραμμές' };
    }
    if (xs.length === ys.length && xs.length >= 3) return { pairs: xs.map((x, i) => [null, x, ys[i]]), how: 'κατά στήλες' };
    return { pairs: seq.map(([x, y]) => [null, x, y]), how: 'κατά γραμμές' };
  }
  function parseArea(text) {
    for (const m of (text || '').matchAll(AREA_LINE)) {
      let raw = m[1].replace(/^[.,]+|[.,]+$/g, '');
      if ((raw.match(/,/g) || []).length === 1 && !raw.includes('.')) raw = raw.replace(',', '.');
      else if (raw.includes(',') && raw.includes('.')) raw = raw.lastIndexOf(',') > raw.lastIndexOf('.') ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,/g, '');
      const v = Number(raw);
      if (v > 0) return v;
    }
    return null;
  }
  /** Απάντηση AI (JSON {parcels:[{name, points}]}) ή απλό κείμενο → [{name, points}] */
  function groupsFromAi(text, defaultName = 'Γεωτεμάχιο') {
    const clean = String(text || '').trim().replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi, '');
    let data = null;
    try { data = JSON.parse(clean); } catch (e) {
      const a = clean.indexOf('{'), b = clean.lastIndexOf('}');
      if (a >= 0 && b > a) try { data = JSON.parse(clean.slice(a, b + 1)); } catch (e2) { data = null; }
    }
    const out = [];
    const items = data && (Array.isArray(data) ? data : data.parcels);
    if (Array.isArray(items)) items.forEach((item, i) => {
      if (!item || typeof item !== 'object') return;
      const pts = [];
      for (const p of item.points || item.coords || []) {
        const x = num(Array.isArray(p) ? p[0] : p.x), y = num(Array.isArray(p) ? p[1] : p.y);
        if (isFinite(x) && isFinite(y)) pts.push([x, y]);
      }
      try { out.push({ name: String(item.name || `${defaultName} ${i + 1}`), points: cleanedPoints(pts) }); } catch (e) { /* άκυρο */ }
    });
    if (out.length) return out;
    const { pairs } = pairsFromText(String(text || ''));
    if (pairs.length >= 3) try { return [{ name: defaultName, points: cleanedPoints(pairs.map(p => [p[1], p[2]])) }]; } catch (e) { /* */ }
    return [];
  }

  /* ---------- Θέση από κείμενο: «lat, lon», DMS, σύνδεσμος Google Maps ---------- */
  const DMS = /(\d{1,3})\s*[°º]\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["″]|'')?\s*([NSEWΒΝΑΔ])?/gi;
  function dmsValues(s) {
    return [...s.matchAll(DMS)].map(m => {
      const v = Number(m[1]) + Number(m[2]) / 60 + num(m[3]) / 3600;
      return m[4] && /[SWΝΔ]/i.test(m[4]) ? -v : v;
    });
  }
  function parseLocation(input) {
    let s = String(input || '').trim();
    try { s = decodeURIComponent(s); } catch (e) { /* */ }
    const dms0 = dmsValues(s);
    if (dms0.length >= 2) return [dms0[0], dms0[1]];
    let m = /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(s) || /[?&](?:query|q|ll|destination)=(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(s)
      || /(-?\d{1,2}[.,]\d{3,})\s*[,;\s]\s*(-?\d{1,3}[.,]\d{3,})/.exec(s);
    if (m) {
      const lat = num(m[1]), lon = num(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return [lat, lon];
    }
    const dms = dmsValues(s);
    if (dms.length >= 2) return [dms[0], dms[1]];
    const egsa = /(\d{6}(?:[.,]\d+)?)\s*[,;\s]\s*(\d{7}(?:[.,]\d+)?)/.exec(s);
    if (egsa) return egsaToWgs84(num(egsa[1]), num(egsa[2]));
    return null;
  }

  /* ---------- Πακέτο ΚΑΕΚ (.kaekpack, βλ. mobile_pack.py) ---------- */
  function readVarint(u8, st) {
    let shift = 0, result = 0;
    for (;;) {
      const b = u8[st.p++];
      result += (b & 0x7f) * Math.pow(2, shift);
      if (!(b & 0x80)) return result;
      shift += 7;
    }
  }
  const unzigzag = v => (v % 2 === 1 ? -(v + 1) / 2 : v / 2);
  function decodeFeature(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    let p = 0;
    const n = u8[p++];
    const kaek = String.fromCharCode(...u8.subarray(p, p + n)); p += n;
    const area = dv.getFloat32(p, true), source = dv.getUint16(p + 4, true);
    const minx = dv.getInt32(p + 6, true), miny = dv.getInt32(p + 10, true), nr = dv.getUint16(p + 14, true);
    const st = { p: p + 16 }, rings = [];
    for (let r = 0; r < nr; r++) {
      const count = readVarint(u8, st), ring = [];
      let x = minx, y = miny;
      for (let i = 0; i < count; i++) {
        x += unzigzag(readVarint(u8, st)); y += unzigzag(readVarint(u8, st));
        ring.push([x / 100, y / 100]);
      }
      rings.push(ring);
    }
    return { kaek, recordedArea: isNaN(area) ? null : Math.round(area * 100) / 100, source, rings };
  }
  /** readSlice(offset, length) → Promise<ArrayBuffer> (Blob στο κινητό, αρχείο σε Node). */
  class PackReader {
    constructor(readSlice) { this.read = readSlice; }
    async open() {
      const head = new Uint8Array(await this.read(0, 16));
      if (String.fromCharCode(...head.subarray(0, 8)) !== 'KAEKPACK') throw new Error('Το αρχείο δεν είναι πακέτο ΚΑΕΚ (.kaekpack).');
      const dv = new DataView(head.buffer), len = dv.getUint32(12, true);
      this.header = JSON.parse(new TextDecoder().decode(await this.read(16, len)));
      if (this.header.version !== 1) throw new Error('Μη υποστηριζόμενη έκδοση πακέτου.');
      this.sec = this.header.sections;
      return this.header;
    }
    async feature(off, len) { return decodeFeature(await this.read(this.sec.features.offset + off, len)); }
    async cellRefs(cx, cy) {
      const h = this.header;
      if (cx < 0 || cy < 0 || cx >= h.cols || cy >= h.rows) return [];
      const dv = new DataView(await this.read(this.sec.cells.offset + (cy * h.cols + cx) * 8, 8));
      const first = dv.getUint32(0, true), n = dv.getUint32(4, true);
      if (!n) return [];
      const raw = new DataView(await this.read(this.sec.refs.offset + first * 24, n * 24)), refs = [];
      for (let i = 0; i < n; i++) {
        const o = i * 24;
        refs.push({ off: raw.getUint32(o, true), len: raw.getUint32(o + 4, true), x0: raw.getInt32(o + 8, true),
          y0: raw.getInt32(o + 12, true), x1: raw.getInt32(o + 16, true), y1: raw.getInt32(o + 20, true) });
      }
      return refs;
    }
    /** Γεωτεμάχια που περιέχουν το σημείο, και (προαιρετικά) όσα απέχουν έως radius m. */
    async atPoint(x, y, radius = 0) {
      const h = this.header, cell = h.cell_m * 100, [gx, gy] = h.origin_cm;
      const xc = Math.round(x * 100), yc = Math.round(y * 100), rc = Math.ceil(radius * 100);
      const c0x = Math.floor((xc - rc - gx) / cell), c1x = Math.floor((xc + rc - gx) / cell);
      const c0y = Math.floor((yc - rc - gy) / cell), c1y = Math.floor((yc + rc - gy) / cell);
      const seen = new Set(), inside = [], near = [];
      for (let cy = c0y; cy <= c1y; cy++) for (let cx = c0x; cx <= c1x; cx++) {
        for (const r of await this.cellRefs(cx, cy)) {
          if (seen.has(r.off)) continue;
          seen.add(r.off);
          if (r.x0 - rc > xc || r.x1 + rc < xc || r.y0 - rc > yc || r.y1 + rc < yc) continue;
          const f = await this.feature(r.off, r.len);
          if (pointInRings(x, y, f.rings)) { f.distance = 0; inside.push(f); }
          else if (radius > 0) {
            const d = distToRings(x, y, f.rings);
            if (d <= radius) { f.distance = d; near.push(f); }
          }
        }
      }
      for (const f of inside) f.edgeDistance = distToRings(x, y, f.rings);
      near.sort((a, b) => a.distance - b.distance);
      return { inside, near };
    }
    async byKaek(kaek) {
      const w = this.header.kaek_width, rec = w + 8, base = this.sec.kaek.offset;
      const key = String(kaek).replace(/\D/g, '').slice(0, w).padEnd(w, '\0');
      const cmp = buf => { const s = String.fromCharCode(...new Uint8Array(buf)); return s < key ? -1 : s > key ? 1 : 0; };
      let lo = 0, hi = this.header.features;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cmp(await this.read(base + mid * rec, w)) < 0) lo = mid + 1; else hi = mid;
      }
      const out = [];
      while (lo < this.header.features) {
        const raw = await this.read(base + lo * rec, rec);
        if (cmp(raw.slice(0, w)) !== 0) break;
        const dv = new DataView(raw);
        out.push(await this.feature(dv.getUint32(w, true), dv.getUint32(w + 4, true)));
        lo++;
      }
      return out;
    }
  }

  /* ---------- KML / KMZ / αρχείο έργου ---------- */
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function kmlColor(hex, alpha) {
    const h = /^#?([0-9a-f]{6})$/i.exec(hex || '') ? hex.replace('#', '') : 'e77d23';
    return alpha + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2);
  }
  function ringKml(ring) {
    const pts = ring.concat([ring[0]]).map(([x, y]) => { const [lat, lon] = egsaToWgs84(x, y); return `${lon.toFixed(8)},${lat.toFixed(8)},0`; });
    return `<LinearRing><coordinates>${pts.join(' ')}</coordinates></LinearRing>`;
  }
  function buildKml(parcels, title = 'Γεωτεμάχια Mobile') {
    const marks = parcels.map((p, i) => {
      const area = partArea({ outer: p.coords, holes: p.holes || [] });
      const desc = [p.kaek ? `ΚΑΕΚ: ${p.kaek}` : '', `Εμβαδόν (υπολογισμός): ${area.toFixed(2)} τ.μ.`,
        p.recorded_area ? `Εμβαδόν πηγής: ${Number(p.recorded_area).toFixed(2)} τ.μ.` : '', `Κορυφές: ${p.coords.length}`,
        p.source ? `Πηγή: ${p.source}` : ''].filter(Boolean).join('\n');
      return `<Style id="s${i}"><LineStyle><color>${kmlColor(p.outline_color || p.color, 'ff')}</color><width>3</width></LineStyle>` +
        `<PolyStyle><color>${kmlColor(p.color, '55')}</color></PolyStyle></Style>` +
        `<Placemark><name>${esc(p.kaek || p.name)}</name><description>${esc(desc)}</description><styleUrl>#s${i}</styleUrl>` +
        `<Polygon><outerBoundaryIs>${ringKml(p.coords)}</outerBoundaryIs>` +
        (p.holes || []).map(h => `<innerBoundaryIs>${ringKml(h)}</innerBoundaryIs>`).join('') + `</Polygon></Placemark>`;
    }).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(title)}</name>\n${marks}\n</Document></kml>\n`;
  }
  const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  /** Ελάχιστο ZIP (χωρίς συμπίεση): [{name, data:Uint8Array}] → Uint8Array */
  function zipStore(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true);
      parts.push(new Uint8Array(lh.buffer), name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + size;
    }
    const cdSize = central.reduce((s, a) => s + a.length, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
    let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }
  function buildKmz(parcels, title) { return zipStore([{ name: 'doc.kml', data: new TextEncoder().encode(buildKml(parcels, title)) }]); }
  function mapsUrl(p) {
    const [x, y] = interiorPoint(p.coords, p.holes || []), [lat, lon] = egsaToWgs84(x, y);
    return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(8)},${lon.toFixed(8)}`;
  }
  /** Αρχείο έργου ίδιας μορφής με το «Αποθήκευση έργου» του Γεωτεμάχια Studio (version 2). */
  function projectJson(parcels) {
    return JSON.stringify({
      version: 2, crs: 'EPSG:2100', app: 'Γεωτεμάχια Mobile',
      maps_note: 'Κάθε σύνδεσμος Google Maps δείχνει σημείο εντός του γεωτεμαχίου, όχι τα όριά του.',
      parcels: parcels.map(p => {
        const [x, y] = interiorPoint(p.coords, p.holes || []), [lat, lon] = egsaToWgs84(x, y);
        return { name: p.name, coords: p.coords, holes: p.holes || [], kaek: p.kaek || '', recorded_area: p.recorded_area ?? null,
          parts_total: p.parts_total || 1, part_number: p.part_number || 1, color: p.color, outline_color: p.outline_color || p.color,
          visible: p.visible !== false, source: p.source || '', uid: p.uid,
          google_maps_url: mapsUrl(p), google_maps_point_wgs84: { latitude: +lat.toFixed(8), longitude: +lon.toFixed(8) } };
      }),
    }, null, 2);
  }
  function parseProject(text) {
    const data = JSON.parse(text);
    if (data.crs !== 'EPSG:2100') throw new Error('Το αρχείο δεν έχει συντεταγμένες ΕΓΣΑ87 (EPSG:2100).');
    return (data.parcels || []).map(p => ({ name: String(p.name), coords: cleanedPoints(p.coords), holes: (p.holes || []).map(cleanedPoints),
      kaek: String(p.kaek || ''), recorded_area: p.recorded_area ?? null, parts_total: p.parts_total || 1, part_number: p.part_number || 1,
      color: p.color, outline_color: p.outline_color || p.color, visible: p.visible !== false, source: String(p.source || ''), uid: p.uid }));
  }

  const api = { wgs84ToEgsa, egsaToWgs84, signedArea, ringArea, pointInRings, distToRings, splitParts, partArea, sideLengths,
    interiorPoint, cleanedPoints, parsePairs, pairsFromText, parseArea, groupsFromAi, parseLocation, decodeFeature, PackReader,
    buildKml, buildKmz, zipStore, crc32, mapsUrl, projectJson, parseProject };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GeoCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
