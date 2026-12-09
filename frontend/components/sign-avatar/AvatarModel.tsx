"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useFBX, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { Rig } from "./rig";
import { retargetArm, type BodyPose } from "./pose-retarget";
import type { MutableRefObject } from "react";
import { SequencePlayer } from "./player";
import { createProceduralHand, HAND_PIVOT_BONE, HAND_SIZE, MIRROR_HAND, PROCEDURAL_HAND_URL } from "./procedural-hand/build-hand";

const RIGHT_HAND_BONES = new Set([
  "RightHand", "RightHandThumb1", "RightHandThumb2", "RightHandThumb3", "RightHandThumb4",
  ...["Index", "Middle", "Ring", "Pinky"].flatMap((finger) =>
    [1, 2, 3, 4].map((joint) => `RightHand${finger}${joint}`),
  ),
]);

function keepHandOnly(mesh: THREE.SkinnedMesh): boolean {
  const geometry = mesh.geometry;
  const skinIndex = geometry.getAttribute("skinIndex");
  const skinWeight = geometry.getAttribute("skinWeight");
  if (!skinIndex || !skinWeight) { mesh.visible = false; return false; }
  mesh.visible = false;

  const handIndices = new Set<number>();
  mesh.skeleton.bones.forEach((bone, index) => {
    if (RIGHT_HAND_BONES.has(bone.name.replace(/^mixamorig[:_]?/i, ""))) handIndices.add(index);
  });
  const source = geometry.index?.array;
  const vertexCount = source?.length ?? geometry.getAttribute("position").count;
  const validBoneIndex = (index: number) => index >= 0 && index < mesh.skeleton.bones.length && !!mesh.skeleton.bones[index];
  const kept: number[] = [];
  for (let offset = 0; offset + 2 < vertexCount; offset += 3) {
    const triangle = source
      ? [source[offset], source[offset + 1], source[offset + 2]]
      : [offset, offset + 1, offset + 2];
    const belongsToHand = triangle.every((vertex) => {
      let weight = 0;
      for (let slot = 0; slot < 4; slot += 1) {
        const boneIndex = skinIndex.getComponent(vertex, slot);
        if (validBoneIndex(boneIndex) && handIndices.has(boneIndex)) weight += skinWeight.getComponent(vertex, slot);
      }
      return weight >= 0.5;
    });
    if (belongsToHand) kept.push(...triangle);
  }
  if (!kept.length) { mesh.visible = false; return false; }

  const handGeometry = new THREE.BufferGeometry();
  const remap = new Map<number, number>();
  const compactIndices: number[] = [];
  for (const sourceIndex of kept) {
    let targetIndex = remap.get(sourceIndex);
    if (targetIndex === undefined) {
      targetIndex = remap.size;
      remap.set(sourceIndex, targetIndex);
    }
    compactIndices.push(targetIndex);
  }
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const array = new (attribute.array.constructor as { new (length: number): typeof attribute.array })(remap.size * attribute.itemSize);
    for (const [sourceIndex, targetIndex] of remap) {
      for (let component = 0; component < attribute.itemSize; component += 1) {
        array[targetIndex * attribute.itemSize + component] = attribute.array[sourceIndex * attribute.itemSize + component];
      }
    }
    handGeometry.setAttribute(name, new THREE.BufferAttribute(array, attribute.itemSize, attribute.normalized));
  }
  handGeometry.setIndex(compactIndices);
  const handRootIndex = mesh.skeleton.bones.findIndex((bone) => bone?.name.replace(/^mixamorig[:_]?/i, "") === "RightHand");
  if (handRootIndex < 0) { mesh.visible = false; return false; }
  const handSkinIndex = handGeometry.getAttribute("skinIndex");
  const handSkinWeight = handGeometry.getAttribute("skinWeight");
  for (let vertex = 0; vertex < handSkinIndex.count; vertex += 1) {
    let totalWeight = 0;
    for (let slot = 0; slot < 4; slot += 1) {
      const boneIndex = handSkinIndex.getComponent(vertex, slot);
      const weight = handSkinWeight.getComponent(vertex, slot);
      const validHandBone = boneIndex < mesh.skeleton.bones.length &&
        mesh.skeleton.bones[boneIndex] && handIndices.has(boneIndex);
      if (!validHandBone || weight <= 0) {
        handSkinIndex.setComponent(vertex, slot, handRootIndex);
        handSkinWeight.setComponent(vertex, slot, 0);
      } else {
        totalWeight += weight;
      }
    }
    if (totalWeight <= 1e-8) {
      handSkinIndex.setComponent(vertex, 0, handRootIndex);
      handSkinWeight.setComponent(vertex, 0, 1);
    } else {
      for (let slot = 0; slot < 4; slot += 1) {
        handSkinWeight.setComponent(vertex, slot, handSkinWeight.getComponent(vertex, slot) / totalWeight);
      }
    }
  }
  handSkinIndex.needsUpdate = true;
  handSkinWeight.needsUpdate = true;
  handGeometry.computeBoundingBox();
  handGeometry.computeBoundingSphere();
  mesh.geometry = handGeometry;
  mesh.visible = true;
  return true;
}

