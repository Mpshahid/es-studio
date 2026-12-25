// The finishing of every picture: contact shadows, depth of field, glow, film colour and grain. Taken from your Short 08 pipeline.
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
export function makePost(renderer, scene, camera, CFG) {
const P = { exposure: 1, k: 0, focus: 2, max: 14, ao: .85, aoR: .1, time: 0 };
let W = CFG.width, H = CFG.height;
const rtOpts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
const sceneRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true }); sceneRT.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedInt248Type); sceneRT.depthTexture.format = THREE.DepthStencilFormat;
const rtA = new THREE.WebGLRenderTarget(W, H, rtOpts), rtB = new THREE.WebGLRenderTarget(W, H, rtOpts), rtHalf = new THREE.WebGLRenderTarget(W / 2, H / 2, rtOpts);
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH_GLSL = 'uniform sampler2D tDepth; uniform float uNear, uFar; float linZ(vec2 uv){ float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }';
const airMat = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false,
  uniforms: { tColor: { value: null }, tDepth: { value: null }, uNear: { value: 0.03 }, uFar: { value: 90 }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
    uCP: { value: new THREE.Vector3() }, uCD: { value: new THREE.Vector3() }, uCCos: { value: 0.85 }, uCAmt: { value: 0 }, uCCol: { value: new THREE.Color(1.0, 0.3, 0.42) }, uAo: { value: 0 }, uAoR: { value: 0.3 }, uRes: { value: new THREE.Vector2(1080, 1920) }, uP11: { value: 2 }, uHaze: { value: 0 }, uHazeCol: { value: new THREE.Color(0.05, 0.07, 0.11) }, uTime: { value: 0 } },
  fragmentShader: `uniform sampler2D tColor; uniform mat4 uInvProj, uCamWorld; uniform vec3 uCamPos, uCP, uCD, uCCol, uHazeCol; uniform float uCCos, uCAmt, uHaze, uTime, uAo, uAoR, uP11; uniform vec2 uRes; varying vec2 vUv;
    ${DEPTH_GLSL}
    vec3 vpos(vec2 uv){ vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
    float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float n = dot(i, vec3(1.0, 57.0, 113.0));
      vec4 a = fract(sin(vec4(n, n + 1.0, n + 57.0, n + 58.0)) * 43758.5453), b = fract(sin(vec4(n + 113.0, n + 114.0, n + 170.0, n + 171.0)) * 43758.5453);
      vec4 m = mix(a, b, f.z); vec2 mm = mix(m.xy, m.zw, f.y); return mix(mm.x, mm.y, f.x); }
    void main(){
      vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 dv = normalize(vp.xyz / vp.w); vec3 rd = normalize(mat3(uCamWorld) * dv); vec3 ro = uCamPos;
      float dist = linZ(vUv) / max(1e-4, -dv.z);
      vec3 col = texture2D(tColor, vUv).rgb; col = clamp(col, 0.0, 60.0);
      if (uAo > 0.0) { vec3 P = vpos(vUv); float zd = -P.z; if (zd < uFar * 0.97) { vec3 Nn = normalize(cross(vpos(vUv + vec2(1.0 / uRes.x, 0.0)) - P, vpos(vUv + vec2(0.0, 1.0 / uRes.y)) - P));
        float rad = min(uAoR * uP11 * 0.5 / zd, 0.06); float occ = 0.0, ang = 6.2831 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00583))));
        for (int i = 0; i < 16; i++) { float f = (float(i) + 0.5) / 16.0; float a = ang + float(i) * 2.39996; vec2 o = vec2(cos(a), sin(a)) * rad * sqrt(f) * vec2(uRes.y / uRes.x, 1.0);
          vec3 v = vpos(vUv + o) - P; float d2 = dot(v, v); occ += max(0.0, dot(Nn, v) * inversesqrt(d2 + 1e-9) - 0.1) * (1.0 - smoothstep(0.0, 1.0, d2 / (uAoR * uAoR * 4.0))); }
        col *= 1.0 - uAo * clamp(occ / 16.0 * 2.2, 0.0, 0.85); } }
      float fd = min(dist, 60.0); col = mix(col, uHazeCol, uHaze * (1.0 - exp(-fd * 0.035)));
      if (uCAmt > 0.0) { float tmax = min(dist, 16.0), dt = tmax / 48.0, jit = h12(gl_FragCoord.xy + fract(uTime * 7.3) * 100.0), acc = 0.0;
        for (int i = 0; i < 48; i++) { vec3 p = ro + rd * ((float(i) + jit) * dt); vec3 v = p - uCP; float d = length(v); float c = dot(v / max(d, 1e-3), uCD);
          float m = smoothstep(uCCos, uCCos + 0.06, c); acc += m * (0.55 + 0.9 * n3(p * 1.7 + vec3(uTime * 0.08, 0.0, 0.0))) / (1.0 + d * d * 0.03) * smoothstep(0.0, 0.25, d); }
        col += uCCol * uCAmt * acc * dt; }
      gl_FragColor = vec4(col, 1.0); }` });
