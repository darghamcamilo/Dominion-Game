// WebGL2 map layer, drawn under the 2D canvas: ocean (depth gradient, moving water, land shadow), terrain (hillshade,
// biome colours, fine texture) and territory (owner colour as a see-through tint, thin smooth borders).
// Land is filled with the real coastline polygons through the stencil buffer, so the coast stays exact at every zoom.
// If WebGL2 is missing, MapGL.ok stays false and MapView falls back to its 2D renderer.
const MapGL = {
  ok: false, gl: null, canvas: null, NONE: 65535,

  init() {
    try {
      const cv = document.createElement('canvas'); cv.id = 'mapgl';
      const gl = cv.getContext('webgl2', { antialias: true, stencil: true, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
      if (!gl) return false;
      document.body.insertBefore(cv, document.getElementById('map'));
      this.canvas = cv; this.gl = gl;
      this.progOcean = this.program(this.VS, this.FS_HEAD + this.FS_OCEAN);
      this.progLand = this.program(this.VS, this.FS_HEAD + this.FS_LAND);
      this.progTerr = this.program(this.VS, this.FS_HEAD + this.FS_TERR);
      this.progFill = this.program(this.VS, '#version 300 es\nprecision mediump float; out vec4 o; void main(){ o = vec4(0.); }');
      this.quad = this.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
      this.ok = true;
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ok = false; });
      return true;
    } catch (e) { console.warn('WebGL map disabled:', e.message); this.ok = false; return false; }
  },
  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    p.u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let k = 0; k < n; k++) { const a = gl.getActiveUniform(p, k); p.u[a.name] = gl.getUniformLocation(p, a.name); }
    return p;
  },
  buffer(data) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); b.n = data.length / 2; return b; },
  texture(w, h, data, linear) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  },

  // Per era: terrain textures, coastline triangles, sphere outline.
  build(g) {
    if (!this.ok) return;
    const gl = this.gl;
    for (const k of ['tTerr', 'tDist', 'tOwn', 'tPal']) if (this[k]) gl.deleteTexture(this[k]);
    for (const k of ['landBuf', 'sphereBuf']) if (this[k]) gl.deleteBuffer(this[k]);
    const T = g.terrain || Terrain.bake(g); // baked once per era in G.prepareEra
    this.tTerr = this.texture(g.cols, g.rows, T.terr, true);
    this.tDist = this.texture(g.cols, g.rows, T.dist, true);
    this.own = new Uint8Array(g.cols * g.rows * 4);
    this.tOwn = this.texture(g.cols, g.rows, this.own, false);
    this.pal = new Uint8Array(1024 * 4);
    this.tPal = this.texture(1024, 1, this.pal, false);
    // coastline: the same quadratic smoothing as the 2D outline, flattened, as triangle fans for the stencil fill
    const tri = [];
    const fan = (pts) => { for (let k = 1; k + 1 < pts.length; k++) tri.push(pts[0][0], pts[0][1], pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]); };
    for (const polys of g.proj) for (const poly of polys) for (const ring of poly) fan(this.smooth(ring));
    this.landBuf = this.buffer(new Float32Array(tri));
    const sp = []; for (let lat = -90; lat <= 90; lat += 2) sp.push(U.proj(180, lat)); for (let lat = 90; lat >= -90; lat -= 2) sp.push(U.proj(-180, lat));
    const st = []; for (let k = 0; k < sp.length; k++) { const a = sp[k], b = sp[(k + 1) % sp.length]; st.push(0, 0, a[0], a[1], b[0], b[1]); }
    this.sphereBuf = this.buffer(new Float32Array(st));
    this.g = g; this.box = null; this.layerKey = null;
  },
  smooth(pts) {
    const n = pts.length, out = []; if (n < 3) return pts;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[n - 1], pts[0]); out.push(m);
    for (let i = 0; i < n; i++) {
      const a = pts[i], mm = mid(a, pts[(i + 1) % n]);
      for (const t of [1 / 3, 2 / 3, 1]) { const u = 1 - t; out.push([u * u * m[0] + 2 * u * t * a[0] + t * t * mm[0], u * u * m[1] + 2 * u * t * a[1] + t * t * mm[1]]); }
      m = mm;
    }
    return out;
  },

  // ---------------------------------------------------------------- owner texture (with water tiles next to land taking the land's owner)
  setCell(c) {
    const S = G.S, g = this.g, d = this.own, k = c * 4;
    let o = S.owner[c], landFlag = 1;
    if (o < 0) { // water: borrow the owner of the nearest land within 2 tiles, so the coastline gets no unowned seam
      landFlag = 0; o = this.NONE;
      const i = c % g.cols, j = (c / g.cols) | 0;
      search: for (const r of [1, 2]) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= g.cols || jj >= g.rows) continue;
        const x = S.owner[jj * g.cols + ii]; if (x >= 0) { o = x; break search; }
      }
    }
    d[k] = o & 255; d[k + 1] = o >> 8; d[k + 2] = landFlag; d[k + 3] = 255;
  },
  // Freshly captured tiles: flag bit 2 plus the capture time (40 ms units, mod 256) so the shader can fade them in.
  FRESH_MS: 650,
  markFresh(c) {
    const k = c * 4, d = this.own, now = performance.now();
    d[k + 2] |= 2; d[k + 3] = Math.floor(now / 40) & 255;
    (this.fresh = this.fresh || []).push(c, now);
  },
  expireFresh() {
    const f = this.fresh; if (!f || !f.length) return;
    const now = performance.now(), g = this.g, keep = [];
    for (let k = 0; k < f.length; k += 2) {
      if (now - f[k + 1] < this.FRESH_MS) { keep.push(f[k], f[k + 1]); continue; }
      const c = f[k], q = c * 4; this.own[q + 2] &= 1; this.own[q + 3] = 255;
      const j = (c / g.cols) | 0, b = this.box; if (!b) this.box = [j, j]; else { b[0] = Math.min(b[0], j); b[1] = Math.max(b[1], j); }
    }
    this.fresh = keep;
  },
  repaint() {
    if (!this.ok || !G.S) return;
    for (let c = 0; c < this.g.N; c++) this.setCell(c);
    this.box = [0, this.g.rows - 1];
  },
  touch(c) {
    if (!this.ok || !this.own) return;
    const g = this.g, i = c % g.cols, j = (c / g.cols) | 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= g.cols || jj >= g.rows) continue;
      const n = jj * g.cols + ii; if (di === 0 && dj === 0 || G.S.owner[n] < 0) this.setCell(n);
    }
    if (G.S.owner[c] > 0) this.markFresh(c);
    const b = this.box, y0 = Math.max(0, j - 2), y1 = Math.min(g.rows - 1, j + 2);
    if (!b) this.box = [y0, y1]; else { b[0] = Math.min(b[0], y0); b[1] = Math.max(b[1], y1); }
  },
  flush() {
    const gl = this.gl, b = this.box; if (!b) return;
    gl.bindTexture(gl.TEXTURE_2D, this.tOwn);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, b[0], this.g.cols, b[1] - b[0] + 1, gl.RGBA, gl.UNSIGNED_BYTE, this.own.subarray(b[0] * this.g.cols * 4, (b[1] + 1) * this.g.cols * 4));
    this.box = null;
  },
  // colours and relation to the player: 1 player, 2 at war with the player, 3 ally, 4 anyone else
  palette() {
    const S = G.S, p = this.pal, P = S.player;
    for (const c of S.C) {
      if (!c || c.i >= 1024) continue;
      const k = c.i * 4, rgb = c.rgb || [128, 128, 128];
      p[k] = rgb[0]; p[k + 1] = rgb[1]; p[k + 2] = rgb[2];
      p[k + 3] = c.i === P ? 1 : G.rel(P, c.i).war ? 2 : G.rel(P, c.i).ally ? 3 : 4;
    }
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.tPal);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
  },

  // ---------------------------------------------------------------- frame
  render(view, w, h, dpr, theme, time) {
    if (!this.ok || !this.landBuf || !G.S) return;
    const gl = this.gl, cv = this.canvas, W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    gl.viewport(0, 0, W, H);
    this.expireFresh(); this.flush(); this.palette();
    const g = this.g;
    const vkey = [view.scale, view.ox, view.oy, W, H, dpr, this.landBuf.n].join();
    if (vkey !== this.layerKey) { this.layerKey = vkey; this.renderTerrain(view, w, h, dpr, W, H); }
    gl.clearColor(theme.bg[0], theme.bg[1], theme.bg[2], 1); gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE);
    const uni = (p) => {
      gl.useProgram(p);
      gl.uniform3f(p.u.uView, view.scale, view.ox, view.oy);
      gl.uniform2f(p.u.uSize, w, h);
      if (p.u.uDpr) gl.uniform1f(p.u.uDpr, dpr);
      if (p.u.uDevH) gl.uniform1f(p.u.uDevH, H);
      if (p.u.uGrid) gl.uniform3f(p.u.uGrid, g.x0, g.y0, g.cs);
      if (p.u.uCells) gl.uniform2f(p.u.uCells, g.cols, g.rows);
      if (p.u.uTime) gl.uniform1f(p.u.uTime, time);
      if (p.u.uMode) gl.uniform1i(p.u.uMode, 0);
    };
    const draw = (buf, mode) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(mode, 0, buf.n); };
    const quad = (p) => { gl.uniform1i(p.u.uMode, 1); draw(this.quad, gl.TRIANGLE_STRIP); };
    // 1) sphere outline into stencil bit 0x80
    uni(this.progFill); gl.colorMask(false, false, false, false);
    gl.stencilMask(0x80); gl.stencilFunc(gl.ALWAYS, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
    draw(this.sphereBuf, gl.TRIANGLES);
    // 2) land, non-zero winding, into the low bits
    gl.stencilMask(0x7f); gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP); gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP);
    draw(this.landBuf, gl.TRIANGLES);
    gl.colorMask(true, true, true, true); gl.stencilMask(0); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    // 3) ocean where inside the sphere and not land
    const po = this.progOcean; uni(po);
    gl.uniform3fv(po.u.uDeep, theme.deep); gl.uniform3fv(po.u.uShallow, theme.shallow); gl.uniform3fv(po.u.uMid, theme.mid);
    gl.uniform1f(po.u.uSepia, theme.sepia);
    this.bindTex(po, 'uDist', this.tDist, 0);
    gl.stencilFunc(gl.EQUAL, 0x80, 0xff); quad(po);
    // 4) land: territory over the cached terrain layer
    const pl = this.progLand; uni(pl);
    gl.uniform1f(pl.u.uOverlay, theme.overlay); gl.uniform1f(pl.u.uSepia, theme.sepia);
    gl.uniform3fv(pl.u.uInk, theme.ink); gl.uniform1f(pl.u.uNowU, (performance.now() / 40) % 256); gl.uniform1f(pl.u.uFreshU, this.FRESH_MS / 40);
    this.bindTex(pl, 'uLayer', this.layer, 0); this.bindTex(pl, 'uOwn', this.tOwn, 2); this.bindTex(pl, 'uPal', this.tPal, 3);
    gl.stencilFunc(gl.NOTEQUAL, 0, 0x7f); quad(pl);
    gl.disable(gl.STENCIL_TEST);
  },
  // Terrain only changes with the camera: draw it once into a screen-sized texture, reuse it every frame.
  renderTerrain(view, w, h, dpr, W, H) {
    const gl = this.gl, g = this.g;
    if (!this.layer || this.layerW !== W || this.layerH !== H) {
      if (this.layer) gl.deleteTexture(this.layer);
      if (!this.fbo) this.fbo = gl.createFramebuffer();
      this.layer = this.texture(W, H, null, false); this.layerW = W; this.layerH = H;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.layer, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, W, H);
    const p = this.progTerr; gl.useProgram(p);
    gl.uniform3f(p.u.uView, view.scale, view.ox, view.oy); gl.uniform2f(p.u.uSize, w, h);
    gl.uniform1f(p.u.uDpr, dpr); gl.uniform1f(p.u.uDevH, H); gl.uniform3f(p.u.uGrid, g.x0, g.y0, g.cs); gl.uniform2f(p.u.uCells, g.cols, g.rows);
    gl.uniform1i(p.u.uMode, 1);
    this.bindTex(p, 'uTerr', this.tTerr, 0); this.bindTex(p, 'uDist', this.tDist, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
  },
  bindTex(p, name, t, unit) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[name], unit); },

  VS: `#version 300 es
in vec2 aPos;
uniform vec3 uView; uniform vec2 uSize; uniform int uMode;
void main() {
  vec2 p = uMode == 1 ? aPos : vec2((aPos.x * uView.x + uView.y) / uSize.x * 2. - 1., 1. - (aPos.y * uView.x + uView.z) / uSize.y * 2.);
  gl_Position = vec4(p, 0., 1.);
}`,
  FS_HEAD: `#version 300 es
precision highp float; precision highp int;
uniform vec3 uView; uniform vec2 uSize; uniform float uDpr, uDevH, uTime, uSepia;
uniform vec3 uGrid; uniform vec2 uCells;
out vec4 fragColor;
vec2 worldPos() { vec2 css = vec2(gl_FragCoord.x, uDevH - gl_FragCoord.y) / uDpr; return (css - uView.yz) / uView.x; }
float hash(vec2 p) { // integer hash: no streaks or columns
  uvec2 q = uvec2(ivec2(floor(p)) + 65536);
  uint h = q.x * 0x27d4eb2du ^ q.y * 0x165667b1u; h ^= h >> 15; h *= 0x2c1b3c6du; h ^= h >> 12; h *= 0x297a2d39u; h ^= h >> 15;
  return float(h) * (1. / 4294967295.); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int k = 0; k < 4; k++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
vec3 sepia(vec3 c, float k) { float l = dot(c, vec3(.299, .587, .114)); return mix(c, vec3(l * 1.07, l * .98, l * .82) + vec3(.02, .01, -.01), k); }
// noise that keeps a similar on-screen size at every zoom: blend two power-of-two scales
float zoomNoise(vec2 p, float pxT, float px, vec2 drift) {
  float lv = log2(pxT * px), fl = floor(lv), fr = lv - fl;
  float s1 = exp2(fl), s2 = exp2(fl + 1.);
  return mix(fbm(p / s1 + drift), fbm(p / s2 + drift * .5 + 31.7), fr);
}
`,
  FS_OCEAN: `
uniform sampler2D uDist; uniform vec3 uDeep, uShallow, uMid;
void main() {
  vec2 w = worldPos(), p = (w - uGrid.xy) / uGrid.z, uv = p / uCells;
  float pxT = 1. / (uView.x * uGrid.z);                     // tiles per screen pixel
  float d = texture(uDist, uv).r * 255. / 6.;              // tiles from land
  vec2 outside = max(-p, p - uCells); d += max(0., max(outside.x, outside.y)) * 2.; // past the grid edge: open sea, not a stretched edge row
  float shelf = exp(-d / 2.2), deep = smoothstep(2., 34., d);
  float basin = fbm(p / 60.) - .5;
  vec3 col = mix(uMid, uDeep, clamp(deep + basin * .35, 0., 1.));
  col = mix(col, uShallow, shelf);
  // moving water: slow swell plus finer ripples, a few % of brightness only
  float t = uTime;
  float sw = zoomNoise(p, pxT, 140., vec2(t * .05, t * .02));
  float rp = zoomNoise(p * 1.7, pxT, 40., vec2(-t * .11, t * .07));
  col *= .965 + .05 * sw + .035 * rp;
  col += vec3(.9, .95, 1.) * smoothstep(.72, .9, rp) * .035 * (1. - deep * .5);
  // soft shadow of the land, cast down-right
  float ds = texture(uDist, uv - vec2(.7, 1.) / uCells).r * 255. / 6. + max(0., max(outside.x, outside.y)) * 2.;
  col *= 1. - .22 * exp(-ds * 1.3) * (1. - shelf * .4);
  // thin surf line hugging the coast
  float surf = exp(-d * 4.) * (.55 + .45 * sin(t * 1.3 + p.x * .9 + p.y * .7));
  col = mix(col, vec3(.93, .97, .98), surf * .22);
  fragColor = vec4(sepia(col, uSepia), 1.);
}`,
  // static terrain, rendered into an offscreen texture only when the view changes: rgb = ground colour, a = light
  FS_TERR: `
uniform sampler2D uTerr, uDist;
float elev(vec2 uv) { return texture(uTerr, uv).a; }
void main() {
  vec2 w = worldPos(), p = (w - uGrid.xy) / uGrid.z, uv = p / uCells, tx = 1. / uCells;
  float pxT = 1. / (uView.x * uGrid.z);
  vec3 alb = texture(uTerr, uv).rgb;
  float tex = zoomNoise(p * 1.3, pxT, 7., vec2(0.)) - .5;
  float tex2 = zoomNoise(p * .7 + 9.3, pxT, 40., vec2(0.)) - .5;
  float tex3 = zoomNoise(p * .5 + 3.1, pxT, 160., vec2(0.)) - .5;
  float closeUp = smoothstep(1.2, .15, pxT);                // only shows once a tile is bigger than a pixel
  alb *= 1. + tex * (.06 + .08 * closeUp) + tex2 * (.06 + .1 * closeUp) + tex3 * .08 * closeUp;
  alb = mix(alb, alb * vec3(1.04, 1.02, .94), smoothstep(.1, .4, tex3) * closeUp * .6); // patches of drier ground
  float hx = elev(uv + vec2(tx.x * .8, 0.)) - elev(uv - vec2(tx.x * .8, 0.));
  float hy = elev(uv + vec2(0., tx.y * .8)) - elev(uv - vec2(0., tx.y * .8));
  float e0 = elev(uv), rough = .35 + e0 * 2.2;
  // fine relief from noise, measured in screen pixels so hills stay visible at every zoom
  float nd = 2.5; vec2 pd = vec2(nd * pxT, 0.);
  float n0 = zoomNoise(p, pxT, 30., vec2(0.)), nxp = zoomNoise(p + pd, pxT, 30., vec2(0.)), nyp = zoomNoise(p + pd.yx, pxT, 30., vec2(0.));
  float k = .55 * rough * closeUp;
  vec3 n = normalize(vec3(-(hx * 3.6 + (nxp - n0) / nd * k * 10.), -(hy * 3.6 + (nyp - n0) / nd * k * 10.), .6));
  float shade = .54 + .58 * dot(n, normalize(vec3(-.9, -1., 1.25)));
  float inland = texture(uDist, uv).g * 255. / 4.;
  alb = mix(alb, alb * 1.08 + .03, exp(-inland * 2.5) * .5);   // a touch lighter right at the beach
  fragColor = vec4(clamp(alb, 0., 1.), clamp(shade / 1.6, 0., 1.));
}`,
  // every frame: territory tint and borders over the cached terrain
  FS_LAND: `
uniform sampler2D uLayer, uOwn, uPal;
uniform float uOverlay, uNowU, uFreshU; uniform vec3 uInk;
// 1 right after a tile was captured, fading to 0; bilinear across the 4 nearest tiles so the front fades smoothly
float freshT(ivec2 c) { c = clamp(c, ivec2(0), ivec2(uCells) - 1); vec4 t = texelFetch(uOwn, c, 0); int fl = int(t.b * 255. + .5);
  if ((fl & 2) == 0) return 0.; float age = mod(uNowU - t.a * 255. + 256., 256.); return clamp(1. - age / uFreshU, 0., 1.); }
float fresh(vec2 p) { vec2 q = p - .5, b = floor(q), f = q - b; ivec2 B = ivec2(b);
  return mix(mix(freshT(B), freshT(B + ivec2(1, 0)), f.x), mix(freshT(B + ivec2(0, 1)), freshT(B + ivec2(1, 1)), f.x), f.y); }
const int NONE = 65535;
int idAt(ivec2 c) { c = clamp(c, ivec2(0), ivec2(uCells) - 1); vec4 t = texelFetch(uOwn, c, 0); return int(t.r * 255. + .5) + 256 * int(t.g * 255. + .5); }
// owner at p (tile units) with a bilinear majority vote, so borders are smooth curves instead of square tiles
int pick(vec2 p) {
  vec2 q = p - .5, b = floor(q), f = q - b; ivec2 B = ivec2(b);
  int i0 = idAt(B), i1 = idAt(B + ivec2(1, 0)), i2 = idAt(B + ivec2(0, 1)), i3 = idAt(B + ivec2(1, 1));
  float w0 = (1. - f.x) * (1. - f.y), w1 = f.x * (1. - f.y), w2 = (1. - f.x) * f.y, w3 = f.x * f.y;
  if (i0 == NONE) w0 = 0.; if (i1 == NONE) w1 = 0.; if (i2 == NONE) w2 = 0.; if (i3 == NONE) w3 = 0.;
  float s0 = w0 + (i1 == i0 ? w1 : 0.) + (i2 == i0 ? w2 : 0.) + (i3 == i0 ? w3 : 0.);
  float s1 = w1 + (i0 == i1 ? w0 : 0.) + (i2 == i1 ? w2 : 0.) + (i3 == i1 ? w3 : 0.);
  float s2 = w2 + (i0 == i2 ? w0 : 0.) + (i1 == i2 ? w1 : 0.) + (i3 == i2 ? w3 : 0.);
  float s3 = w3 + (i0 == i3 ? w0 : 0.) + (i1 == i3 ? w1 : 0.) + (i2 == i3 ? w2 : 0.);
  int id = i0; float s = s0;
  if (s1 > s) { s = s1; id = i1; } if (s2 > s) { s = s2; id = i2; } if (s3 > s) { s = s3; id = i3; }
  return id;
}
vec4 pal(int id) { return texelFetch(uPal, ivec2(clamp(id, 0, 1023), 0), 0); }
int rel(int id) { return id <= 0 || id == NONE ? 0 : int(pal(id).a * 255. + .5); }
void main() {
  vec2 w = worldPos(), p = (w - uGrid.xy) / uGrid.z;
  float pxT = 1. / (uView.x * uGrid.z);
  vec4 L = texelFetch(uLayer, ivec2(gl_FragCoord.xy), 0);
  vec3 alb = L.rgb; float shade = L.a * 1.6;
  int id = pick(p);
  vec3 col = alb;
  float r1 = .9 * pxT, r2 = 5. * pxT;
  int a1 = pick(p + vec2(r1, 0.)), a2 = pick(p - vec2(r1, 0.)), a3 = pick(p + vec2(0., r1)), a4 = pick(p - vec2(0., r1));
  int other = a1 != id ? a1 : a2 != id ? a2 : a3 != id ? a3 : a4 != id ? a4 : id;
  float edge = (a1 != id ? .25 : 0.) + (a2 != id ? .25 : 0.) + (a3 != id ? .25 : 0.) + (a4 != id ? .25 : 0.);
  if (id > 0 && id != NONE) {
    int b1 = pick(p + vec2(r2, 0.)), b2 = pick(p - vec2(r2, 0.)), b3 = pick(p + vec2(0., r2)), b4 = pick(p - vec2(0., r2));
    float band = (b1 != id ? .25 : 0.) + (b2 != id ? .25 : 0.) + (b3 != id ? .25 : 0.) + (b4 != id ? .25 : 0.);
    vec3 oc = pal(id).rgb;
    float lum = dot(alb, vec3(.299, .587, .114));
    vec3 grey = mix(alb, vec3(lum), .7) * (.75 + .5 * (lum - .45)); // terrain keeps its light and dark, loses its hue
    float fr = fresh(p); fr = fr * fr * (3. - 2. * fr);
    col = mix(grey * 1.12, oc, (uOverlay + band * .2) * (1. - .8 * fr));   // new land: the colour soaks in
    col *= .92 + .08 * (lum / .5 - 1.);
    col += (oc * .55 + .25) * fr * .5;                                       // and the front glows for a moment
  }
  col *= shade;
  col = sepia(col, uSepia);
  // borders: thin dark line between countries, gold for your frontier, red where you are at war
  if (edge > 0. && other != NONE) {
    int ra = rel(id), rb = rel(other);
    bool war = (ra == 1 && rb == 2) || (ra == 2 && rb == 1);
    bool mine = ra == 1 || rb == 1;
    vec3 bc = war ? vec3(.86, .2, .15) : mine ? vec3(1., .86, .42) : uInk;
    float a = war ? .95 : mine ? .9 : (id == 0 || other == 0 ? .28 : .55);
    col = mix(col, bc, a * smoothstep(0., .5, edge) * (war ? 1. : .85));
  }
  fragColor = vec4(col, 1.);
}`,
};
