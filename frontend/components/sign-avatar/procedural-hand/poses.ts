import * as THREE from "three";
import letterDirections from "../letter-directions.json";
import type { PoseLibrary, Quat } from "../types";
import { HAND_PIVOT_BONE, THUMB_ROLL } from "./build-hand";
import { chainLocalRotations } from "./chain";

// Per-segment bone directions measured from the labeled dataset images
// (ml/scripts/extract_letter_poses.py), in the hand frame the procedural hand is built in.
const LETTERS = letterDirections.letters as unknown as Record<string, { directions: Record<string, number[]> }>;
const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"] as const;

/**
 * Curled fingers lean toward the middle of the hand by this much per unit of palm-ward bend, so a
 * fist closes instead of fanning out. Extended fingers (V, U, ...) are unaffected.
 */
const CONVERGENCE = 0.1;
const KNUCKLE_OFFSET: Record<string, number> = { Index: 1.5, Middle: 0.5, Ring: -0.5, Pinky: -1.5 };

function direction(finger: string, vector: number[]): THREE.Vector3 {
  const offset = KNUCKLE_OFFSET[finger];
  const x = offset === undefined ? vector[0] : vector[0] - CONVERGENCE * offset * Math.abs(vector[2]);
  return new THREE.Vector3(x, vector[1], vector[2]).normalize();
}

/** Segment directions for a finger bent palm-ward by the given joint angles (degrees). */
function curled(mcp: number, pip: number, dip: number): number[][] {
  return [mcp, mcp + pip, mcp + pip + dip].map((degrees) => {
    const angle = (degrees * Math.PI) / 180;
    return [0, Math.cos(angle), -Math.sin(angle)];
  });
}

/**
 * Hand-tuned fingers that replace the measured ones where a reference photo disagrees. Landmark
 * depth is unreliable on curled fingers, so the measured tips tuck deeper into the palm than the
 * real sign: in A the middle and tip segments lie down the palm in side-by-side columns.
 */
const OVERRIDES: Record<string, Partial<Record<(typeof FINGERS)[number], number[][]>>> = {
  A: {
    Index: curled(85, 95, 35),
    Middle: curled(88, 95, 35),
    Ring: curled(88, 95, 35),
    Pinky: curled(88, 92, 35),
    Thumb: [[0.1, 0.97, -0.2], [0.1, 0.99, -0.1], [0, 1, 0]],
  },
  // D: index straight up; the other fingers curl and the thumb crosses in front of them so its tip
  // meets the middle fingertip, closing a loop.
  D: {
    Index: [[0, 1, 0], [0, 1, 0], [0, 1, 0]],
    Middle: curled(50, 90, 40),
    Ring: curled(65, 95, 45),
    Pinky: curled(70, 95, 45),
    Thumb: [[0.1, 0.7, -0.7], [-0.64, 0.64, -0.44], [-0.55, -0.1, -0.83]],
  },
  // B: four straight fingers held together; the thumb folds across the palm toward the pinky side.
  B: {
    Index: [[0, 1, -0.02], [0, 1, -0.03], [0, 1, -0.04]],
    Middle: [[0, 1, -0.02], [0, 1, -0.03], [0, 1, -0.04]],
    Ring: [[0, 1, -0.02], [0, 1, -0.03], [0, 1, -0.04]],
    Pinky: [[0.03, 1, -0.02], [0.03, 1, -0.03], [0.03, 1, -0.04]],
    Thumb: [[0.05, 0.95, -0.3], [-0.9, 0.3, -0.3], [-0.8, 0.2, 0.1]],
  },
  // F: index and thumb tips meet in a ring; the other three fingers stay up, slightly spread.
  F: {
    Index: curled(45, 55, 40),
    Middle: [[0.02, 1, -0.05], [0.02, 1, -0.08], [0.02, 1, -0.1]],
    Ring: [[-0.08, 1, -0.05], [-0.1, 1, -0.08], [-0.1, 1, -0.1]],
    Pinky: [[-0.18, 1, -0.05], [-0.2, 1, -0.08], [-0.2, 1, -0.1]],
    Thumb: [[0.1, 0.85, -0.5], [0, 0.9, -0.44], [-0.2, 0.45, -0.87]],
  },
  // G: hand turned flat (see ORIENTATIONS); index and thumb both point out, parallel, with a gap, and
  // the remaining fingers curl into a loose fist.
  G: {
    // The index stays level. The thumb is lifted at its base (CMC joint, via the metacarpal) to sit below
    // the index, then its two phalanges run in exactly the index finger's direction, so the two are
    // parallel in 3D from every side. After the whole-hand turn/roll in ORIENTATIONS the small y offset
    // keeps both level on screen.
    Index: [[0, 0.08, -1], [0, 0.08, -1], [0, 0.08, -1]],
    Middle: curled(70, 100, 50),
    Ring: curled(75, 100, 50),
    Pinky: curled(80, 100, 50),
    Thumb: [[0.2, 0.55, -0.8], [0, 0.08, -1], [0, 0.08, -1]],
  },
  // C is shown from the side (see ORIENTATIONS): the fingers form a shallow arc and the thumb reaches
  // forward on the palm side, nearly straight, as the two arcs of the C. Measured thumbs spread
  // sideways in the palm plane instead.
  C: {
    Index: curled(22, 36, 30),
    Middle: curled(22, 36, 30),
    Ring: curled(24, 38, 30),
    Pinky: curled(27, 40, 32),
    Thumb: [[0.25, 0.62, -0.74], [0.1, 0.66, -0.74], [0.05, 0.68, -0.73]],
  },
};

