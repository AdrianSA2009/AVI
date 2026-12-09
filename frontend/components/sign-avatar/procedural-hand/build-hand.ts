import * as THREE from "three";
import { chainLocalRotations } from "./chain";
import { createSkinBumpTexture } from "./skin-texture";

/**
 * A right hand built from code (units: cm). Rest pose: palm toward -Z, fingers along +Y, thumb
 * toward +X, back of the hand at +Z. That is the same frame the fingerspelling data is stored in
 * (X pinky->index, Y wrist->middle knuckle, Z = X x Y).
 *
 * One skinned mesh (palm, forearm stub, five lofted finger tubes) is weighted onto 16 bones named
 * like the rig the player expects ("RightHand", "RightHandIndex1" ...). Joints blend between
 * neighbouring bones so the skin bends smoothly instead of showing sphere seams.
 */

export const PROCEDURAL_HAND_URL = "procedural:hand";

type Vec3 = [number, number, number];

interface FingerSpec {
  name: string;
  base: Vec3; // knuckle (MCP joint) relative to the wrist
  lengths: Vec3; // proximal, middle, distal phalanx
  radius: number;
}

const FINGERS: FingerSpec[] = [
  { name: "Index", base: [1.9, 9.0, 0.3], lengths: [4.1, 2.4, 2.0], radius: 0.97 },
  { name: "Middle", base: [0, 9.3, 0.3], lengths: [4.5, 2.8, 2.1], radius: 1.0 },
  { name: "Ring", base: [-1.9, 8.9, 0.3], lengths: [4.2, 2.6, 2.0], radius: 0.94 },
  { name: "Pinky", base: [-3.75, 8.1, 0.2], lengths: [3.3, 1.9, 1.8], radius: 0.82 },
];

const THUMB = {
  base: [2.6, 2.2, -0.7] as Vec3, // carpometacarpal joint
  lengths: [4.6, 3.3, 2.7] as Vec3,
  restDirections: [new THREE.Vector3(0.42, 0.87, -0.26), new THREE.Vector3(0.5, 0.83, -0.22), new THREE.Vector3(0.45, 0.88, -0.14)],
};

/**
 * The thumb is turned about its own axis so its nail faces sideways (toward +X, the thumb side)
 * rather than the back of the hand, as on a real hand.
 */
export const THUMB_ROLL = (70 * Math.PI) / 180;

export const HAND_SIZE = { length: 18.7, centerY: 8.5 };

/**
 * Show the hand as its mirror image. The hand is built with the thumb on +X and the palm toward -Z, so
 * with the palm facing the camera the thumb is on the viewer's left. Webcam photos of a real right hand
 * show it on the right; set this to true to match them (orientations in poses.ts are tuned for false).
 */
export const MIRROR_HAND = false;

/** Bone that orients the whole hand; poses set its rotation to show a sign from another side. */
export const HAND_PIVOT_BONE = "RightHandPivot";

const FINGER_SIDES = 20;
const PALM_SIDES = 48;
const FLAT = 0.9; // finger cross-section: thickness / width
const SKIN = new THREE.Color("#efc3a6");
const SKIN_TIP = new THREE.Color("#ef9f95");
const SKIN_KNUCKLE = new THREE.Color("#d79c7f");
const SKIN_PALM = new THREE.Color("#f2c0ab");

const BONE = {
  wrist: 0,
  thumb: [1, 2, 3],
  fingers: { Index: [4, 5, 6], Middle: [7, 8, 9], Ring: [10, 11, 12], Pinky: [13, 14, 15] },
  forearm: 16,
} as const;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smoothstep = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
const gauss = (x: number) => Math.exp(-x * x);
const signedPow = (t: number, p: number) => Math.sign(t) * Math.abs(t) ** p;

/** Cosine-eased interpolation through [x, value] control points. */
function curve(points: Array<[number, number]>, x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i += 1) {
    if (x <= points[i][0]) {
      const [x0, v0] = points[i - 1];
      const [x1, v1] = points[i];
      return v0 + (v1 - v0) * smoothstep((x - x0) / (x1 - x0));
    }
  }
  return points[points.length - 1][1];
}

