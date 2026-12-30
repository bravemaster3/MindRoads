import { picturesIn, type Picture } from "@mindroads/retrieval";

/** Files that were just read, until somebody has taken the pictures out of them. */
const files = new Map<string, Uint8Array>();
export const holdFile = (name: string, bytes: Uint8Array) => {
  files.set(name, bytes.slice());
};
/** Gives it once. A paper can be many megabytes. */
export const takeFile = (name: string): Uint8Array | undefined => {
  const bytes = files.get(name);
  files.delete(name);
  return bytes;
};

/** Twice as sharp as the page, because a curve is read closely. */
const SHARP = 2;
const WIDEST = 1400;
type Six = [number, number, number, number, number, number];
export const drawnPictures = (bytes: Uint8Array): Promise<Picture<string>[]> =>
  picturesIn(bytes, async (page, { x, y, width, height }) => {
    const scale = Math.min(SHARP, WIDEST / width);
    const [a, b, c, d, e, f] = page.getViewport({ scale }).transform as Six;
    const put = (px: number, py: number) => [a * px + c * py + e, b * px + d * py + f] as const;
    const [one, other] = [put(x, y), put(x + width, y + height)];
    // A page counts from its bottom and a screen from its top.
    const left = Math.min(one[0], other[0]);
    const top = Math.min(one[1], other[1]);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(Math.abs(other[0] - one[0]));
    canvas.height = Math.round(Math.abs(other[1] - one[1]));
    const viewport = page.getViewport({ scale, offsetX: -left, offsetY: -top });
    await page.render({ canvas, viewport }).promise;
    return canvas.toDataURL("image/jpeg", 0.88);
  });
