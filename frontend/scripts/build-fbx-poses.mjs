// Retargets per-letter finger directions (ml/scripts/extract_letter_poses.py) onto the
// handbynadevaynoskix.fbx rig and writes world-space pose quaternions for the avatar.
//
//   node scripts/build-fbx-poses.mjs
//
// Each bone is rotated so its direction matches the direction measured in the dataset images,
// expressed in a hand frame (X pinky->index, Y wrist->middle knuckle, Z = X x Y).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";

// FBXLoader tries to load embedded textures through the DOM; the hand is untextured for our purposes.
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(_v) {} }) };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fbxPath = path.join(root, "public/models/handbynadevaynoskix.fbx");
const dataPath = path.join(root, "components/sign-avatar/letter-directions.json");
const outPath = path.join(root, "components/sign-avatar/fbx-fingerspelling-poses.json");

const CHAINS = {
  Thumb: ["Bone017", "Bone018", "Bone019"],
  Index: ["Bone005", "Bone006", "Bone007"],
  Middle: ["Bone008", "Bone009", "Bone010"],
  Ring: ["Bone011", "Bone012", "Bone013"],
  Pinky: ["Bone014", "Bone015", "Bone016"],
};

const buffer = fs.readFileSync(fbxPath);
const model = new FBXLoader().parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), "");
model.updateMatrixWorld(true);

const position = new Map();
model.traverse((node) => {
  if (/^Bone(\d+)?(_end)?$/.test(node.name) && !position.has(node.name)) {
    position.set(node.name, node.getWorldPosition(new THREE.Vector3()));
  }
});
const at = (name) => {
  const point = position.get(name);
  if (!point) throw new Error(`Bone ${name} not found in ${fbxPath}`);
  return point;
};

const yAxis = at("Bone008").clone().sub(at("Bone")).normalize();
const across = at("Bone005").clone().sub(at("Bone014"));
const xAxis = across.sub(yAxis.clone().multiplyScalar(across.dot(yAxis))).normalize();
const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis);
const toModel = (v) => xAxis.clone().multiplyScalar(v[0]).addScaledVector(yAxis, v[1]).addScaledVector(zAxis, v[2]).normalize();

const restDirection = (chain, joint) => {
  const from = at(chain[joint]);
  const to = at(joint < 2 ? chain[joint + 1] : `${chain[joint]}_end`);
  return to.clone().sub(from).normalize();
};

// The thumb's first bone is a very long metacarpal skinned onto the palm; turning it fully
// pinches the palm, so only part of its rotation is applied and the later segments make up the rest.
const THUMB_BASE_WEIGHT = 0.5;

// This hand's knuckles are ~100 units apart but its fingers are thin, so curled fingers that stay
// parallel leave visible gaps. Curled segments lean toward the middle of the hand in proportion to
// how far they bend out of the palm plane (extended fingers, e.g. V, are unaffected).
const CONVERGENCE = Number(process.env.CONVERGENCE ?? 0.14);
const KNUCKLE_OFFSET = { Index: 1.5, Middle: 0.5, Ring: -0.5, Pinky: -1.5 };

const converge = (finger, v) => {
  const offset = KNUCKLE_OFFSET[finger];
  if (offset === undefined) return v;
  const x = v[0] - CONVERGENCE * offset * Math.abs(v[2]);
  const length = Math.hypot(x, v[1], v[2]);
  return [x / length, v[1] / length, v[2] / length];
};

const { letters } = JSON.parse(fs.readFileSync(dataPath, "utf8"));
const output = {};
for (const [letter, { directions }] of Object.entries(letters)) {
  const bones = {};
  for (const [finger, chain] of Object.entries(CHAINS)) {
    let parentCumulative = new THREE.Quaternion();
    chain.forEach((_, joint) => {
      const cumulative = new THREE.Quaternion().setFromUnitVectors(
        restDirection(chain, joint),
        toModel(converge(finger, directions[`${finger}${joint + 1}`])),
      );
      if (finger === "Thumb" && joint === 0) cumulative.slerp(new THREE.Quaternion(), 1 - THUMB_BASE_WEIGHT);
      const local = parentCumulative.clone().invert().multiply(cumulative);
      bones[`RightHand${finger}${joint + 1}`] = local.toArray().map((v) => Math.round(v * 1e5) / 1e5);
      parentCumulative = cumulative;
    });
  }
  output[letter] = bones;
}

fs.writeFileSync(outPath, `${JSON.stringify(output)}\n`);
console.log(`wrote ${path.relative(process.cwd(), outPath)} (${Object.keys(output).length} letters)`);
