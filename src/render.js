// three.js layer for single plants: geometry from the pure generator, the walking-tier material with wind sway,
// the card material for the near tier, and createPlant() for one plant in a scene.

import * as THREE from 'three';
import { getSpecies, SPECIES_TABLE } from './species.js';
import { generatePlant, plantSize } from './generator.js';
import { plantState, resolveDay, resolveSnow } from './phenology.js';
import { WIND_GLSL, windUniforms, normalizeWind } from './wind.js';

const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** BufferGeometry from generatePlant() output (colors converted to linear light). */
export function plantGeometry(gen) {
  const g = new THREE.BufferGeometry();
  const col = new Float32Array(gen.color.length);
  for (let i = 0; i < col.length; i++) col[i] = s2l(gen.color[i]);
  g.setAttribute('position', new THREE.BufferAttribute(gen.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(gen.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aFlex', new THREE.BufferAttribute(gen.flex, 2));
  g.computeBoundingSphere();
  g.userData = { tris: gen.tris, height: gen.height, radius: gen.radius };
  return g;
}

/** Shared wind/time uniforms; one object per field (or per scene) so every material sways together. */
export function makeWindUniforms(wind) {
  const u = { uWind: { value: new THREE.Vector4() }, uWindSpeed: { value: 0 }, uTime: { value: 0 }, uTranslucency: { value: 0.45 } };
  setWindUniforms(u, wind);
  return u;
}
export function setWindUniforms(u, wind) {
  const w = windUniforms(normalizeWind(wind));
  u.uWind.value.set(w.vec[0], w.vec[1], w.vec[2], w.vec[3]);
  u.uWindSpeed.value = w.speed;
}

// vertex shader chunk shared by both materials: local downwind direction and the per-plant phase from the
// instance matrix, then plantSway()
// light through thin leaves and petals: the sun behind a leaf lights it (Lewis: sunlit leaves glow when back-lit),
// plus a little ambient so undersides never go black
const TRANSLUCENT_FRAGMENT = /* glsl */`
#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  float plantTr = max(0.0, -dot(normal, directionalLights[0].direction));
  reflectedLight.directDiffuse += directionalLights[0].color * (plantTr * uTranslucency) * BRDF_Lambert(diffuseColor.rgb);
#endif
  reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.04;
`;

const SWAY_VERTEX = /* glsl */`
  vec4 plantBase4 = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec3 plantLd = normalize(transpose(mat3(instanceMatrix)) * vec3(uWind.x, 0.0, uWind.y) + vec3(1e-5));
  float plantPhase = fract(sin(dot(plantBase4.xz, vec2(12.9898, 78.233))) * 43758.5453);
`;

/**
 * Walking-tier material: vertex colors, double sided, wind sway from the aFlex attribute (bend, flutter).
 * uniforms: makeWindUniforms() result (shared). Lambert keeps it cheap; plants are matte.
 */
export function makePlantMaterial(uniforms) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTranslucency;').replace('#include <lights_fragment_end>', TRANSLUCENT_FRAGMENT);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aFlex;\n${WIND_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY_VERTEX}\n  transformed = plantSway(transformed, aFlex.x, aFlex.y, plantBase4.xz, plantPhase, plantLd);`);
  };
  m.customProgramCacheKey = () => 'avioweave-plants-walk-2';
  return m;
}

/** Near-tier card material: atlas map, alpha test, the same sway with bend from the card's height (uv.y). */
export function makeCardMaterial(uniforms, map) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTranslucency;').replace('#include <lights_fragment_end>', TRANSLUCENT_FRAGMENT);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 iCell;\nattribute float aView;\n${WIND_GLSL}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n  vMapUv = iCell.xy + vec2(aView * iCell.w, 0.0) + uv * iCell.z;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY_VERTEX}\n  float cb = aView > 0.5 ? 0.35 : uv.y * sqrt(max(uv.y, 0.0));\n  vec3 cardP0 = transformed;\n  transformed = plantSway(transformed, cb, 0.3 * uv.y, plantBase4.xz, plantPhase, plantLd);\n  // cards are scaled (width, height, width): keep the sway in meters of height\n  float cardAspect = length(instanceMatrix[1].xyz) / max(1e-4, length(instanceMatrix[0].xyz));\n  transformed.xz = cardP0.xz + (transformed.xz - cardP0.xz) * cardAspect;`);
  };
  m.customProgramCacheKey = () => 'avioweave-plants-card-3';
  return m;
}

