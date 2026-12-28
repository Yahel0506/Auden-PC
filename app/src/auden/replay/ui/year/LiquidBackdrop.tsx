import { useEffect, useRef, useState } from 'react';
import type { Rgb } from '@/lib/meshPalette';
import { LIQUID_FRAGMENT, LIQUID_VERTEX } from './liquidShader';
import { frameDue, lookOf, lookValues, stepSprings, swayAngle } from './yearMath';

/** The liquid is drawn at this height and scaled up by CSS: smooth, and cheap on an integrated GPU. */
export const POUR_HEIGHT = 270;
/** The frame cap. The liquid moves slowly; more would only cost the GPU. */
export const LIQUID_FPS = 30;

interface Props {
  /** The two lights of the card at rest, from the picture it shows: the look the liquid settles into. */
  glows: readonly [Rgb, Rgb];
  index: number;
  /** Whether the story is on screen, the document visible and the window focused. Nothing draws otherwise. */
  live: boolean;
  reduceMotion: boolean;
  className?: string;
}

/** The eight numbers the shader is driven by: phase, level, and the two softboxes' channels. */
const VALUES = 8;

export interface Gl {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
  uniforms: Record<'res' | 'sw' | 'ph' | 'lvl' | 'ca' | 'cb' | 'rip', WebGLUniformLocation | null>;
}

/** The simulation's state, kept off React: springs, the last drawn frame, and where the ripple started. */
interface Sim {
  values: number[];
  velocities: number[];
  last: number;
  ripple: number;
  /** Whether the ripple runs forward (even cards) or back (odd ones): the phone's two directions. */
  forward: boolean;
  size: { width: number; height: number };
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

/** The liquid's program on [canvas], or null when WebGL is not there or the shader will not build. */
export function createLiquidGl(canvas: HTMLCanvasElement): Gl | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' });
  } catch {
    return null;
  }
  if (!gl) return null;
  const vertex = compile(gl, gl.VERTEX_SHADER, LIQUID_VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, LIQUID_FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  const buffer = gl.createBuffer();
  if (!buffer) return null;
  // One triangle that covers the whole clip space.
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.useProgram(program);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  return {
    gl,
    program,
    buffer,
    uniforms: { res: at('res'), sw: at('sw'), ph: at('ph'), lvl: at('lvl'), ca: at('ca'), cb: at('cb'), rip: at('rip') },
  };
}

/** One frame of the liquid over the whole of its canvas: the shader's uniforms, then one triangle. */
function paintLiquid({ gl, program, uniforms }: Gl, v: readonly number[], sway: number, forward: boolean, age: number, strength: number): void {
  const { width, height } = gl.canvas;
  gl.viewport(0, 0, width, height);
  gl.useProgram(program);
  gl.uniform2f(uniforms.res, width, height);
  gl.uniform1f(uniforms.sw, sway);
  gl.uniform1f(uniforms.ph, v[0]!);
  gl.uniform1f(uniforms.lvl, v[1]!);
  gl.uniform3f(uniforms.ca, v[2]!, v[3]!, v[4]!);
  gl.uniform3f(uniforms.cb, v[5]!, v[6]!, v[7]!);
  gl.uniform4f(uniforms.rip, (width / height) * 0.5, forward ? 1.05 : 0.3, age, strength);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/** A card's liquid at rest, in a 9:16 picture's shape; null without WebGL. */
export function liquidStill(glows: Props['glows'], index: number): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 960;
  const g = createLiquidGl(canvas);
  if (!g) return null;
  paintLiquid(g, lookValues(lookOf(glows, index)), 0, index % 2 === 0, 0, 0);
  // Kept as a plain picture: the drawing buffer is gone once this task is over.
  const still = document.createElement('canvas');
  still.width = canvas.width;
  still.height = canvas.height;
  still.getContext('2d')?.drawImage(canvas, 0, 0);
  disposeLiquidGl(g);
  return still;
}

export function disposeLiquidGl(g: Gl): void {
  g.gl.deleteProgram(g.program);
  g.gl.deleteBuffer(g.buffer);
  g.gl.getExtension('WEBGL_lose_context')?.loseContext();
}

/** The same colours as the liquid's, as a CSS gradient, for a machine with no WebGL. */
export function fallbackBackground(values: readonly number[]): string {
  const rgba = (r: number, g: number, b: number, a: number) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
  const a = rgba(values[2]!, values[3]!, values[4]!, 0.55);
  const b = rgba(values[5]!, values[6]!, values[7]!, 0.5);
  return `radial-gradient(60% 80% at 22% 100%, ${a}, transparent 70%), radial-gradient(60% 80% at 78% 100%, ${b}, transparent 70%), #030304`;
}