const dofHalfMat = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false,
  uniforms: { tColor: { value: null }, tDepth: { value: null }, uNear: { value: 0.02 }, uFar: { value: 16 }, uFocus: { value: 2 }, uK: { value: 10 }, uMax: { value: 20 }, uTexel: { value: new THREE.Vector2(1 / W, 1 / H) } },
  fragmentShader: `uniform sampler2D tColor; uniform float uFocus, uK, uMax; uniform vec2 uTexel; varying vec2 vUv; ${DEPTH_GLSL}
    float coc(float z){ return min(uK * abs(1.0 / uFocus - 1.0 / max(z, 1e-3)), uMax); }
    void main(){ float zc = linZ(vUv), cc = coc(zc); vec3 acc = texture2D(tColor, vUv).rgb; float tot = 1.0, nearMax = 0.0;
      for (int i = 0; i < 56; i++) { float fi = float(i) + 0.5; float r = uMax * sqrt(fi / 56.0); float a = fi * 2.39996323; vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
        float zs = linZ(uv); float cs = coc(zs); if (zs > zc) cs = min(cs, cc * 1.6); float w = smoothstep(r - 1.5, r + 1.5, cs);
        acc += texture2D(tColor, uv).rgb * w; tot += w; if (zs < zc) nearMax = max(nearMax, w * cs); }
      gl_FragColor = vec4(acc / tot, max(cc, nearMax)); }` });
const dofMixMat = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false,
  uniforms: { tColor: { value: null }, tHalf: { value: null }, tDepth: { value: null }, uNear: { value: 0.02 }, uFar: { value: 16 }, uFocus: { value: 2 }, uK: { value: 10 }, uMax: { value: 20 } },
  fragmentShader: `uniform sampler2D tColor, tHalf; uniform float uFocus, uK, uMax; varying vec2 vUv; ${DEPTH_GLSL}
    void main(){ vec3 s = texture2D(tColor, vUv).rgb; vec4 b = texture2D(tHalf, vUv); float cc = min(uK * abs(1.0 / uFocus - 1.0 / max(linZ(vUv), 1e-3)), uMax);
      gl_FragColor = vec4(mix(s, b.rgb, smoothstep(0.7, 2.6, max(cc, b.a))), 1.0); }` });
