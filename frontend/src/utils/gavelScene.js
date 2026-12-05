/* eslint-disable no-mixed-operators */
// A small WebGL scene: a lathe-turned gavel and sound block, with gold coins
// and shockwave rings when it strikes. Drawn on a transparent canvas.
const M = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  chain(...list) { return list.reduce((a, b) => M.mul(a, b)); },
  t(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); },
  s(v) { return new Float32Array([v, 0, 0, 0, 0, v, 0, 0, 0, 0, v, 0, 0, 0, 0, 1]); },
  rx(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
  ry(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
  rz(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
  persp(fov, asp, n, f) {
    const k = 1 / Math.tan(fov / 2);
    return new Float32Array([k / asp, 0, 0, 0, 0, k, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
  },
};

// Spins a profile of [radius, height] points around the y axis.
function lathe(profile, seg) {
  const v = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r1, y1] = profile[i], [r2, y2] = profile[i + 1];
    const len = Math.hypot(r2 - r1, y2 - y1) || 1;
    const nr = (y2 - y1) / len, ny = -(r2 - r1) / len;
    const point = (r, y, a) => v.push(r * Math.cos(a), y, r * Math.sin(a), nr * Math.cos(a), ny, nr * Math.sin(a));
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
      point(r1, y1, a); point(r2, y2, a); point(r2, y2, b);
      point(r1, y1, a); point(r2, y2, b); point(r1, y1, b);
    }
  }
  return new Float32Array(v);
}

const VERT = 'attribute vec3 p; attribute vec3 n; uniform mat4 view; uniform mat4 model; varying vec3 N; varying vec3 W; varying vec3 L;'
  + 'void main(){ vec4 w = model * vec4(p, 1.0); W = w.xyz; L = p; N = (model * vec4(n, 0.0)).xyz; gl_Position = view * w; }';

const FRAG = 'precision mediump float; uniform vec3 color; uniform float metal; uniform float wood; uniform float alpha;'
  + 'varying vec3 N; varying vec3 W; varying vec3 L;'
  + 'void main(){ vec3 n = normalize(N); vec3 v = normalize(vec3(0.0, 0.0, 9.0) - W); if (dot(n, v) < 0.0) n = -n;'
  + ' vec3 key = normalize(vec3(-0.5, 0.8, 0.7)); vec3 fill = normalize(vec3(0.9, 0.1, 0.4));'
  + ' vec3 base = color;'
  + ' if (wood > 0.5) { float g = sin(length(L.xz) * 34.0 + sin(L.y * 7.0) * 2.2 + sin(L.x * 23.0) * 0.8); base *= 0.82 + 0.28 * smoothstep(-0.2, 1.0, g); }'
  + ' float d = max(dot(n, key), 0.0); float f = max(dot(n, fill), 0.0);'
  + ' float s = pow(max(dot(reflect(-key, n), v), 0.0), mix(24.0, 60.0, metal));'
  + ' vec3 r = reflect(-v, n); float sky = smoothstep(-0.4, 0.9, r.y); float band = smoothstep(0.55, 0.75, r.x) * 0.6;'
  + ' vec3 lit = base * (0.28 + 0.75 * d + 0.22 * f);'
  + ' vec3 shiny = base * (0.25 + 0.9 * sky + 0.35 * d) + vec3(1.0, 0.93, 0.7) * band;'
  + ' vec3 c = mix(lit, shiny, metal) + vec3(1.0, 0.96, 0.85) * s * (0.45 + metal * 0.6);'
  + ' c += vec3(1.0, 0.85, 0.6) * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.45;'
  + ' gl_FragColor = vec4(c * alpha, alpha); }';

const WOOD = [0.42, 0.18, 0.07], DARK = [0.22, 0.09, 0.04], GOLD = [0.98, 0.72, 0.2];

export function createGavelScene(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const aP = gl.getAttribLocation(program, 'p'), aN = gl.getAttribLocation(program, 'n');
  const U = {};
  ['view', 'model', 'color', 'metal', 'wood', 'alpha'].forEach((k) => { U[k] = gl.getUniformLocation(program, k); });
  const mesh = (data) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { buffer, count: data.length / 6 };
  };
  const head = mesh(lathe([[0, -1], [0.44, -1], [0.54, -0.93], [0.54, -0.78], [0.42, -0.72], [0.47, -0.45], [0.53, 0], [0.47, 0.45], [0.42, 0.72], [0.54, 0.78], [0.54, 0.93], [0.44, 1], [0, 1]], 48));
  const band = mesh(lathe([[0.43, -0.07], [0.49, -0.05], [0.49, 0.05], [0.43, 0.07]], 48));
  const handle = mesh(lathe([[0.2, 0.4], [0.2, 0.62], [0.13, 0.8], [0.115, 1.9], [0.17, 2.3], [0.2, 2.65], [0.13, 2.8], [0.22, 2.95], [0.19, 3.1], [0, 3.14]], 32));
  const block = mesh(lathe([[0, -0.2], [1.12, -0.2], [1.16, -0.12], [1.02, -0.06], [0.98, 0.1], [0.9, 0.16], [0, 0.16]], 56));
  const blockRing = mesh(lathe([[1.0, -0.06], [1.06, -0.02], [1.0, 0.02]], 56));
  const coin = mesh(lathe([[0, -0.03], [0.17, -0.03], [0.19, 0], [0.17, 0.03], [0.13, 0.03], [0.11, 0.018], [0, 0.018]], 20));
  const ring = mesh(lathe([[0.93, 0], [1.0, 0.03], [1.07, 0]], 64));

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const draw = (m, model, color, metal, wood, alpha) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer);
    gl.enableVertexAttribArray(aP);
    gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(aN);
    gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 24, 12);
    gl.uniformMatrix4fv(U.model, false, model);
    gl.uniform3fv(U.color, color);
    gl.uniform1f(U.metal, metal);
    gl.uniform1f(U.wood, wood);
    gl.uniform1f(U.alpha, alpha === undefined ? 1 : alpha);
    gl.drawArrays(gl.TRIANGLES, 0, m.count);
  };

  const coins = [], rings = [];
  let present = 0, snap = false, swing = 9, shake = 0, time = 0, queued = null;
  const at = { x: 0, y: 0, s: 0.5 };
  const burst = (count, force, from) => {
    for (let i = 0; i < count && coins.length < 320; i++) {
      const a = Math.random() * Math.PI * 2, out = (0.6 + Math.random() * 2.6) * force;
      coins.push({
        x: from.x + Math.cos(a) * 0.3 * from.s, y: from.y - 0.8 * from.s, z: Math.sin(a) * 0.3 * from.s,
        vx: Math.cos(a) * out, vy: 2.2 + Math.random() * 4 * force, vz: Math.sin(a) * out * 0.6,
        rx: Math.random() * 6, rz: Math.random() * 6, spin: 4 + Math.random() * 9, life: 1.8 + Math.random(),
        size: 0.55 + Math.random() * 0.55,
      });
    }
  };

  return {
    // Browsers allow only a few WebGL contexts, so give this one back.
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    // The hammer falls only when a player's lot closes.
    strike(sold) { swing = 0; snap = true; queued = { sold }; },
    frame(dt, target) {
      time += dt;
      swing += dt;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const fov = 0.7, half = Math.tan(fov / 2) * 9;
      const unit = (2 * half) / h;
      const ease = 1 - Math.pow(0.002, dt);
      // Starting a strike: go straight to centre stage, not glide there.
      const jump = snap ? 1 / ease : 1;
      snap = false;
      at.x += ((target.cx - w / 2) * unit - at.x) * ease * jump;
      at.y += ((h / 2 - target.cy) * unit - at.y) * ease * jump;
      at.s += (target.unit * unit - at.s) * ease * jump;

      // Waiting, the hammer hovers. Closing a lot: raise, strike, bounce, rest on the block.
      let angle = -0.55 + Math.sin(time * 1.7) * 0.05;
      if (swing < 0.16) angle = -0.55 - 0.45 * (swing / 0.16);
      else if (swing < 0.28) angle = -1.0 + 1.0 * Math.pow((swing - 0.16) / 0.12, 2);
      else if (swing < 0.5) angle = -0.18 * Math.sin(((swing - 0.28) / 0.22) * Math.PI);
      else if (swing < 1.6) angle = 0;
      else if (swing < 2.2) angle = -0.55 * ((swing - 1.6) / 0.6);
      if (queued && swing >= 0.28) {
        const { sold } = queued;
        rings.push({ age: 0, big: sold ? 4 : 2.4 });
        if (sold) { rings.push({ age: -0.14, big: 5.5 }); burst(190, 1.35, at); }
        shake = sold ? 0.3 : 0.14;
        queued = null;
      }
      shake *= Math.pow(0.01, dt);

      const camera = M.chain(M.persp(fov, w / h, 0.1, 60),
        M.t((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, -9));
      gl.uniformMatrix4fv(U.view, false, camera);

      // The gavel is on screen only once the bidding on a lot is over.
      present = target.show ? Math.min(1, present + dt * 7) : 0;
      const group = M.chain(M.t(at.x, at.y, 0), M.s(at.s * present), M.rx(0.32), M.ry(-0.45 + Math.sin(time * 0.6) * 0.14));
      const swung = M.chain(group, M.t(2.9, 0, 0), M.rz(angle), M.t(-2.9, 0, 0));
      if (present > 0) {
      draw(head, swung, WOOD, 0.05, 1);
      [-0.74, 0.74].forEach((y) => draw(band, M.chain(swung, M.t(0, y, 0), M.s(1.04)), GOLD, 1, 0));
      draw(band, M.chain(swung, M.s(1.1)), GOLD, 1, 0);
      draw(handle, M.chain(swung, M.rz(-Math.PI / 2)), WOOD, 0.05, 1);
      const base = M.chain(group, M.t(0, -1.18, 0));
      draw(block, base, DARK, 0.1, 1);
      draw(blockRing, M.chain(base, M.s(1.02)), GOLD, 1, 0);
      }

      for (let i = coins.length - 1; i >= 0; i--) {
        const c = coins[i];
        c.life -= dt;
        c.vy -= 9 * dt;
        c.x += c.vx * dt * at.s; c.y += c.vy * dt * Math.max(at.s, 0.6); c.z += c.vz * dt;
        c.rx += c.spin * dt; c.rz += c.spin * 0.6 * dt;
        if (c.life <= 0 || c.y < -half - 1) { coins.splice(i, 1); continue; }
        draw(coin, M.chain(M.t(c.x, c.y, c.z), M.rx(c.rx), M.rz(c.rz), M.s(c.size * Math.min(1, c.life * 2) * (0.45 + at.s * 0.7))), GOLD, 1, 0);
      }

      gl.depthMask(false);
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.age += dt;
        if (r.age < 0) continue;
        if (r.age > 0.8) { rings.splice(i, 1); continue; }
        const k = r.age / 0.8;
        const size = (0.8 + (1 - Math.pow(1 - k, 3)) * r.big) * at.s;
        draw(ring, M.chain(M.t(at.x, at.y - 1.05 * at.s, 0), M.rx(0.42), M.s(size)), [1, 0.88, 0.45], 0.7, 0, (1 - k) * 0.85);
      }
      gl.depthMask(true);
    },
  };
}
