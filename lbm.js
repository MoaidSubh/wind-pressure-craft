// 2D lattice Boltzmann (D2Q9, BGK) wind tunnel for a building section. Indicative only.
(function (root) {
  const CX = [0, 1, 0, -1, 0, 1, -1, -1, 1], CY = [0, 0, 1, 0, -1, 1, 1, -1, -1];
  const W = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36];
  const OPP = [0, 3, 4, 1, 2, 7, 8, 5, 6];

  class Tunnel {
    constructor(nx, ny) {
      this.nx = nx; this.ny = ny; const n = nx * ny; this.n = n;
      this.f = new Float32Array(9 * n); this.g = new Float32Array(9 * n);
      this.rho = new Float32Array(n); this.ux = new Float32Array(n); this.uy = new Float32Array(n);
      this.solid = new Uint8Array(n); this.u0 = 0.08; this.tau = 0.56; this.prof = new Float32Array(ny);
      this.cpAvg = null;
    }
    // shape: function(xm, ym) -> true if inside building, coordinates in metres; scale cells per metre
    setShape(shape, bw, bh) {
      const { nx, ny } = this;
      this.scale = Math.min(nx * 0.28 / bw, ny * 0.38 / bh);
      this.x0 = Math.round(nx * 0.28); this.bw = bw; this.bh = bh;
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        const i = y * nx + x, xm = (x + 0.5 - this.x0) / this.scale, ym = (y - 0.5) / this.scale;
        this.solid[i] = y === 0 || (xm >= 0 && xm <= bw && ym >= 0 && shape(xm, ym)) ? 1 : 0;
      }
      // atmospheric boundary layer style inflow (power law, alpha 0.16)
      const H = bh * this.scale;
      for (let y = 0; y < ny; y++) this.prof[y] = y === 0 ? 0 : this.u0 * Math.min(1.25, Math.pow(Math.max(y, 1) / H, 0.16));
      this.surface = [];
      for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
        const i = y * nx + x; if (this.solid[i]) continue;
        let touch = false;
        for (let k = 1; k < 9; k++) { const j = (y + CY[k]) * nx + x + CX[k]; if (this.solid[j] && y + CY[k] > 0) touch = true; }
        if (touch) this.surface.push(i);
      }
      this.cpAvg = new Float32Array(this.surface.length);
      this.reset();
    }
    reset() {
      const { nx, ny, f } = this;
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        const i = y * nx + x, u = this.solid[i] ? 0 : this.prof[y];
        for (let k = 0; k < 9; k++) f[k * this.n + i] = this.feq(k, 1, u, 0);
      }
      this.steps = 0; this.cpAvg && this.cpAvg.fill(0);
    }
    feq(k, r, ux, uy) {
      const cu = 3 * (CX[k] * ux + CY[k] * uy);
      return W[k] * r * (1 + cu + 0.5 * cu * cu - 1.5 * (ux * ux + uy * uy));
    }
    step() {
      const { nx, ny, n, f, g, rho, ux, uy, solid } = this, om = 1 / this.tau;
      // collide
      for (let i = 0; i < n; i++) {
        if (solid[i]) continue;
        let r = 0, mx = 0, my = 0;
        for (let k = 0; k < 9; k++) { const v = f[k * n + i]; r += v; mx += CX[k] * v; my += CY[k] * v; }
        let vx = mx / r, vy = my / r; const sp = vx * vx + vy * vy;
        if (sp > 0.09) { const s = 0.3 / Math.sqrt(sp); vx *= s; vy *= s; }
        rho[i] = r; ux[i] = vx; uy[i] = vy;
        for (let k = 0; k < 9; k++) { const o = k * n + i; f[o] += om * (this.feq(k, r, vx, vy) - f[o]); }
      }
      // stream (pull) with bounce-back, inflow, outflow, free-stream top
      for (let y = 1; y < ny; y++) for (let x = 0; x < nx; x++) {
        const i = y * nx + x; if (solid[i]) continue;
        for (let k = 0; k < 9; k++) {
          const sx = x - CX[k], sy = y - CY[k]; let v;
          if (sx < 0) v = this.feq(k, 1, this.prof[Math.min(sy, ny - 1)] || this.prof[y], 0);
          else if (sx >= nx) v = f[k * n + i];
          else if (sy >= ny) v = this.feq(k, 1, this.prof[ny - 1], 0);
          else { const j = sy * nx + sx; v = solid[j] ? f[OPP[k] * n + i] : f[k * n + j]; }
          g[k * n + i] = v;
        }
      }
      this.f = g; this.g = f; this.steps++;
      // running average of surface pressure coefficient
      const a = Math.min(1, 1 / Math.max(1, this.steps / 4));
      for (let s = 0; s < this.surface.length; s++) {
        const cp = (rho[this.surface[s]] - 1) / 3 / (0.5 * this.u0 * this.u0);
        this.cpAvg[s] += (cp - this.cpAvg[s]) * Math.max(a, 0.004);
      }
    }
    vort(i) { const nx = this.nx; return (this.uy[i + 1] - this.uy[i - 1] - this.ux[i + nx] + this.ux[i - nx]) / 2; }
  }
  root.Tunnel = Tunnel;
})(this);
