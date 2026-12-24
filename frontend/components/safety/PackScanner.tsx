"use client";

import { ImageUp, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button } from "@/components/ui/primitives";
import { readBarcode } from "@/lib/read-barcode";
import { cameraErrorMessage, cameraSupported } from "@/lib/scan";

const EVERY_MS = 220; // between two looks at the picture: quick to the eye, easy on the battery
const MAX_SIDE = 1280;

/**
 * Live barcode reader. Pictures are looked at on this device and thrown away; the camera is switched
 * off when a code is found, when this closes and when the page is left.
 */
export function PackScanner({ onCode, onClose }: { onCode: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const done = useRef(onCode);
  done.current = onCode;
  const [state, setState] = useState<"starting" | "live" | "none">("starting");
  const [message, setMessage] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!cameraSupported()) {
      setState("none");
      setMessage("This device has no camera the app can use. Choose a photo of the pack instead.");
      return;
    }
    let open = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const hint = setTimeout(() => setSlow(true), 9000);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });

    async function look() {
      const v = video.current;
      if (!open) return;
      if (v?.videoWidth && context) {
        const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        context.drawImage(v, 0, 0, canvas.width, canvas.height);
        try {
          const text = await readBarcode(context.getImageData(0, 0, canvas.width, canvas.height));
          if (!open) return;
          if (text) {
            navigator.vibrate?.(60);
            return done.current(text);
          }
        } catch {
          if (!open) return;
          setMessage("The barcode reader couldn’t be loaded. Check your connection, or type the number instead.");
          return;
        }
      }
      timer = setTimeout(() => void look(), EVERY_MS);
    }

    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(async (s) => {
        stream = s;
        if (!open) return s.getTracks().forEach((t) => t.stop());
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => undefined);
        }
        setState("live");
        void look();
      })
      .catch((err) => {
        if (!open) return;
        setState("none");
        setMessage(cameraErrorMessage(err));
      });
    return () => {
      open = false;
      clearTimeout(timer);
      clearTimeout(hint);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const fromPhoto = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    try {
      const text = await readBarcode(file);
      if (text) done.current(text);
      else setMessage("No code was found in that photo. Try again closer, in good light, with the code flat and sharp.");
    } catch {
      setMessage("That photo couldn’t be read. Try another one, or type the number instead.");
    }
  }, []);

  return (
    <div className="space-y-3">
      {state !== "none" && (
        <div className="relative mx-auto aspect-[4/3] max-h-[60vh] w-full overflow-hidden rounded-xl bg-brand-950">
          <video ref={video} muted playsInline aria-label="Camera view. Hold the code on the pack inside the frame." className="h-full w-full object-cover" />
          <div aria-hidden className="pointer-events-none absolute inset-[14%] rounded-xl shadow-[0_0_0_999px_rgb(12_41_47/0.55)]">
            {["left-0 top-0 border-l-4 border-t-4 rounded-tl-xl", "right-0 top-0 border-r-4 border-t-4 rounded-tr-xl", "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-xl", "bottom-0 right-0 border-b-4 border-r-4 rounded-br-xl"].map((c) => (
              <span key={c} className={`absolute h-9 w-9 border-teal-500 ${c}`} />
            ))}
          </div>
          <button type="button" onClick={onClose} aria-label="Close the scanner" className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-brand-950/70 text-white">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
      )}
      {state !== "none" && (
        <p role="status" className="text-center text-sm text-ink-soft">
          {state === "starting" ? "Starting the camera…" : slow ? "Still looking. Move closer, avoid glare, and prefer the small square code." : "Hold the square code or the barcode inside the frame. It is read by itself."}
        </p>
      )}
      {message && <Alert tone="warning">{message}</Alert>}
      <div className="flex flex-wrap justify-center gap-2">
        <label className="inline-flex min-h-control cursor-pointer items-center gap-2 rounded-control border border-line-strong/60 bg-surface px-4 text-sm font-semibold text-ink focus-within:outline focus-within:outline-[3px] focus-within:outline-info-700 hover:bg-sunken">
          <ImageUp className="h-4 w-4" aria-hidden /> Use a photo
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {state === "none" && <Button variant="ghost" onClick={onClose}>Close</Button>}
      </div>
      <p className="text-center text-xs text-ink-soft">Pictures are read on this device. They are not saved or sent.</p>
    </div>
  );
}
