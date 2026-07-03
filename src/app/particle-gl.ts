import type { ComputedParticleFrame } from "./particle-engine";

const VERTEX_SHADER_SOURCE = `
  attribute vec2 a_position;
  attribute vec4 a_color;
  uniform vec2 u_resolution;
  uniform float u_pointSize;
  varying vec4 v_color;

  void main() {
    vec2 zeroToOne = a_position / u_resolution;
    vec2 clipSpace = zeroToOne * 2.0 - 1.0;
    gl_Position = vec4(clipSpace * vec2(1.0, -1.0), 0.0, 1.0);
    gl_PointSize = u_pointSize;
    v_color = a_color;
  }
`;

const FRAGMENT_SHADER_SOURCE = `
  precision mediump float;
  varying vec4 v_color;

  void main() {
    vec2 offset = gl_PointCoord - vec2(0.5);
    float dist = length(offset);
    if (dist > 0.5) {
      discard;
    }
    gl_FragColor = v_color;
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);

  if (!shader) {
    throw new Error("Particle WebGL renderer could not create a shader.");
  }

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Particle WebGL shader failed to compile: ${info ?? "unknown error"}`);
  }

  return shader;
}

export type ParticleGlScene = {
  destroy: () => void;
  /**
   * `cssResolution` is the logical (CSS-pixel) canvas size that ComputedParticleFrame positions
   * are expressed in, not the physical framebuffer size; the GL viewport handles the mapping to
   * actual backing pixels regardless of devicePixelRatio/renderScale.
   */
  render: (
    frame: ComputedParticleFrame,
    cssResolution: [number, number],
    devicePixelScale: number,
  ) => void;
};

/**
 * Cheap support probe on a throwaway canvas so callers can show a fallback message before
 * attempting to create the real (attributed) rendering context on the visible canvas.
 */
export function isWebglSupported(): boolean {
  if (typeof document === "undefined") {
    return false;
  }

  const probeCanvas = document.createElement("canvas");
  return Boolean(probeCanvas.getContext("webgl") ?? probeCanvas.getContext("experimental-webgl"));
}

export function createParticleGlScene(
  canvas: HTMLCanvasElement,
): ParticleGlScene | null {
  if (!isWebglSupported()) {
    return null;
  }

  const contextAttributes: WebGLContextAttributes = { preserveDrawingBuffer: true };
  const maybeGl = (canvas.getContext("webgl", contextAttributes) ??
    canvas.getContext("experimental-webgl", contextAttributes)) as WebGLRenderingContext | null;

  if (!maybeGl) {
    return null;
  }

  const gl = maybeGl;
  const program = gl.createProgram();

  if (!program) {
    return null;
  }

  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);

  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    throw new Error(`Particle WebGL program failed to link: ${info ?? "unknown error"}`);
  }

  const positionBuffer = gl.createBuffer();
  const colorBuffer = gl.createBuffer();
  const positionLocation = gl.getAttribLocation(program, "a_position");
  const colorLocation = gl.getAttribLocation(program, "a_color");
  const resolutionLocation = gl.getUniformLocation(program, "u_resolution");
  const pointSizeLocation = gl.getUniformLocation(program, "u_pointSize");

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  function render(
    frame: ComputedParticleFrame,
    cssResolution: [number, number],
    devicePixelScale: number,
  ): void {
    gl.viewport(0, 0, canvas.width, canvas.height);

    if (frame.backgroundColor) {
      const [r, g, b, a] = frame.backgroundColor;
      gl.clearColor(r, g, b, a);
    } else {
      gl.clearColor(0, 0, 0, 0);
    }

    gl.clear(gl.COLOR_BUFFER_BIT);

    if (frame.particleCount === 0) {
      return;
    }

    gl.useProgram(program);
    gl.uniform2f(resolutionLocation, cssResolution[0], cssResolution[1]);
    gl.uniform1f(pointSizeLocation, frame.pointSizePx * devicePixelScale);

    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, frame.positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, frame.colors, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(colorLocation);
    gl.vertexAttribPointer(colorLocation, 4, gl.FLOAT, false, 0, 0);

    gl.drawArrays(gl.POINTS, 0, frame.particleCount);
  }

  function destroy(): void {
    gl.deleteBuffer(positionBuffer);
    gl.deleteBuffer(colorBuffer);
    gl.deleteProgram(program);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
  }

  return { destroy, render };
}
