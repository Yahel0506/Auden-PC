/**
 * The one piece of Liquid Glass on a generated list's cover: a port of the phone's MixGlassImpl.kt and of the backdrop
 * shaders it uses (RoundedRectRefraction, DefaultHighlight). The cover's scene is a canvas; the lens samples it — its
 * centre enlarged, the picture curving in a band along the edge — with a fine specular edge lit from the top left.
 */

/** What the glass is over and how it bends it, in the cover's pixels (the phone's MixLens). */
export interface MixLens {
  x: number;
  y: number;
  w: number;
  h: number;
  corner: number;
  bend: number;
  zoom: number;
  amount: number;
  rim: number;
}

const VERTEX = `
attribute vec2 at;
varying vec2 uv;
void main() { uv = at; gl_Position = vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0.0, 1.0); }`;

const FRAGMENT = `
precision highp float;
varying vec2 uv;
uniform sampler2D scene;
uniform vec2 sceneSize;
uniform vec2 origin;
uniform vec2 size;
uniform float radius;
uniform float bend;
uniform float amount;
uniform float zoom;
uniform float rimWidth;
uniform float rimBlur;

float sdRoundedRect(vec2 coord, vec2 halfSize, float r) {
  vec2 corner = abs(coord) - (halfSize - vec2(r));
  return length(max(corner, 0.0)) - r + min(max(corner.x, corner.y), 0.0);
}

vec2 gradSdRoundedRect(vec2 coord, vec2 halfSize, float r) {
  vec2 corner = abs(coord) - (halfSize - vec2(r));
  vec2 way = vec2(coord.x < 0.0 ? -1.0 : 1.0, coord.y < 0.0 ? -1.0 : 1.0);
  if (corner.x >= 0.0 || corner.y >= 0.0) {
    vec2 m = max(corner, 0.0);
    return way * m / max(length(m), 0.0001);
  }
  float gx = step(corner.y, corner.x);
  return way * vec2(gx, 1.0 - gx);
}

void main() {
  vec2 halfSize = size * 0.5;
  vec2 coord = uv * size;
  vec2 centred = coord - halfSize;
  float sd = sdRoundedRect(centred, halfSize, radius);
  float cover = clamp(0.5 - sd, 0.0, 1.0);
  if (cover <= 0.0) { gl_FragColor = vec4(0.0); return; }
  vec2 grad = gradSdRoundedRect(centred, halfSize, min(radius * 1.5, min(halfSize.x, halfSize.y)));
  float inside = max(-sd, 0.0);
  vec2 from = coord;
  if (inside < bend) {
    float x = 1.0 - inside / bend;
    from -= (1.0 - sqrt(max(1.0 - x * x, 0.0))) * amount * grad;
  }
  // The magnifier is under the bend: what the bend reads is already enlarged.
  vec2 at = origin + halfSize + (from - halfSize) / zoom;
  vec3 colour = texture2D(scene, at / sceneSize).rgb;
  // Lit where the edge faces up and to the left (225 degrees) and, across from it, down and to the right.
  float lit = pow(abs(dot(grad, vec2(-0.70710678, -0.70710678))), 3.2);
  float line = 1.0 - smoothstep(rimWidth - rimBlur * 1.5, rimWidth + rimBlur * 1.5, inside);
  colour = min(colour + vec3(0.95 * lit * line), vec3(1.0));
  gl_FragColor = vec4(colour * cover, cover);
}`;

interface Glass {
  gl: WebGLRenderingContext;
  canvas: HTMLCanvasElement;
  at: (name: string) => WebGLUniformLocation | null;
}

let glass: Glass | null = null;
let unavailable = false;

function makeGlass(): Glass | null {
  if (glass && !glass.gl.isContextLost()) return glass;
  glass = null;
  if (unavailable) return null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) {
    unavailable = true;
    return null;
  }
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) unavailable = true;
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'at');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [key, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const) gl.texParameteri(gl.TEXTURE_2D, key, value);
  const places = new Map<string, WebGLUniformLocation | null>();
  glass = {
    gl,
    canvas,
    at: (name) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      return places.get(name) ?? null;
    },
  };
  return glass;
}

function outline(ctx: CanvasRenderingContext2D, lens: MixLens): void {
  ctx.beginPath();
  ctx.roundRect(lens.x, lens.y, lens.w, lens.h, Math.min(lens.corner, lens.w / 2, lens.h / 2));
}

/** The soft shadow under the glass (radius 14 dp, 4 dp down, black at 28%); [dp] is one dp in the cover's pixels. */
function dropShadow(ctx: CanvasRenderingContext2D, lens: MixLens, dp: number): void {
  const away = ctx.canvas.width * 2;
  ctx.save();
  // The shape itself is drawn off the canvas: only its shadow lands on it.
  ctx.shadowColor = 'rgb(0 0 0 / 0.28)';
  ctx.shadowBlur = 2 * (14 * dp * 0.57735 + 0.5);
  ctx.shadowOffsetX = away;
  ctx.shadowOffsetY = 4 * dp;
  ctx.fillStyle = '#000';
  outline(ctx, { ...lens, x: lens.x - away });
  ctx.fill();
  ctx.restore();
}

/** Lays [lens] over [out], which already shows [scene]; [dp] is one dp in the cover's pixels. */
export function drawMixGlass(out: CanvasRenderingContext2D, scene: HTMLCanvasElement, lens: MixLens, dp: number): void {
  dropShadow(out, lens, dp);
  const made = makeGlass();
  const w = Math.max(1, Math.ceil(lens.w));
  const h = Math.max(1, Math.ceil(lens.h));
  if (!made) {
    // No WebGL: the glass still enlarges what is under it, without the bend along its edge.
    out.save();
    outline(out, lens);
    out.clip();
    const cx = lens.x + lens.w / 2;
    const cy = lens.y + lens.h / 2;
    out.translate(cx, cy);
    out.scale(lens.zoom, lens.zoom);
    out.translate(-cx, -cy);
    out.drawImage(scene, 0, 0);
    out.restore();
    return;
  }
  const { gl, canvas, at } = made;
  if (canvas.width < w || canvas.height < h) {
    canvas.width = Math.max(canvas.width, w);
    canvas.height = Math.max(canvas.height, h);
  }
  gl.viewport(0, canvas.height - h, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);
  gl.uniform2f(at('sceneSize'), scene.width, scene.height);
  gl.uniform2f(at('origin'), lens.x, lens.y);
  gl.uniform2f(at('size'), lens.w, lens.h);
  gl.uniform1f(at('radius'), Math.min(lens.corner, lens.w / 2, lens.h / 2));
  gl.uniform1f(at('bend'), Math.max(lens.bend, 0.001));
  gl.uniform1f(at('amount'), lens.bend * lens.amount);
  gl.uniform1f(at('zoom'), lens.zoom);
  gl.uniform1f(at('rimWidth'), Math.max(1, 0.6 * dp * lens.rim));
  gl.uniform1f(at('rimBlur'), Math.max(0.3, 0.3 * dp * lens.rim * 0.57735));
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  out.drawImage(canvas, 0, 0, w, h, lens.x, lens.y, lens.w, lens.h);
}
