import { constants } from "node:fs";
import { lstat, mkdir, open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { academicScene, type Scene } from "./scene-schema.ts";
import { compileStoryboard } from "./storyboard.ts";
import { academicBoard, type Narration, type Storyboard } from "./timeline.ts";

const mib = 1024 * 1024;
const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");

async function readLocal(dir: string, name: string, limit: number) {
  const file = await open(
    join(dir, name),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > limit || info.size === 0)
      throw new Error(`academic: expected a bounded file for ${name}`);
    const input = Buffer.alloc(info.size);
    const { bytesRead } = await file.read(input);
    if (bytesRead !== info.size) throw new Error(`academic: incomplete input ${name}`);
    return input;
  } finally {
    await file.close();
  }
}

async function readPicture(dir: string, name: string) {
  const bytes = await readLocal(dir, name, 8 * mib);
  if (!bytes.subarray(0, 8).equals(pngSignature))
    throw new Error(`academic: expected a PNG for ${name}`);
  const picture = sharp(bytes, { limitInputPixels: 8_000_000, failOn: "warning" });
  const { format, width, height, pages } = await picture.metadata();
  if (format !== "png" || (pages ?? 1) !== 1 || Math.max(width, height) > 4096)
    throw new Error(`academic: unsupported illustration ${name}`);
  return picture.png().toBuffer();
}

function images(scene: Scene) {
  if (scene.kind !== "academic") return [];
  const { board, answer } = academicScene.parse(scene);
  return [...board, ...(answer ?? [])].map((panel) => panel.image);
}

async function checkDirectory(dir: string) {
  if (!(await lstat(dir)).isDirectory())
    throw new Error("academic: expected a local illustration folder");
}

export async function loadArtwork(
  dir: string,
  scenes: readonly Scene[],
): Promise<ReadonlyMap<string, string>> {
  const artwork = new Map<string, string>();
  const names = new Set(scenes.flatMap(images));
  if (!names.size) return artwork;
  await checkDirectory(dir);
  let total = 0;
  for (const name of names) {
    const png = await readPicture(dir, name);
    total += png.length;
    if (png.length > 8 * mib || total > 64 * mib)
      throw new Error("academic: artwork exceeds size limit");
    artwork.set(name, png.toString("base64"));
  }
  return artwork;
}

export async function prepareAcademic(
  takes: readonly Narration[],
  source: string,
  destination: string,
): Promise<Storyboard> {
  await checkDirectory(source);
  const bytes = await readLocal(source, "board.json", 4 * mib);
  const board = academicBoard.parse(JSON.parse(bytes.toString("utf8")));
  const { timeline } = compileStoryboard(takes, board, 3);
  const artwork = await loadArtwork(
    source,
    timeline.clips.map((clip) => clip.scene),
  );
  await mkdir(destination);
  for (const [name, data] of artwork) {
    await writeFile(join(destination, name), data, { flag: "wx", encoding: "base64" });
  }
  await writeFile(join(destination, "board.json"), bytes, { flag: "wx" });
  return board;
}
