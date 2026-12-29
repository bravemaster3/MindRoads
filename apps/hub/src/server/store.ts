import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Hash } from "@mindroads/format";

/** Shared objects by their hash. They never change, so writing one twice is harmless. */
export interface Store {
  put: (hash: Hash, text: string) => Promise<void>;
  get: (hash: Hash) => Promise<string>;
  /** Throws when the store cannot be used. */
  check: () => Promise<void>;
}

export const diskStore = (folder: string): Store => {
  const pathOf = (hash: Hash) => {
    // A path is made only from something that is certainly a hash.
    const name = Hash.parse(hash).slice("sha256:".length);
    return join(folder, name.slice(0, 2), `${name}.json`);
  };
  return {
    put: async (hash, text) => {
      const path = pathOf(hash);
      if (await stat(path).catch(() => null)) return;
      await mkdir(dirname(path), { recursive: true });
      // Complete or absent: a crash halfway never leaves half an object under its name.
      const draft = `${path}.${randomUUID()}`;
      await writeFile(draft, text);
      await rename(draft, path);
    },
    get: (hash) => readFile(pathOf(hash), "utf8"),
    check: async () => {
      const probe = join(folder, `.check-${randomUUID()}`);
      await mkdir(folder, { recursive: true });
      await writeFile(probe, "");
      await rm(probe);
    },
  };
};