interface Props {
  url: string;
  startBone?: string;
  bodyPoseRef?: MutableRefObject<BodyPose | null>;
  nameMap?: Record<string, string>;
  /** true saat mode debug: player tidak menimpa slider */
  paused: boolean;
  onWarn: (msg: string) => void;
  onReady: (rig: Rig | null, player: SequencePlayer | null) => void;
}

export function AvatarModel(props: Props) {
  if (props.url === PROCEDURAL_HAND_URL) return <ProceduralHandModel {...props} />;
  return props.url.toLowerCase().endsWith(".fbx")
    ? <FbxAvatarModel {...props} />
    : <GltfAvatarModel {...props} />;
}

// Upright letters are framed from just below the wrist to just above the fingertips: the focus point
// (hand units, cm) and how much the hand is enlarged so the arm below the wrist falls out of frame.
const UPRIGHT_FOCUS_Y = 9.2;
const UPRIGHT_ZOOM = 1.4;
// Turned letters (C, G): the hand's extent is fitted into this many cm, up to this enlargement.
const TURNED_FIT = 19;
const TURNED_MAX_ZOOM = 1.7;
const IDENTITY = new THREE.Quaternion();

function ProceduralHandModel({ paused, onWarn, onReady, startBone = "RightHand" }: Props) {
  const pausedRef = useRef(paused);
  const readyRef = useRef(onReady);
  useEffect(() => { pausedRef.current = paused; readyRef.current = onReady; }, [paused, onReady]);

  const built = useMemo(() => {
    const hand = createProceduralHand();
    const rig = new Rig(hand.root);
    const player = new SequencePlayer(rig, onWarn, startBone);
    const scale = 0.34 / HAND_SIZE.length;
    return { hand, rig, player, scale, offset: [0, -HAND_SIZE.centerY * scale, 0] as [number, number, number] };
  }, [onWarn, startBone]);
  const groupRef = useRef<THREE.Group>(null);
  const framing = useMemo(
    () => ({ box: new THREE.Box3(), center: new THREE.Vector3(), target: new THREE.Vector3(), size: new THREE.Vector3(), fixed: new THREE.Vector3(0, UPRIGHT_FOCUS_Y, 0) }),
    [],
  );

  useEffect(() => {
    readyRef.current(built.rig, built.player);
    return () => {
      built.player.stop();
      built.hand.mesh.geometry.dispose();
      readyRef.current(null, null);
    };
  }, [built]);

  useFrame((_, dt) => {
    if (!pausedRef.current) built.player.update(Math.min(dt, 0.1));
    const group = groupRef.current;
    if (!group) return;

    // How far the whole hand is turned/bent away from "palm to camera" (0 = upright letters like A and B).
    // Upright letters keep one fixed, zoomed-in framing from the wrist up so the hand never shifts between
    // them; turned letters (C, G) follow the hand instead, since it moves around the frame.
    const turned = Math.max(
      built.rig.get(HAND_PIVOT_BONE)?.quaternion.angleTo(IDENTITY) ?? 0,
      built.rig.get("RightHand")?.quaternion.angleTo(IDENTITY) ?? 0,
    );
    const follow = Math.min(1, Math.max(0, turned / 0.35));

    // Turned letters frame the hand only (the arm runs out of frame, as for upright letters): centered on
    // the hand's bounds and enlarged to fit them. Upright letters use the fixed framing instead.
    built.hand.bounds(framing.box, false).getCenter(framing.center);
    framing.box.getSize(framing.size);
    const fit = THREE.MathUtils.clamp(TURNED_FIT / Math.max(framing.size.x, framing.size.y, 1), 1, TURNED_MAX_ZOOM);
    const zoom = THREE.MathUtils.lerp(UPRIGHT_ZOOM, fit, follow);
    const scale = built.scale * zoom;
    framing.center.lerp(framing.fixed, 1 - follow);
    framing.target.set((MIRROR_HAND ? 1 : -1) * framing.center.x * scale, -framing.center.y * scale, -framing.center.z * scale);
    group.scale.set((MIRROR_HAND ? -1 : 1) * scale, scale, scale);
    group.position.lerp(framing.target, 1 - Math.exp(-10 * Math.min(dt, 0.1)));
  });

  return (
    <>
      {/* soft fill from the camera side (the palm faces -Z) so fingertips curled toward it are not left in shadow */}
      <directionalLight position={[0.4, 0.6, -2]} intensity={0.8} color="#fff1e6" />
      {/* MIRROR_HAND turns the hand (built with the thumb on +X, palm toward -Z) into its mirror image */}
      <group ref={groupRef} scale={[(MIRROR_HAND ? -1 : 1) * built.scale, built.scale, built.scale]} position={built.offset}>
        <primitive object={built.hand.root} />
      </group>
    </>
  );
}

