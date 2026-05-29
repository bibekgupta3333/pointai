import { ChildProcess, exec } from "child_process";

export class TtsPlayer {
  private process: ChildProcess | null = null;

  speak(text: string): Promise<void> {
    this.stop();
    return new Promise((resolve, reject) => {
      const escaped = text.replace(/"/g, '\\"').replace(/'/g, "\\'");
      let cmd: string;
      switch (process.platform) {
        case "darwin":
          cmd = `say "${escaped}"`;
          break;
        case "win32":
          cmd = `powershell -Command "Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).Speak('${escaped.replace(/'/g, "''")}')"`;
          break;
        case "linux":
          cmd = `spd-say "${escaped}" 2>/dev/null || espeak "${escaped}" 2>/dev/null`;
          break;
        default:
          resolve();
          return;
      }
      this.process = exec(cmd, (err) => {
        this.process = null;
        if (err && !err.killed) reject(err);
        else resolve();
      });
    });
  }

  stop(): void {
    if (this.process) {
      this.process.kill("SIGTERM");
      this.process = null;
    }
  }

  isSpeaking(): boolean {
    return this.process !== null && this.process.exitCode === null;
  }
}

let _instance: TtsPlayer | null = null;

export function getTtsPlayer(): TtsPlayer {
  if (!_instance) _instance = new TtsPlayer();
  return _instance;
}
