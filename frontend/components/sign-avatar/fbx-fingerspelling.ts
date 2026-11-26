import type { PoseLibrary, Quat } from "./types";
import letterPoses from "./fbx-fingerspelling-poses.json";

const FINGER_BONES = {
  Thumb: ["Bone017", "Bone018", "Bone019"],
  Index: ["Bone005", "Bone006", "Bone007"],
  Middle: ["Bone008", "Bone009", "Bone010"],
  Ring: ["Bone011", "Bone012", "Bone013"],
  Pinky: ["Bone014", "Bone015", "Bone016"],
} as const;

// Finger rotations per letter come from fbx-fingerspelling-poses.json, generated from the labeled
// dataset images: ml/scripts/extract_letter_poses.py -> frontend/scripts/build-fbx-poses.mjs.
// JSON imports type arrays as number[]; the build script always writes [x, y, z, w].
const POSES_BY_LETTER = letterPoses as unknown as Record<string, Record<string, Quat>>;

export const FBX_FINGERSPELLING_POSES: PoseLibrary = Object.fromEntries([
  ["_REST", { bones: {}, duration: 0.45 }],
  ...Object.entries(POSES_BY_LETTER).map(([letter, bones]) => [
    letter,
    { bones, duration: 0.45, relativeToBindPose: true, rotationSpace: "world" as const },
  ] as const),
]);

export const FBX_FINGERSPELLING_BONE_MAP: Record<string, string> = {
  RightHand: "Bone",
  RightHandThumb1: FINGER_BONES.Thumb[0],
  RightHandThumb2: FINGER_BONES.Thumb[1],
  RightHandThumb3: FINGER_BONES.Thumb[2],
  RightHandIndex1: FINGER_BONES.Index[0],
  RightHandIndex2: FINGER_BONES.Index[1],
  RightHandIndex3: FINGER_BONES.Index[2],
  RightHandMiddle1: FINGER_BONES.Middle[0],
  RightHandMiddle2: FINGER_BONES.Middle[1],
  RightHandMiddle3: FINGER_BONES.Middle[2],
  RightHandRing1: FINGER_BONES.Ring[0],
  RightHandRing2: FINGER_BONES.Ring[1],
  RightHandRing3: FINGER_BONES.Ring[2],
  RightHandPinky1: FINGER_BONES.Pinky[0],
  RightHandPinky2: FINGER_BONES.Pinky[1],
  RightHandPinky3: FINGER_BONES.Pinky[2],
};

export const UNSUPPORTED_FINGERSPELLING_LETTERS = ["J", "Z"] as const;