function GltfAvatarModel({ url, nameMap, paused, onWarn, onReady, startBone = "RightHand", bodyPoseRef }: Props) {
  const gltf = useGLTF(url, false); // false = tanpa Draco (tidak butuh CDN)

  const warnRef = useRef(onWarn);
  const readyRef = useRef(onReady);
  const pausedRef = useRef(paused);
  const armBase = useRef<{ upper: THREE.Quaternion; fore: THREE.Quaternion } | null>(null);
  useEffect(() => { warnRef.current = onWarn; readyRef.current = onReady; pausedRef.current = paused; }, [onWarn, onReady, paused]);

  const mapKey = JSON.stringify(nameMap ?? {});

  const built = useMemo(() => {
    const callbacks = { warn: onWarn, ready: onReady };
    // clone agar cache useGLTF tidak ikut termutasi (penting untuk rest pose)
    const root = clone(gltf.scene) as THREE.Object3D;
    const handMeshes: THREE.SkinnedMesh[] = [];
    root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        const mesh = o as THREE.SkinnedMesh;
        if (keepHandOnly(mesh)) handMeshes.push(mesh);
      }
      if ((o as THREE.Mesh).isMesh) o.frustumCulled = false;
    });

    root.updateMatrixWorld(true);
    const handBox = new THREE.Box3();
    const handBoneNames = new Set([...RIGHT_HAND_BONES]);
    root.traverse((node) => {
      if ((node as THREE.Bone).isBone && handBoneNames.has(node.name.replace(/^mixamorig[:_]?/i, ""))) {
        handBox.expandByPoint(node.getWorldPosition(new THREE.Vector3()));
      }
    });
    const handHeight = handBox.max.y - handBox.min.y;
    const scale = 0.28 / (handHeight || 1);
    const handCenter = handBox.getCenter(new THREE.Vector3());
    const offset = handCenter.multiplyScalar(-scale);

    const rig = new Rig(root, JSON.parse(mapKey));
    const player = new SequencePlayer(rig, (m) => callbacks.warn(m), startBone);

    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
    return { root, rig, player, scale, offset: offset.toArray() as [number, number, number] };
  }, [gltf.scene, mapKey, onWarn, onReady, startBone]);

  useEffect(() => {
    readyRef.current(built.rig, built.player);
    return () => {
      built.player.stop();
      readyRef.current(null, null);
    };
  }, [built]);

  useFrame((_, dt) => {
    if (!pausedRef.current) built.player.update(Math.min(dt, 0.1));
    const pose = bodyPoseRef?.current;
    const fresh = !!pose && performance.now() - pose.at < 800;
    if (!fresh) return;
    const bones = retargetArm(built.root, pose, "Right", 0.18);
    if (!bones) return;
    armBase.current = { upper: bones.upper.quaternion.clone(), fore: bones.fore.quaternion.clone() };
  });

  return (
    <group scale={built.scale} position={built.offset}>
      <primitive object={built.root} />
    </group>
  );
}

