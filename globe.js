// Turns the Neptune photo into a globe you can spin. Without WebGL the photo stays.
(() => {
  const stage = document.querySelector('[data-globe]');
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true });
  if (!gl) return;

  const vertex = `attribute vec2 a; varying vec2 p;
    void main() { p = a; gl_Position = vec4(a, 0., 1.); }`;
  const fragment = `precision highp float;
    varying vec2 p; uniform sampler2D map; uniform float yaw, pitch, px;
    const float PI = 3.14159265, R = .87;
    void main() {
      vec2 q = p / R;
      float r = length(q);
      float edge = 1. - smoothstep(1. - px, 1. + px, r);
      if (edge <= 0.) { gl_FragColor = vec4(0.); return; }
      vec3 n = vec3(q, sqrt(max(0., 1. - r * r)));
      float c = cos(pitch), s = sin(pitch);
      vec3 g = vec3(n.x, n.y * c + n.z * s, n.z * c - n.y * s);
      float lon = atan(g.x, g.z) - yaw;
      vec2 uv = vec2(lon / (2. * PI) + .5, .5 - asin(clamp(g.y, -1., 1.)) / PI);
      vec3 col = texture2D(map, uv).rgb;
      // The map is more saturated than the real planet: soften it to a pale blue
      float grey = dot(col, vec3(.3, .5, .2));
      col = mix(vec3(grey), col, .5) * 1.25 + vec3(.06, .12, .12);
      float light = max(0., dot(n, normalize(vec3(-.35, .3, .9))));
      col *= .08 + 1.05 * pow(light, .7);
      gl_FragColor = vec4(col * edge, edge);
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

  const START = { yaw: -0.25, pitch: -0.2 };   // Great Dark Spot facing the viewer
  let { yaw, pitch } = START;
  let velocity = 0, dragging = null, last = 0;
  let spinning = !matchMedia('(prefers-reduced-motion: reduce)').matches;

  function draw() {
    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (size && canvas.width !== size) { canvas.width = canvas.height = size; gl.viewport(0, 0, size, size); }
    gl.uniform1f(u.yaw, yaw);
    gl.uniform1f(u.pitch, pitch);
    gl.uniform1f(u.px, 2 / canvas.width);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    stage.dataset.yaw = yaw.toFixed(3);
    stage.dataset.pitch = pitch.toFixed(3);
  }
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    if (!dragging) {
      yaw += (velocity + (spinning ? .12 : 0)) * dt;
      velocity *= Math.exp(-2.5 * dt);
    }
    draw();
    requestAnimationFrame(frame);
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

  const map = new Image();
  map.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, map);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Globe of Neptune. Use the arrow keys to turn it.');
    stage.replaceChildren(canvas);
    stage.after(controls);
    requestAnimationFrame(t => { last = t; frame(t); });
  };
  map.src = stage.dataset.globe;
})();
