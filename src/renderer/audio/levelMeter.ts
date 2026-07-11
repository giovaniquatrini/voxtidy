type LevelMeterOptions = {
  onLevel: (level: number) => void;
};

export type LevelMeter = {
  setDevice: (deviceId: string | null) => Promise<void>;
  stop: () => void;
};

// Live microphone level meter used in Settings to preview capture per device.
export function createLevelMeter({ onLevel }: LevelMeterOptions): LevelMeter {
  let audioContext: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let stream: MediaStream | null = null;
  let buffer: Float32Array | null = null;
  let frame: number | null = null;
  let stopped = false;
  let token = 0;

  async function setDevice(deviceId: string | null): Promise<void> {
    const current = ++token;
    teardownStream();
    if (stopped) return;

    let nextStream: MediaStream;
    try {
      nextStream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { deviceId: { exact: deviceId } } : true,
        video: false,
      });
    } catch {
      onLevel(0);
      return;
    }

    // A newer setDevice() or stop() ran while getUserMedia was pending.
    if (stopped || current !== token) {
      nextStream.getTracks().forEach((track) => track.stop());
      return;
    }

    stream = nextStream;
    audioContext ??= new AudioContext();
    if (audioContext.state === "suspended") void audioContext.resume();
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.8;
    buffer = new Float32Array(analyser.fftSize);
    source = audioContext.createMediaStreamSource(stream);
    source.connect(analyser);

    if (frame === null) loop();
  }

  function loop(): void {
    frame = requestAnimationFrame(loop);
    if (!analyser || !buffer) return;
    analyser.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i];
    onLevel(rmsToLevel(Math.sqrt(sum / buffer.length)));
  }

  function teardownStream(): void {
    source?.disconnect();
    source = null;
    analyser = null;
    buffer = null;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  }

  function stop(): void {
    stopped = true;
    token += 1;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    teardownStream();
    void audioContext?.close();
    audioContext = null;
    onLevel(0);
  }

  return { setDevice, stop };
}

export type StreamAnalyser = {
  stop: () => void;
};

// Analyse an existing recording stream. Does not own the stream: stop() only
// tears down the analysis nodes, never the tracks the caller is recording.
export function createStreamAnalyser(
  stream: MediaStream,
  onLevel: (level: number) => void
): StreamAnalyser {
  const audioContext = new AudioContext();
  if (audioContext.state === "suspended") void audioContext.resume();
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.8;
  const buffer = new Float32Array(analyser.fftSize);
  const source = audioContext.createMediaStreamSource(stream);
  source.connect(analyser);

  let frame: number | null = requestAnimationFrame(loop);
  let stopped = false;

  function loop(): void {
    if (stopped) return;
    frame = requestAnimationFrame(loop);
    analyser.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i];
    onLevel(rmsToLevel(Math.sqrt(sum / buffer.length)));
  }

  function stop(): void {
    stopped = true;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    source.disconnect();
    void audioContext.close();
    onLevel(0);
  }

  return { stop };
}

// Map an RMS amplitude to a 0..1 bar level using a -60..0 dB scale.
function rmsToLevel(rms: number): number {
  if (rms <= 0) return 0;
  const db = 20 * Math.log10(rms);
  const level = (db + 60) / 60;
  return Math.max(0, Math.min(1, level));
}
