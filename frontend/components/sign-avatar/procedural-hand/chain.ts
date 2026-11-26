import * as THREE from "three";

const Y_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Local bone rotations that point each segment of a chain along `directions` (hand-frame unit
 * vectors). Every bone's local Y runs along its segment, and each bone swings from the previous
 * segment's direction by the shortest arc, so the chain bends without twisting.
 *
 * `roll` (radians) turns the whole chain about its own first segment, e.g. so a thumbnail faces
 * sideways instead of toward the back of the hand. Later bones inherit it.
 */
export function chainLocalRotations(directions: readonly THREE.Vector3[], roll = 0): THREE.Quaternion[] {
  let parentWorld = new THREE.Quaternion();
  return directions.map((direction, index) => {
    const current = Y_AXIS.clone().applyQuaternion(parentWorld);
    const world = new THREE.Quaternion().setFromUnitVectors(current, direction.clone().normalize()).multiply(parentWorld);
    if (index === 0 && roll !== 0) world.multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, roll));
    const local = parentWorld.clone().invert().multiply(world);
    parentWorld = world;
    return local;
  });
}
