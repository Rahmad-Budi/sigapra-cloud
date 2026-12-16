import { useEffect, useState } from "react";
import { Camera, Keyboard, ScanLine } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { beep } from "@/lib/scan";

type ScannerInstance = {
  start: (...args: unknown[]) => Promise<unknown>;
  stop: () => Promise<unknown>;
  clear: () => Promise<void> | void;
  isScanning?: boolean;
};

type Html5QrcodeCtorType = new (elementId: string) => ScannerInstance;

function loadHtml5QrcodeScript(): Promise<Html5QrcodeCtorType | undefined> {
  const w = window as unknown as { Html5Qrcode?: Html5QrcodeCtorType };
  if (w.Html5Qrcode) return Promise.resolve(w.Html5Qrcode);

  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-html5-qrcode="true"]') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve(w.Html5Qrcode), { once: true });
      existing.addEventListener("error", () => resolve(undefined), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "/html5-qrcode.min.js";
    script.async = true;
    script.dataset.html5Qrcode = "true";
    script.onload = () => resolve(w.Html5Qrcode);
    script.onerror = () => resolve(undefined);
    document.head.appendChild(script);
    { find: /^html5-qrcode$/, replacement: path.resolve(rootDir, "./src/lib/html5-qrcode-stub.ts") },
  });
}

export default function ScannerModal({
  open,
  onOpenChange,
  onDetected,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDetected: (code: string) => void;
}) {
  const [cam, setCam] = useState<"idle" | "on" | "error">("idle");
  const [manual, setManual] = useState("");

  useEffect(() => {
    if (!open) return;

    let scanner: ScannerInstance | null = null;
    let done = false;

    const timer = setTimeout(async () => {
      try {
        const Html5QrcodeCtor = await loadHtml5QrcodeScript();
        if (!Html5QrcodeCtor || done) {
          if (!done) setCam("error");
          return;
        }

        scanner = new Html5QrcodeCtor("sigapra-scanner-region");
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 260, height: 150 } },
          (text: string) => {
            if (done) return;
            done = true;
            beep();
            onDetected(String(text).trim());
          },
          () => {}
        );
        if (!done) setCam("on");
      } catch {
        if (!done) setCam("error");
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      done = true;
      setCam("idle");
      if (scanner?.isScanning) {
        scanner.stop().then(() => scanner?.clear()).catch(() => {});
      }
    };
  }, [open, onDetected]);

  const submit = () => {
    if (!manual.trim()) return;
    beep();
    onDetected(manual.trim());
    setManual("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" data-testid="scanner-modal">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="size-5 text-brand" /> Scan Barcode / QR
          </DialogTitle>
          <DialogDescription>
            Arahkan kamera ke label, gunakan scanner USB/Bluetooth, atau ketik stockcode.
          </DialogDescription>
        </DialogHeader>
        <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-navy-deep">
          <div id="sigapra-scanner-region" className="size-full [&_video]:size-full [&_video]:object-cover" />
          {cam !== "on" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-sm text-slate-300">
              <Camera className="size-8" />
              {cam === "error"
                ? "Kamera tidak tersedia / izin ditolak. Gunakan input manual di bawah."
                : "Menyiapkan kamera…"}
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-10 top-1/2 h-0.5 bg-signal shadow-[0_0_12px_#F59E0B] animate-scan" />
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Keyboard className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              data-testid="scanner-manual-input"
              className="pl-8 font-mono"
              placeholder="Stockcode / barcode + Enter"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
            />
          </div>
          <Button data-testid="scanner-manual-submit" onClick={submit}>
            Cari
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