/**
 * The liquid chrome behind the story: one WebGL canvas at low resolution, drawn at a capped frame rate while the
 * story is live, a single still frame otherwise and under reduced motion. Changing card springs the liquid into the
 * card's colours. Without WebGL it is a CSS gradient of the same two colours.
 */
export function LiquidBackdrop({ glows, index, live, reduceMotion, className }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glRef = useRef<Gl | null>(null);
  const [fallback, setFallback] = useState(false);
  const [target, setTarget] = useState(() => lookValues(lookOf(glows, index)));
  const targetRef = useRef(target);
  const simRef = useRef<Sim>({
    values: [...target],
    velocities: new Array<number>(VALUES).fill(0),
    last: 0,
    ripple: -1e9,
    forward: index % 2 === 0,
    size: { width: 0, height: 0 },
  });
  const reduceRef = useRef(reduceMotion);
  reduceRef.current = reduceMotion;
  const liveRef = useRef(live);
  liveRef.current = live;

  // The card's look, as a plain array the shader reads; it only changes when the card does.
  const look = lookValues(lookOf(glows, index));
  const lookKey = look.join(',');
  useEffect(() => {
    setTarget(look);
    targetRef.current = look;
    const sim = simRef.current;
    // A new card ripples the liquid, forward for one card and back for the next.
    sim.ripple = performance.now();
    sim.forward = index % 2 === 0;
    // Without the spring (reduced motion, or the story not live) the look is set at once.
    if (reduceRef.current || !liveRef.current) sim.values = [...look];
    paintNow();
  }, [lookKey]);

  // Creating the program once, and releasing it on unmount.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = createLiquidGl(canvas);
    if (!g) {
      setFallback(true);
      return;
    }
    glRef.current = g;
    paintNow();
    const onLost = (event: Event) => {
      event.preventDefault();
      setFallback(true);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      disposeLiquidGl(g);
      glRef.current = null;
    };
  }, []);

  // The canvas follows the window's aspect at a fixed low height.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const aspect = wrap.clientWidth > 0 && wrap.clientHeight > 0 ? wrap.clientWidth / wrap.clientHeight : 16 / 9;
      const width = Math.min(Math.max(Math.round(POUR_HEIGHT * aspect), POUR_HEIGHT / 2), POUR_HEIGHT * 4);
      const sim = simRef.current;
      if (sim.size.width === width && sim.size.height === POUR_HEIGHT) return;
      sim.size = { width, height: POUR_HEIGHT };
      canvas.width = width;
      canvas.height = POUR_HEIGHT;
      paintNow();
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  // The loop: only while live and not under reduced motion. Otherwise nothing is scheduled.
  useEffect(() => {
    if (!live || reduceMotion) return;
    let frame = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const sim = simRef.current;
      if (!frameDue(now, sim.last, LIQUID_FPS)) return;
      const dt = sim.last ? (now - sim.last) / 1000 : 1 / LIQUID_FPS;
      stepSprings(sim.values, sim.velocities, targetRef.current, dt);
      draw(now, false);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [live, reduceMotion]);

  // Draws [sim] at [now].
  function draw(now: number, still: boolean): void {
    const g = glRef.current;
    const sim = simRef.current;
    if (!g) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width === 0 || canvas.height === 0) return;
    const age = (now - sim.ripple) / 1000;
    paintLiquid(g, sim.values, still || reduceRef.current ? 0 : swayAngle(now), sim.forward, Math.max(age, 0), age >= 0 && age < 1.6 ? 0.55 * (1 - age / 1.6) : 0);
    sim.last = now;
  }

  // A single still frame at the current look, for reduced motion and for a story that is not live.
  function paintNow(): void {
    if (!glRef.current) return;
    draw(performance.now(), true);
  }

  if (fallback) {
    return (
      <div ref={wrapRef} className={className} aria-hidden="true">
        <div data-testid="liquid-fallback" className="absolute inset-0" style={{ background: fallbackBackground(target) }} />
        <canvas ref={canvasRef} className="hidden" />
      </div>
    );
  }
  return (
    <div ref={wrapRef} className={className} aria-hidden="true">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" data-testid="liquid-canvas" />
    </div>
  );
}
