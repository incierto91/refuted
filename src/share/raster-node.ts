import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const fontFiles = [
  "SourceSerif4-Regular.ttf",
  "SourceSerif4-Bold.ttf",
  "SourceSerif4-It.ttf",
  "SourceSans3-Regular.ttf",
  "SourceSans3-Semibold.ttf",
].map((name) => path.join(root, "assets/fonts", name));

export function renderPng(svg: string, width: number): Uint8Array {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: {
      fontFiles,
      loadSystemFonts: false,
      defaultFontFamily: "Source Sans 3",
    },
  });
  return resvg.render().asPng();
}

export function fontBytes(name: string): Buffer {
  return readFileSync(path.join(root, "assets/fonts", name));
}
