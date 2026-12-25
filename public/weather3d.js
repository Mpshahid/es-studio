// The real weather in your city, shown over the town: clouds, rain, snow, fog, storms, wet or white ground.
import * as THREE from 'three';

const time = { value: 0 }, snow = { value: 0 }, wet = { value: 0 }, flash = { value: 0 }, cover = { value: 0 }, wind = { value: new THREE.Vector2(1, .3) };
const HOUSE = 'if (abs(p.x) < 17.6 && p.z > -7.6 && p.z < front && p.y < 11.4) hide = 1.;'; // it never rains inside the open office

// What each weather code of the forecast looks like: clouds, rain, snow, fog (all 0 to 1) and storm.
export function look(code) {
  const l = { clouds: .08, rain: 0, snow: 0, fog: 0, storm: false };
  if (code === 1) l.clouds = .3; else if (code === 2) l.clouds = .6; else if (code === 3) l.clouds = 1;
  else if (code === 45 || code === 48) { l.clouds = .9; l.fog = 1; }
  else if (code >= 51 && code <= 57) { l.clouds = .95; l.rain = .3; }
  else if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) { l.clouds = 1; l.rain = { 61: .5, 63: .75, 65: 1, 66: .5, 67: .9, 80: .55, 81: .8, 82: 1 }[code] ?? .7; }
  else if ((code >= 71 && code <= 77) || code === 85 || code === 86) { l.clouds = 1; l.snow = { 71: .45, 73: .75, 75: 1, 77: .5, 85: .6, 86: 1 }[code] ?? .7; }
  else if (code >= 95) { l.clouds = 1; l.rain = 1; l.storm = true; }
  return l;
}

// Ground, roofs and leaves turn white in snow and dark in rain. One shared setting for every material of the town.
function ground(m) {
  if (!m.isMeshLambertMaterial || m.userData.sky || m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) return;
  m.userData.sky = true; m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uSnow: snow, uWet: wet });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvUp = inverseTransformDirection(normalize(transformedNormal), viewMatrix).y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp; uniform float uSnow, uWet;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat up = smoothstep(.35, .8, vUp); diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .42 * uWet * up), vec3(.8, .85, .95), uSnow * up);');
  }; m.customProgramCacheKey = () => 'weather'; m.needsUpdate = true;
}

function falling(n, isSnow) {
  const per = isSnow ? 1 : 2, seed = new Float32Array(n * per * 3), end = new Float32Array(n * per), own = new Float32Array(n * per);
  for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()], o = Math.random(); for (let k = 0; k < per; k++) { seed.set(a, (i * per + k) * 3); end[i * per + k] = k; own[i * per + k] = o; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(seed, 3)); g.setAttribute('end', new THREE.BufferAttribute(end, 1)); g.setAttribute('own', new THREE.BufferAttribute(own, 1));
  const u = { time, wind, mid: { value: new THREE.Vector3() }, size: { value: 60 }, amount: { value: 0 }, front: { value: 1.6 }, px: { value: 1 } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, vertexShader: `
    attribute float end, own; uniform float time, size, amount, front, px; uniform vec2 wind; uniform vec3 mid; varying float a;
    void main() {
      vec3 box = vec3(size, size * .7, size), v = ${isSnow ? 'vec3(wind.x * .5, -1.5 - own, wind.y * .5)' : 'vec3(wind.x, -17. - own * 5., wind.y)'};
      vec3 p = position * box + v * time; ${isSnow ? 'p.x += sin(time * .9 + own * 40.) * .5; p.z += cos(time * .7 + own * 60.) * .5;' : ''}
      p = mod(p - mid + box * .5, box) + mid - box * .5; float hide = step(amount, own); ${HOUSE} if (p.y < -.2) hide = 1.;
      ${isSnow ? '' : 'p -= v * end * .04;'}
      vec4 q = viewMatrix * vec4(p, 1.); float d = -q.z; a = (1. - hide) * smoothstep(1., 4., d) * (1. - smoothstep(size * .55, size, d)); gl_Position = hide > .5 ? vec4(2., 2., 2., 1.) : projectionMatrix * q;
      ${isSnow ? 'gl_PointSize = clamp(130. / d, 1.6, 9.) * px;' : ''}
    }`, fragmentShader: isSnow
    ? 'varying float a; void main() { float r = length(gl_PointCoord - .5); gl_FragColor = vec4(.93, .96, 1., a * .9 * smoothstep(.5, .2, r)); }'
    : 'varying float a; void main() { gl_FragColor = vec4(.68, .78, .95, a * .42); }' });
  const o = isSnow ? new THREE.Points(g, m) : new THREE.LineSegments(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 9; return { o, u };
}

