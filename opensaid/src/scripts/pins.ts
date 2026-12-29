// 針板：上面浮著一層點，是職缺的需要；底下的針被回答頂上去。頂到才變色，沒問到就是平的。
// 自己寫 WebGL2，不用函式庫：只有「針」和「點」兩種東西。
import { gsap } from 'gsap';
import type { Need } from '../data/site';

const X = 13, Z = 8, GAP = 0.62, TALL = 4.4, REACH = 0.3;
const VS = `#version 300 es
in vec3 aP, aN; in vec4 iP; in vec3 iK;
uniform float uYaw, uPitch, uD; uniform vec2 uMid, uFit; uniform float uDisc; uniform vec3 uBg;
out vec3 vK;
void main() {
  vec3 v = uDisc > 0.5 ? vec3(aP.x * iP.w, iP.y + aP.y * 0.07, aP.z * iP.w) : vec3(aP.x * iP.w, aP.y > 0.0 ? iP.y + (aP.y - 1.0) * iP.w : -1.6, aP.z * iP.w);
  v.xz += iP.xz;
  float a = cos(uYaw), b = sin(uYaw), c = cos(uPitch), s = sin(uPitch);
  vec3 n = vec3(a * aN.x + b * aN.z, aN.y, a * aN.z - b * aN.x);
  float up = v.y;
  v = vec3(a * v.x + b * v.z, v.y, a * v.z - b * v.x);
  v = vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
  float w = uD - v.z;
  gl_Position = vec4(v.xy * uD * uFit + uMid * w, (0.5 - v.z / (uD * 2.0)) * w, w);
  float light = 0.34 + 0.66 * max(n.y, 0.0) + 0.26 * n.x + 0.16 * n.z;
  float deep = uDisc > 0.5 ? 1.0 : mix(0.3, 1.0, smoothstep(-1.3, 0.6, up - iP.y * 0.62 + 0.2));
  vK = mix(uBg, iK * light, deep * clamp(1.25 + v.z / uD, 0.35, 1.0));
}`;
const FS = `#version 300 es
precision mediump float; in vec3 vK; out vec4 o; void main() { o = vec4(vK, 1.0); }`;

/** 圓頭的柱子；點是壓扁的同一個形狀。 */
function peg(sides = 10) {
  const ring = [[1, -1, 1, 0], [1, 0.55, 1, 0.1], [0.72, 0.87, 0.7, 0.7], [0, 1, 0, 1]];
  const v: number[] = [], idx: number[] = [];
  ring.forEach(([r, y, nr, ny]) => { for (let i = 0; i <= sides; i++) { const a = (i / sides) * Math.PI * 2; v.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a) * nr, ny, Math.sin(a) * nr); } });
  for (let k = 0; k < ring.length - 1; k++) for (let i = 0; i < sides; i++) { const a = k * (sides + 1) + i, b = a + sides + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  return { v: new Float32Array(v), idx: new Uint16Array(idx) };
}
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const GREY = rgb('#8fa69d'), MINT = rgb('#7df0c1'), AMBER = rgb('#ffcf7a'), BG = rgb('#10241f');

