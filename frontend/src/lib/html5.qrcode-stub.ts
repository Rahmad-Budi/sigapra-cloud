export type Html5QrcodeInstance = {
  start: (...args: unknown[]) => Promise<unknown>;
  stop: () => Promise<unknown>;
  clear: () => Promise<void> | void;
  isScanning?: boolean;
};

export type Html5QrcodeConstructor = new (elementId: string, verbose?: boolean) => Html5QrcodeInstance;

export const Html5Qrcode: Html5QrcodeConstructor | undefined =
  typeof window !== "undefined"
    ? (window as unknown as { Html5Qrcode?: Html5QrcodeConstructor }).Html5Qrcode
    : undefined;

export const Html5QrcodeScanner = undefined;
export const Html5QrcodeSupportedFormats = {};
export const Html5QrcodeScannerState = {};
export const Html5QrcodeScanType = {};

export default {
  Html5Qrcode,
  Html5QrcodeScanner,
  Html5QrcodeSupportedFormats,
  Html5QrcodeScannerState,
  Html5QrcodeScanType,
};
