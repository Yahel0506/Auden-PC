import type { Rgb } from '@/lib/meshPalette';
import { MESH_TEX, type CoverMesh } from './coverMesh';

/** The player's drawn backdrops, one canvas for both, kept between openings so its shaders are built once. */

/** What Continuation looks like at one moment. Lengths are CSS pixels. */
export interface ContinuationFrame {
  shown: CoverMesh | null;
  incoming: CoverMesh | null;
  /** 0..1: how far [incoming] has come in over [shown]. */
  fade: number;
  /** Where the artwork's bottom edge is. */
  seam: number;
  /** 0..1: how far the lyrics or the queue have taken the backdrop over. */
  panel: number;
  /** The wave below the seam: null holds the colours still. */
  flow: { phase: number; strength: number } | null;
}

/** The four blobs of the classic mesh gradient at one moment. */
export interface BlobsFrame {
  base: Rgb;
  colours: readonly Rgb[];
  drift: number;
}

export interface BackdropRenderer {
  canvas: HTMLCanvasElement;
  continuation: (frame: ContinuationFrame) => void;
  blobs: (frame: BlobsFrame) => void;
  resize: (width: number, height: number) => void;
  /** False without WebGL: nothing flows there. */
  flows: boolean;
  dispose: () => void;
}

const FALLBACK: Rgb = [0x12, 0x12, 0x12];
/** The backing never needs more: there is no detail in it for a denser one to show. */
const MAX_SIDE = 1440;

// ArtworkMeshBackdrop.kt's own figures; the wave's length is its 1500 px on a phone of density 2.75.
const FLOW_REACH = 0.05;
const FLOW_RAMP = 0.34;
const FLOW_WAVELENGTH = 545;
const FLOW_VERTICAL = 0.55;
export const FLOW_SPEED = 0.75;
export const FLOW_STRENGTH = 0.8;
/**
 * A phone's artwork and what is under it are each about as tall as the screen is wide, and a window's are a fraction of
 * that: the pictures keep at least these proportions and are cropped to fit, or the colours would lie in flat bands.
 */
const COVER_TALL = 0.8;
const MESH_TALL = 0.55;
/** Where, down the artwork, the cover behind it starts turning into the row the colours go on from, and where it has. */
const COVER_HELD_FROM = 0.44;
const COVER_HELD_AT = 0.7;
const PANEL_SHADE = 0.32;
const PANEL_COVER_SPAN = 0.04;
const LIGHTEST = 0.44;
const DARK_TOP = 0.1;
const DARK_FOOT = 0.7;

const BLOB_ALPHA = 0.85;
const ANCHORS = [[0.2, 0.25], [0.8, 0.2], [0.75, 0.8], [0.25, 0.75]] as const;
const SPEEDS = [1, -0.7, 0.85, -1.15] as const;
/** The layer is drawn a third larger than the screen. */
const BLOB_SCALE = 1.3;
const BLOB_RADIUS = 0.62;

/** Where each blob's middle is, as shares of the screen. */
export function blobCentres(drift: number): [number, number][] {
  return ANCHORS.map(([x, y], i) => {
    const cx = x + 0.16 * Math.cos(drift * SPEEDS[i]! + i * 1.7);
    const cy = y + 0.16 * Math.sin(drift * SPEEDS[i]! * 0.9 + i * 2.3);
    return [0.5 + (cx - 0.5) * BLOB_SCALE, 0.5 + (cy - 0.5) * BLOB_SCALE];
  });
}

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';

