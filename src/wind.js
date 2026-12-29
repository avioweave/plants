// Wind: one small state object shared by every AvioWeave scenery library, plus the sway function (JS and GLSL
// versions agree) used by the walking meshes, the near cards and the floating seeds. Pure: no three.js.
//
// Wind state: { speed, direction, gustiness } - the same object AvioWeave Trees' Wind uses (a Trees Wind instance
// can be passed as is; its turbulence is ignored here):
//   speed      m/s, sustained, about 10 m above ground (like a weather report); plants feel less near the ground:
//              GROUND_WIND (0.57, log wind profile with 5 cm roughness: ln(1/0.05) / ln(10/0.05), an estimate)
//   direction  compass degrees the wind blows FROM (0 = from the north, 270 = from the west), like a METAR
//   gustiness  0 (steady) .. 1 (strong gusts sweeping across the field)
// Coordinates: +x east, -z north, +y up (the same as Trees' Forest: e = +x, n = -z).

const KT = 0.514444;
/**
 * Beaufort force 0-12 (NWS Miami "Beaufort Wind Scale" table, knots, converted to m/s). speed is a typical value
 * inside the band; land: the NWS description for use on land.
 */
export const BEAUFORT = [
  { force: 0, name: 'Calm', kt: [0, 1], land: 'smoke rises vertically' },
  { force: 1, name: 'Light air', kt: [1, 3], land: 'smoke drifts, wind vanes still' },
  { force: 2, name: 'Light breeze', kt: [4, 6], land: 'wind felt on face; leaves rustle' },
  { force: 3, name: 'Gentle breeze', kt: [7, 10], land: 'leaves and small twigs in constant motion' },
  { force: 4, name: 'Moderate breeze', kt: [11, 16], land: 'raises dust and loose paper; small branches move' },
  { force: 5, name: 'Fresh breeze', kt: [17, 21], land: 'small trees in leaf begin to sway' },
  { force: 6, name: 'Strong breeze', kt: [22, 27], land: 'large branches in motion' },
  { force: 7, name: 'Near gale', kt: [28, 33], land: 'whole trees in motion' },
  { force: 8, name: 'Gale', kt: [34, 40], land: 'breaks twigs off trees' },
  { force: 9, name: 'Severe gale', kt: [41, 47], land: 'slight structural damage' },
  { force: 10, name: 'Storm', kt: [48, 55], land: 'trees uprooted' },
  { force: 11, name: 'Violent storm', kt: [56, 63], land: 'widespread damage' },
  { force: 12, name: 'Hurricane force', kt: [64, 80], land: 'devastation' },
].map((b) => ({ ...b, ms: [b.kt[0] * KT, b.kt[1] * KT], speed: ((b.kt[0] + b.kt[1]) / 2) * KT }));

/** Wind state for a Beaufort force (0-12): speed in the middle of the band, gustiness rising with force. */
export function beaufortWind(force, direction = 270) {
  const b = BEAUFORT[Math.max(0, Math.min(12, Math.round(force)))];
  return { speed: b.speed, direction, gustiness: Math.min(1, 0.15 + b.force * 0.07) };
}

/** Beaufort force for a speed in m/s. */
export function beaufortForce(speed) {
  const kt = speed / KT;
  for (let i = 12; i >= 0; i--) if (kt >= BEAUFORT[i].kt[0]) return i;
  return 0;
}

export const DEFAULT_WIND = { speed: 3, direction: 270, gustiness: 0.35 };

/** Fill in a partial wind state. */
export function normalizeWind(w = {}) {
  return {
    speed: Math.max(0, +(w.speed ?? DEFAULT_WIND.speed)),
    direction: ((+(w.direction ?? DEFAULT_WIND.direction) % 360) + 360) % 360,
    gustiness: Math.max(0, Math.min(1, +(w.gustiness ?? DEFAULT_WIND.gustiness))),
  };
}

/** Unit vector the wind blows TOWARD, as [x, z]. */
export function downwind(direction) {
  const a = ((direction + 180) * Math.PI) / 180;
  return [Math.sin(a), -Math.cos(a)];
}