function dome(low) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { time, cover, flash, wind, low }, vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `
    varying vec3 d; uniform float time, cover, flash; uniform vec2 wind; uniform vec3 low;
    float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
    float fbm(vec2 p) { return n(p) * .53 + n(p * 2.1 + 7.) * .27 + n(p * 4.3 + 3.) * .13 + n(p * 8.7) * .07; }
    void main() {
      vec3 v = normalize(d); float y = max(v.y, 0.); vec3 c = mix(low, vec3(.012, .022, .07), smoothstep(0., .6, y));
      vec2 s = floor(v.xz / (y + .35) * 190.); float star = step(.9965, h(s)) * smoothstep(.05, .3, y);
      vec3 md = normalize(vec3(-.45, .42, -.8)); float mo = dot(v, md); vec3 moon = vec3(1., .95, .82) * smoothstep(.9994, .9996, mo) + vec3(.25, .3, .45) * pow(max(mo, 0.), 220.);
      vec2 p = v.xz / (y + .16) * 1.5 + wind * time * .006; float k = fbm(p), cl = smoothstep(.78 - cover * .62, 1.02 - cover * .5, k) * smoothstep(0., .12, y) * min(1., cover * 2.5);
      vec3 cc = mix(vec3(.05, .07, .13), vec3(.24, .28, .39), fbm(p * 1.7 + 11.)); c = mix(c + star * .8 + moon, cc, cl * .95) + flash * vec3(.35, .4, .55) * (.4 + cl);
      gl_FragColor = vec4(c, 1.); #include <colorspace_fragment>
    }`.replace('#include', '\n#include') });
  const o = new THREE.Mesh(new THREE.SphereGeometry(780, 32, 20), m); o.frustumCulled = false; o.renderOrder = 5; o.visible = false; return o;
}

// lights: [light, normal strength]. fog is shared by the office and the town.
export function buildWeather(town, fog, lights, small, roofY) {
  const CALM = { near: fog.near, far: fog.far, color: fog.color.clone() }, low = { value: fog.color.clone() }, sky = dome(low), rain = falling(small ? 3500 : 9000, false), flakes = falling(small ? 2500 : 7000, true), base = lights.map(l => l.intensity);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(33.2, .12, 8.4), new THREE.MeshLambertMaterial({ color: '#CBD8F0' })); roof.position.set(0, roofY, -2.75); roof.visible = false;
  town.add(sky, rain.o, flakes.o, roof); let now = look(0), on = false, next = 6, spark = 0; const dir = new THREE.Vector3();
  return {
    paint() { town.traverse(o => { if (o.material && o !== roof) [o.material].flat().forEach(ground); }); },
    set(weather, allowed) {
      on = !!allowed && weather?.code !== undefined; now = on ? look(weather.code) : look(0); const w = on ? Math.min(weather.wind || 0, 70) / 3.6 : 0;
      wind.value.set(1 + w * .55, .3 + w * .15); cover.value = now.clouds; snow.value = now.snow ? .55 + now.snow * .4 : 0; wet.value = now.rain ? .5 + now.rain * .5 : 0; flash.value = spark = 0;
      rain.u.amount.value = now.rain; flakes.u.amount.value = now.snow; rain.o.visible = now.rain > 0; flakes.o.visible = now.snow > 0; roof.visible = now.snow > 0; sky.visible = on;
      const thick = Math.max(now.fog, now.rain * .35, now.snow * .5, (now.clouds - .5) * .3), k = Math.max(0, thick); fog.near = CALM.near + (26 - CALM.near) * k; fog.far = CALM.far + (190 - CALM.far) * k; fog.color.copy(CALM.color).lerp(new THREE.Color('#3A455F'), Math.min(1, k * .8 + now.clouds * .12)); low.value.copy(fog.color);
      lights.forEach((l, i) => l.intensity = base[i] * (1 - .4 * Math.max(0, now.clouds - .3)));
    },
    tick(dt, camera, open, shown) {
      if (!on) return; sky.visible = shown; rain.o.visible = shown && now.rain > 0; flakes.o.visible = shown && now.snow > 0; if (!shown) return;
      time.value = (time.value + dt) % 3600; sky.position.copy(camera.position); camera.getWorldDirection(dir);
      const far = camera.position.length(), size = Math.min(130, Math.max(44, far * 1.5)); for (const f of [rain, flakes]) { f.u.size.value = size; f.u.mid.value.copy(camera.position).addScaledVector(dir, size * .42); f.u.front.value = open || camera.position.z > 16 ? 1.7 : camera.position.z + 2; f.u.px.value = Math.min(devicePixelRatio, 1.5); }
      if (now.storm) { next -= dt; if (next < 0) { spark = 1; next = 7 + Math.random() * 9; } spark = Math.max(0, spark - dt * 1.6); flash.value = spark * spark; lights.forEach((l, i) => l.intensity = base[i] * (.72 + flash.value * 2.2)); }
    },
    state: () => ({ on, ...now }),
  };
}
