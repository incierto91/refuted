import { initWasm, Resvg } from "@resvg/resvg-wasm";

let wasmReady: Promise<void> | null = null;

export function ensureResvg(wasm: unknown): Promise<void> {
  if (!wasmReady) {
    wasmReady = initWasm(wasm as never).catch((error) => {
      wasmReady = null;
      throw error;
    });
  }
  return wasmReady;
}

/** Rasterize a card SVG with the bundled Source fonts. Caller must await ensureResvg first. */
export function renderSvgPng(svg: string, fonts: Uint8Array[], width = 1200): Uint8Array {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: {
      fontBuffers: fonts,
      loadSystemFonts: false,
      defaultFontFamily: "Source Sans 3",
      sansSerifFamily: "Source Sans 3",
      serifFamily: "Source Serif 4",
    },
  });
  try {
    return resvg.render().asPng();
  } finally {
    resvg.free();
  }
}
