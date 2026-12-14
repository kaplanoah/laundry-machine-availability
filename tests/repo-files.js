import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const BINARY_EXTENSIONS = /\.(png|ico|jpe?g|gif|webp|pdf|zip)$/i;

/** Every file git tracks or would add, with its text. */
export function readTextFiles() {
  const paths = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    encoding: "utf8",
  })
    .split("\n")
    .filter((path) => path !== "" && !BINARY_EXTENSIONS.test(path) && path !== "package-lock.json");
  return paths.map((path) => ({ path, text: readFileSync(path, "utf8") }));
}
