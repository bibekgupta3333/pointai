import { homedir } from "os";
import { resolve, normalize, relative } from "path";

export function homeDir(): string {
  return homedir();
}

export function pointerRoot(): string {
  return resolve(homedir(), ".pointer");
}

export function isPointerOwnedPath(filePath: string): boolean {
  const normalized = normalize(filePath);
  const root = normalize(pointerRoot());
  const rel = relative(root, normalized);
  return !rel.startsWith("..") && rel !== normalized;
}

export const OS = {
  isMac: process.platform === "darwin",
  isWindows: process.platform === "win32",
  isLinux: process.platform === "linux",
};
