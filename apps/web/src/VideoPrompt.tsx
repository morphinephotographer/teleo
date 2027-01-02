import { useEffect, useRef, useState } from "react";
import type { Key } from "./i18n";
import { Icon, IconButton } from "./ui";

type State = "off" | "opening" | "preview" | "recording" | "saving" | "saved";
type Take = { blob: Blob; url: string; name: string };
export const cameraSupported = () =>
  typeof window !== "undefined" &&
  window.isSecureContext &&
  !!navigator.mediaDevices?.getUserMedia &&
  typeof MediaRecorder !== "undefined";

export function useVideoPrompt() {
  const [state, setState] = useState<State>("off");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [take, setTake] = useState<Take | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<Key | null>(null);
  const [muted, setMuted] = useState(false);
  const [nearLens, setNearLens] = useState(true);
  const currentStream = useRef<MediaStream | null>(null);
  const currentRecorder = useRef<MediaRecorder | null>(null);
  const currentTake = useRef<Take | null>(null);
  const generation = useRef(0);
  const started = useRef(0);
  const disposed = useRef(false);
  const saved = useRef(false);
  const mounted = useRef(true);
  const stateRef = useRef(state);
  stateRef.current = state;
  const change = (next: State) => {
    stateRef.current = next;
    if (mounted.current) setState(next);
  };
  const release = () => {
    generation.current++;
    currentStream.current?.getTracks().forEach((track) => track.stop());
    currentStream.current = null;
    if (mounted.current) {
      setStream(null);
      setMuted(false);
    }
  };
  const clearTake = () => {
    if (currentTake.current) URL.revokeObjectURL(currentTake.current.url);
    currentTake.current = null;
    if (mounted.current) setTake(null);
    saved.current = false;
  };
  const stop = () => {
    const recorder = currentRecorder.current;
    if (recorder && recorder.state !== "inactive") {
      change("saving");
      recorder.stop();
    }
  };
  function suspend() {
    if (stateRef.current === "off") return;
    stop();
    release();
    if (stateRef.current !== "saving" && stateRef.current !== "saved")
      change("off");
  }
  async function open() {
    if (stateRef.current !== "off") return;
    setError(null);
    if (!cameraSupported()) {
      setError("cameraUnavailable");
      return;
    }
    change("opening");
    const request = ++generation.current;
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "user" },
          width: { ideal: innerWidth < innerHeight ? 1080 : 1920 },
          height: { ideal: innerWidth < innerHeight ? 1920 : 1080 },
        },
        audio: true,
      });
      if (request !== generation.current || disposed.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      if (!media.getAudioTracks().length || !media.getVideoTracks().length) {
        media.getTracks().forEach((track) => track.stop());
        throw new Error("missing media track");
      }
      currentStream.current = media;
      for (const track of media.getTracks()) {
        const updateMute = () => {
          if (currentStream.current === media)
            setMuted(
              media
                .getTracks()
                .some((item) => item.muted || item.readyState !== "live"),
            );
        };
        track.addEventListener("mute", updateMute);
        track.addEventListener("unmute", updateMute);
        track.addEventListener("ended", () => {
          if (currentStream.current !== media) return;
          setError("cameraInterrupted");
          stop();
          release();
          if (stateRef.current !== "saving") change("off");
        });
      }
      setStream(media);
      setMuted(media.getTracks().some((track) => track.muted));
      change("preview");
    } catch (failure) {
      if (request !== generation.current || !mounted.current) return;
      setError(
        (failure as Error).name === "NotAllowedError"
          ? "cameraPermission"
          : "cameraUnavailable",
      );
      change("off");
    }
  }
  function record() {
    const media = currentStream.current;
    if (!media || stateRef.current !== "preview") return;
    if (
      media
        .getTracks()
        .some((track) => track.muted || track.readyState !== "live")
    ) {
      setError("cameraInterrupted");
      return;
    }
    clearTake();
    setError(null);
    const parts: Blob[] = [];
    try {
      const mimeType = [
        "video/mp4;codecs=avc1.42001f,mp4a.40.2",
        "video/mp4",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ].find((mime) => MediaRecorder.isTypeSupported(mime));
      const recorder = mimeType
        ? new MediaRecorder(media, { mimeType })
        : new MediaRecorder(media);
      recorder.ondataavailable = (event) => {
        if (event.data.size) parts.push(event.data);
      };
      recorder.onerror = () => {
        if (mounted.current) setError("cameraRecordError");
        stop();
      };
      recorder.onstop = () => {
        currentRecorder.current = null;
        if (!mounted.current) return;
        const blob = new Blob(parts, {
          type: recorder.mimeType || parts[0]?.type || "video/webm",
        });
        if (blob.size === 0) {
          setError("cameraRecordError");
          change(currentStream.current ? "preview" : "off");
          return;
        }
        const result = {
          blob,
          url: URL.createObjectURL(blob),
          name:
            "Teleo-" +
            new Date().toISOString().replace(/[:.]/g, "-") +
            (blob.type.includes("mp4") ? ".mp4" : ".webm"),
        };
        currentTake.current = result;
        setTake(result);
        setSeconds(Math.floor((Date.now() - started.current) / 1000));
        change("saved");
      };
      recorder.start(1000);
      currentRecorder.current = recorder;
      started.current = Date.now();
      setSeconds(0);
      change("recording");
    } catch {
      setError("cameraRecordError");
    }
  }
  async function save() {
    const result = currentTake.current;
    if (!result) return;
    const file = new File([result.blob], result.name, {
      type: result.blob.type,
    });
    // iOS uses the system share sheet when it supports files, including Save to Files.
    if (navigator.canShare?.({ files: [file] }) && navigator.share) {
      try {
        await navigator.share({ files: [file], title: result.name });
        saved.current = true;
        return;
      } catch (failure) {
        if ((failure as Error).name === "AbortError") return;
      }
    }
    const anchor = document.createElement("a");
    anchor.href = result.url;
    anchor.download = result.name;
    anchor.click();
    saved.current = true;
  }
  function canLeave(discard: string) {
    if (stateRef.current === "recording") {
      stop();
      return false;
    }
    if (stateRef.current === "saving") return false;
    return !currentTake.current || saved.current || window.confirm(discard);
  }
  function close(discard: string) {
    if (!canLeave(discard)) return false;
    clearTake();
    release();
    change("off");
    setError(null);
    return true;
  }
  function next(discard: string) {
    if (!canLeave(discard)) return;
    clearTake();
    setSeconds(0);
    setError(null);
    change(currentStream.current ? "preview" : "off");
  }
  useEffect(() => {
    if (state !== "recording") return;
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - started.current) / 1000)),
      250,
    );
    return () => clearInterval(timer);
  }, [state]);
  useEffect(() => {
    mounted.current = true;
    disposed.current = false;
    const interrupt = () => {
      if (!document.hidden) return;
      if (currentRecorder.current?.state === "recording")
        currentRecorder.current.stop();
      if (stateRef.current === "recording") change("saving");
      release();
      if (stateRef.current !== "saving" && stateRef.current !== "saved")
        change("off");
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (
        stateRef.current === "recording" ||
        stateRef.current === "saving" ||
        (currentTake.current && !saved.current)
      ) {
        event.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", interrupt);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      disposed.current = true;
      mounted.current = false;
      document.removeEventListener("visibilitychange", interrupt);
      window.removeEventListener("beforeunload", beforeUnload);
      const recorder = currentRecorder.current;
      if (recorder?.state !== "inactive") {
        if (recorder) {
          recorder.onstop = null;
          recorder.ondataavailable = null;
          recorder.stop();
        }
      }
      release();
      clearTake();
    };
    // Stable refs intentionally own the capture lifecycle.
  }, []);
  return {
    state,
    stream,
    take,
    seconds,
    error,
    muted,
    nearLens,
    setNearLens,
    suspend,
    open,
    record,
    stop,
    save,
    close,
    next,
  };
}
export type VideoPrompt = ReturnType<typeof useVideoPrompt>;

