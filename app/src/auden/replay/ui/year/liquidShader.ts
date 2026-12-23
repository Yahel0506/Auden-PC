/**
 * The liquid chrome of the Replay Year backdrop: the phone's CHROME_AGSL (ReplayBackdropFilm.kt) as GLSL ES 1.00.
 * A dark studio with one strip light above and two coloured softboxes either side, over a pool of folded liquid.
 */

export const LIQUID_VERTEX = `
attribute vec2 corner;
void main() {
  gl_Position = vec4(corner, 0.0, 1.0);
}
`;

export const LIQUID_FRAGMENT = `
precision highp float;
uniform vec2 res;
uniform float ph;    // where the folds lie
uniform float lvl;   // how high the liquid is poured
uniform vec3 ca;     // the softbox on one side
uniform vec3 cb;     // and on the other
uniform vec4 rip;    // a ripple: x, y, age in seconds, strength
uniform float sw;    // the sway, an angle: a full turn is one loop

float surf(vec2 p) {
  float f = 13.0;
  float qx = p.x + 0.10 * sin(p.y * 4.0 + ph) + 0.014 * sin(sw + p.y * 3.0);
  float qy = p.y + 0.08 * cos(p.x * 3.5 - ph * 0.8) + 0.011 * cos(sw + p.x * 2.6);
  float rx = qx + 0.05 * sin(qy * f * 0.9 + 1.3 + 0.35 * sin(sw));
  float ry = qy + 0.05 * cos(qx * f * 0.8 + 2.1 + 0.30 * cos(2.0 * sw));
  float h = 0.6 * sin(rx * f * 0.7 + ry * f * 0.45) + 0.4 * sin(-rx * f * 0.35 + ry * f * 0.9 + 1.0);
  if (rip.w > 0.0) {
    float d = length(p - rip.xy);
    float w = d - rip.z * 0.75;
    h += rip.w * exp(-(w * w) / 0.010) * sin(w * 38.0);
  }
  return h;
}

float ss(float a, float b, float v) {
  float t = clamp((v - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

void main() {
  // Downwards from the top, as on the phone: the liquid lies in the lower part of the screen.
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / res.y;
  float e = 1.0 / res.y;
  float h = surf(p);
  float hx = (surf(p + vec2(e, 0.0)) - h) / e;
  float hy = (surf(p + vec2(0.0, e)) - h) / e;
  vec3 n = normalize(vec3(-hx * 0.08, -hy * 0.08, 1.0));
  float rx = n.x;
  float ry = n.y;

  float strip = exp(-((ry + 0.38) * (ry + 0.38)) / 0.0025) * ss(-0.7, -0.2, rx) * ss(0.7, 0.2, rx);
  float boxA = exp(-((rx + 0.42) * (rx + 0.42) / 0.03 + (ry - 0.05) * (ry - 0.05) / 0.10));
  float boxB = exp(-((rx - 0.42) * (rx - 0.42) / 0.03 + (ry + 0.05) * (ry + 0.05) / 0.10));
  float floorLight = ss(0.15, 0.6, ry) * 0.10;
  vec3 base = vec3(0.030, 0.030, 0.040);
  vec3 c = base * 0.4 + vec3(strip * 0.95) + ca * boxA + cb * boxB + floorLight * (ca + cb) * 0.5;
  float fres = 1.0 - n.z;
  c += vec3(fres * fres * 0.25);

  float mask = ss(lvl, lvl + 0.35, p.y);
  c = base + (c - base) * mask;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
