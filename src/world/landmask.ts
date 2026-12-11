// Land vs water at any point of the detailed area, from the ground texture's alpha (loaded once).
import { dataUrl, type CityIndex } from "./data";

export type LandMask = (x: number, z: number) => boolean;
let cached: Promise<LandMask> | null = null;

export function loadLandMask(idx: CityIndex): Promise<LandMask> {
  cached ??= (async () => {
    const img = new Image();
    img.src = dataUrl(idx.city, "ground.png");
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const a = ctx.getImageData(0, 0, img.width, img.height).data;
    const { box, ground } = idx;
    return (x: number, z: number) => {
      const i = Math.floor((x - box.x0) / ground.res), j = Math.floor((z - box.z0) / ground.res);
      if (i < 0 || j < 0 || i >= img.width || j >= img.height) return false;
      return a[(j * img.width + i) * 4 + 3] > 127;
    };
  })();
  return cached;
}
