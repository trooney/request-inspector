export const CAPTURE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export function assertValidCaptureId(captureId: string): void {
  if (!CAPTURE_ID_PATTERN.test(captureId)) {
    throw new Error("Invalid capture ID.");
  }
}