export function CameraPreview({ camera }: { camera: VideoPrompt }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!video.current) return;
    video.current.srcObject = camera.stream;
    if (camera.stream) void video.current.play().catch(() => {});
    // Releasing the DOM element does not stop the actual recorder.
  }, [camera.stream]);
  return (
    <div className="camera-preview-layer" aria-hidden="true">
      <video ref={video} autoPlay playsInline muted />
      <div className="camera-shade" />
    </div>
  );
}
export function CameraStatus({
  camera,
  t,
}: {
  camera: VideoPrompt;
  t: (key: Key) => string;
}) {
  if (camera.state === "off" && !camera.error) return null;
  const time =
    String(Math.floor(camera.seconds / 60)).padStart(2, "0") +
    ":" +
    String(camera.seconds % 60).padStart(2, "0");
  return (
    <div
      className={
        "camera-status" + (camera.state === "recording" ? " recording" : "")
      }
      role="status"
    >
      <span className="camera-info">
        <i className="camera-dot" />
        {t(
          camera.muted
            ? "cameraInterrupted"
            : (camera.error ??
                (camera.state === "recording"
                  ? "cameraREC"
                  : camera.state === "saving"
                    ? "cameraSaving"
                    : camera.state === "saved"
                      ? "cameraSaved"
                      : camera.state === "opening"
                        ? "cameraOpening"
                        : "cameraFront")),
        )}
      </span>
      {(camera.state === "recording" ||
        camera.state === "saving" ||
        camera.state === "saved") && <output>{time}</output>}
      {camera.state === "saved" && (
        <>
          <button onClick={() => void camera.save()}>
            <Icon name="export" />
            {t("cameraSave")}
          </button>
          <IconButton
            name="restart"
            label={t("cameraNew")}
            onClick={() => camera.next(t("cameraDiscard"))}
          />
        </>
      )}
      {camera.state === "preview" && (
        <IconButton
          name="focus"
          label={t("cameraNearLens")}
          active={camera.nearLens}
          onClick={() => camera.setNearLens(!camera.nearLens)}
        />
      )}
    </div>
  );
}