const finalMat = new THREE.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false,
  uniforms: { tColor: { value: null }, uExposure: { value: 1 }, uTime: { value: 0 }, uFade: { value: 0 }, uAspect: { value: CFG.width / CFG.height }, uMono: { value: 0 }, uGrain: { value: 0.022 }, uLift: { value: 0 }, uFeed: { value: 0 } },
  fragmentShader: `uniform sampler2D tColor; uniform float uExposure, uTime, uFade, uAspect, uMono, uGrain, uLift, uFeed; varying vec2 vUv;
    vec3 RRT(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c){ const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777); const mat3 O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      c *= uExposure / 0.6; c = I * c; c = RRT(c); c = O * c; return clamp(c, 0.0, 1.0); }
    vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){ vec2 q = vUv - 0.5; float r2 = dot(q, q);
      vec2 uv = vUv - q * r2 * 0.18 * uFeed;   // slight barrel distortion of a wide security lens
      vec3 c = vec3(texture2D(tColor, uv + q * r2 * 0.012).r, texture2D(tColor, uv).g, texture2D(tColor, uv - q * r2 * 0.012).b);
      float lin = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(c, vec3(lin), uMono);
      c = toSRGB(aces(max(c, vec3(0.0)))); float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(c, c * vec3(1.04, 1.0, 0.94), smoothstep(0.35, 0.95, l) * (1.0 - uMono)); c = mix(c, c * vec3(0.92, 0.98, 1.08), (1.0 - smoothstep(0.0, 0.35, l)) * (1.0 - uMono));
      c = mix(vec3(l), c, 1.04); c = c * c * (3.0 - 2.0 * c) * 0.18 + c * 0.82; c = c + uLift * (1.0 - c) * 0.12;
      q.x *= uAspect; c *= 1.0 - 0.32 * smoothstep(0.4, 1.1, length(q));
      c += (h(vUv * 1931.0 + fract(uTime * 7.13) * 91.7) - 0.5) * uGrain; c *= 1.0 - uFade; gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }` });
const fsq = new FullScreenQuad();
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.16, 0.45, 2.6);
function setSize(s) { W = Math.round(CFG.width * s); H = Math.round(CFG.height * s); renderer.setSize(W, H, false); sceneRT.setSize(W, H);
  rtA.setSize(W, H); rtB.setSize(W, H); rtHalf.setSize(Math.round(W / 2), Math.round(H / 2)); bloom.setSize(W, H); dofHalfMat.uniforms.uTexel.value.set(1 / W, 1 / H); }
function pass(mat, target) { fsq.material = mat; renderer.setRenderTarget(target); fsq.render(renderer); }
function renderFrame() { renderer.shadowMap.needsUpdate = true; airMat.uniforms.uAo.value = P.ao; airMat.uniforms.uAoR.value = P.aoR; finalMat.uniforms.uTime.value = P.time; renderer.setRenderTarget(sceneRT); renderer.render(scene, camera); const nr = camera.near, fr = camera.far, A = airMat.uniforms;
  A.tColor.value = sceneRT.texture; A.tDepth.value = sceneRT.depthTexture; A.uNear.value = nr; A.uFar.value = fr; A.uInvProj.value.copy(camera.projectionMatrixInverse); A.uCamWorld.value.copy(camera.matrixWorld); A.uCamPos.value.copy(camera.position); A.uP11.value = camera.projectionMatrix.elements[5]; pass(airMat, rtA); let src = rtA;
  if (P.k > 0) { for (const m of [dofHalfMat, dofMixMat]) { const u = m.uniforms; u.tDepth.value = sceneRT.depthTexture; u.uNear.value = nr; u.uFar.value = fr; u.uFocus.value = P.focus; u.uK.value = P.k; u.uMax.value = P.max; }
    dofHalfMat.uniforms.tColor.value = rtA.texture; pass(dofHalfMat, rtHalf); dofMixMat.uniforms.tColor.value = rtA.texture; dofMixMat.uniforms.tHalf.value = rtHalf.texture; pass(dofMixMat, rtB); src = rtB; }
  bloom.render(renderer, null, src, 0, false); finalMat.uniforms.tColor.value = src.texture; finalMat.uniforms.uExposure.value = P.exposure; pass(finalMat, null); }
return { P, renderFrame, setSize, size: () => [W, H] };
}
