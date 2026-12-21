import { useEffect, useRef } from "react";

const vertex = `
attribute vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`;

const fragment = `
precision mediump float;
uniform vec2 u_size;
uniform float u_phase;

void main() {
  vec2 uv = gl_FragCoord.xy / u_size;
  vec2 drift = vec2(cos(u_phase), sin(u_phase));
  float y = uv.y;
  float aspect = clamp(u_size.x / u_size.y, .48, 2.0);
  float spine = .12 + .83 * smoothstep(-.05, 1.04, y)
      + .13 * sin(y * 6.0 - .9) + .018 * drift.x;
  float fold = (uv.x - spine) * sqrt(aspect)
      + .035 * sin(y * 12.0 + uv.x * 5.0 + .5 * drift.y);
  float width = .16 + .13 * sin(y * 2.8);
  float envelope = 1.0 - smoothstep(width * .35, width * 1.62, abs(fold));
  float keepClear = mix(.37, 1.0, smoothstep(.22, .80, uv.x));
  float roll = fold * (18.0 + 5.0 * y) + .72 * sin(y * 7.0 + .25 * drift.x);
  float broad = .5 + .5 * cos(roll);
  float strands = .5 + .5 * cos(roll * 2.37 + sin(y * 16.0 - roll * .6) * .48);
  float finer = .5 + .5 * cos(roll * 5.1 + y * 5.0 + .33 * drift.y);
  vec3 pearl = vec3(.969, .976, .988);
  vec3 cobalt = vec3(.49, .64, .95);
  vec3 ice = vec3(.81, .90, 1.0);
  vec3 lilac = vec3(.77, .77, .98);
  vec3 mint = vec3(.70, .92, .86);
  vec3 glass = mix(cobalt, lilac, broad);
  glass = mix(glass, mint, pow(.5 + .5 * sin(roll + y * 4.0 + 1.4), 5.0) * .74);
  glass = mix(glass, ice, strands * .28);
  float reflection = pow(strands, 10.0) * .70 + pow(finer, 21.0) * .30;
  glass = mix(glass, vec3(1.0), min(.92, reflection));
  vec3 color = mix(pearl, glass, envelope * keepClear * (.52 + broad * .35));

  float lowerArc = y - (.046 + .16 * pow(abs(uv.x - .49), 1.46)
      + .028 * sin(uv.x * 5.0 + .22 * drift.y));
  float lowerBody = exp(-abs(lowerArc) * 18.0) * (1.0 - smoothstep(.11, .35, y));
  float caustic = exp(-abs(lowerArc + .018 * sin(uv.x * 8.0)) * 105.0);
  color = mix(color, mix(ice, lilac, .5 + .5 * sin(uv.x * 12.0)), lowerBody * .45);
  color += caustic * .14;
  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

export function PearlBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas?.getContext("webgl", { alpha: false, antialias: false });
    if (!canvas || !gl) return;

    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    const program = gl.createProgram();
    const buffer = gl.createBuffer();
    function dispose() {
      gl?.deleteBuffer(buffer);
      gl?.deleteProgram(program);
      gl?.deleteShader(vs);
      gl?.deleteShader(fs);
    }
    if (!vs || !fs || !program || !buffer) return dispose;
    gl.shaderSource(vs, vertex);
    gl.shaderSource(fs, fragment);
    gl.compileShader(vs);
    gl.compileShader(fs);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return dispose;

    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const size = gl.getUniformLocation(program, "u_size");
    const phase = gl.getUniformLocation(program, "u_phase");
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let previous = 0;
    let elapsed = 0;

    function draw() {
      if (!gl || !canvas || gl.isContextLost()) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (width !== canvas.width || height !== canvas.height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(size, width, height);
      gl.uniform1f(phase, elapsed / 16000 * Math.PI * 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.dataset.rendered = "true";
    }

    function loop(time: number) {
      if (time - previous >= 1000 / 30) {
        elapsed = (elapsed + (previous ? time - previous : 0)) % 16000;
        previous = time;
        draw();
      }
      frame = requestAnimationFrame(loop);
    }

    function sync() {
      cancelAnimationFrame(frame);
      previous = 0;
      if (document.hidden || gl?.isContextLost()) return;
      draw();
      if (!preference.matches) frame = requestAnimationFrame(loop);
    }

    function loseContext() {
      cancelAnimationFrame(frame);
      if (canvas) delete canvas.dataset.rendered;
    }

    sync();
    window.addEventListener("resize", sync);
    preference.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    canvas.addEventListener("webglcontextlost", loseContext);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", sync);
      preference.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      canvas.removeEventListener("webglcontextlost", loseContext);
      delete canvas.dataset.rendered;
      dispose();
    };
  }, []);

  return <div className="pearl-backdrop" aria-hidden="true"><canvas ref={canvasRef} /></div>;
}
