type StartOpts = {
  mimeType?: string; // "audio/webm;codecs=opus"
};

export class AudioManager {
  private rec: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private stream: MediaStream | null = null;
  private _recording = false;

  get recording() {
    return this._recording;
  }

  async start(opts: StartOpts = {}): Promise<void> {
    if (this._recording) return;
    const mimeType = opts.mimeType ?? "audio/webm;codecs=opus";

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        channelCount: 1,
        sampleRate: 48000,
      },
      video: false,
    });

    this.chunks = [];
    this.rec = new MediaRecorder(this.stream, { mimeType });
    this.rec.ondataavailable = (e) => this.chunks.push(e.data);
    this.rec.start();
    this._recording = true;
  }

  async stop(): Promise<Blob> {
    if (!this._recording || !this.rec) throw new Error("not recording");

    const rec = this.rec;
    const stream = this.stream;
    this._recording = false;

    const done = new Promise<Blob>((resolve) => {
      rec.onstop = () => {
        try {
          stream?.getTracks().forEach((t) => t.stop());
        } catch (e) {
          console.error(e);
        }
        const blob = new Blob(this.chunks, { type: rec.mimeType });
        this.rec = null;
        this.stream = null;
        this.chunks = [];
        resolve(blob);
      };
    });

    rec.stop();
    return done;
  }

  async toggle(): Promise<Blob | null> {
    if (this._recording) return await this.stop();
    await this.start();
    return null;
  }
}

export const audioManager = new AudioManager();