class MeshBuilder {
  positions: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  skinIndices: number[] = [];
  skinWeights: number[] = [];
  indices: number[] = [];

  get vertexCount() {
    return this.positions.length / 3;
  }

  vertex(position: THREE.Vector3, uv: [number, number], color: THREE.Color, influences: Array<[number, number]>) {
    const used = influences.filter(([, weight]) => weight > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = used.reduce((sum, [, weight]) => sum + weight, 0) || 1;
    this.positions.push(position.x, position.y, position.z);
    this.uvs.push(uv[0], uv[1]);
    this.colors.push(color.r, color.g, color.b);
    for (let slot = 0; slot < 4; slot += 1) {
      this.skinIndices.push(used[slot]?.[0] ?? 0);
      this.skinWeights.push((used[slot]?.[1] ?? 0) / total);
    }
  }

  /** Connect two consecutive rings of `sides` vertices, outward-facing for rings along +Y. */
  bridge(ringA: number, ringB: number, sides: number) {
    for (let j = 0; j < sides; j += 1) {
      const next = (j + 1) % sides;
      const a = ringA + j;
      const b = ringB + j;
      const c = ringA + next;
      const d = ringB + next;
      this.indices.push(a, b, c, c, b, d);
    }
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.skinIndices, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.skinWeights, 4));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}

interface TubeSpec {
  start: THREE.Vector3;
  directions: THREE.Vector3[];
  lengths: Vec3;
  radii: Array<[number, number]>; // [s, radius] along the tube, s = 0 at the first joint
  extend: number; // how far the tube continues backwards into the palm
  bones: [number, number, number, number]; // [bone before the first joint, segment 1, 2, 3]
  preBlend: [number, number]; // [center, half width] of the weight blend into the first segment
  jointBlend: number;
  dorsal?: THREE.Vector3; // direction the "top" (nail side) of the tube faces; defaults to +Z
}

/** Lofts an elliptical tube along a polyline of three segments, rounded at the fingertip. */
function addTube(builder: MeshBuilder, spec: TubeSpec) {
  const { directions, lengths, bones } = spec;
  const joints = [0, lengths[0], lengths[0] + lengths[1], lengths[0] + lengths[1] + lengths[2]];
  const total = joints[3];
  const corners = [spec.start.clone()];
  directions.forEach((direction, k) => corners.push(corners[k].clone().addScaledVector(direction, lengths[k])));
  const radiusBase = (s: number) => curve(spec.radii, s);
  const cap = radiusBase(total) * 1.05;

  const samples: number[] = [];
  for (let s = -spec.extend; s < total - cap; s += 0.25) samples.push(s);
  for (let i = 0; i <= 8; i += 1) samples.push(total - cap + (cap * i) / 8);

  const reference = spec.dorsal ?? new THREE.Vector3(0, 0, 1);
  const first = builder.vertexCount;
  samples.forEach((s) => {
    const segment = s < joints[1] ? 0 : s < joints[2] ? 1 : 2;
    const center = corners[segment].clone().addScaledVector(directions[segment], s - joints[segment]);
    const tangent = directions[segment];
    const lateral = new THREE.Vector3().crossVectors(tangent, reference).normalize();
    const dorsal = new THREE.Vector3().crossVectors(lateral, tangent);

    let radius = radiusBase(s) * (1 + 0.07 * gauss((s - joints[1]) / 0.45) + 0.04 * gauss((s - joints[2]) / 0.4));
    if (s > total - cap) radius *= Math.sqrt(Math.max(0, 1 - ((s - (total - cap)) / cap) ** 2));

    const along = (s - joints[segment]) / lengths[segment];
    const v = segment + along + 0.5;
    const tipPink = smoothstep((s - (total - 1.8)) / 1.8);
    const knuckle = gauss((s - joints[1]) / 0.6) + gauss((s - joints[2]) / 0.5);

    // Skin weights: blend before/after each joint
    const wMcp = smoothstep((s - (spec.preBlend[0] - spec.preBlend[1])) / (2 * spec.preBlend[1]));
    const wPip = smoothstep((s - (joints[1] - spec.jointBlend)) / (2 * spec.jointBlend));
    const wDip = smoothstep((s - (joints[2] - spec.jointBlend)) / (2 * spec.jointBlend));
    const influences: Array<[number, number]> = [
      [bones[0], 1 - wMcp],
      [bones[1], wMcp * (1 - wPip)],
      [bones[2], wMcp * wPip * (1 - wDip)],
      [bones[3], wMcp * wPip * wDip],
    ];

    for (let j = 0; j < FINGER_SIDES; j += 1) {
      const angle = (j / FINGER_SIDES) * Math.PI * 2;
      const sin = Math.sin(angle);
      const position = center
        .clone()
        .addScaledVector(lateral, radius * Math.cos(angle))
        .addScaledVector(dorsal, radius * FLAT * sin);
      const color = SKIN.clone()
        .lerp(SKIN_TIP, tipPink * 0.55 + Math.max(0, -sin) * 0.12)
        .lerp(SKIN_KNUCKLE, Math.min(1, knuckle) * Math.max(0, sin) * 0.5);
      builder.vertex(position, [j / FINGER_SIDES, v], color, influences);
    }
  });
  for (let i = 0; i < samples.length - 1; i += 1) builder.bridge(first + i * FINGER_SIDES, first + (i + 1) * FINGER_SIDES, FINGER_SIDES);
}

