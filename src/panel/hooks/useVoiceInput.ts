import { invoke } from "@tauri-apps/api/core";
import { useCallback, useRef, useState } from "react";

const SILENCE_TIMEOUT_MS = 1500;
const MAX_RECORDING_MS = 25000;
const RMS_THRESHOLD = 0.01;

export function useVoiceInput() {
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startTimeRef = useRef(0);
  const chunksRef = useRef<Blob[]>([]);

  const stopRecording = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }, []);

  const startRecording = useCallback(
    async (onResult: (text: string) => void): Promise<void> => {
      setError(null);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

        // VAD via AnalyserNode
        const audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        let lastSpeech = Date.now();
        const vadInterval = setInterval(() => {
          analyser.getByteTimeDomainData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const val = (dataArray[i] - 128) / 128;
            sum += val * val;
          }
          const rms = Math.sqrt(sum / dataArray.length);

          if (rms > RMS_THRESHOLD) {
            lastSpeech = Date.now();
          }

          const silenceDuration = Date.now() - lastSpeech;
          const totalDuration = Date.now() - startTimeRef.current;

          if (silenceDuration >= SILENCE_TIMEOUT_MS && totalDuration > 2000) {
            stopRecording();
          }

          if (totalDuration >= MAX_RECORDING_MS) {
            stopRecording();
            setError("Recording too long");
          }
        }, 200);

        chunksRef.current = [];
        startTimeRef.current = Date.now();

        const recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };

        recorder.onstop = async () => {
          clearInterval(vadInterval);
          audioCtx.close();
          stream.getTracks().forEach((t) => t.stop());

          const blob = new Blob(chunksRef.current, { type: "audio/webm" });
          const buffer = await blob.arrayBuffer();
          const base64 = btoa(
            new Uint8Array(buffer).reduce((acc, b) => acc + String.fromCharCode(b), ""),
          );

          try {
            const text = await invoke<string>("transcribe_audio", { audioBase64: base64 });
            if (text) onResult(text);
          } catch (err) {
            setError(String(err));
          }
        };

        recorder.start(100);
        setRecording(true);
      } catch (err) {
        setError("Microphone access denied");
      }
    },
    [stopRecording],
  );

  return { recording, error, startRecording, stopRecording };
}
