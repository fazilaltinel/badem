// Badem's meow lives in the shared audio engine (src/audio/audio.ts).
import { audio } from "../audio/audio";

export function meow(volume = 0.35) {
  audio.meow(null, 1, volume);
}
