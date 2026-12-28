// Eurocode EN 1991-1-4:2005 wind engine for a symmetric duopitch (gable) clear-span building.
// Recommended values (no National Annex): cdir = cseason = co = 1, kI = 1, rho = 1.25 kg/m3, cs*cd = 1.
(function (root) {
  const TERRAIN = {
    '0': { z0: 0.003, zmin: 1, name: 'Sea or coastal area' },
    'I': { z0: 0.01, zmin: 1, name: 'Lakes, flat land without obstacles' },
    'II': { z0: 0.05, zmin: 2, name: 'Low vegetation, isolated obstacles' },
    'III': { z0: 0.3, zmin: 5, name: 'Suburban, regular cover' },
    'IV': { z0: 1.0, zmin: 10, name: 'Urban, 15% covered by buildings > 15 m' }
  };

  function interp(x, xs, ys) {
    if (x <= xs[0]) return ys[0];
    for (let i = 1; i < xs.length; i++) if (x <= xs[i]) {
      const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
      return ys[i - 1] + t * (ys[i] - ys[i - 1]);
    }
    return ys[ys.length - 1];
  }

  // Peak velocity pressure, clause 4.5, expression (4.8)
  function peak(z, vb, cat) {
    const { z0, zmin } = TERRAIN[cat];
    const zz = Math.max(z, zmin);
    const kr = 0.19 * Math.pow(z0 / 0.05, 0.07);
    const cr = kr * Math.log(zz / z0);
    const vm = cr * vb;
    const Iv = 1 / Math.log(zz / z0);
    const qb = 0.5 * 1.25 * vb * vb;
    const q = (1 + 7 * Iv) * 0.5 * 1.25 * vm * vm;
    return { z0, zmin, kr, cr, vm, Iv, qb, q, ce: q / qb };
  }

  // Table 7.1 vertical walls, cpe,10, with lack-of-correlation factor 7.2.2(3)
  function walls(hd) {
    const corr = hd <= 1 ? 0.85 : interp(hd, [1, 5], [0.85, 1]);
    return {
      A: -1.2, B: -0.8, C: -0.5,
      D: interp(hd, [0.25, 1, 5], [0.7, 0.8, 0.8]) * corr,
      E: interp(hd, [0.25, 1, 5], [-0.3, -0.5, -0.7]) * corr,
      corr
    };
  }

  // Table 7.4a duopitch, theta = 0 (wind perpendicular to ridge), cpe,10
  const R0 = {
    a: [5, 15, 30, 45, 60, 75],
    neg: { F: [-1.7, -0.9, -0.5, 0, 0.7, 0.8], G: [-1.2, -0.8, -0.5, 0, 0.7, 0.8], H: [-0.6, -0.3, -0.2, 0, 0.7, 0.8], I: [-0.6, -0.4, -0.4, -0.2, -0.2, -0.2], J: [-0.6, -1.0, -0.5, -0.3, -0.3, -0.3] },
    pos: { F: [0, 0.2, 0.7, 0.7, 0.7, 0.8], G: [0, 0.2, 0.7, 0.7, 0.7, 0.8], H: [0, 0.2, 0.4, 0.6, 0.7, 0.8], I: [0.2, 0, 0, 0, -0.2, -0.2], J: [0.2, 0, 0, 0, -0.3, -0.3] }
  };
  // Table 7.4b duopitch, theta = 90 (wind parallel to ridge), cpe,10
  const R90 = { a: [5, 15, 30, 45, 60, 75], F: [-1.6, -1.3, -1.1, -1.1, -1.1, -1.1], G: [-1.3, -1.3, -1.4, -1.4, -1.2, -1.2], H: [-0.7, -0.6, -0.8, -0.9, -0.8, -0.8], I: [-0.6, -0.5, -0.5, -0.5, -0.5, -0.5] };
  // Table 7.2 flat roofs, sharp eaves (used for pitch below 5 degrees)
  const FLAT = { neg: { F: -1.8, G: -1.2, H: -0.7, I: -0.2 }, pos: { F: -1.8, G: -1.2, H: -0.7, I: 0.2 } };

  function roofCpe(alpha, dir, roofCase) {
    const flat = alpha < 5;
    if (flat) return { flat, cpe: FLAT[roofCase] };
    const a = Math.min(alpha, 75), out = {};
    if (dir === 0) for (const z of ['F', 'G', 'H', 'I', 'J']) out[z] = interp(a, R0.a, R0[roofCase][z]);
    else for (const z of ['F', 'G', 'H', 'I']) out[z] = interp(a, R90.a, R90[z]);
    return { flat, cpe: out };
  }

  // Main calculation. p: {B span, L length, he eave, alpha deg, vb0, cdir, cseason, cat, dir 0|90, roofCase, cpi}
  function calc(p) {
    const vb = p.cdir * p.cseason * p.vb0;
    const hr = p.he + (p.B / 2) * Math.tan(p.alpha * Math.PI / 180);
    const h = hr; // reference height: ridge height (conservative for walls)
    const along = p.dir === 0 ? p.B : p.L; // d
    const cross = p.dir === 0 ? p.L : p.B; // b
    const e = Math.min(cross, 2 * h);
    const pk = peak(h, vb, p.cat);
    const w = walls(h / along);
    const r = roofCpe(p.alpha, p.dir, p.roofCase);
    const duo0 = !r.flat && p.dir === 0;

    // zone layout in wind coordinates: u along wind from windward edge, v across
    const cl = (a, b, lo, hi) => [Math.max(lo, Math.min(hi, a)), Math.max(lo, Math.min(hi, b))];
    const wallSide = [
      ['A', ...cl(0, e / 5, 0, along)], ['B', ...cl(e / 5, e, 0, along)], ['C', ...cl(e, along, 0, along)]
    ].filter(z => z[2] - z[1] > 1e-6);
    const uFG = duo0 ? Math.min(e / 10, along / 2) : Math.min(e / 10, along);
    let roof = [
      ['F', 0, uFG, 0, Math.min(e / 4, cross / 2)],
      ['F', 0, uFG, Math.max(cross - e / 4, cross / 2), cross],
      ['G', 0, uFG, e / 4, cross - e / 4]
    ];
    if (duo0) roof.push(['H', uFG, along / 2, 0, cross], ['J', along / 2, Math.min(along, along / 2 + e / 10), 0, cross], ['I', Math.min(along, along / 2 + e / 10), along, 0, cross]);
    else roof.push(['H', uFG, Math.min(e / 2, along), 0, cross], ['I', Math.min(e / 2, along), along, 0, cross]);
    roof = roof.filter(z => z[2] - z[1] > 1e-6 && z[4] - z[3] > 1e-6);

    const cpe = Object.assign({ A: w.A, B: w.B, C: w.C, D: w.D, E: w.E }, r.cpe);
    const net = (z, cpi) => pk.q * (cpe[z] - cpi) / 1000; // kPa
    const zones = [...new Set(['D', 'E', ...wallSide.map(z => z[0]), ...roof.map(z => z[0])])];
    const rows = zones.map(z => ({
      zone: z, where: ({ D: 'Windward wall', E: 'Leeward wall', A: 'Side wall', B: 'Side wall', C: 'Side wall' })[z] || 'Roof',
      cpe: cpe[z], wPos: net(z, 0.2), wNeg: net(z, -0.3), w: net(z, p.cpi)
    }));
    return { vb, hr, h, along, cross, e, hd: h / along, peak: pk, walls: w, roof: r, cpe, wallSide, roofZones: roof, rows, net, duo0 };
  }

  const api = { TERRAIN, peak, walls, roofCpe, calc, interp };
  if (typeof module !== 'undefined') module.exports = api; else root.EC = api;
})(this);
