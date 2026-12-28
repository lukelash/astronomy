// Tiltable 3D models built from the Hubble photos.
// Each point takes its position and color from the photo; its depth is estimated.
(() => {
  // Every model turns around its own axis (z here). place() gets a point in the photo
  // (x, y from -1 to 1) with its color, and returns a 3D position, or null to skip it.
  const MODELS = {
    galaxy: {
      name: 'Pinwheel Galaxy',
      center: [.489, .5075],     // middle of the object, as a share of the photo's width and height
      radius: .385,              // how much of the photo's width to use
      start: { spin: 0, tilt: 55 }, tiltRange: [0, 90],   // 0 is face-on, 90 is edge-on
      contrast: 1.3, brightness: 1,
      // Points overlap more when the disk is edge-on, so dim them to compensate
      dim: tilt => .2 + .8 * Math.pow(Math.abs(Math.cos(tilt)), .8),
      core: r => 1 - .22 * Math.exp(-Math.pow(r / .3, 2)),
      place(x, y, r, rgb, random, normal) {
        return [x, y, normal() * (.014 + .085 * Math.exp(-Math.pow(r / .13, 2)))];
      },
      note: 'Illustration, not a photo. Positions and colors come from the Hubble photo; the depth is an estimate.',
    },
    nebula: {
      name: 'Crab Nebula',
      center: [.5, .5], radius: .5,
      start: { spin: 0, tilt: 90 }, tiltRange: [10, 170],   // 90 is the view from Earth
      contrast: 1.5, brightness: .95,
      dim: () => 1,
      core: () => 1,
      place(x, y, r, rgb, random, normal) {
        // Outline of the nebula in the photo: an ellipse, measured from its brightness
        const dx = x - (0.022), dy = y - (-0.017), c = Math.cos(-2.490), s = Math.sin(-2.490);
        const p = (dx * c + dy * s) / 1.019, q = (dy * c - dx * s) / 0.726;
        const inside = 1 - p * p - q * q;
        if (inside < -.12) return null;          // background stars
        const shell = .68 * Math.sqrt(Math.max(0, inside));
        // Slow waves decide what sits in front and what sits behind, so filaments stay whole
        const wave = Math.sin(7.1 * x + 2.3 * Math.sin(4.7 * y + 1)) + Math.sin(6.3 * y - 2.1 * Math.sin(5.3 * x + 2));
        const side = wave + .35 * normal() > 0 ? 1 : -1;
        const ripple = .86 + .14 * Math.sin(11 * x - 8 * y + 3 * Math.sin(6 * y));
        const glow = random() < (rgb[2] - rgb[0]) * 1.8;   // blue light fills the inside
        const depth = glow ? shell * .5 * Math.max(-1.7, Math.min(1.7, .75 * normal())) : side * shell * ripple + .022 * normal();
        return [x, -depth, y];
      },
      note: 'Illustration, not a photo. It starts from the view we have from Earth. Positions and colors come from the Hubble photo; the depth is an estimate, with filaments on a hollow shell around the blue glow.',
    },
  };

  const photo = document.querySelector('[data-model]');
  const model = MODELS[photo.dataset.model];
  const photoControls = photo.nextElementSibling;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: false });
  if (!gl) return;

  const COUNT = 110000;
  const START = model.start;
  let { spin, tilt } = START;
  let velocity = 0, dragging = null, last = 0, showing = false, ready = false, looping = false;
  let spinning = !matchMedia('(prefers-reduced-motion: reduce)').matches;

  const vertex = `attribute vec3 pos; attribute vec4 color;
    uniform float spin, tilt, size, expose; varying vec4 v;
    void main() {
      float c = cos(spin), s = sin(spin), ct = cos(tilt), st = sin(tilt);
      vec2 d = vec2(pos.x * c - pos.y * s, pos.x * s + pos.y * c);
      vec3 q = vec3(d.x, d.y * ct + pos.z * st, pos.z * ct - d.y * st);
      float w = 3.2 - q.z;
      gl_Position = vec4(q.xy * 2.75, 0., w);
      gl_PointSize = max(1., size * (.6 + 5. * color.a * color.a) * 3.2 / w);
      v = vec4(color.rgb, expose * (color.a > .5 ? .06 : .42));
    }`;
  const fragment = `precision mediump float; varying vec4 v;
    void main() {
      float f = max(0., 1. - 2. * length(gl_PointCoord - .5));
      gl_FragColor = vec4(v.rgb * v.a * f, 1.);
    }`;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  const u = {};
  for (const name of ['spin', 'tilt', 'size', 'expose']) u[name] = gl.getUniformLocation(program, name);

  function build(image) {
    const flat = document.createElement('canvas');
    const w = flat.width = 1280, h = flat.height = Math.round(1280 * image.naturalHeight / image.naturalWidth);
    const ctx = flat.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    let seed = 101;   // fixed seed, so the galaxy looks the same on every visit
    const random = () => {
      seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const position = new Float32Array(COUNT * 3), color = new Float32Array(COUNT * 4);
    let n = 0;
    for (let tries = 0; n < COUNT && tries < COUNT * 60; tries++) {
      const r = Math.sqrt(random()), a = 2 * Math.PI * random();
      const x = r * Math.cos(a), y = r * Math.sin(a);
      const px = Math.floor((model.center[0] + x * model.radius) * w), py = Math.floor(model.center[1] * h - y * model.radius * w);
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const i = (py * w + px) * 4;
      const [R, G, B] = [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255];
      const light = (R + G + B) / 3;
      const edge = Math.min(1, (1 - r) / .3);
      if (random() > Math.pow(light, model.contrast) * 1.3 * edge) continue;
      const point = model.place(x, y, r, [R, G, B], random, normal);
      if (!point) continue;
      position.set(point, n * 3);
      const haze = random() < .12;       // a few large soft points stand in for glowing gas
      const gain = (.45 + .55 * light) * model.core(r);
      const top = Math.max(R, G, B, .01);
      const tint = c => Math.pow(c / top, 1.5) * gain;   // slightly richer color
      color.set([tint(R), tint(G), tint(B), haze ? 1 : random() * .4], n * 4);
      n++;
    }
    for (const [name, data, parts] of [['pos', position, 3], ['color', color, 4]]) {
      const at = gl.getAttribLocation(program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * parts), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, parts, gl.FLOAT, false, 0, 0);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.clearColor(5 / 255, 6 / 255, 12 / 255, 1);
    stage.dataset.points = n;
    build.count = n;
    ready = true;
  }

  function draw() {
    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (size && canvas.width !== size) { canvas.width = canvas.height = size; gl.viewport(0, 0, size, size); }
    gl.uniform1f(u.spin, spin);
    gl.uniform1f(u.tilt, tilt * Math.PI / 180);
    gl.uniform1f(u.size, canvas.width / 300);
    // Points cannot shrink below a pixel, so small canvases need dimmer ones
    const small = Math.min(1.3, Math.max(.3, canvas.width / 560));
    gl.uniform1f(u.expose, small * model.brightness * model.dim(tilt * Math.PI / 180));
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, build.count);
    stage.dataset.spin = spin.toFixed(3);
    stage.dataset.tilt = tilt.toFixed(1);
  }
  function frame(now) {
    if (!showing) { looping = false; return; }
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    if (!dragging) {
      spin += (velocity + (spinning ? .08 : 0)) * dt;   // counterclockwise, so the galaxy's arms trail
      velocity *= Math.exp(-2.5 * dt);
    }
    draw();
    requestAnimationFrame(frame);
  }
  function setTilt(value) {
    tilt = Math.max(model.tiltRange[0], Math.min(model.tiltRange[1], value));
    slider.value = tilt;
    slider.setAttribute('aria-valuetext', `${Math.round(tilt)} degrees`);
  }

  const make = (tag, props, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };
  const stage = make('div', { className: 'stage model', hidden: true }, canvas);
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `3D model of the ${model.name}. Use the arrow keys to turn and tilt it.`);
  canvas.tabIndex = 0;
  const slider = make('input', { type: 'range', min: model.tiltRange[0], max: model.tiltRange[1], step: 1 });
  slider.oninput = () => setTilt(+slider.value);
  const pause = make('button', { type: 'button' });
  const label = () => { pause.textContent = spinning ? 'Pause spin' : 'Resume spin'; };
  pause.onclick = () => { spinning = !spinning; velocity = 0; label(); };
  label();
  const reset = make('button', { type: 'button', textContent: 'Reset view' });
  reset.onclick = () => { spin = START.spin; velocity = 0; setTilt(START.tilt); };
  const controls = make('div', { className: 'controls', hidden: true }, pause, reset,
    make('label', { className: 'tilt' }, 'Tilt', slider));
  const note = make('p', { className: 'note', hidden: true, textContent: model.note });
  setTilt(START.tilt);

  canvas.addEventListener('pointerdown', e => {
    if (dragging) return;
    dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    velocity = 0;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging || e.pointerId !== dragging.id) return;
    const dx = (e.clientX - dragging.x) * 2.4 / canvas.clientWidth;
    const dt = Math.max(1, e.timeStamp - dragging.t) / 1000;
    velocity = Math.max(-5, Math.min(5, .6 * velocity + .4 * dx / dt));
    spin += dx;
    setTilt(tilt - (e.clientY - dragging.y) * 140 / canvas.clientWidth);
    dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => {
    if (!dragging || e.pointerId !== dragging.id) return;
    if (e.timeStamp - dragging.t > 80) velocity = 0;
    dragging = null;
  });
  canvas.addEventListener('keydown', e => {
    const step = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
    if (step) { e.preventDefault(); spin += step[0]; setTilt(tilt + step[1]); }
  });

  const tabs = ['Photo', '3D model'].map((text, i) => make('button', { type: 'button', textContent: text, onclick: () => show(i === 1) }));
  const picker = make('div', { className: 'controls picker' }, ...tabs);
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Choose a view');
  function show(on) {
    showing = on;
    photo.hidden = photoControls.hidden = on;
    stage.hidden = controls.hidden = note.hidden = !on;
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String((i === 1) === on)));
    if (!on) { dispatchEvent(new Event('resize')); return; }
    if (ready) start(); else source.decode().then(() => { if (!ready) build(source); if (showing) start(); }).catch(() => show(false));
  }
  function start() {
    if (looping) return;
    looping = true;
    requestAnimationFrame(t => { last = t; frame(t); });
  }
  const source = new Image();
  source.src = photo.querySelector('img').getAttribute('src');
  photo.before(picker);
  photoControls.after(stage, controls, note);
  show(true);   // open on the model
})();