/**
 * Near-tier card: two crossed vertical quads (side view) plus one horizontal quad at 55% of the height (top view,
 * so cards read from the air). 1 x 1, base at y = 0. aView: 0 side, 1 top. Normals tilt up so cards light like a
 * soft mound.
 */
export function cardGeometry() {
  const p = [], n = [], uv = [], view = [];
  const quad = (ax, az) => {
    const nx = -az * 0.6, nz = ax * 0.6;
    const v = [[-0.5 * ax, 0, -0.5 * az, 0, 0], [0.5 * ax, 0, 0.5 * az, 1, 0], [0.5 * ax, 1, 0.5 * az, 1, 1], [-0.5 * ax, 1, -0.5 * az, 0, 1]];
    for (const i of [0, 1, 2, 0, 2, 3]) { p.push(v[i][0], v[i][1], v[i][2]); n.push(nx, 0.8, nz); uv.push(v[i][3], v[i][4]); view.push(0); }
  };
  quad(1, 0); quad(0, 1);
  const y = 0.55;
  const v = [[-0.5, y, 0.5, 0, 0], [0.5, y, 0.5, 1, 0], [0.5, y, -0.5, 1, 1], [-0.5, y, -0.5, 0, 1]];
  for (const i of [0, 1, 2, 0, 2, 3]) { p.push(v[i][0], v[i][1], v[i][2]); n.push(0, 1, 0); uv.push(v[i][3], v[i][4]); view.push(1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aView', new THREE.Float32BufferAttribute(view, 1));
  return g;
}

/**
 * One plant as an InstancedMesh (1 instance) at the origin.
 *  species (key or entry), seed (variant), date | dayOfYear | season, zone, latitude, elevation, height, spread,
 *  climb (vines), snow, u (phenology jitter, default 0.5), wind (state; or pass uniforms), uniforms (shared)
 * The mesh's userData has { species, state, tris }. Call mesh.userData.update(t) or set uniforms.uTime yourself.
 */
export function createPlant(o = {}) {
  const sp = getSpecies(o.species ?? 'black_eyed_susan', o.table || SPECIES_TABLE);
  if (!sp) throw new Error('avioweave-plants: unknown species ' + o.species);
  const doy = resolveDay(o.dayOfYear ?? o.date ?? o.season ?? o);
  const st = plantState(sp, doy, o.elevation ?? 200, o.u ?? 0.5, o.table || SPECIES_TABLE, { zone: o.zone, latitude: o.latitude });
  const gen = generatePlant(sp, { seed: o.seed ?? 0, state: st, height: o.height, spread: o.spread, climb: o.climb, snow: o.snow ?? resolveSnow(o.season ?? o.date) });
  const geo = plantGeometry(gen);
  const uniforms = o.uniforms || makeWindUniforms(o.wind);
  const mesh = new THREE.InstancedMesh(geo, makePlantMaterial(uniforms), 1);
  mesh.setMatrixAt(0, new THREE.Matrix4());
  mesh.computeBoundingSphere();
  mesh.frustumCulled = false;
  mesh.name = `plant:${sp.key}`;
  mesh.userData = { species: sp.key, state: st, tris: gen.tris, height: gen.height, radius: gen.radius, size: plantSize(sp, o.seed ?? 0), uniforms };
  return mesh;
}