/** Share of the 10 m wind speed a plant about 1 m tall feels (log profile, 5 cm roughness; estimate). */
export const GROUND_WIND = 0.57;

/** Lean angle (radians) of a fully flexible stem tip in a steady wind (10 m speed); saturates near 0.9 rad in a gale. */
export function windLean(speed) {
  const u = speed * GROUND_WIND;
  return 0.02 + 0.88 * (1 - Math.exp(-(u * u) / 60));
}

/** Packed uniforms for the shaders: [downwind x, downwind z, lean, gustiness] and speed. */
export function windUniforms(w) {
  const n = normalizeWind(w);
  const [dx, dz] = downwind(n.direction);
  return { vec: [dx, dz, windLean(n.speed), n.gustiness], speed: n.speed * GROUND_WIND };
}

/**
 * Sway of one point (the same math as WIND_GLSL).
 *  wind: wind state; t: seconds; x, z: world position of the plant base (m); y: height of the point above the base
 *  (m); bend: 0 (rigid base) .. 1 (free tip); flutter: 0..1 (leaves, petals); phase: per-plant random 0..1
 * Returns [dx, dy, dz] in meters (world).
 */
export function windSway(wind, t, x, z, y, bend = 1, flutter = 0, phase = 0) {
  const { vec, speed } = windUniforms(wind);
  const [dx, dz, lean, gusty] = vec;
  const along = x * dx + z * dz, across = -x * dz + z * dx;
  const g1 = 0.5 + 0.5 * Math.sin(along * 0.3 - t * (1.2 + 0.15 * speed));
  const g2 = 0.5 + 0.5 * Math.sin(across * 0.21 + t * 0.43 + 1.7);
  const gf = 1 - gusty + gusty * (g1 * 0.75 + g2 * 0.25) * 1.6;
  const osc = Math.sin(t * (1.7 + 0.08 * speed) + phase * 6.2831853) * (0.12 + 0.25 * gusty) * lean;
  const a = (lean * gf + osc) * bend;
  const fl = Math.sin(t * 9.0 + phase * 31.0 + along * 2.0) * 0.015 * flutter * Math.min(1, speed / 6);
  const s = Math.sin(a) * y, dy = -(1 - Math.cos(a)) * y;
  return [dx * s - dz * fl, dy + fl * 0.5, dz * s + dx * fl];
}

/**
 * GLSL for the vertex shader. Declares the uniforms uWind (vec4: downwind x, z, lean, gustiness), uWindSpeed and
 * uTime, and plantSway(localPos, bend, flutter, worldBase, phase, localDownwind) returning the displaced local
 * position. Bases are clamped before every non-integer power; no derivatives (vertex stage).
 */
export const WIND_GLSL = /* glsl */`
uniform vec4 uWind;
uniform float uWindSpeed;
uniform float uTime;
vec3 plantSway(vec3 p, float bend, float flutter, vec2 base, float phase, vec3 ld) {
  float along = dot(base, uWind.xy);
  float across = -base.x * uWind.y + base.y * uWind.x;
  float g1 = 0.5 + 0.5 * sin(along * 0.3 - uTime * (1.2 + 0.15 * uWindSpeed));
  float g2 = 0.5 + 0.5 * sin(across * 0.21 + uTime * 0.43 + 1.7);
  float gf = 1.0 - uWind.w + uWind.w * (g1 * 0.75 + g2 * 0.25) * 1.6;
  float osc = sin(uTime * (1.7 + 0.08 * uWindSpeed) + phase * 6.2831853) * (0.12 + 0.25 * uWind.w) * uWind.z;
  float a = (uWind.z * gf + osc) * bend;
  float fl = sin(uTime * 9.0 + phase * 31.0 + along * 2.0) * 0.015 * flutter * min(1.0, uWindSpeed / 6.0);
  float y = max(p.y, 0.0);
  vec3 side = normalize(vec3(-ld.z, 0.0, ld.x) + vec3(1e-5));
  p += ld * (sin(a) * y) + vec3(0.0, -(1.0 - cos(a)) * y + fl * 0.5, 0.0) + side * fl;
  return p;
}
`;