function FbxAvatarModel({ url, nameMap, paused, onWarn, onReady, startBone = "RightHand", bodyPoseRef }: Props) {
  const fbx = useFBX(url);
  const warnRef = useRef(onWarn);
  const readyRef = useRef(onReady);
  const pausedRef = useRef(paused);
  const armBase = useRef<{ upper: THREE.Quaternion; fore: THREE.Quaternion } | null>(null);
  useEffect(() => { warnRef.current = onWarn; readyRef.current = onReady; pausedRef.current = paused; }, [onWarn, onReady, paused]);

  const built = useMemo(() => {
    const root = clone(fbx) as THREE.Object3D;
    const skinnedMeshes: THREE.SkinnedMesh[] = [];
    root.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) object.frustumCulled = false;
      if ((object as THREE.SkinnedMesh).isSkinnedMesh) skinnedMeshes.push(object as THREE.SkinnedMesh);
    });

    const isHandByNadevaynoskix = url.toLowerCase().includes("handbynadevaynoskix.fbx");
    const primaryHandMesh = isHandByNadevaynoskix
      ? skinnedMeshes.reduce<THREE.SkinnedMesh | undefined>((largest, mesh) =>
        !largest || mesh.geometry.getAttribute("position").count > largest.geometry.getAttribute("position").count
          ? mesh
          : largest, undefined)
      : undefined;

    if (primaryHandMesh) {
      const primarySkeleton = primaryHandMesh.skeleton;
      // FBX duplicates the hand bones for each submesh; sharing the main skeleton keeps those parts aligned.
      for (const mesh of skinnedMeshes) {
        const sameBoneLayout =
          mesh.skeleton.bones.length === primarySkeleton.bones.length &&
          mesh.skeleton.bones.every((bone, index) => bone.name === primarySkeleton.bones[index].name);
        const sameBindPose =
          mesh.skeleton.boneInverses.length === primarySkeleton.boneInverses.length &&
          mesh.skeleton.boneInverses.every((inverse, boneIndex) =>
            inverse.elements.every((value, elementIndex) =>
              Math.abs(value - primarySkeleton.boneInverses[boneIndex].elements[elementIndex]) < 1e-5,
            ),
          );
        if (!sameBoneLayout || !sameBindPose) {
          throw new Error(`FBX mesh "${mesh.name}" has a skeleton incompatible with the hand mesh.`);
        }
        mesh.skeleton = primarySkeleton;
      }
    }

    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(root);
    const size = bounds.getSize(new THREE.Vector3());
    const largestDimension = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(largestDimension) || largestDimension <= 0) {
      throw new Error(`FBX model has no visible geometry: ${url}`);
    }

    const scale = 0.34 / largestDimension;
    const offset = bounds.getCenter(new THREE.Vector3()).multiplyScalar(-scale);
    const handRigNodes = primaryHandMesh
      ? new Set(primaryHandMesh.skeleton.bones.map((bone) => bone.parent).filter((node): node is THREE.Object3D => node !== null))
      : undefined;
    const rig = new Rig(root, nameMap, handRigNodes);
    const player = new SequencePlayer(rig, onWarn, startBone);
    return { root, rig, player, scale, offset: offset.toArray() as [number, number, number] };
  }, [fbx, nameMap, onWarn, startBone, url]);

  useEffect(() => {
    readyRef.current(built.rig, built.player);
    return () => {
      built.player.stop();
      readyRef.current(null, null);
    };
  }, [built]);

  useFrame((_, dt) => {
    if (!pausedRef.current) built.player.update(Math.min(dt, 0.1));
    const pose = bodyPoseRef?.current;
    const fresh = !!pose && performance.now() - pose.at < 800;
    if (!fresh) return;
    const bones = retargetArm(built.root, pose, "Right", 0.18);
    if (!bones) return;
    armBase.current = { upper: bones.upper.quaternion.clone(), fore: bones.fore.quaternion.clone() };
  });

  return (
    <group scale={built.scale} position={built.offset}>
      <primitive object={built.root} />
    </group>
  );
}