function addPalm(builder: MeshBuilder, thumbBase: THREE.Vector3) {
  // pinky-side edge, thumb-side edge and half thickness along the palm (y = wrist is 0)
  const left: Array<[number, number]> = [[-10.5, -3.0], [-3, -2.8], [0, -2.9], [3, -3.5], [6, -4.1], [9, -4.6], [9.7, -4.5]];
  const right: Array<[number, number]> = [[-10.5, 3.0], [-3, 2.9], [0, 3.2], [2.5, 4.5], [5, 3.7], [8, 3.0], [9.7, 2.8]];
  // The top edge of the palm follows the knuckle arch (pinky side lowest) so webs end under the fingers
  const topEdge: Array<[number, number]> = [[-4.6, 8.3], [-1.9, 9.7], [0, 10.2], [1.9, 9.9], [3, 9.2]];
  const thickness: Array<[number, number]> = [[-10.5, 1.6], [0, 1.45], [3, 1.75], [6, 1.6], [9, 1.45], [9.7, 1.4]];

  const rows: Array<{ y: number; widthScale: number; thicknessScale: number }> = [];
  for (let k = 6; k >= 1; k -= 1) {
    const u = k / 6;
    rows.push({ y: -10.5 - 0.14 * k, widthScale: 1 - 0.12 * u * u, thicknessScale: Math.sqrt(1 - u * u) });
  }
  for (let y = -10.5; y < 9.7; y += 0.3) rows.push({ y, widthScale: 1, thicknessScale: 1 });
  for (let k = 0; k <= 6; k += 1) {
    const u = k / 6;
    rows.push({ y: 9.7 + 0.12 * k, widthScale: 1 - 0.12 * u * u, thicknessScale: Math.sqrt(1 - u * u) });
  }

  const first = builder.vertexCount;
  rows.forEach(({ y, widthScale, thicknessScale }) => {
    const yc = Math.min(Math.max(y, -10.5), 9.7);
    const edgeLeft = curve(left, yc);
    const edgeRight = curve(right, yc);
    const center = (edgeLeft + edgeRight) / 2;
    const halfWidth = ((edgeRight - edgeLeft) / 2) * widthScale;
    const halfThickness = curve(thickness, yc) * thicknessScale;

    for (let j = 0; j < PALM_SIDES; j += 1) {
      const angle = (j / PALM_SIDES) * Math.PI * 2;
      const x = center + halfWidth * signedPow(Math.cos(angle), 0.72);
      let z = halfThickness * signedPow(Math.sin(angle), 0.72);
      if (z < 0) {
        // thenar and hypothenar pads on the palm side, slight arch on the back
        const pads = 1.0 * gauss((y - 3) / 2) * gauss((x - 2.2) / 1.6) + 0.55 * gauss((y - 4) / 2.4) * gauss((x + 2.4) / 1.3);
        z -= pads * (-z / (halfThickness || 1));
      } else {
        z += 0.25 * (1 - ((x - center) / (halfWidth || 1)) ** 2) * thicknessScale;
      }
      const warpFrom = 6.5;
      const warpedY = y <= warpFrom ? y : warpFrom + (y - warpFrom) * ((curve(topEdge, x) - warpFrom) / (10.4 - warpFrom));
      const position = new THREE.Vector3(x, warpedY, z);
      const toThumb = position.distanceTo(thumbBase);
      const thumbWeight = 0.85 * gauss(toThumb / 3.2) * smoothstep((x - 0.3) / 1.5);
      const color = SKIN.clone().lerp(SKIN_PALM, z < 0 ? 0.6 : 0.15);
      // v stays far from 0.5, where the finger-joint creases are drawn in the shared texture
      // forearm bone below the wrist, hand bone above it, blended across the wrist itself
      const onHand = smoothstep((y + 3) / 6);
      builder.vertex(position, [(2 * j) / PALM_SIDES, 0.08 + y * 0.012], color, [
        [BONE.forearm, (1 - onHand) * (1 - thumbWeight)],
        [BONE.wrist, onHand * (1 - thumbWeight)],
        [BONE.thumb[0], thumbWeight],
      ]);
    }
  });
  for (let i = 0; i < rows.length - 1; i += 1) builder.bridge(first + i * PALM_SIDES, first + (i + 1) * PALM_SIDES, PALM_SIDES);
}

