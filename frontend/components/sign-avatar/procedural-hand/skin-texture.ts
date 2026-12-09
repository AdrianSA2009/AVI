import * as THREE from "three";

const SIZE = 256;

/** Small deterministic PRNG so the skin looks the same on every load. */
function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Grayscale bump map for skin: fine pores everywhere plus a few creases across the middle of the
 * tile. Finger UVs put each joint at v = n + 0.5, so the creases land on the knuckles.
 */
export function createSkinBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2D canvas is not available for the skin texture");

  const random = mulberry32(1337);
  const image = context.createImageData(SIZE, SIZE);
  for (let i = 0; i < SIZE * SIZE; i += 1) {
    // soft grain: average of a few samples keeps it from looking like TV noise
    const grain = (random() + random() + random()) / 3;
    const value = 150 + (grain - 0.5) * 70;
    image.data.set([value, value, value, 255], i * 4);
  }
  context.putImageData(image, 0, 0);

  context.lineCap = "round";
  const creases: Array<[number, number, number]> = [[-9, 0.55, 2.4], [0, 1, 3.2], [9, 0.55, 2.4]]; // [dy, strength, width]
  for (const [dy, strength, width] of creases) {
    context.strokeStyle = `rgba(20,20,20,${strength})`;
    context.lineWidth = width;
    context.beginPath();
    const y = SIZE / 2 + dy;
    context.moveTo(0, y);
    for (let x = 0; x <= SIZE; x += 16) context.lineTo(x, y + (random() - 0.5) * 2.2);
    context.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}