/**
 * Whole-hand orientation for signs that read best from another side; everything else faces the palm
 * to the camera. Camera frame: looking along +Z with +Y up, so screen-right is -X. Hand frame: X
 * thumb side, Y toward the fingers, Z toward the back of the hand.
 */
const ORIENTATIONS: Record<string, Record<string, Quat>> = {
  // C: seen from the thumb side, fingers pointing right, arm rising to the right
  C: { [HAND_PIVOT_BONE]: sideView(35) },
  // G: forearm upright and the palm turned to face sideways; the index and thumb then point sideways
  // from their bases while the metacarpals stay in line with the forearm
  G: { [HAND_PIVOT_BONE]: palmSideways(0, 278, -30) },
};

/** Seen from the thumb side: fingers pointing right, palm facing down; `tilt` raises the fingers. */
function sideView(tiltDegrees: number): Quat {
  // Y -> right, Z -> up puts X toward the camera.
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
  );
  const raise = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (-tiltDegrees * Math.PI) / 180);
  return raise.multiply(new THREE.Quaternion().setFromRotationMatrix(basis)).toArray() as Quat;
}

/**
 * Fingers up, thumb toward the camera, palm facing screen-right. `turnDegrees` is the turn about the
 * vertical axis (90 = exactly side-on; more shows the back of the hand), `lean` tips the arm about the view axis
 * and `roll` turns the hand about the horizontal axis the fingers point along.
 */
function palmSideways(leanDegrees: number, turnDegrees = 90, rollDegrees = 0): Quat {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (turnDegrees * Math.PI) / 180);
  const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (leanDegrees * Math.PI) / 180);
  const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (rollDegrees * Math.PI) / 180);
  return lean.multiply(roll).multiply(turn).toArray() as Quat;
}

export const PROCEDURAL_HAND_POSES: PoseLibrary = Object.fromEntries([
  ["_REST", { bones: {}, duration: 0.45 }],
  ...Object.entries(LETTERS).map(([letter, { directions }]) => {
    const bones: Record<string, Quat> = {};
    const orientation = ORIENTATIONS[letter];
    if (orientation) Object.assign(bones, orientation);
    for (const finger of FINGERS) {
      const measured = [1, 2, 3].map((joint) => directions[`${finger}${joint}`]);
      const segments = (OVERRIDES[letter]?.[finger] ?? measured).map((vector) => direction(finger, vector));
      chainLocalRotations(segments, finger === "Thumb" ? THUMB_ROLL : 0).forEach((rotation, index) => {
        bones[`RightHand${finger}${index + 1}`] = rotation.toArray() as Quat;
      });
    }
    return [letter, { bones, duration: 0.45 }] as const;
  }),
]);