export function pins(host: HTMLElement, needs: Need[], calm: boolean) {
  const canvas = host.querySelector('canvas')!, tags = needs.map((n) => host.querySelector<HTMLElement>(`[data-tag="${n.id}"]`)!);
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  const flat = () => { host.classList.add('is-flat'); return null; }; // 畫不出立體時，標籤排成一列照樣能點
  if (!gl) return flat();
  const prog = gl.createProgram()!;
  ([[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const).forEach(([t, src]) => { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); });
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return flat();
  gl.useProgram(prog);
  const U = Object.fromEntries(['uYaw', 'uPitch', 'uD', 'uMid', 'uFit', 'uDisc', 'uBg'].map((n) => [n, gl.getUniformLocation(prog, n)]));

  /* 六角排列，邊緣切成橢圓 */
  const spot: { x: number; z: number; pull: number[]; need: number }[] = [];
  for (let r = 0, z = -Z; z <= Z; z += GAP * 0.866, r++) for (let x = -X + (r % 2) * GAP / 2; x <= X; x += GAP) {
    if ((x / X) ** 2 + (z / Z) ** 2 > 1) continue;
    const pull = needs.map((n) => Math.exp(-(((x / X - n.at[0]) * 1.55) ** 2 + (z / Z - n.at[1]) ** 2) / (REACH * REACH)));
    spot.push({ x, z, pull, need: Math.max(...pull.map((p, i) => p * needs[i].high)) });
  }
  const dots = spot.filter((s) => s.need > 0.24);
  const A = new Float32Array(spot.length * 7), B = new Float32Array(dots.length * 7);
  const g = peg();
  const make = (inst: Float32Array) => {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const at = (name: string, size: number, stride: number, off: number, div: number) => { const l = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(l, div); };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, g.v, gl.STATIC_DRAW);
    at('aP', 3, 6, 0, 0); at('aN', 3, 6, 3, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
    at('iP', 4, 7, 0, 1); at('iK', 3, 7, 4, 1);
    return { vao, buf, inst, n: inst.length / 7 };
  };
  const pinSet = make(A), dotSet = make(B);

  const got = needs.map(() => ({ v: 0 }));
  const look = { x: 0, y: 0, tx: 0, ty: 0, on: 0, to: 0 };
  let seen = true, focus = -1, tagW = 0, tagH = 0, drawn = '';
  let tip: gsap.core.Timeline | null = null;
  const lift = new Float32Array(spot.length);

  const draw = (t: number) => {
    if (!seen) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, key = [w, h, focus, ...got.map((x) => x.v)].join();
    if (calm && key === drawn) return; // 減少動態時，畫面沒變就不重畫
    drawn = key;
    const d = Math.min(devicePixelRatio, 2);
    const cw = Math.round(w * d), ch = Math.round(h * d);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    look.x += (look.tx - look.x) * 0.07; look.y += (look.ty - look.y) * 0.07; look.on += (look.to - look.on) * 0.07;
    const yaw = calm ? -0.16 : -0.16 + Math.sin(t * 0.32) * 0.07 + look.x * 0.16, pitch = 0.66 - (calm ? 0 : look.y * 0.09);
    const D = 40, px = Math.min(w / (X * 2.12), h / 16.6), mx = 0, my = h * 0.075;
    const fit: [number, number] = [(px * 2) / w, (px * 2) / h], mid: [number, number] = [(mx * 2) / w, (-my * 2) / h];
    const ca = Math.cos(yaw), sa = Math.sin(yaw), sp = Math.sin(pitch);
    const show = (x: number, y: number, z: number) => { // 用靜止時的角度算
      const c0 = Math.cos(-0.16), s0 = Math.sin(-0.16), cp = Math.cos(0.66), sq = Math.sin(0.66);
      const a = c0 * x + s0 * z, b = c0 * z - s0 * x, yy = cp * y - sq * b, k = D / (D - (sq * y + cp * b));
      return [w / 2 + mx + a * px * k, h / 2 + my - yy * px * k];
    };
    /* 指標落在針板上的哪裡：手指會把針壓下去一點 */
    const ux = (look.x * w) / 2 / px, uy = -((look.y * h) / 2 - my) / px, pz = -uy / sp;
    const hx = ca * ux - sa * pz, hz = sa * ux + ca * pz;

    spot.forEach((s, i) => {
      let y = 0;
      for (let k = 0; k < needs.length; k++) y = Math.max(y, s.pull[k] * needs[k].high * got[k].v);
      const idle = calm ? 0 : Math.sin(s.x * 0.5 + t * 0.9) * Math.cos(s.z * 0.6 - t * 0.6) * 0.07;
      const push = calm ? 0 : look.on * 0.75 * Math.exp(-((s.x - hx) ** 2 + (s.z - hz) ** 2) / 3.2);
      lift[i] += (y * TALL + idle - push - lift[i]) * (calm ? 1 : 0.16);
      const near = s.need > 0.24 ? gsap.utils.clamp(0, 1, 1 - (s.need * TALL - y * TALL) / 0.5) : 0;
      const warm = Math.max(0, y / Math.max(s.need, 0.2)) * (1 - near);
      const o = i * 7;
      A[o] = s.x; A[o + 1] = lift[i]; A[o + 2] = s.z; A[o + 3] = GAP * 0.41;
      for (let j = 0; j < 3; j++) A[o + 4 + j] = (GREY[j] * (0.62 + y * 0.3) * (1 - warm * 0.7) + AMBER[j] * warm * 0.62) * (1 - near) + MINT[j] * near;
    });
    dots.forEach((s, i) => {
      let y = 0;
      for (let k = 0; k < needs.length; k++) y = Math.max(y, s.pull[k] * needs[k].high * got[k].v);
      const hit = gsap.utils.clamp(0, 1, 1 - ((s.need - y) * TALL) / 0.5);
      const bob = calm ? 0 : Math.sin(t * 1.1 + s.x) * 0.05 * (1 - hit);
      const own = focus >= 0 && s.pull[focus] * needs[focus].high >= s.need - 0.001 ? 1 : 0;
      const o = i * 7;
      B[o] = s.x; B[o + 1] = s.need * TALL + 0.24 + bob; B[o + 2] = s.z; B[o + 3] = GAP * (0.2 + own * 0.08) * (1 - hit);
      for (let j = 0; j < 3; j++) B[o + 4 + j] = AMBER[j] * (0.86 + own * 0.3) * (1 - hit) + MINT[j] * hit;
    });

    gl.viewport(0, 0, cw, ch); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    gl.uniform1f(U.uYaw, yaw); gl.uniform1f(U.uPitch, pitch); gl.uniform1f(U.uD, D);
    gl.uniform2f(U.uMid, ...mid); gl.uniform2f(U.uFit, ...fit); gl.uniform3f(U.uBg, BG[0], BG[1], BG[2]);
    [pinSet, dotSet].forEach((x, i) => {
      gl.bindVertexArray(x.vao); gl.bindBuffer(gl.ARRAY_BUFFER, x.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, x.inst);
      gl.uniform1f(U.uDisc, i);
      gl.drawElementsInstanced(gl.TRIANGLES, g.idx.length, gl.UNSIGNED_SHORT, 0, x.n);
    });
    if (w === tagW && h === tagH) return; // 標籤只在尺寸變了才重排：會晃的按鈕很難點
    tagW = w; tagH = h;
    needs.forEach((n, i) => {
      const [x, y] = show(n.at[0] * X, n.high * TALL + 1.1, n.at[1] * Z);
      const half = tags[i].offsetWidth / 2 + 4;
      tags[i].style.transform = `translate(${gsap.utils.clamp(half, w - half, x)}px, ${y}px) translate(-50%, -100%)`;
    });
  };
  const spy = new IntersectionObserver((es) => { seen = es[0].isIntersecting; });
  spy.observe(host);
  if (!calm) {
    host.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); look.tx = ((e.clientX - r.left) / r.width) * 2 - 1; look.ty = ((e.clientY - r.top) / r.height) * 2 - 1; look.to = 1; });
    host.addEventListener('pointerleave', () => { look.to = 0; look.tx = 0; look.ty = 0; });
  }
  host.classList.add('is-3d');
  gsap.ticker.add(draw);
  canvas.addEventListener('webglcontextlost', () => { gsap.ticker.remove(draw); host.classList.remove('is-3d'); tags.forEach((x) => { x.style.transform = ''; }); flat(); });
  return {
    /** 沒人動過時示範一次：頂到點，停一下，再沉回去。有人問了就讓開。 */
    hint(i: number) { tip = gsap.timeline().to(got[i], { v: 1, duration: 1.3, ease: 'back.out(1.25)' }).to(got[i], { v: 0, duration: 1.1, ease: 'power2.inOut' }, '+=1.2'); },
    raise(i: number, v: number) {
      if (tip) { tip.kill(); tip = null; got.forEach((x, k) => { if (k !== i && x.v) gsap.to(x, { v: 0, duration: 0.5, ease: 'power2.out' }); }); }
      focus = i; gsap.to(got[i], { v, duration: calm ? 0 : 1.2, ease: 'back.out(1.25)', overwrite: true });
    },
  };
}
