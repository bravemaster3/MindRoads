/** Stands in for the engine: does a little work on every beat and reports when it ran. */
const encoder = new TextEncoder();
self.onmessage = async ({ data }: MessageEvent<number>) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode("x".repeat(1_000_000) + data),
  );
  self.postMessage({ sequence: data, at: performance.now(), size: digest.byteLength });
};
