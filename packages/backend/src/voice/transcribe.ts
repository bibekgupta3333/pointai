import { writeFileSync, unlinkSync, existsSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { execSync } from "child_process";

export async function transcribeAudio(audioBase64: string): Promise<string> {
  if (!audioBase64) throw new Error("No audio data provided");

  const tmpFile = join(tmpdir(), `pointer-voice-${Date.now()}.wav`);
  try {
    const buffer = Buffer.from(audioBase64, "base64");
    writeFileSync(tmpFile, buffer);

    const whisperBin = "whisper";
    const result = execSync(`${whisperBin} "${tmpFile}" --output-txt -`, {
      encoding: "utf-8",
      timeout: 30000,
    });
    return result.trim();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Transcription failed: ${msg}`);
  } finally {
    if (existsSync(tmpFile)) {
      try { unlinkSync(tmpFile); } catch { /* best-effort cleanup */ }
    }
  }
}
