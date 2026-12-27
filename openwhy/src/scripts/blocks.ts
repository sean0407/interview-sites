// 一個字拆成一堆積木，每塊沿著視線前後錯開。只有站在對的角度，才拼得回那個字。
// 自己寫 WebGL2，不用函式庫：只需要「很多顆圓角方塊」這一種東西。
export type Piece = { p: [number, number, number]; h: [number, number, number] };
export type Shape = { pieces: Piece[]; w: number; tall: number };

const CELL = 30;
const DEPTH = 5; // 每塊的厚度

/** 把字畫小，再把塗滿的格子併成長短不一的方塊。 */
export function shape(word: string, font: string, rnd: () => number): Shape {
  const n = [...word].length, W = n * CELL + 4, H = CELL + 6;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.font = `900 ${CELL}px ${font}`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  [...word].forEach((ch, i) => x.fillText(ch, 2 + CELL * (i + 0.5), H / 2 + 1));
  const d = x.getImageData(0, 0, W, H).data;
  const on = new Uint8Array(W * H).map((_, i) => (d[i * 4 + 3] > 120 ? 1 : 0));
  const free = (a: number, b: number, w: number, h: number) => {
    if (a + w > W || b + h > H) return false;
    for (let j = b; j < b + h; j++) for (let i = a; i < a + w; i++) if (!on[j * W + i]) return false;
    return true;
  };
  const rects: [number, number, number, number][] = [];
  let l = W, r = 0, t = H, u = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (!on[j * W + i]) continue;
    const grow = (side: boolean) => {
      let w = 1, h = 1;
      const wide = () => { while (w < 13 && free(i, j, w + 1, h)) w++; };
      const deep = () => { while (h < 13 && free(i, j, w, h + 1)) h++; };
      if (side) { wide(); deep(); } else { deep(); wide(); }
      return [w, h];
    };
    const a = grow(true), b = grow(false);
    const [w, h] = a[0] * a[1] >= b[0] * b[1] ? a : b;
    for (let q = j; q < j + h; q++) for (let k = i; k < i + w; k++) on[q * W + k] = 0;
    rects.push([i, j, w, h]);
    l = Math.min(l, i); r = Math.max(r, i + w); t = Math.min(t, j); u = Math.max(u, j + h);
  }
  const cx = (l + r) / 2, cy = (t + u) / 2, w = r - l;
  const D = w * 2.3;
  return {
    w, tall: u - t,
    pieces: rects.map(([i, j, a, b]) => {
      const z = (rnd() - 0.5) * w * 1.15, s = (D - z) / D; // 越遠的放越大，從正面看大小就一樣
      return { p: [(i + a / 2 - cx) * s, -(j + b / 2 - cy) * s, z], h: [(a / 2) * s, (b / 2) * s, (DEPTH / 2) * s] };
    }),
  };
}

/** 補到一樣多塊：把最大的對切，換字時才不會憑空多出來。 */
export function pad(s: Shape, n: number) {
  while (s.pieces.length < n) {
    const i = s.pieces.reduce((m, x, k) => (Math.max(x.h[0], x.h[1]) > Math.max(s.pieces[m].h[0], s.pieces[m].h[1]) ? k : m), 0);
    const { p, h } = s.pieces[i], a = h[0] >= h[1] ? 0 : 1;
    const half = [...h] as Piece['h']; half[a] /= 2;
    const one = [...p] as Piece['p'], two = [...p] as Piece['p'];
    one[a] -= half[a]; two[a] += half[a];
    s.pieces.splice(i, 1, { p: one, h: half }, { p: two, h: half });
  }
}

