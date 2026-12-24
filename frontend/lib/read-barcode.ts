/**
 * Finds a barcode in a picture, on this device (ZXing compiled to WebAssembly, about 1 MB, loaded
 * only when somebody scans). The picture is never sent anywhere.
 */
import type { ReaderOptions } from "zxing-wasm/reader";

const OPTIONS: ReaderOptions = {
  formats: ["DataMatrix", "QRCode", "EAN13", "EAN8", "UPCA", "Code128", "DataBar", "DataBarExpanded"],
  tryHarder: true,
  maxNumberOfSymbols: 4,
  textMode: "Plain", // keeps the separators between the fields of a pack's code
};

let ready: Promise<typeof import("zxing-wasm/reader")> | null = null;
function reader() {
  ready ??= import("zxing-wasm/reader").then((zx) => {
    // Our own copy. The library would otherwise fetch it from a public CDN, which the page's policy forbids.
    const wasm = new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href;
    zx.prepareZXingModule({ overrides: { locateFile: () => wasm } });
    return zx;
  });
  ready.catch(() => (ready = null));
  return ready;
}

/** The text of the code that says most, or null. Square codes carry batch and expiry; striped ones do not. */
export async function readBarcode(image: Blob | ImageData): Promise<string | null> {
  const found = (await (await reader()).readBarcodes(image, OPTIONS)).filter((r) => r.isValid && r.text);
  const square = found.find((r) => /matrix|qr/i.test(r.format));
  return (square ?? found[0])?.text ?? null;
}