function createNail(width: number, length: number): THREE.Mesh {
  const nail = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 12),
    new THREE.MeshPhysicalMaterial({ color: "#efc3bb", roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.18 }),
  );
  nail.scale.set(width, length, 0.16);
  return nail;
}

export interface ProceduralHand {
  root: THREE.Group;
  mesh: THREE.SkinnedMesh;
  /** Bounding box (in the hand's own units) of the palm and fingertips in the current pose, plus the arm stub if asked. */
  bounds(target: THREE.Box3, withArm?: boolean): THREE.Box3;
}

export function createProceduralHand(): ProceduralHand {
  const builder = new MeshBuilder();
  const bones: THREE.Bone[] = [];
  const newBone = (name: string, position: THREE.Vector3, rotation?: THREE.Quaternion) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.copy(position);
    if (rotation) bone.quaternion.copy(rotation);
    bones.push(bone);
    return bone;
  };

  // Hierarchy: pivot (middle of the hand, turns the whole arm, not skinned) -> forearm (skins the arm
  // stub) -> wrist ("RightHand", skins the palm). Turning the wrist bends the hand against the forearm.
  const pivot = new THREE.Bone();
  pivot.name = HAND_PIVOT_BONE;
  pivot.position.set(0, HAND_SIZE.centerY, 0);
  const wrist = newBone("RightHand", new THREE.Vector3());
  const nails: Array<{ bone: THREE.Bone; width: number; length: number; at: number; height: number }> = [];

  // Thumb: its segments follow the relaxed rest directions, so the bone chain is rotated at bind time
  const thumbRotations = chainLocalRotations(THUMB.restDirections, THUMB_ROLL);
  const thumbBase = new THREE.Vector3(...THUMB.base);
  const thumbBones = THUMB.lengths.map((_, joint) =>
    newBone(`RightHandThumb${joint + 1}`, joint === 0 ? thumbBase : new THREE.Vector3(0, THUMB.lengths[joint - 1], 0), thumbRotations[joint]),
  );
  wrist.add(thumbBones[0]);
  thumbBones[0].add(thumbBones[1]);
  thumbBones[1].add(thumbBones[2]);

  const fingerBones = FINGERS.map((finger) => {
    const chain = finger.lengths.map((_, joint) =>
      newBone(`RightHand${finger.name}${joint + 1}`, joint === 0 ? new THREE.Vector3(...finger.base) : new THREE.Vector3(0, finger.lengths[joint - 1], 0)),
    );
    wrist.add(chain[0]);
    chain[0].add(chain[1]);
    chain[1].add(chain[2]);
    return chain;
  });

  const forearm = newBone("RightForeArm", new THREE.Vector3(0, -HAND_SIZE.centerY, 0)); // index BONE.forearm
  pivot.add(forearm);
  forearm.add(wrist);

  addPalm(builder, thumbBase);

  // Thumb tube: thick metacarpal that merges into the thenar pad
  const thumbLength = THUMB.lengths[0] + THUMB.lengths[1] + THUMB.lengths[2];
  addTube(builder, {
    start: thumbBase,
    directions: THUMB.restDirections.map((d) => d.clone().normalize()),
    lengths: THUMB.lengths,
    radii: [[-1.5, 1.75], [0, 1.7], [THUMB.lengths[0] * 0.6, 1.4], [THUMB.lengths[0], 1.2], [THUMB.lengths[0] + THUMB.lengths[1], 1.02], [thumbLength, 0.88]],
    extend: 1.5,
    bones: [BONE.wrist, ...BONE.thumb],
    preBlend: [-0.5, 1.2],
    jointBlend: 1.2,
    dorsal: new THREE.Vector3(Math.sin(THUMB_ROLL), 0, Math.cos(THUMB_ROLL)),
  });
  nails.push({ bone: thumbBones[2], width: 0.7, length: 0.75, at: THUMB.lengths[2] * 0.55, height: 0.74 });

  FINGERS.forEach((finger, index) => {
    const total = finger.lengths[0] + finger.lengths[1] + finger.lengths[2];
    const r = finger.radius;
    addTube(builder, {
      start: new THREE.Vector3(...finger.base),
      directions: [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0)],
      lengths: finger.lengths,
      radii: [[-1.4, r], [0, r], [finger.lengths[0], r * 0.9], [finger.lengths[0] + finger.lengths[1], r * 0.81], [total, r * 0.75]],
      extend: 1.4,
      bones: [BONE.wrist, ...BONE.fingers[finger.name as keyof typeof BONE.fingers]],
      preBlend: [0, 0.75],
      jointBlend: 0.6,
    });
    nails.push({ bone: fingerBones[index][2], width: r * 0.62, length: finger.lengths[2] * 0.27, at: finger.lengths[2] * 0.55, height: r * 0.76 * FLAT });
  });

  const texture = createSkinBumpTexture();
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.6,
    bumpMap: texture,
    bumpScale: 1.5,
    sheen: 0.7,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color("#ff9a88"),
  });

  const mesh = new THREE.SkinnedMesh(builder.geometry(), material);
  mesh.frustumCulled = false;
  mesh.add(pivot);
  for (const { bone, width, length, at, height } of nails) {
    const nail = createNail(width, length);
    nail.position.set(0, at, height);
    bone.add(nail);
  }

  const root = new THREE.Group();
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));

  const point = new THREE.Vector3();
  const bounds = (target: THREE.Box3, withArm = true) => {
    root.updateMatrixWorld(true);
    target.makeEmpty();
    const add = (bone: THREE.Bone, local: Vec3) => target.expandByPoint(root.worldToLocal(bone.localToWorld(point.set(...local))));
    for (const bone of bones) if (withArm || bone !== forearm) add(bone, [0, 0, 0]);
    for (const tip of [thumbBones[2], ...fingerBones.map((chain) => chain[2])]) add(tip, [0, 2.2, 0]); // fingertips
    if (withArm) add(forearm, [0, -10.5, 0]); // end of the arm stub
    return target;
  };
  return { root, mesh, bounds };
}
