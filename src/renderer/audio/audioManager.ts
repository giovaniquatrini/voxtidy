import { t } from "../i18n";

type StartOpts = {
  mimeType?: string;
};

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4",
];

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

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        channelCount: 1,
        sampleRate: 48000,
      },
      video: false,
    });

    try {
      this.chunks = [];
      this.rec = new MediaRecorder(this.stream, {
        mimeType: selectMimeType(opts.mimeType),
      });
      this.rec.ondataavailable = (event) => {
        if (event.data.size > 0) this.chunks.push(event.data);
      };
      this.rec.start();
      this._recording = true;
    } catch (error) {
      this.cleanup();
      throw error;
    }
  }

  async stop(): Promise<Blob> {
    if (!this._recording || !this.rec) throw new Error(t("notRecording"));

    const rec = this.rec;
    this._recording = false;

    const done = new Promise<Blob>((resolve, reject) => {
      rec.onerror = () => reject(new Error(t("failedRecord")));
      rec.onstop = () => {
        const blob = new Blob(this.chunks, { type: rec.mimeType });
        this.cleanup();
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

  private cleanup() {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.rec = null;
    this.stream = null;
    this.chunks = [];
    this._recording = false;
  }
}

function selectMimeType(preferred?: string): string {
  const candidates = preferred ? [preferred, ...MIME_CANDIDATES] : MIME_CANDIDATES;
  const supported = candidates.find((mimeType) =>
    MediaRecorder.isTypeSupported(mimeType)
  );
  if (!supported) throw new Error(t("unsupportedAudio"));
  return supported;
}

export const audioManager = new AudioManager();
