// Keep the recording in memory. Emit mono PCM with 250 ms of padding at each end.
export function wav(chunks: Float32Array[], rate: number) {
  const stride = rate / 16000;
  const size = chunks.reduce((n, c) => n + c.length, 0);
  const src = new Float32Array(size);
  let offset = 0;
  for (const c of chunks) {
    src.set(c, offset);
    offset += c.length;
  }
  const n = Math.floor(size / stride);
  const bytes = new Uint8Array(44 + n * 2),
    v = new DataView(bytes.buffer);
  for (const [at, name] of [
    [0, "RIFF"],
    [8, "WAVEfmt "],
    [36, "data"],
  ] as const)
    bytes.set(new TextEncoder().encode(name), at);
  for (const [at, num] of [
    [4, n * 2 + 36],
    [16, 16],
    [24, 16000],
    [28, 32000],
    [40, n * 2],
  ])
    v.setUint32(at, num, true);
  for (const [at, num] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    v.setUint16(at, num, true);
  for (let i = 0; i < n; i++) {
    let sum = 0,
      start = Math.floor(i * stride),
      end = Math.max(start + 1, Math.floor((i + 1) * stride));
    for (let j = start; j < end; j++) sum += src[j];
    v.setInt16(
      44 + 2 * i,
      Math.max(-1, Math.min(1, sum / (end - start))) * 32767,
      true,
    );
  }
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}
export async function record(
  signal: AbortSignal,
  auto: boolean,
  level: (x: number) => void,
  finish: () => void,
) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { noiseSuppression: true, echoCancellation: true },
  });
  const release = () => stream.getTracks().forEach((t) => t.stop());
  if (signal.aborted) {
    release();
    throw Error("Canceled");
  }
  let ctx: AudioContext;
  try {
    ctx = new AudioContext();
  } catch (e) {
    release();
    throw e;
  }
  const frames: Float32Array[] = [];
  let first = -1,
    last = 0,
    hits = 0;
  const timeout = setTimeout(finish, 60000);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    release();
    void ctx.close().catch(() => {});
  };
  signal.addEventListener("abort", close, { once: true });
  try {
    await ctx.resume();
    signal.throwIfAborted();
    const input = ctx.createMediaStreamSource(stream),
      processor = ctx.createScriptProcessor(2048, 1, 1);
    input.connect(processor);
    processor.connect(ctx.destination);
    const perSecond = ctx.sampleRate / 2048;
    processor.onaudioprocess = (e) => {
      if (signal.aborted || closed) return;
      const c = e.inputBuffer.getChannelData(0).slice();
      const rms = Math.sqrt(c.reduce((a, x) => a + x * x, 0) / c.length);
      frames.push(c);
      level(Math.min(1, rms * 16));
      if (rms > 0.009) {
        if (first < 0) first = frames.length - 1;
        last = frames.length;
        hits++;
      }
      if (auto && hits >= 3 && frames.length - last > 1.45 * perSecond)
        finish();
    };
    return () => {
      signal.removeEventListener("abort", close);
      close();
      if (hits < 2)
        throw Error("No speech detected. Check your microphone and try again.");
      return wav(
        frames.slice(
          Math.max(0, first - Math.ceil(perSecond / 4)),
          last + Math.ceil(perSecond / 4),
        ),
        ctx.sampleRate,
      );
    };
  } catch (e) {
    signal.removeEventListener("abort", close);
    close();
    throw e;
  }
}

