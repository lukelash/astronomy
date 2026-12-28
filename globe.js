// Adds a globe you can spin to a planet page. Without WebGL only the photo shows.
(() => {
  const PLANETS = {
    neptune: {
      name: 'Neptune', map: 'images/neptune-map.jpg',
      radius: .87,                         // share of the canvas
      flatten: 1,                          // height divided by width
      start: { yaw: -0.25, pitch: -0.2 },  // Great Dark Spot facing the viewer
      // The map is more saturated than the real planet: soften it to a pale blue
      saturation: .5, gain: 1.25, tint: [.06, .12, .12],
    },
    saturn: {
      name: 'Saturn', map: 'images/saturn-map.jpg', rings: 'images/saturn-rings.png',
      radius: .425, flatten: .902,
      start: { yaw: 0, pitch: .38 },
      saturation: 1.1, gain: .88, tint: [0, 0, 0],
    },
  };
  const photo = document.querySelector('[data-globe]');
  const planet = PLANETS[photo.dataset.globe];
  const stage = document.createElement('div');
  stage.className = 'stage model';
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true });
  if (!gl) return;

  const vertex = `attribute vec2 a; varying vec2 p;
    void main() { p = a; gl_Position = vec4(a, 0., 1.); }`;
  const fragment = `precision highp float;
    varying vec2 p; uniform sampler2D map, rings;
    uniform float yaw, pitch, px, R, flatten, saturation, gain, ringed; uniform vec3 tint;
    const float PI = 3.14159265;
    // The ring strip runs from 1.076 to 2.329 planet radii
    vec4 ring(float d) {
      float t = (d - 1.076) / 1.253;
      return texture2D(rings, vec2(clamp(t, 0., 1.), .5)) * step(0., t) * step(t, 1.) * ringed;
    }
    void main() {
      vec2 q = p / R;
      float c = cos(pitch), s = sin(pitch), f2 = flatten * flatten;
      vec3 light = normalize(vec3(-.35, .3, .9));
      light = vec3(light.x, light.y * c + light.z * s, light.z * c - light.y * s);

      // Where the line of sight meets the planet
      float A = c * c + s * s / f2, B = q.y * c * s * (1. / f2 - 1.);
      float C = q.x * q.x + q.y * q.y * (c * c / f2 + s * s) - 1.;
      float k = (B * B - A * C) / A;
      float edge = 1. - smoothstep(1. - px, 1. + px, sqrt(max(0., 1. - k)));
      float z = (sqrt(max(0., k * A)) - B) / A;
      vec3 g = vec3(q.x, q.y * c + z * s, z * c - q.y * s);
      vec3 n = normalize(vec3(g.x, g.y / f2, g.z));
      vec2 uv = vec2((atan(g.x, g.z) - yaw) / (2. * PI) + .5,
                     .5 - asin(clamp(g.y / flatten, -1., 1.)) / PI);
      vec3 col = texture2D(map, uv).rgb;
      col = mix(vec3(dot(col, vec3(.3, .5, .2))), col, saturation) * gain + tint;
      col *= .08 + 1.05 * pow(max(0., dot(n, light)), .7);
      float t = -g.y / light.y;                       // shadow of the rings on the planet
      if (t > 0.) col *= 1. - .75 * ring(length(g.xz + t * light.xz)).a;
      vec4 globe = vec4(col * edge, edge);

      // Where the line of sight meets the rings
      float sr = abs(s) < .004 ? .004 : s;
      float zr = -q.y * c / sr;
      vec3 h = vec3(q.x, 0., zr * c - q.y * s);
      vec4 band = ring(length(h));
      float side = smoothstep(-.06, .06, light.y * s);
      vec3 rc = band.rgb * 1.55 * mix(.35, 1., side);
      vec3 e = vec3(1., 1. / flatten, 1.);            // shadow of the planet on the rings
      vec3 o = h * e, l = normalize(light * e);
      float along = dot(o, l), miss = sqrt(max(0., dot(o, o) - along * along));
      if (along < 0.) rc *= mix(.06, 1., smoothstep(.985, 1.015, miss));
      vec4 disk = vec4(rc * band.a, band.a);
      gl_FragColor = zr > z || edge <= 0. ? disk + globe * (1. - disk.a) : globe + disk * (1. - globe.a);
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
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, 'a'));
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'a'), 2, gl.FLOAT, false, 0, 0);
  const uniform = name => gl.getUniformLocation(program, name);
  const u = { yaw: uniform('yaw'), pitch: uniform('pitch'), px: uniform('px') };
  gl.uniform1f(uniform('R'), planet.radius);
  gl.uniform1f(uniform('flatten'), planet.flatten);
  gl.uniform1f(uniform('saturation'), planet.saturation);
  gl.uniform1f(uniform('gain'), planet.gain);
  gl.uniform1f(uniform('ringed'), planet.rings ? 1 : 0);
  gl.uniform3fv(uniform('tint'), planet.tint);
  gl.uniform1i(uniform('map'), 0);
  gl.uniform1i(uniform('rings'), 1);

  const START = planet.start;
  let { yaw, pitch } = START;
  let velocity = 0, dragging = null, last = 0, showing = false, ready = false, looping = false;
  let spinning = !matchMedia('(prefers-reduced-motion: reduce)').matches;

  function draw() {
    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (size && canvas.width !== size) { canvas.width = canvas.height = size; gl.viewport(0, 0, size, size); }
    gl.uniform1f(u.yaw, yaw);
    gl.uniform1f(u.pitch, pitch);
    gl.uniform1f(u.px, 1.74 / (canvas.width * planet.radius));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    stage.dataset.yaw = yaw.toFixed(3);
    stage.dataset.pitch = pitch.toFixed(3);
  }
  function frame(now) {
    if (!showing) { looping = false; return; }
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    if (!dragging) {
      yaw += (velocity + (spinning ? .12 : 0)) * dt;
      velocity *= Math.exp(-2.5 * dt);
    }
    draw();
    requestAnimationFrame(frame);
  }
  function start() {
    if (looping || !ready) return;
    looping = true;
    requestAnimationFrame(t => { last = t; frame(t); });
  }
  function turn(dx, dy) {
    yaw += dx;
    pitch = Math.max(-1.4, Math.min(1.4, pitch + dy));
  }

  canvas.addEventListener('pointerdown', e => {
    if (dragging) return;
    dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    velocity = 0;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging || e.pointerId !== dragging.id) return;
    const scale = 2 / (canvas.clientWidth * .87);
    const dx = (e.clientX - dragging.x) * scale, dy = (e.clientY - dragging.y) * scale;
    const dt = Math.max(1, e.timeStamp - dragging.t) / 1000;
    velocity = Math.max(-6, Math.min(6, .6 * velocity + .4 * dx / dt));
    turn(dx, dy);
    dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => {
    if (!dragging || e.pointerId !== dragging.id) return;
    if (e.timeStamp - dragging.t > 80) velocity = 0;   // held still before letting go
    dragging = null;
  });
  canvas.addEventListener('keydown', e => {
    const step = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15] }[e.key];
    if (step) { e.preventDefault(); turn(...step); }
  });

  const pause = document.createElement('button');
  const label = () => { pause.textContent = spinning ? 'Pause spin' : 'Resume spin'; };
  pause.type = 'button';
  pause.onclick = () => { spinning = !spinning; velocity = 0; label(); };
  label();
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Reset view';
  reset.onclick = () => { ({ yaw, pitch } = START); velocity = 0; };
  const hint = document.createElement('span');
  hint.textContent = 'Drag to spin';
  const controls = document.createElement('div');
  controls.className = 'controls';
  controls.append(pause, reset, hint);

  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `Globe of ${planet.name}. Use the arrow keys to turn it.`);
  stage.append(canvas);
  const show = addModelView({ photo, model: [stage, controls], onShow(on) { showing = on; if (on) start(); } });
  show(true);   // open on the globe

  const load = src => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
  function texture(unit, image, format, wrap) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, format, format, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  Promise.all([load(planet.map), planet.rings && load(planet.rings)]).then(([map, rings]) => {
    texture(0, map, gl.RGB, gl.REPEAT);
    if (rings) {
      texture(1, rings, gl.RGBA, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    ready = true;
    if (showing) start();
  }).catch(() => show(false));
})();