const VS = `#version 300 es
in vec3 aC, aN; in vec3 iP, iH, iK; in float iY;
uniform float uYaw, uPitch, uD, uFloor, uShade, uR; uniform vec2 uMid, uFit; uniform vec3 uBg;
out vec3 vK;
vec3 ry(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
void main() {
  float r = min(uR, min(iH.x, min(iH.y, iH.z)));
  vec3 v = ry(aC * (iH - r) + aN * r, iY) + iP;
  vec3 n = ry(ry(aN, iY), uYaw);
  v = ry(v, uYaw);
  if (uShade > 0.5) { v.y = uFloor; v.z *= 0.45; } // 影子收窄一點，才不會壓到下面的字
  float c = cos(uPitch), s = sin(uPitch);
  v = vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
  float w = max(uD - v.z, 0.1);
  gl_Position = vec4(v.xy * uD * uFit + uMid * w, (0.5 - v.z / (uD * 2.0)) * w, w);
  float light = 0.55 + 0.45 * n.z + 0.26 * n.y - 0.16 * n.x;
  float far = clamp(-v.z / uD, 0.0, 1.0);
  vK = uShade > 0.5 ? uBg * vec3(0.885, 0.915, 0.945) : mix(iK * light, uBg, far * 0.5);
}`;
const FS = `#version 300 es
precision mediump float; in vec3 vK; out vec4 o; void main() { o = vec4(vK, 1.0); }`;

/** 圓角方塊：每個頂點記住自己屬於哪個角、朝哪個方向，尺寸在顯示卡上才決定，圓角不會被拉長。 */
function rounded() {
  const T = [[-1, -1], [-1, -0.414], [-1, 0], [1, 0], [1, 0.414], [1, 1]];
  const v: number[] = [], idx: number[] = [];
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const base = v.length / 6;
    for (const [ca, a] of T) for (const [cb, b] of T) {
      const c = [0, 0, 0], n = [0, 0, 0], p = (ax + 1) % 3, q = (ax + 2) % 3, m = Math.hypot(1, a, b);
      c[ax] = s; c[p] = ca; c[q] = cb; n[ax] = s / m; n[p] = a / m; n[q] = b / m;
      v.push(...c, ...n);
    }
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
      const k = base + i * 6 + j;
      idx.push(k, k + 6, k + 1, k + 1, k + 6, k + 7);
    }
  }
  return { v: new Float32Array(v), idx: new Uint16Array(idx) };
}

export const STRIDE = 10; // 位置 3、半徑 3、顏色 3、自轉 1
export type View = { yaw: number; pitch: number; dist: number; floor: number; mid: [number, number]; fit: [number, number]; bg: number[] };

export function renderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const prog = gl.createProgram()!;
  ([[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const).forEach(([type, src]) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
  });
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const U = Object.fromEntries(['uYaw', 'uPitch', 'uD', 'uFloor', 'uShade', 'uR', 'uMid', 'uFit', 'uBg'].map((n) => [n, u(n)]));
  const g = rounded();
  const attr = (name: string, size: number, stride: number, off: number, div: number) => {
    const l = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride * 4, off * 4);
    gl.vertexAttribDivisor(l, div);
  };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, g.v, gl.STATIC_DRAW);
  attr('aC', 3, 6, 0, 0); attr('aN', 3, 6, 3, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  attr('iP', 3, STRIDE, 0, 1); attr('iH', 3, STRIDE, 3, 1); attr('iK', 3, STRIDE, 6, 1); attr('iY', 1, STRIDE, 9, 1);
  return {
    size(w: number, h: number) {
      const d = Math.min(devicePixelRatio, 2);
      const a = Math.round(w * d), b = Math.round(h * d);
      if (canvas.width !== a || canvas.height !== b) { canvas.width = a; canvas.height = b; }
      gl.viewport(0, 0, a, b);
    },
    draw(data: Float32Array, v: View) {
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.uniform1f(U.uYaw, v.yaw); gl.uniform1f(U.uPitch, v.pitch); gl.uniform1f(U.uD, v.dist);
      gl.uniform1f(U.uFloor, v.floor); gl.uniform1f(U.uR, 0.42);
      gl.uniform2f(U.uMid, ...v.mid); gl.uniform2f(U.uFit, ...v.fit); gl.uniform3f(U.uBg, v.bg[0], v.bg[1], v.bg[2]);
      for (const shade of [1, 0]) {
        gl.uniform1f(U.uShade, shade);
        gl.drawElementsInstanced(gl.TRIANGLES, g.idx.length, gl.UNSIGNED_SHORT, 0, data.length / STRIDE);
      }
    },
  };
}
