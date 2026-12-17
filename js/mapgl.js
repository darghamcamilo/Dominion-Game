// WebGL2 map layer, drawn under the 2D map canvas: ocean (depth gradient, moving water, land shadow) and terrain
// (relief on the real mountain ranges, biome colours, hillshade, fine texture). Countries stay on the 2D canvas as a
// see-through tint, so the ground shows through. Land is filled with the real coastline polygons through the stencil
// buffer, so the coast stays exact at every zoom. Without WebGL2 (or with ?nogl) MapView draws its classic 2D map.
const MapGL = {
  ok: false, gl: null, canvas: null, NONE: 65535,

  init() {
    try {
      const cv = document.createElement('canvas'); cv.id = 'mapgl';
      const gl = cv.getContext('webgl2', { antialias: true, stencil: true, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
      if (!gl) return false;
      const map = document.getElementById('map'); map.parentNode.insertBefore(cv, map);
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

  // Per era: land raster, terrain textures, coastline triangles, sphere outline.
  build(M) {
    if (!this.ok) return;
    const gl = this.gl;
    for (const k of ['tTerr', 'tDist']) if (this[k]) gl.deleteTexture(this[k]);
    for (const k of ['landBuf', 'sphereBuf']) if (this[k]) gl.deleteBuffer(this[k]);
    const g = LandGrid.build(M, 1100);
    const T = Terrain.bake(g);
    this.tTerr = this.texture(g.cols, g.rows, T.terr, true);
    this.tDist = this.texture(g.cols, g.rows, T.dist, true);
    const tri = [];
    const fan = (pts) => { for (let k = 1; k + 1 < pts.length; k++) tri.push(pts[0][0], pts[0][1], pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]); };
    for (const polys of g.proj) for (const poly of polys) for (const ring of poly) fan(this.smooth(ring));
    this.landBuf = this.buffer(new Float32Array(tri));
    const sp = []; for (let lat = -90; lat <= 90; lat += 2) sp.push(U.proj(180, lat)); for (let lat = 90; lat >= -90; lat -= 2) sp.push(U.proj(-180, lat));
    const st = []; for (let k = 0; k < sp.length; k++) { const a = sp[k], b = sp[(k + 1) % sp.length]; st.push(0, 0, a[0], a[1], b[0], b[1]); }
    this.sphereBuf = this.buffer(new Float32Array(st));
    this.g = g; this.layerKey = null;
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

  // ---------------------------------------------------------------- frame
  render(view, w, h, dpr, theme, time, moving) {
    if (!this.ok || !this.landBuf || !G.S) return;
    const gl = this.gl, cv = this.canvas, W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    gl.viewport(0, 0, W, H);
    const g = this.g;
    const vkey = [view.scale, view.ox, view.oy, W, H, dpr, this.landBuf.n].join();
    // Terrain is the expensive part. While the camera moves, the last terrain image is stretched to the new view
    // (edges fall back to plain ground colour); the full detail is redrawn once the camera rests.
    const sameSize = this.layerV && this.layerV.W === W && this.layerV.H === H;
    if (vkey !== this.layerKey && (!moving || !sameSize)) { this.layerKey = vkey; this.renderTerrain(view, w, h, dpr, W, H); this.layerV = { scale: view.scale, ox: view.ox, oy: view.oy, W, H, dpr }; }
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
    // 4) land: the cached terrain layer, shaded
    const pl = this.progLand; uni(pl);
    gl.uniform1f(pl.u.uSepia, theme.sepia); gl.uniform1f(pl.u.uDesat, theme.desat == null ? 0.6 : theme.desat);
    const L = this.layerV; gl.uniform3f(pl.u.uLView, L.scale, L.ox, L.oy); gl.uniform3f(pl.u.uLSize, L.W, L.H, L.dpr);
    this.bindTex(pl, 'uLayer', this.layer, 0); this.bindTex(pl, 'uTerr', this.tTerr, 1);
    gl.stencilFunc(gl.NOTEQUAL, 0, 0x7f); quad(pl);
    gl.disable(gl.STENCIL_TEST);
  },
  // Terrain only changes with the camera: draw it once into a screen-sized texture, reuse it every frame.
  renderTerrain(view, w, h, dpr, W, H) {
    const gl = this.gl, g = this.g;
    if (!this.layer || this.layerW !== W || this.layerH !== H) {
      if (this.layer) gl.deleteTexture(this.layer);
      if (!this.fbo) this.fbo = gl.createFramebuffer();
      this.layer = this.texture(W, H, null, true); this.layerW = W; this.layerH = H;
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
float fbm2(vec2 p) { return .62 * vnoise(p) + .38 * vnoise(p * 2.03 + 17.1); }
// light version for the animated water (runs every frame): two octaves, two scales
float zoomNoiseLite(vec2 p, float pxT, float px, vec2 drift) {
  float lv = log2(pxT * px), fl = floor(lv), fr = lv - fl;
  return mix(fbm2(p / exp2(fl) + drift), fbm2(p / exp2(fl + 1.) + drift * .5 + 31.7), fr);
}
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
  float basin = fbm2(p / 60.) - .5;
  vec3 col = mix(uMid, uDeep, clamp(deep + basin * .35, 0., 1.));
  col = mix(col, uShallow, shelf);
  // moving water: slow swell plus finer ripples, a few % of brightness only
  float t = uTime;
  float sw = zoomNoiseLite(p, pxT, 140., vec2(t * .05, t * .02));
  float rp = zoomNoiseLite(p * 1.7, pxT, 40., vec2(-t * .11, t * .07));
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
  FS_LAND: `
uniform sampler2D uLayer, uTerr; uniform float uDesat; uniform vec3 uLView, uLSize;
void main() {
  // where this point sat in the cached terrain image (the same pixel unless the camera has moved since)
  vec2 w = worldPos(), css = w * uLView.x + uLView.yz, px = vec2(css.x * uLSize.z, uLSize.y - css.y * uLSize.z);
  vec2 luv = px / uLSize.xy;
  vec4 L = all(greaterThanEqual(luv, vec2(0.))) && all(lessThanEqual(luv, vec2(1.))) ? texture(uLayer, luv)
    : vec4(texture(uTerr, (w - uGrid.xy) / uGrid.z / uCells).rgb, 1. / 1.6);
  // the 2D map lays country colours on top at about 50%: the ground keeps its light and shade but loses most of
  // its hue, so a pink country stays pink over green forest instead of turning brown
  float lum = dot(L.rgb, vec3(.299, .587, .114));
  vec3 ground = mix(L.rgb, vec3(lum), uDesat) * (1. + uDesat * .12);
  fragColor = vec4(sepia(ground * L.a * 1.6, uSepia), 1.);
}`,
};