/** Under one 8-bit step of noise: it breaks up the bands a long dark gradient shows. */
const NOISE = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec3 dithered(vec3 c) {
  return c + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 17.0) - 1.0) / 255.0;
}`;

const CONTINUATION = `
precision highp float;
uniform vec2 uRes;
uniform float uSeam, uPanel, uFade, uPhase, uStrength, uWave;
uniform sampler2D uImageA, uSoftA, uCoverA, uImageB, uSoftB, uCoverB;
${NOISE}
vec3 picture(sampler2D image, sampler2D soft, sampler2D cover, vec2 at, bool above, float behind) {
  vec3 sharp = texture2D(image, at).rgb;
  vec3 blurred = texture2D(soft, at).rgb;
  if (above) {
    float down = (uRes.y - gl_FragCoord.y) / max(uSeam, 1.0);
    vec3 c = texture2D(cover, vec2(at.x, 0.5 + (down - 0.5) * min(1.0, uSeam / (uRes.x * ${COVER_TALL})))).rgb;
    behind *= 1.0 - smoothstep(${COVER_HELD_FROM}, ${COVER_HELD_AT}, down);
    sharp = mix(sharp, c, behind);
    blurred = mix(blurred, c, behind);
  }
  return mix(sharp, blurred, uPanel);
}
void main() {
  float x = gl_FragCoord.x;
  float y = uRes.y - gl_FragCoord.y;
  float below = uRes.y - uSeam;
  float local = y - uSeam;
  bool above = local < 0.0;
  vec2 at = vec2(x / uRes.x, 0.5 / ${MESH_TEX}.0);
  if (!above) {
    // The wave: nothing at the seam, its full reach a third of the way down, so the cover's edge stays where it is.
    float reach = uRes.x * ${FLOW_REACH} * uStrength * smoothstep(0.0, 1.0, local / max(below * ${FLOW_RAMP}, 1.0));
    float along = local / uWave * 6.2831855;
    float dx = reach * sin(uPhase + along);
    float dy = reach * ${FLOW_VERTICAL} * cos(uPhase * 0.7 + along * 1.3);
    float middle = uRes.x / 2.0;
    at.x = (middle + (x - dx - middle) / (1.0 + 2.0 * reach / uRes.x)) / uRes.x;
    at.y = (local - dy) / (1.0 + 2.0 * reach * ${FLOW_VERTICAL} / below) / max(below, uRes.x * ${MESH_TALL});
  }
  float behind = clamp(1.0 - uPanel / ${PANEL_COVER_SPAN}, 0.0, 1.0);
  vec3 color = picture(uImageA, uSoftA, uCoverA, at, above, behind);
  if (uFade > 0.0) color = mix(color, picture(uImageB, uSoftB, uCoverB, at, above, behind), uFade);
  // A white cover would leave the white words and buttons over it unread: the lightest colours are brought down.
  float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
  if (light > ${LIGHTEST}) color *= (${LIGHTEST} + (light - ${LIGHTEST}) * 0.28) / light;
  color *= 1.0 - uPanel * ${PANEL_SHADE};
  color *= 1.0 - mix(${DARK_TOP}, ${DARK_FOOT}, clamp(local / below, 0.0, 1.0));
  gl_FragColor = vec4(dithered(color), 1.0);
}`;

const BLOBS = `
precision highp float;
uniform vec2 uRes;
uniform vec3 uBase;
uniform vec3 uCol[4];
uniform vec2 uCentre[4];
${NOISE}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float radius = max(uRes.x, uRes.y) * ${BLOB_RADIUS * BLOB_SCALE};
  vec3 color = uBase;
  for (int i = 0; i < 4; i++) {
    float t = clamp(distance(px, uCentre[i] * uRes) / radius, 0.0, 1.0);
    color = mix(color, uCol[i], ${BLOB_ALPHA} * (1.0 - t * t * t * (t * (t * 6.0 - 15.0) + 10.0)));
  }
  color *= 1.0 - mix(0.10, 0.38, px.y / uRes.y);
  gl_FragColor = vec4(dithered(color), 1.0);
}`;

const newCanvas = () => {
  const canvas = document.createElement('canvas');
  canvas.className = 'absolute inset-0 size-full';
  return canvas;
};

function backing(width: number, height: number): [number, number] {
  const scale = Math.min(window.devicePixelRatio || 1, 1, MAX_SIDE / Math.max(width, height, 1));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

function webgl(): BackdropRenderer | null {
  const canvas = newCanvas();
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const build = (fragment: string) => {
    const program = gl.createProgram();
    if (!program) return null;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    const known = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name));
      return known.get(name)!;
    };
    return { program, at };
  };
  const continuation = build(CONTINUATION);
  const blobs = build(BLOBS);
  if (!continuation || !blobs) return null;

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // Two covers of three pictures each: a cover is uploaded once, and stays where it is while it fades.
  const slots = [0, 1].map(() => ({
    mesh: null as CoverMesh | null,
    textures: [0, 1, 2].map(() => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) {
        gl.texParameteri(gl.TEXTURE_2D, name, value);
      }
      return texture;
    }),
  }));
  const slotFor = (mesh: CoverMesh, busy: CoverMesh | null) => {
    let slot = slots.find((s) => s.mesh === mesh);
    if (!slot) {
      slot = slots.find((s) => s.mesh === null || s.mesh !== busy)!;
      slot.mesh = mesh;
      [mesh.image, mesh.soft, mesh.cover].forEach((pixels, i) => {
        gl.bindTexture(gl.TEXTURE_2D, slot!.textures[i]!);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MESH_TEX, MESH_TEX, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(pixels.buffer));
      });
    }
    return slot;
  };
  const bind = (slot: (typeof slots)[number], first: number, names: string[]) =>
    names.forEach((name, i) => {
      gl.activeTexture(gl.TEXTURE0 + first + i);
      gl.bindTexture(gl.TEXTURE_2D, slot.textures[i]!);
      gl.uniform1i(continuation.at(name), first + i);
    });

  let cssWidth = 1;
  const clear = ([r, g, b]: Rgb) => {
    gl.clearColor(r / 255, g / 255, b / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };
  return {
    canvas,
    flows: true,
    resize(width, height) {
      cssWidth = Math.max(1, width);
      const [w, h] = backing(width, height);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    },
    continuation(frame) {
      if (!frame.shown) return clear(FALLBACK);
      const scale = canvas.width / cssWidth;
      const { at, program } = continuation;
      gl.useProgram(program);
      const a = slotFor(frame.shown, frame.incoming);
      const b = frame.incoming ? slotFor(frame.incoming, frame.shown) : a;
      bind(a, 0, ['uImageA', 'uSoftA', 'uCoverA']);
      bind(b, 3, ['uImageB', 'uSoftB', 'uCoverB']);
      gl.uniform2f(at('uRes'), canvas.width, canvas.height);
      gl.uniform1f(at('uSeam'), Math.min(canvas.height - 1, Math.max(0, frame.seam * scale)));
      gl.uniform1f(at('uPanel'), frame.panel);
      gl.uniform1f(at('uFade'), frame.incoming ? frame.fade : 0);
      gl.uniform1f(at('uPhase'), frame.flow?.phase ?? 0);
      gl.uniform1f(at('uStrength'), frame.flow?.strength ?? 0);
      gl.uniform1f(at('uWave'), FLOW_WAVELENGTH * scale);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    blobs(frame) {
      const { at, program } = blobs;
      gl.useProgram(program);
      gl.uniform2f(at('uRes'), canvas.width, canvas.height);
      gl.uniform3fv(at('uBase'), frame.base.map((v) => v / 255));
      gl.uniform3fv(at('uCol'), frame.colours.flatMap((c) => c.map((v) => v / 255)));
      gl.uniform2fv(at('uCentre'), blobCentres(frame.drift).flat());
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

/** Without WebGL: the same two pictures on a small canvas the browser stretches. */
function flat(): BackdropRenderer | null {
  const canvas = newCanvas();
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return null;
  const width = (canvas.width = 160);
  const height = (canvas.height = 100);
  let cssHeight = height;
  const css = ([r, g, b]: Rgb, a: number) => `rgb(${r | 0} ${g | 0} ${b | 0} / ${a})`;
  const fill = (style: string | CanvasGradient) => {
    context.fillStyle = style;
    context.fillRect(0, 0, width, height);
  };
  const shade = (from: number, top: number, foot: number) => {
    const gradient = context.createLinearGradient(0, from, 0, height);
    gradient.addColorStop(0, `rgb(0 0 0 / ${top})`);
    gradient.addColorStop(1, `rgb(0 0 0 / ${foot})`);
    fill(gradient);
  };
  const draw = (pixels: Uint8ClampedArray<ArrayBuffer>, y: number, h: number, alpha: number) => {
    if (h <= 0 || alpha <= 0) return;
    const small = document.createElement('canvas');
    small.width = small.height = MESH_TEX;
    small.getContext('2d')!.putImageData(new ImageData(pixels, MESH_TEX, MESH_TEX), 0, 0);
    context.globalAlpha = alpha;
    context.drawImage(small, 0, y, width, h);
    context.globalAlpha = 1;
  };
  return {
    canvas,
    flows: false,
    resize: (_, h) => (cssHeight = Math.max(1, h)),
    continuation(frame) {
      fill(css(FALLBACK, 1));
      const seam = (frame.seam / cssHeight) * height;
      const tall = Math.max(height - seam, width * MESH_TALL);
      for (const [mesh, alpha] of [[frame.shown, 1], [frame.incoming, frame.fade]] as const) {
        if (!mesh) continue;
        const behind = Math.max(seam, width * COVER_TALL);
        draw(mesh.cover, (seam - behind) / 2, behind, alpha);
        draw(mesh.image, seam, tall, alpha);
        draw(mesh.soft, seam, tall, alpha * frame.panel);
      }
      fill(`rgb(0 0 0 / ${frame.panel * PANEL_SHADE})`);
      shade(seam, DARK_TOP, DARK_FOOT);
    },
    blobs(frame) {
      fill(css(frame.base, 1));
      const radius = width * BLOB_RADIUS * BLOB_SCALE;
      blobCentres(frame.drift).forEach(([x, y], i) => {
        const gradient = context.createRadialGradient(x * width, y * height, 0, x * width, y * height, radius);
        for (let s = 0; s <= 8; s++) {
          const t = s / 8;
          gradient.addColorStop(t, css(frame.colours[i]!, BLOB_ALPHA * (1 - t * t * t * (t * (t * 6 - 15) + 10))));
        }
        fill(gradient);
      });
      shade(0, 0.1, 0.38);
    },
    dispose() {},
  };
}

let shared: BackdropRenderer | null = null;

export function backdropRenderer(): BackdropRenderer | null {
  shared ??= webgl() ?? flat();
  return shared;
}

/** The graphics context was lost: the next ask makes another. */
export function forgetBackdropRenderer(): void {
  shared = null;
}
