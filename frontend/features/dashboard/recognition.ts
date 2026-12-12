// Turns a stream of per-frame predictions into accepted labels, and labels into draft text.
// Plain TypeScript with no imports so it can be unit tested without a browser or camera.

export type FramePrediction = { label: string; confidence: number };

export const MIN_CONFIDENCE = 0.7;
export const WINDOW_SIZE = 5;
export const REQUIRED_FRAMES = 4;
// After a label is accepted it is not accepted again until the hand leaves (this many empty frames)
// or another label is accepted, so one held sign is not typed repeatedly.
const RELEASE_EMPTY_FRAMES = 3;

export type Recognizer = {
  /** Feed one frame (null = nothing recognised); returns a label when it has just been accepted. */
  push: (prediction: FramePrediction | null) => string | null;
  reset: () => void;
};

export function createRecognizer(
  options: { minConfidence?: number; windowSize?: number; requiredFrames?: number } = {},
): Recognizer {
  const minConfidence = options.minConfidence ?? MIN_CONFIDENCE;
  const windowSize = options.windowSize ?? WINDOW_SIZE;
  const requiredFrames = options.requiredFrames ?? REQUIRED_FRAMES;
  let window: (string | null)[] = [];
  let lastAccepted: string | null = null;

  return {
    push(prediction) {
      window.push(prediction && prediction.confidence >= minConfidence ? prediction.label : null);
      if (window.length > windowSize) window.shift();

      const counts = new Map<string, number>();
      for (const label of window) if (label !== null) counts.set(label, (counts.get(label) ?? 0) + 1);
      const empty = window.filter((label) => label === null).length;
      if (empty >= RELEASE_EMPTY_FRAMES) lastAccepted = null;

      for (const [label, count] of counts) {
        if (count >= requiredFrames && label !== lastAccepted) {
          lastAccepted = label;
          return label;
        }
      }
      return null;
    },
    reset() {
      window = [];
      lastAccepted = null;
    },
  };
}

export const MAX_DRAFT_LENGTH = 200;

/** Adds an accepted label to the draft: words after a space, letters spelled together, affixes attached. */
export function appendToDraft(draft: string, label: string): string {
  const isAffix = label.startsWith("-") || label.endsWith("-");
  const text = label.replace(/^-+|-+$/g, "");
  if (!text) return draft;

  let next: string;
  if (draft === "") {
    next = text;
  } else if (isAffix) {
    next = draft + text;
  } else if (text.length === 1 && /(^|\s)[A-Z]+$/.test(draft)) {
    next = draft + text; // continues a spelled word such as "AB"
  } else {
    next = `${draft.endsWith(" ") ? draft : `${draft} `}${text}`;
  }
  return next.length > MAX_DRAFT_LENGTH ? draft : next;
}
