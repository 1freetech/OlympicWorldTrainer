/* Olympic World: Sprint Program - the film pipeline: HDR scene with depth, ambient occlusion, camera motion blur,
   depth of field, bloom, filmic tone mapping, grading and edge smoothing. */
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `
uniform sampler2D tDepth; uniform mat4 uInvP; uniform vec2 uPx;
float rawD(vec2 uv){ return texture2D(tDepth, uv).x; }
vec3 vpos(vec2 uv, float d){ vec4 p = uInvP * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
const pass = (fragmentShader, uniforms, defines = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false }));
const U = (v) => ({ value: v });

export class Film {
  constructor(renderer, q) {
    this.r = renderer; this.q = q;
    this.view = { focus: 20, dof: 0, blur: 0, vignette: 0.24 };
    const hdr = { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
    this.scene = new THREE.WebGLRenderTarget(4, 4, { ...hdr, samples: q.msaa });
    this.scene.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.a = new THREE.WebGLRenderTarget(4, 4, hdr); this.b = new THREE.WebGLRenderTarget(4, 4, hdr);
    this.ldr = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType });
    this.ao1 = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.55, 1.1);
    const dep = () => ({ tDepth: U(this.scene.depthTexture), uInvP: U(new THREE.Matrix4()), uPx: U(new THREE.Vector2()) });
    // ambient occlusion at half resolution: horizon samples on a noise-rotated spiral
    this.aoQ = pass(`varying vec2 vUv; uniform float uProj; ${DEPTH}
      void main(){ float d = rawD(vUv); if (d >= 1.0) { gl_FragColor = vec4(1.0); return; }
        vec3 p = vpos(vUv, d); if (-p.z > 70.0) { gl_FragColor = vec4(1.0); return; }
        vec2 e = uPx; vec3 l = p - vpos(vUv - vec2(e.x, 0.0), rawD(vUv - vec2(e.x, 0.0))), r = vpos(vUv + vec2(e.x, 0.0), rawD(vUv + vec2(e.x, 0.0))) - p;
        vec3 b = p - vpos(vUv - vec2(0.0, e.y), rawD(vUv - vec2(0.0, e.y))), t = vpos(vUv + vec2(0.0, e.y), rawD(vUv + vec2(0.0, e.y))) - p;
        vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
        float occ = 0.0, R = mix(0.42, 1.6, smoothstep(8.0, 40.0, -p.z)), rot = ign(gl_FragCoord.xy) * 6.2831853, sr = clamp(R * uProj / -p.z, 3.0 * uPx.y, 0.22);
        for (int i = 0; i < AO_N; i++) { float f = (float(i) + 0.5) / float(AO_N), a = rot + float(i) * 2.3999632; vec2 o = vec2(cos(a), sin(a)) * sqrt(f) * sr; o.x *= uPx.x / uPx.y;
          vec2 s = vUv + o; if (min(s.x, s.y) < 0.0 || max(s.x, s.y) > 1.0) continue; vec3 v = vpos(s, rawD(s)) - p; float L2 = dot(v, v); float c = dot(v, n) / sqrt(L2 + 1e-5); occ += max(0.0, c - 0.12) * (1.0 - smoothstep(R * R * 0.3, R * R * 1.6, L2)); }
        gl_FragColor = vec4(vec3(clamp(1.0 - occ * 1.9 / float(AO_N), 0.0, 1.0)), 1.0); }`, { ...dep(), uProj: U(1) }, { AO_N: q.ao || 12 });
    // composite AO with a depth-aware blur
    this.aoMix = pass(`varying vec2 vUv; uniform sampler2D tCol, tAO; uniform vec2 uAoPx; uniform float uAmt; ${DEPTH}
      void main(){ vec4 c = texture2D(tCol, vUv); float d = rawD(vUv), z = vpos(vUv, d).z, s = 0.0, w = 0.0;
        for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) { vec2 u = vUv + (vec2(float(x), float(y)) + 0.5) * uAoPx; float k = exp(-abs(vpos(u, rawD(u)).z - z) * 9.0 / max(1.0, -z * 0.15)) + 1e-4; s += texture2D(tAO, u).r * k; w += k; }
        float ao = mix(1.0, s / w, uAmt); vec3 m = mix(vec3(ao), vec3(1.0), vec3(0.10, 0.03, 0.02) * (1.0 - ao)); gl_FragColor = vec4(c.rgb * m, c.a); }`, { ...dep(), tCol: U(null), tAO: U(this.ao1.texture), uAoPx: U(new THREE.Vector2()), uAmt: U(0.95) });
    // camera motion blur for the venue; athletes (alpha below one) stay sharp like a tracking shot
    this.mbQ = pass(`varying vec2 vUv; uniform sampler2D tCol; uniform mat4 uReproj; uniform float uAmt; ${DEPTH}
      void main(){ vec4 c = texture2D(tCol, vUv); if (c.a < 0.6) { gl_FragColor = c; return; }
        float d = rawD(vUv); vec4 q = uReproj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vec2 v = (vUv - (q.xy / q.w * 0.5 + 0.5)) * uAmt; float l = length(v); if (q.w <= 0.0 || l < 0.0008) { gl_FragColor = c; return; }
        v *= min(1.0, 0.055 / l); float j = ign(gl_FragCoord.xy) - 0.5, w = 1.0; vec3 s = c.rgb;
        for (int i = 0; i < MB_N; i++) { vec2 u = vUv + v * ((float(i) + 0.5 + j) / float(MB_N) - 0.5); vec4 t = texture2D(tCol, u); float k = step(0.6, t.a); s += t.rgb * k; w += k; }
        gl_FragColor = vec4(s / w, c.a); }`, { ...dep(), tCol: U(null), uReproj: U(new THREE.Matrix4()), uAmt: U(1) }, { MB_N: q.level === 'ultra' ? 14 : 9 });
    // depth of field: golden-angle disc gather, rejecting sharp foreground over blurred background
    this.dofQ = pass(`varying vec2 vUv; uniform sampler2D tCol; uniform float uFocus, uAp, uMaxR; ${DEPTH}
      float coc(float z){ float k = uAp * (z - uFocus) / max(z, 0.1); return clamp(sign(k) * max(0.0, abs(k) - 0.055), -0.7, 1.0); }
      void main(){ vec4 c = texture2D(tCol, vUv); float z = -vpos(vUv, min(rawD(vUv), 0.99999)).z, k = coc(z); vec3 s = c.rgb; float w = 1.0, rot = ign(gl_FragCoord.xy) * 6.2831853; float R = (uMaxR * uPx.y);
        float rr = max(abs(k), 0.25);
        for (int i = 0; i < DOF_N; i++) { float f = sqrt((float(i) + 0.5) / float(DOF_N)), a = rot + float(i) * 2.3999632; vec2 o = vec2(cos(a) * uPx.x / uPx.y, sin(a)) * f * R * rr; vec2 u = vUv + o; vec4 t = texture2D(tCol, u); float tk = coc(-vpos(u, min(rawD(u), 0.99999)).z);
          float r = f * rr, m = smoothstep(r - 0.12, r + 0.06, tk > k ? min(abs(tk), abs(k)) : abs(tk)); vec3 tc = min(t.rgb, vec3(9.0)); s += tc * m; w += m; }
        gl_FragColor = vec4(s / w, c.a); }`, { ...dep(), tCol: U(null), uFocus: U(10), uAp: U(0), uMaxR: U(12) }, { DOF_N: q.level === 'ultra' ? 56 : 30 });
    this.out = pass(`varying vec2 vUv; uniform sampler2D tCol; uniform float uVig, uT, uSat; uniform vec2 uPx;
      #include <common>
      #include <tonemapping_pars_fragment>
      void main(){ vec3 c = texture2D(tCol, vUv).rgb; vec2 q = vUv - 0.5; c *= 1.0 - uVig * smoothstep(0.18, 0.95, length(q * vec2(1.05, 1.0)) * 1.25);
        c = ACESFilmicToneMapping(c); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, uSat);
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.22); c = mix(c * vec3(0.975, 0.995, 1.03), c * vec3(1.02, 1.0, 0.97), smoothstep(0.1, 0.7, l));
        c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        float g = fract(sin(dot(gl_FragCoord.xy + uT * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; gl_FragColor = vec4(c + g * 0.014, 1.0); }`, { tCol: U(null), uVig: U(0.3), uT: U(0), uSat: U(1.08), uPx: U(new THREE.Vector2()), toneMappingExposure: U(1) });
    this.fxaa = new FullScreenQuad(new THREE.ShaderMaterial({ ...FXAAShader, uniforms: { tDiffuse: U(null), resolution: U(new THREE.Vector2()) }, depthTest: false, depthWrite: false, toneMapped: false }));
    this.prevVP = new THREE.Matrix4(); this.hasPrev = false; this.m = new THREE.Matrix4();
  }
  setSize(w, h) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h)); this.w = w; this.h = h;
    for (const t of [this.scene, this.a, this.b, this.ldr]) t.setSize(w, h);
    this.ao1.setSize(w >> 1, h >> 1); this.bloom.setSize(w, h);
    for (const p of [this.aoQ, this.aoMix, this.mbQ, this.dofQ, this.out]) p.material.uniforms.uPx.value.set(1 / w, 1 / h);
    this.aoMix.material.uniforms.uAoPx.value.set(2 / w, 2 / h); this.fxaa.material.uniforms.resolution.value.set(1 / w, 1 / h); this.hasPrev = false;
  }
  cut() { this.hasPrev = false; }
  render(scene, cam, dt) {
    const r = this.r, q = this.q, v = this.view, draw = (p, to) => { r.setRenderTarget(to); p.render(r); };
    const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(this.scene); r.clear(); r.render(scene, cam);
    let cur = this.scene, n = 0; const next = () => (n++ % 2 ? this.b : this.a), step = (p) => { const to = next(); p.material.uniforms.tCol.value = cur.texture; if (p.material.uniforms.uInvP) p.material.uniforms.uInvP.value.copy(cam.projectionMatrixInverse); draw(p, to); cur = to; };
    if (q.ao) { const u = this.aoQ.material.uniforms; u.uInvP.value.copy(cam.projectionMatrixInverse); u.uProj.value = cam.projectionMatrix.elements[5] * 0.5; draw(this.aoQ, this.ao1); step(this.aoMix); }
    const vp = this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (q.motion && v.blur > 0 && this.hasPrev) { const u = this.mbQ.material.uniforms; u.uReproj.value.copy(vp).invert().premultiply(this.prevVP); u.uAmt.value = v.blur * Math.min(1.4, (1 / 60) / Math.max(dt, 1 / 240)); step(this.mbQ); }
    this.prevVP.copy(vp); this.hasPrev = true;
    if (q.dof && v.dof > 0.01) { const u = this.dofQ.material.uniforms; u.uFocus.value = v.focus; u.uAp.value = v.dof; u.uMaxR.value = this.h * 0.016; step(this.dofQ); }
    if (cur === this.scene) { /* bloom blends into its input, which must not be multisampled */ this.copy = this.copy || pass('varying vec2 vUv; uniform sampler2D tCol; void main(){ gl_FragColor = texture2D(tCol, vUv); }', { tCol: U(null) }); step(this.copy); }
    this.bloom.render(r, null, cur, dt, false);
    const o = this.out.material.uniforms; o.tCol.value = cur.texture; o.uVig.value = v.vignette; o.uT.value = (o.uT.value + dt) % 7; o.toneMappingExposure.value = r.toneMappingExposure;
    draw(this.out, this.ldr); this.fxaa.material.uniforms.tDiffuse.value = this.ldr.texture; draw(this.fxaa, null);
    r.toneMapping = tm;
  }
}
