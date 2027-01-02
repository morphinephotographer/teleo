import {
  desktop,
  macOverride,
  prepareTake,
  macLabel,
  readable,
  scriptMeta,
} from "./mac-studio";
import { voiceMode } from "./voice-mode";
import type { VoiceOffer } from "../../../packages/protocol/remote-voice";
import type {
  QuickSend,
  QuickSendAck,
} from "../../../packages/protocol/quick-send";
import React, {
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { makeInvitationQR } from "./qr";
import { makeTeleoCode } from "./teleo-code";
import { phonePairingIssue } from "./pairing-origin";
import { Wordmark } from "./Wordmark";
import { LanguageControl, LanguageList } from "./LanguageControl";
import { useLocale } from "./useLocale";
import { hasWorkspaceHistory, type WelcomeSettings } from "./welcome";
import {
  Playback,
  createScript,
  exportBundle,
  parseBundle,
  standardKeys,
  keyboardSafe,
  actions,
  type Script,
  type Preferences,
  type Revision,
  type Folder,
  type Action,
  type Command,
} from "../../../packages/protocol/domain";
import {
  dictionaries,
  detectLocale,
  localGet,
  localSet,
  type Key,
} from "./i18n";
import { storage } from "./storage";
import { DraftWriter } from "./drafts";
import { RemoteLink, type PlaybackState } from "./remote";
import {
  type ControlCommand,
  type ControlValues,
} from "../../../packages/protocol/control";
import { ActionDialog } from "./ActionDialog";
import { EditorTools, FindBar } from "./EditorTools";
import { ImportFileError, importTitle, readTextFile } from "./import-file";
import { version as appVersion } from "../../../package.json";
import { LibraryPanel, type LibraryAction } from "./LibraryPanel";
import { Tour, tourNeeded } from "./Tour";
import { Icon, IconButton, Sheet, type IconName } from "./ui";
import { TeleoSelect, Popover } from "./menus";
import { RemoteController } from "./RemoteController";
import { HostPreview } from "./host-preview";
import {
  PreviewReceiver,
  paragraphs as previewParagraphs,
  type PreviewPermission,
  type PreviewEnvelope,
} from "../../../packages/protocol/preview";
import { ReaderDock } from "./ReaderDock";
import {
  captureAnchor,
  restoreAnchor,
  type ReadingAnchor,
} from "./reading-anchor";
import {
  scrollToTextOffset,
  scrollTopForTextOffset,
  textOffsetAtView,
  textPositionAtView,
} from "./text-position";
import {
  VoiceFollow,
  voiceFollowSupported,
  type VoiceError,
  type VoiceStatus,
} from "./voice-follow";
import {
  macEngine,
  macSpeechAvailable,
  prepareMacSpeech,
  setMacEngine,
  type MacEngine,
} from "./native-speech";
import { speechLanguage } from "../../../packages/protocol/speech-follow";
import { r400Keys, r400Shortcut, bindReaderKeyboard, R400Hold } from "./r400";
import { readerShortcut } from "./reader-keyboard";
import {
  createReaderFullscreen,
  type FullscreenFailure,
} from "./reader-fullscreen";
import "./style.css";
import "./polish.css";
import "./mobile-studio.css";
import { CameraPreview, CameraStatus, useVideoPrompt } from "./VideoPrompt";
import { Dictation } from "./Dictation";
const engine = new Playback();
function download(name: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function App() {
  const [locale, setLocale] = useLocale();
  const mobileQuery =
    "(max-width: 900px), (pointer: coarse) and (max-width: 1400px)";
  const [mobileStudio, setMobileStudio] = useState(
    () => !desktop && matchMedia(mobileQuery).matches,
  );
  useEffect(() => {
    const media = matchMedia(mobileQuery);
    const update = () => setMobileStudio(!desktop && media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const camera = useVideoPrompt();
  const [dictationOpen, setDictationOpen] = useState(false);
  const dictationSelection = useRef<{
    id: string;
    start: number;
    end: number;
  } | null>(null);
  const localeRef = useRef(locale);
  localeRef.current = locale;
  useEffect(() => {
    if (desktop)
      (
        window as Window & {
          webkit?: {
            messageHandlers?: {
              teleoLocale?: { postMessage: (l: string) => void };
            };
          };
        }
      ).webkit?.messageHandlers?.teleoLocale?.postMessage(locale);
  }, [locale]);
  const welcomeContext = useRef({
    returning: hasWorkspaceHistory(),
    recovered: false,
  });
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [welcomeSettings, setWelcomeSettings] = useState<WelcomeSettings>({
    handled: true,
    autoCreate: localGet("teleo.demo.auto") !== "false",
    records: [],
  });
  const t = (key: Key) =>
    macOverride(locale, key) ||
    dictionaries[locale][key] ||
    dictionaries.en[key];
  const [macHelp, setMacHelp] = useState(false);
  const [approval, setApproval] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [receivedText, setReceivedText] = useState<{
    message: QuickSend;
    target: string;
  } | null>(null);
  const incoming = useRef<typeof receivedText>(null);
  const [reviewText, setReviewText] = useState(false);
  const transferResults = useRef(new Map<string, QuickSendAck>());
  const transferBusy = useRef(new Set<string>());
  const [libraryOpen, setLibraryOpen] = useState(() => innerWidth > 900);
  const [lastReadScript, setLastReadScript] = useState(
    () => localGet("teleo.lastReadScript") || "",
  );
  const libraryBeforeReading = useRef(libraryOpen);
  const [previewAllowed, setPreviewAllowed] = useState(
    () => localGet("teleo.previewAllowed") !== "false",
  );
  // The saved choice is distinct from the relay's existing session/epoch authorization.
  const previewChoice = useRef(previewAllowed);
  const previewInitializing = useRef(false);
  const [previewPending, setPreviewPending] = useState(false);
  const receiver = useRef(new PreviewReceiver());
  const lastPreviewPosition = useRef({ paragraph: 0, offset: 0 });
  const [, refreshPreview] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pairOpen, setPairOpen] = useState(false);
  const pairingIssue = phonePairingIssue(location.origin);
  const [inviteDeadline, setInviteDeadline] = useState(0);
  const [standardQR, setStandardQR] = useState(false);

  const [qrState, setQRState] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const inviteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const pairGeneration = useRef(0);
  const [actionDialog, setActionDialog] = useState<LibraryAction | null>(null);
  const [trash, setTrash] = useState<Script[]>([]);
  const [nativeFull, setNativeFull] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [fullscreenIssue, setFullscreenIssue] =
    useState<FullscreenFailure | null>(null);
  const fullscreenControl = useRef<ReturnType<
    typeof createReaderFullscreen
  > | null>(null);
  const readerKey = useRef<(event: KeyboardEvent) => void>(() => {});
  const r400Hold = useRef(new R400Hold());
  const readerRoot = useRef<HTMLElement>(null);
  const [focusPosition, setFocusPosition] = useState(
    () => Number(localGet("teleo.focusPosition")) || 35,
  );
  const [focusDimming, setFocusDimming] = useState(
    () => localGet("teleo.focusDimming") === "true",
  );

  const [letterSpacing, setLetterSpacing] = useState(() =>
    Math.max(0, Math.min(10, Number(localGet("teleo.letterSpacing")) || 0)),
  );
  useEffect(
    () => localSet("teleo.letterSpacing", String(letterSpacing)),
    [letterSpacing],
  );

  const [panel, setPanel] = useState<"library" | "editor" | "settings">(
    "library",
  );
  const [route, setRoute] = useState(
      location.pathname === "/" ? "/studio" : location.pathname,
    ),
    [scripts, setScripts] = useState<Script[]>([]),
    [selected, setSelected] = useState(""),
    [search, setSearch] = useState(""),
    [folders, setFolders] = useState<Folder[]>([]),
    [folder, setFolder] = useState(""),
    [status, setStatus] = useState<Key>("saved"),
    [notice, setNotice] = useState<Key | null>(null),
    [reading, setReading] = useState(false),
    [, setFrame] = useState(0),
    [controlsVisible, setControlsVisible] = useState(true),
    [revisions, setRevisions] = useState<Revision[] | null>(null),
    [online, setOnline] = useState(navigator.onLine);
  const shellRoot = useRef<HTMLDivElement>(null);
  // Derive the sidebar's width from the actual localized toolbar buttons,
  // including gaps, rather than guessing a fixed width for each language.
  useLayoutEffect(() => {
    if (route !== "/studio" || reading) return;
    const shell = shellRoot.current;
    const first = shell?.querySelector<HTMLElement>("header .tour-remote");
    const last = shell?.querySelector<HTMLElement>("header .topbar-library");
    const workspace = shell?.querySelector<HTMLElement>("main.workspace");
    const header = shell?.querySelector<HTMLElement>("header.topbar");
    if (!shell || !first || !last || !workspace || !header) return;
    const align = () => {
      const left = first.getBoundingClientRect().left;
      const right = last.getBoundingClientRect().right;
      const edge = workspace.getBoundingClientRect().right;
      if (right <= left) return;
      const width = Math.max(0, right - left);
      const inset = Math.max(0, edge - right);
      shell.style.setProperty("--library-control-width", width + "px");
      shell.style.setProperty("--library-right-inset", inset + "px");
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(first);
    observer.observe(last);
    observer.observe(header);
    observer.observe(workspace);
    window.addEventListener("resize", align);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", align);
    };
  }, [route, reading, locale]);

  const [profile, setProfile] = useState(
      localGet("teleo.profile") || "standard",
    ),
    [mapping, setMapping] = useState<
      Record<string, Action | "mirror" | "preset">
    >(() => {
      try {
        return JSON.parse(localGet("teleo.mapping") || "{}");
      } catch {
        return {};
      }
    }),
    [enabled, setEnabled] = useState(localGet("teleo.keys") !== "false"),
    [learn, setLearn] = useState<Action | "mirror" | "preset" | null>(null),
    [keyEvent, setKeyEvent] = useState(""),
    [testing, setTesting] = useState(false),
    [learnAction, setLearnAction] = useState<Action>("togglePlay"),
    [presets, setPresets] = useState(
      localGet("teleo.presets") || "0.75,1,1.25,1.5,2",
    );
  const [remoteStatus, setRemoteStatus] = useState<Key | null>(null),
    [invite, setInvite] = useState(""),
    [qr, setQR] = useState(""),
    [remoteState, setRemoteState] = useState<PlaybackState>({
      playing: false,
      speed: 1,
      position: 0,
    });
  const scriptsRef = useRef(scripts);
  scriptsRef.current = scripts;
  const welcomeLocaleQueue = useRef(Promise.resolve());
  const controlsTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const showControls = () => {
    setControlsVisible(true);
    clearTimeout(controlsTimer.current);
    if (engine.playing || voice.running)
      controlsTimer.current = setTimeout(() => setControlsVisible(false), 2100);
  };
  const remote = useRef(new RemoteLink()),
    viewport = useRef<HTMLDivElement>(null),
    content = useRef<HTMLDivElement>(null),
    currentRef = useRef<Script | null>(null),
    wake = useRef<WakeLockSentinel | null>(null),
    lastAck = useRef("");
  const lastHostState = useRef("");
  const effectiveFocus =
    camera.state !== "off" && camera.nearLens ? 18 : focusPosition;
  useEffect(() => {
    if (!reading || route !== "/studio") camera.suspend();
    // Camera's refs own lifecycle; don't rerun when the timer updates.
  }, [reading, route]);
  const focusPositionRef = useRef(effectiveFocus);
  focusPositionRef.current = effectiveFocus;
  // Voice follow: browser speech recognition moves the reading position.
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("off");
  const [voiceError, setVoiceError] = useState<
    VoiceError | "voicePhonePaused" | null
  >(null);
  const [voiceLanguage, setVoiceLanguage] = useState(
    () => localGet("teleo.voiceLanguage") || "auto",
  );
  useEffect(
    () => localSet("teleo.voiceLanguage", voiceLanguage),
    [voiceLanguage],
  );
  const [voiceSource, setVoiceSource] = useState<"local" | "phone">("local");
  /** teleo. for Mac: which recognizer listens. */
  const [voiceEngine, setVoiceEngine] = useState<MacEngine>(macEngine);
  const [phoneVoiceOffer, setPhoneVoiceOffer] = useState<VoiceOffer | null>(
    null,
  );
  const voiceGrant = useRef<{
    offer: VoiceOffer;
    target: string;
    lastSeen: number;
    heard: boolean;
    idle: boolean;
  } | null>(null);
  const voiceTarget = useRef<number | null>(null);
  const voiceScroll = useRef({
    desired: -1,
    velocity: 0,
    value: -1,
    userAt: 0,
    painted: -1,
    last: 0,
  });
  const [voice] = useState(
    () =>
      new VoiceFollow(
        (offset) => {
          voiceTarget.current = offset;
          voiceScroll.current.desired = -1;
        },
        (status, error) => {
          setVoiceStatus(status);
          setVoiceError(error ?? null);
        },
      ),
  );
  const voiceOn = voiceStatus === "starting" || voiceStatus === "listening";
  /** A deliberate move (wheel, swipe, line/paragraph controls): follow resumes from the guide once it settles. */
  const voiceManual = () => {
    if (voice.running) voiceScroll.current.userAt = performance.now();
  };
  const geometry = useRef<{
    script: string;
    anchor: ReadingAnchor;
    position: number;
    mirrored: boolean;
    scroll: number;
    layout: string;
  } | null>(null);
  const geometryHeld = useRef(false);
  const geometryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const viewPosition = (view: HTMLElement) => {
    // Safari can report elastic overscroll outside the scrollable range.
    const top = Math.max(0, Math.min(engine.maximum, view.scrollTop));
    return currentRef.current?.preferences.mirrorVertical
      ? engine.maximum - top
      : top;
  };
  const syncView = (view: HTMLElement) => {
    view.scrollTop = currentRef.current?.preferences.mirrorVertical
      ? engine.maximum - engine.position
      : engine.position;
  };
  const viewLayout = (view: HTMLElement) =>
    `${view.clientWidth}/${view.clientHeight}/${view.scrollHeight}`;
  const rememberGeometry = () => {
    const view = viewport.current,
      script = currentRef.current;
    if (!view || !script) return;
    if (
      !geometryHeld.current ||
      geometry.current?.script !== script.scriptId ||
      (!engine.playing &&
        Math.abs(view.scrollTop - geometry.current.scroll) > 1)
    ) {
      const anchor = captureAnchor(view, effectiveFocus);
      geometry.current = anchor
        ? {
            script: script.scriptId,
            anchor,
            position: engine.position,
            mirrored: !!script.preferences.mirrorVertical,
            scroll: view.scrollTop,
            layout: viewLayout(view),
          }
        : null;
    }
    geometryHeld.current = true;
    clearTimeout(geometryTimer.current);
    geometryTimer.current = setTimeout(() => {
      geometryHeld.current = false;
    }, 400);
  };
  const restoreGeometry = () => {
    const view = viewport.current,
      script = currentRef.current;
    if (!view || !script) return;
    engine.maximum = script.body.trim()
      ? Math.max(0, view.scrollHeight - view.clientHeight)
      : 0;
    // Cached pixel coordinates belong to the previous typography or guide.
    voiceScroll.current.desired = -1;
    voiceScroll.current.value = -1;
    const saved = geometry.current;
    if (saved?.script === script.scriptId) {
      const anchor = {
        ...saved.anchor,
        delta:
          saved.anchor.delta -
          (engine.playing || voice.running
            ? engine.position - saved.position
            : 0) *
            (saved.mirrored ? -1 : 1),
      };
      restoreAnchor(view, anchor, effectiveFocus);
      engine.position = viewPosition(view);
      geometry.current = {
        script: script.scriptId,
        anchor,
        position: engine.position,
        mirrored: !!script.preferences.mirrorVertical,
        scroll: view.scrollTop,
        layout: viewLayout(view),
      };
    } else {
      engine.position = Math.max(0, Math.min(engine.maximum, engine.position));
      syncView(view);
      engine.position = viewPosition(view);
      const anchor = captureAnchor(view, effectiveFocus);
      geometry.current = anchor
        ? {
            script: script.scriptId,
            anchor,
            position: engine.position,
            mirrored: !!script.preferences.mirrorVertical,
            scroll: view.scrollTop,
            layout: viewLayout(view),
          }
        : null;
    }
  };
  const restoreGeometryRef = useRef(restoreGeometry);
  restoreGeometryRef.current = restoreGeometry;
  const sender = useRef<HostPreview | null>(null);
  if (!sender.current)
    sender.current = new HostPreview(remote.current, () =>
      setNotice("unavailable"),
    );
  useEffect(
    () => () => {
      sender.current?.dispose();
      clearTimeout(controlsTimer.current);
      clearTimeout(geometryTimer.current);
      clearTimeout(inviteTimer.current);
      remote.current.close();
    },
    [],
  );
  const current = scripts.find((s) => s.scriptId === selected) ?? null;
  const [tour, setTour] = useState(false);
  const tourChecked = useRef(false);
  const tourOpenedReader = useRef(false);
  useEffect(() => {
    if (!libraryLoaded || !current || route !== "/studio") return;
    if (reading || tourChecked.current) return;
    tourChecked.current = true;
    if (!tourNeeded()) return;
    // Let the workspace settle before pointing at it.
    const timer = setTimeout(() => setTour(true), 700);
    return () => clearTimeout(timer);
  }, [libraryLoaded, current, route, reading]);
  const wordCount = useMemo(
    () => current?.body.trim().split(/\s+/u).filter(Boolean).length || 0,
    [current?.body],
  );
  const bodyParagraphs = useMemo(
    () => current?.body.split(/\n\s*\n/) || [],
    [current?.body],
  );
  useEffect(() => {
    const visual = window.visualViewport;
    const installed = matchMedia(
      "(display-mode: standalone), (display-mode: fullscreen)",
    );
    const resize = () => {
      const root = document.documentElement;
      const standalone =
        installed.matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      root.dataset.standalone = String(standalone);
      const editing = document.activeElement?.matches(
        'textarea,input:not([type="range"]):not([type="checkbox"])',
      );
      root.dataset.keyboard = String(
        !!editing && (visual?.height || innerHeight) < root.clientHeight - 120,
      );
      root.style.setProperty(
        "--visual-height",
        `${visual?.height || innerHeight}px`,
      );
      root.style.setProperty("--visual-top", `${visual?.offsetTop || 0}px`);
      root.style.setProperty(
        "--visual-bottom",
        `${Math.max(0, innerHeight - (visual?.height || innerHeight) - (visual?.offsetTop || 0))}px`,
      );
    };
    visual?.addEventListener("resize", resize);
    visual?.addEventListener("scroll", resize);
    window.addEventListener("resize", resize);
    installed.addEventListener("change", resize);
    resize();
    return () => {
      visual?.removeEventListener("resize", resize);
      visual?.removeEventListener("scroll", resize);
      window.removeEventListener("resize", resize);
      installed.removeEventListener("change", resize);
      delete document.documentElement.dataset.standalone;
      delete document.documentElement.dataset.keyboard;
      document.documentElement.style.removeProperty("--visual-height");
      document.documentElement.style.removeProperty("--visual-top");
      document.documentElement.style.removeProperty("--visual-bottom");
    };
  }, []);
  useEffect(() => {
    localSet("teleo.focusPosition", String(focusPosition));
    localSet("teleo.focusDimming", String(focusDimming));
  }, [focusPosition, focusDimming]);
  const dimmingRef = useRef(focusDimming);
  dimmingRef.current = focusDimming;
  currentRef.current = current;
  const controlTarget = useMemo(
    () => crypto.randomUUID(),
    [current?.scriptId, current?.body],
  );
  const controlTargetRef = useRef(controlTarget);
  controlTargetRef.current = controlTarget;
  function hostState(): PlaybackState {
    const p = currentRef.current?.preferences;
    return {
      playing: engine.playing,
      speed: engine.speed,
      position: engine.position,
      ...(p
        ? {
            controls: {
              version: 1 as const,
              target: controlTargetRef.current,
              maximum: currentRef.current?.body.trim() ? engine.maximum : 0,
              ...(previewChoice.current &&
              viewport.current &&
              engine.maximum > 0
                ? {
                    marks: paragraphs()
                      .filter(
                        (_, i, all) =>
                          i > 0 &&
                          i % Math.max(1, Math.ceil(all.length / 12)) === 0,
                      )
                      .slice(0, 12)
                      .map((p) =>
                        Number(
                          Math.max(0, Math.min(1, p / engine.maximum)).toFixed(
                            4,
                          ),
                        ),
                      ),
                  }
                : {}),
              focusPosition: effectiveFocus,
              alignment: p.alignment,
              fontSize: p.fontSize,
              lineHeight: p.lineHeight,
              textWidth: p.textWidth,
              mirrorHorizontal: p.mirrorHorizontal,
              mirrorVertical: p.mirrorVertical,
              focusLine: p.focusLine,
              countdownSeconds: p.countdownSeconds,
              focusDimming: dimmingRef.current,
            },
          }
        : {}),
    };
  }
  function publishHostState() {
    const state = hostState(),
      signature = JSON.stringify(state);
    if (signature !== lastHostState.current) {
      remote.current.state(state);
      lastHostState.current = signature;
    }
  }
  const previewOffsets = useMemo(
    () => previewParagraphs(current?.body || ""),
    [current?.body],
  );
  const previewOffsetsRef = useRef(previewOffsets);
  previewOffsetsRef.current = previewOffsets;
  const voiceHighlight = "teleo-voice-read";
  const highlightRegistry = () =>
    (
      globalThis as unknown as {
        CSS?: { highlights?: Map<string, unknown> };
      }
    ).CSS?.highlights;
  /** Dims already-read text without touching the paragraph text nodes. */
  const paintVoiceHighlight = (view: HTMLElement, offset: number) => {
    const registry = highlightRegistry();
    const HighlightClass = (
      globalThis as unknown as {
        Highlight?: new (...ranges: Range[]) => unknown;
      }
    ).Highlight;
    if (!registry || !HighlightClass) return;
    const nodes = view.querySelectorAll<HTMLElement>("[data-paragraph]");
    const ranges: Range[] = [];
    previewOffsetsRef.current.forEach((block, index) => {
      const node = nodes[index]?.firstChild;
      if (block.offset >= offset || !(node instanceof Text)) return;
      const end = Math.min(node.length, offset - block.offset);
      if (end <= 0) return;
      const range = document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, end);
      ranges.push(range);
    });
    registry.set(voiceHighlight, new HighlightClass(...ranges));
  };
  /** Reading cues in [brackets] are dimmed in Reader (text nodes stay untouched). */
  useLayoutEffect(() => {
    const registry = highlightRegistry();
    const HighlightClass = (
      globalThis as unknown as {
        Highlight?: new (...ranges: Range[]) => unknown;
      }
    ).Highlight;
    const view = content.current;
    if (!registry || !HighlightClass) return;
    if (!reading || !view) {
      registry.delete("teleo-cue");
      return;
    }
    const ranges: Range[] = [];
    view.querySelectorAll<HTMLElement>("[data-paragraph]").forEach((p) => {
      const node = p.firstChild;
      if (!(node instanceof Text)) return;
      for (const m of node.data.matchAll(/\[[^\]\n]*\]/g)) {
        const range = document.createRange();
        range.setStart(node, m.index!);
        range.setEnd(node, m.index! + m[0].length);
        ranges.push(range);
      }
    });
    registry.set("teleo-cue", new HighlightClass(...ranges));
  }, [reading, bodyParagraphs]);
  const stopVoice = () => {
    const grant = voiceGrant.current;
    voiceGrant.current = null;
    if (grant)
      remote.current.voice({
        type: "voiceStop",
        version: 1,
        session: grant.offer.session,
      });
    voice.stop();
    voiceTarget.current = null;
    voiceScroll.current = { ...voiceScroll.current, painted: -1, value: -1 };
    highlightRegistry()?.delete(voiceHighlight);
  };
  const startVoice = () => {
    const view = viewport.current,
      script = currentRef.current;
    if (!view || !script) return;
    stopVoice();
    if (voiceSource === "phone" && remoteStatus !== "connected") {
      setVoiceError("voicePhoneDisconnected");
      return;
    }
    if (!mode.ready) {
      setVoiceError(
        mode.kind === "vosk" ? "voiceVoskLanguage" : "voiceUnsupported",
      );
      return;
    }
    const from = prepareVoicePosition(view);
    const language = recognitionLanguage(script.body);
    if (voiceSource === "phone") {
      voice.startRemote(script.body, from);
      offerPhoneVoice(language, false);
    } else
      voice.start(
        script.body,
        language,
        from,
        undefined,
        camera.stream?.getAudioTracks()[0],
      );
    showControls();
  };
  function recognitionLanguage(body: string) {
    return voiceLanguage === "auto"
      ? speechLanguage(body, locale)
      : voiceLanguage;
  }
  // The Mac app studies the script ahead of reading (see prepareMacSpeech).
  const spokenText = current?.body ?? "";
  const spokenLanguage = recognitionLanguage(spokenText);
  useEffect(() => {
    if (
      !macSpeechAvailable() ||
      !spokenText.trim() ||
      voiceSource !== "local" ||
      (voiceEngine === "vosk" && !spokenLanguage.startsWith("ru"))
    )
      return;
    const timer = setTimeout(
      () => prepareMacSpeech(spokenText, spokenLanguage),
      800,
    );
    return () => clearTimeout(timer);
  }, [spokenText, spokenLanguage, voiceEngine, voiceSource]);
  function offerPhoneVoice(language: string, idle: boolean) {
    const offer: VoiceOffer = {
      type: "voiceOffer",
      version: 1,
      session: crypto.randomUUID(),
      target: controlTargetRef.current,
      language,
    };
    if (remote.current.voice(offer))
      voiceGrant.current = {
        offer,
        target: offer.target,
        lastSeen: Date.now(),
        heard: false,
        idle,
      };
  }
  /** Where reading continues: the word at the guide, or the first word of an unread text. */
  function readingOffset(view: HTMLElement) {
    // At the very top the first lines are still above the guide.
    if (engine.position < 1) return 0;
    return textOffsetAtView(
      view,
      previewOffsetsRef.current,
      focusPositionRef.current,
    );
  }
  function prepareVoicePosition(view: HTMLElement) {
    if (engine.playing) command({ action: "pause" });
    engine.countdown = 0;
    const from = Math.round(readingOffset(view));
    voiceScroll.current = {
      desired: -1,
      velocity: 0,
      value: -1,
      userAt: 0,
      painted: -1,
      last: 0,
    };
    return from;
  }
  useEffect(() => {
    // QR pairing makes the microphone ready, but only a tap on the phone starts capture.
    if (
      route === "/studio" &&
      reading &&
      remoteStatus === "connected" &&
      current?.body.trim() &&
      !voiceGrant.current &&
      !voice.running &&
      !document.hidden
    )
      offerPhoneVoice(recognitionLanguage(current.body), true);
  }, [
    route,
    reading,
    remoteStatus,
    controlTarget,
    voiceLanguage,
    voiceSource,
    voiceEngine,
  ]);
  const stopVoiceRef = useRef(stopVoice);
  stopVoiceRef.current = stopVoice;
  useEffect(() => {
    const timer = setInterval(() => {
      const grant = voiceGrant.current;
      if (
        grant &&
        !grant.idle &&
        Date.now() - grant.lastSeen > (grant.heard ? 7000 : 30000)
      ) {
        stopVoiceRef.current();
        setVoiceError("voicePhoneDisconnected");
        if (reading && remoteStatus === "connected" && currentRef.current?.body.trim() && !document.hidden)
          offerPhoneVoice(recognitionLanguage(currentRef.current.body), true);
      }
    }, 1000);
    const hidden = () => {
      if (document.hidden && voiceGrant.current) stopVoiceRef.current();
      else if (!document.hidden && reading && remoteStatus === "connected" &&
        !voiceGrant.current && !voice.running && !voice.paused && currentRef.current?.body.trim())
        offerPhoneVoice(recognitionLanguage(currentRef.current.body), true);
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [reading, remoteStatus, voiceLanguage]);
  const nativeVoice = macSpeechAvailable(),
    localVoice = voiceFollowSupported(),
    paired = remoteStatus === "connected";
  const mode = voiceMode({
    native: nativeVoice,
    local: localVoice,
    connected: paired,
    source: voiceSource,
    engine: voiceEngine,
    language: spokenLanguage,
  });
  const voiceHint =
    mode.kind === "phone"
      ? paired
        ? t("voicePhoneGuide")
        : macLabel(locale, "pairFirst")
      : mode.kind === "browser"
        ? localVoice
          ? macLabel(locale, "browserHint")
          : macLabel(locale, "noLocal")
        : mode.kind === "vosk" && !mode.russian
          ? macLabel(locale, "ruOnly")
          : mode.kind === "vosk"
            ? macLabel(locale, "offline")
            : macLabel(locale, "appleHint");
  const changeSpeech = () => {
    stopVoice();
    setVoiceError(null);
  };
  const voiceSourcePicker = (
    <div className="speech-options">
      <div className="speech-field">
        <span>{t("voiceSource")}</span>
        <TeleoSelect
          label={t("voiceSource")}
          value={voiceSource}
          onChange={(value) => {
            changeSpeech();
            setVoiceSource(value === "phone" ? "phone" : "local");
          }}
          options={[
            {
              value: "local",
              label: nativeVoice ? "Mac" : t("voiceLocal"),
              disabled: !localVoice,
            },
            {
              value: "phone",
              label: macLabel(locale, "pairedMic"),
              disabled: !paired,
            },
          ]}
        />
      </div>
      {!paired && voiceSource === "local" && localVoice && (
        <small>{macLabel(locale, "pairFirst")}</small>
      )}
      {(voiceSource === "phone" || localVoice) && (
        <div className="speech-field">
          <span>{t("voiceLanguage")}</span>
          <TeleoSelect
            label={t("voiceLanguage")}
            value={voiceLanguage}
            onChange={(value) => {
              changeSpeech();
              setVoiceLanguage(value);
            }}
            options={[
              {
                value: "auto",
                label:
                  t("voiceAuto") +
                  " · " +
                  speechLanguage(spokenText, locale)
                    .split("-")[0]
                    .toUpperCase(),
              },
              { value: "uk-UA", label: "Українська" },
              { value: "ru-RU", label: "Русский" },
              { value: "en-US", label: "English (US)" },
              { value: "en-GB", label: "English (UK)" },
            ]}
          />
        </div>
      )}
      {voiceSource === "local" && nativeVoice && (
        <div className="speech-field">
          <span>{macLabel(locale, "recognition")}</span>
          <TeleoSelect
            label={macLabel(locale, "recognition")}
            value={voiceEngine}
            onChange={(choice) => {
              const value = choice === "vosk" ? "vosk" : "apple";
              changeSpeech();
              setVoiceEngine(value);
              setMacEngine(value);
            }}
            options={[
              { value: "apple", label: "Apple Speech" },
              {
                value: "vosk",
                label: t("voiceVoskEngine"),
                disabled: !mode.russian,
              },
            ]}
          />
        </div>
      )}
      <small role="status">{voiceHint}</small>
    </div>
  );
  const voiceStepRef = useRef((_view: HTMLElement, _now: number) => {});
  /** Called every frame while voice follow is on: ease the guide to the spoken position. */
  voiceStepRef.current = (view, now) => {
    const s = voiceScroll.current;
    const dt = s.last ? Math.min(0.1, (now - s.last) / 1000) : 0;
    s.last = now;
    if (s.userAt) {
      // Manual scrolling wins; once it settles, continue from the guide line.
      if (now - s.userAt < 1200) return;
      s.userAt = 0;
      s.value = -1;
      s.desired = -1;
      voice.jump(readingOffset(view));
    }
    const target = voiceTarget.current;
    if (target === null) return;
    if (s.painted !== target) {
      paintVoiceHighlight(view, target);
      s.painted = target;
    }
    if (s.desired < 0)
      s.desired = scrollTopForTextOffset(
        view,
        previewOffsetsRef.current,
        target,
        focusPositionRef.current,
      );
    if (s.value < 0 || Math.abs(view.scrollTop - s.value) > 2) {
      s.value = view.scrollTop;
      s.velocity = 0;
    }
    // Critically damped spring: keeps its speed between recognized words, never overshoots.
    const gap = s.value - s.desired,
      decay = Math.exp(-12 * dt),
      pull = s.velocity + 12 * gap,
      left = (gap + pull * dt) * decay;
    if (Math.abs(left) < 0.5 || gap * left <= 0) {
      s.value = s.desired;
      s.velocity = 0;
    } else {
      s.value = s.desired + left;
      s.velocity = (s.velocity - 12 * pull * dt) * decay;
    }
    if (Math.abs(view.scrollTop - s.value) >= 0.5) view.scrollTop = s.value;
    engine.position = viewPosition(view);
  };
  /**
   * The reader takes the scroll over (wheel, trackpad, touch, pointer).
   * Playback pauses at the place actually shown. The browser may already
   * have applied this wheel step when the event arrives, so the position is
   * read from the view first: writing the older engine position back would
   * undo the step and make the text shake in place. When nothing is playing
   * the view is left entirely to the browser.
   */
  const takeOverScroll = (view: HTMLElement) => {
    geometryHeld.current = false;
    geometry.current = null;
    engine.position = viewPosition(view);
    if (engine.playing || engine.countdown > 0) command({ action: "pause" });
  };
  /** Tap a word while voice follow is on to continue reading from it. */
  const voiceTap = (x: number, y: number) => {
    const view = viewport.current;
    if ((!voice.running && !voice.paused) || !view) return;
    const doc = document as Document & {
      caretPositionFromPoint?: (
        x: number,
        y: number,
      ) => { offsetNode: Node; offset: number } | null;
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
    };
    let node: Node | null | undefined,
      offset = 0;
    if (doc.caretPositionFromPoint) {
      const p = doc.caretPositionFromPoint(x, y);
      node = p?.offsetNode;
      offset = p?.offset || 0;
    } else if (doc.caretRangeFromPoint) {
      const r = doc.caretRangeFromPoint(x, y);
      node = r?.startContainer;
      offset = r?.startOffset || 0;
    }
    const paragraph =
      node instanceof Text
        ? node.parentElement?.closest("[data-paragraph]")
        : null;
    if (!paragraph || !(node instanceof Text)) return;
    const index = Array.from(view.querySelectorAll("[data-paragraph]")).indexOf(
      paragraph,
    );
    const block = previewOffsetsRef.current[index];
    if (!block) return;
    // Snap back to the start of the tapped word.
    while (offset > 0 && /[\p{L}\p{N}'’ʼ-]/u.test(node.data[offset - 1]))
      offset--;
    voiceScroll.current.userAt = 0;
    voiceScroll.current.value = -1;
    // A tap is a user gesture: it also restarts listening that the browser paused.
    if (voice.paused) voice.resume(block.offset + offset);
    else voice.jump(block.offset + offset);
  };
  useEffect(() => {
    if (!reading) return;
    return () => stopVoice();
  }, [reading]);
  useEffect(() => {
    void sender.current?.script(current);
  }, [current?.scriptId, current?.title, current?.body]);
  const recoveryOwner = useRef(crypto.randomUUID());
  const writer = useRef<DraftWriter | null>(null);
  if (!writer.current)
    writer.current = new DraftWriter(
      (script) => storage.save(script, true),
      (id, script) =>
        localSet(
          "teleo.recovery." + id + "." + recoveryOwner.current,
          script ? JSON.stringify(script) : "",
        ),
      setStatus,
    );
  const persist = (script: Script) => writer.current!.enqueue(script);
  const flush = () => writer.current!.flush();
  const mutation = useRef<string | null>(null);
  const bodyArea = useRef<HTMLTextAreaElement>(null);
  const [findOpen, setFindOpen] = useState(false);
  const openFind = () => {
    if (!findOpen) setFindOpen(true);
    else {
      const field = document.querySelector<HTMLInputElement>(".find-bar input");
      field?.focus();
      field?.select();
    }
  };
  const edit = (patch: Partial<Script>) => {
    if (!currentRef.current) return;
    if (
      mutation.current === "*" ||
      mutation.current === currentRef.current.scriptId
    )
      return;
    const next = {
      ...currentRef.current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    currentRef.current = next;
    setScripts((list) =>
      list.map((s) => (s.scriptId === next.scriptId ? next : s)),
    );
    persist(next);
  };
  const pref = (patch: Partial<Preferences>) => {
    if (
      Object.keys(patch).some((key) =>
        [
          "fontSize",
          "lineHeight",
          "textWidth",
          "alignment",
          "mirrorHorizontal",
          "mirrorVertical",
        ].includes(key),
      )
    )
      rememberGeometry();
    if (currentRef.current)
      edit({ preferences: { ...currentRef.current.preferences, ...patch } });
  };
  const paragraphs = () => {
    const root = content.current;
    if (!root) return [];
    return Array.from(
      root.querySelectorAll<HTMLElement>("[data-paragraph]"),
    ).map((el) => Math.max(0, el.offsetTop - root.offsetTop - 60));
  };
  const command = (c: Command) => {
    if (prepareTake(engine, c.action)) {
      geometryHeld.current = false;
      geometry.current = null;
    }
    if (voiceOn && (c.action === "play" || c.action === "togglePlay"))
      stopVoice();
    if (
      (c.action === "play" || (c.action === "togglePlay" && !engine.playing)) &&
      engine.countdown <= 0
    )
      engine.countdown = currentRef.current?.preferences.countdownSeconds || 0;
    if (
      [
        "seek",
        "restart",
        "previousParagraph",
        "nextParagraph",
        "scrollBack",
        "scrollForward",
      ].includes(c.action)
    ) {
      geometryHeld.current = false;
      geometry.current = null;
      voiceManual();
    }
    if (
      (c.action === "nextParagraph" || c.action === "previousParagraph") &&
      currentRef.current?.preferences.mirrorVertical &&
      viewport.current
    ) {
      const view = viewport.current;
      const anchor = captureAnchor(view, effectiveFocus);
      const total = view.querySelectorAll("[data-paragraph]").length;
      if (anchor) {
        restoreAnchor(
          view,
          {
            paragraph: Math.max(
              0,
              Math.min(
                total - 1,
                anchor.paragraph + (c.action === "nextParagraph" ? 1 : -1),
              ),
            ),
            offset: 0,
            delta: 0,
          },
          effectiveFocus,
        );
        engine.position = viewPosition(view);
      }
    } else engine.command(c, paragraphs());
    if (viewport.current) syncView(viewport.current);
    if (
      currentRef.current &&
      engine.speed !== currentRef.current.preferences.speed
    )
      pref({ speed: engine.speed });
    showControls();
    setFrame((x) => x + 1);
  };
  useEffect(() => {
    Promise.all([storage.list(), storage.folders(), storage.trash()])
      .then(async ([list, fs, deleted]) => {
        let preferredRecovery: string | undefined;
        // Snapshot keys: cleanup must not skip entries. One malformed draft must not block others.
        const keys: string[] = [];
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key?.startsWith("teleo.recovery.")) keys.push(key);
          }
        } catch {
          /* Storage can be unavailable. */
        }
        for (const key of keys) {
          const raw = localGet(key);
          if (!raw) continue;
          try {
            const draft = JSON.parse(raw) as Script;
            const recovered = await storage.recover(
              draft,
              dictionaries[localeRef.current].recoveredCopy,
            );
            if (recovered.deletedAt) {
              if (localGet(key) === raw) localSet(key, "");
              continue;
            }
            const index = list.findIndex(
              (s) => s.scriptId === recovered.scriptId,
            );
            if (index >= 0) list[index] = recovered;
            else list.push(recovered);
            if (draft.scriptId === localGet("teleo.selectedScript"))
              preferredRecovery = recovered.scriptId;
            welcomeContext.current.recovered = true;
            if (localGet(key) === raw) localSet(key, "");
          } catch {
            setStatus("saveError");
          }
        }
        const initialized = await storage.welcome(localeRef.current, {
          automatic: ["/", "/studio"].includes(location.pathname),
          ...welcomeContext.current,
          localize: list,
        });
        for (const saved of initialized.scripts) {
          const index = list.findIndex(
            (item) => item.scriptId === saved.scriptId,
          );
          if (index < 0) list.push(saved);
          else list[index] = saved;
        }
        // Newest first, as new scripts are added while working.
        const visible = list
          .filter((item) => !item.deletedAt)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setScripts(visible);
        setTrash(deleted);
        setWelcomeSettings(initialized.settings);
        setFolders(fs);
        const selection =
          visible.find(
            (item) =>
              item.scriptId ===
              (preferredRecovery || localGet("teleo.selectedScript")),
          ) ||
          initialized.selected ||
          visible[0];
        if (selection) {
          setSelected(selection.scriptId);
          setPanel("editor");
        }
        setLibraryLoaded(true);
      })
      .catch((error) => {
        setStatus("saveError");
        if (error instanceof Error && error.message === "databaseBlocked")
          setNotice("databaseBlocked");
      });
    const timer = setInterval(flush, 600);
    const visibility = () => {
      void flush();
      if (document.hidden) engine.suspend();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", visibility);
    const connectivity = () => setOnline(navigator.onLine);
    window.addEventListener("online", connectivity);
    window.addEventListener("offline", connectivity);
    return () => {
      clearInterval(timer);
      void flush();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", visibility);
      window.removeEventListener("online", connectivity);
      window.removeEventListener("offline", connectivity);
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = `teleo. — ${t(route === "/studio" ? "studio" : route === "/remote" ? "remote" : route === "/help" ? "help" : route === "/privacy" ? "privacy" : "tagline")}`;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", t("description"));
    document.querySelectorAll("link[data-locale]").forEach((n) => n.remove());
    for (const lang of ["en", "uk", "ru"]) {
      const link = document.createElement("link");
      link.rel = "alternate";
      link.hreflang = lang;
      link.href = `https://teleo.cc${route}?lang=${lang}`;
      link.dataset.locale = "true";
      document.head.appendChild(link);
    }
    let canonical = document.querySelector<HTMLLinkElement>(
      "link[rel=canonical]",
    );
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = `https://teleo.cc${route}?lang=${locale}`;
  }, [locale, route]);
  useEffect(() => {
    const pop = () => {
      engine.suspend();
      setReading(false);
      endRemote();
      setRemoteStatus(null);
      dismissTransient();
      void flush();
      setRoute(location.pathname === "/" ? "/studio" : location.pathname);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  useLayoutEffect(() => {
    geometry.current = null;
    geometryHeld.current = false;
    engine.suspend();
    lastPreviewPosition.current = { paragraph: 0, offset: 0 };
    engine.position = Number(localGet("teleo.position." + selected)) || 0;
    engine.speed = current?.preferences.speed || 1;
  }, [selected]);
  useLayoutEffect(() => {
    if (!reading) return;
    // WebKit/Firefox range geometry can lag a transform commit until the next frame.
    if (
      geometry.current &&
      geometry.current.mirrored !== !!current?.preferences.mirrorVertical
    ) {
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => restoreGeometryRef.current());
      });
      return () => cancelAnimationFrame(frame);
    }
    restoreGeometry();
  }, [
    reading,
    current?.scriptId,
    current?.body,
    current?.preferences.fontSize,
    current?.preferences.lineHeight,
    current?.preferences.textWidth,
    current?.preferences.alignment,
    current?.preferences.mirrorHorizontal,
    current?.preferences.mirrorVertical,
    effectiveFocus,
    letterSpacing,
  ]);
  useLayoutEffect(() => {
    if (!reading) return;
    if (!current || !viewport.current) {
      stopVoice();
      return;
    }
    const grant = voiceGrant.current;
    if (!grant) {
      if (voice.running || voice.paused) stopVoice();
      return;
    }
    if (grant.target === controlTarget) return;
    // A script revision is a new target. Never retain a grant whose
    // advertised target differs from hostState; delayed speech must not
    // affect the new script. A fresh idle offer still requires a phone tap.
    stopVoice();
    if (remoteStatus === "connected" && !document.hidden)
      offerPhoneVoice(recognitionLanguage(current.body), true);
  }, [reading, controlTarget]);
  useEffect(() => {
    if (!reading || !viewport.current) return;
    const observer = new ResizeObserver(() => restoreGeometryRef.current());
    observer.observe(viewport.current);
    if (content.current) observer.observe(content.current);
    return () => observer.disconnect();
  }, [reading, selected]);
  useEffect(() => {
    if (!reading) return;
    let raf = 0,
      lastUI = 0,
      lastSave = 0;
    const tick = (now: number) => {
      const view = viewport.current;
      if (view) {
        if (geometry.current && geometry.current.layout !== viewLayout(view))
          restoreGeometryRef.current();
        engine.maximum = currentRef.current?.body.trim()
          ? Math.max(0, view.scrollHeight - view.clientHeight)
          : 0;
        engine.tick(now);
        if (engine.playing) {
          // Play switches back to steady scrolling.
          if (voice.running) stopVoice();
          syncView(view);
        } else if (voice.running) voiceStepRef.current(view, now);
        if (now - lastSave >= 250) {
          localSet("teleo.position." + selected, String(engine.position));
          lastSave = now;
        }
        if (now - lastUI >= 100) {
          if (!geometryHeld.current && currentRef.current) {
            const anchor = captureAnchor(view, focusPositionRef.current);
            if (anchor)
              geometry.current = {
                script: currentRef.current.scriptId,
                anchor,
                position: engine.position,
                mirrored: !!currentRef.current.preferences.mirrorVertical,
                scroll: view.scrollTop,
                layout: viewLayout(view),
              };
          }
          setFrame((x) => x + 1);
          lastUI = now;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      engine.suspend();
    };
  }, [reading, selected]);
  useEffect(() => {
    const playing = reading && (engine.playing || voiceOn);
    let cancelled = false;
    if (playing && "wakeLock" in navigator)
      navigator.wakeLock
        .request("screen")
        .then((lock) => {
          if (cancelled) void lock.release();
          else wake.current = lock;
        })
        .catch(() => {});
    else {
      void wake.current?.release();
      wake.current = null;
    }
    return () => {
      cancelled = true;
      void wake.current?.release();
      wake.current = null;
    };
  }, [reading, engine.playing, voiceOn]);
  useEffect(() => {
    localSet("teleo.profile", profile);
    localSet("teleo.mapping", JSON.stringify(mapping));
    localSet("teleo.keys", String(enabled));
    localSet("teleo.presets", presets);
  }, [profile, mapping, enabled, presets]);
  useEffect(() => {
    if (!learn && !testing) return;
    const timer = setTimeout(() => {
      setKeyEvent("");
      setLearn(null);
      setTesting(false);
      setNotice("noKey");
    }, 10000);
    return () => clearTimeout(timer);
  }, [learn, testing]);
  readerKey.current = (e: KeyboardEvent) => {
    if (!["PageUp", "PageDown"].includes(e.code)) r400Hold.current.stop();
    if (
      settingsOpen &&
      e.key === "Escape" &&
      !e.defaultPrevented &&
      !document.querySelector("dialog[open], [popover]:popover-open")
    ) {
      e.preventDefault();
      closeSettings();
      return;
    }
    if ((settingsOpen && !learn && !testing) || e.defaultPrevented) {
      r400Hold.current.stop();
      return;
    }
    const target = e.target instanceof Element ? e.target : document.body;
    const editable = !!target.closest(
      "input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox],[role=searchbox],[role=slider],[role=spinbutton],[role=dialog],[role=combobox],[role=listbox],[role=menu]",
    );
    if (learn || testing) {
      const typing = !!target.closest(
        "input,textarea,select,[contenteditable]:not([contenteditable=false])",
      );
      if (!keyboardSafe(e, typing, reading || !!learn || testing)) return;
      e.preventDefault();
      setKeyEvent(`${e.code} / ${e.key}`);
      if (learn) {
        if (mapping[e.code] && mapping[e.code] !== learn) {
          setNotice("conflict");
          return;
        }
        setMapping({ ...mapping, [e.code]: learn });
        setLearn(null);
      }
      setTesting(false);
      return;
    }
    const blocked =
      editable ||
      Array.from(
        document.querySelectorAll(
          desktop || typeof HTMLElement.prototype.showPopover !== "function"
            ? "dialog[open],[aria-expanded=true] + .teleo-popover"
            : "dialog[open],[role=menu],[role=listbox],[popover]:popover-open",
        ),
      ).some((el) => el.getClientRects().length > 0);
    const hostReader = reading && route === "/studio";
    const shortcut = readerShortcut(e, { reader: hostReader, blocked });
    if (shortcut) {
      e.preventDefault();
      r400Hold.current.stop();
      if (shortcut.action === "lineBack" || shortcut.action === "lineForward") {
        const view = viewport.current,
          article = content.current;
        if (view && article) {
          geometryHeld.current = false;
          geometry.current = null;
          voiceManual();
          const line = parseFloat(getComputedStyle(article).lineHeight) || 64;
          engine.position = Math.max(
            0,
            Math.min(
              engine.maximum,
              engine.position + (shortcut.action === "lineBack" ? -line : line),
            ),
          );
          syncView(view);
          rememberGeometry();
          showControls();
          setFrame((value) => value + 1);
        }
      } else if (shortcut.action) command({ action: shortcut.action });
      return;
    }
    if (enabled && profile === "r400" && hostReader) {
      // Never turn the R400's alternate Escape into app exit or playback.
      if (e.code === "Escape" || e.key === "Escape") return;
      const result = r400Shortcut(e, {
        enabled,
        reader: hostReader,
        blocked,
        playing: engine.playing,
      });
      if (result) {
        e.preventDefault();
        if (result.action === "enterFullscreen")
          fullscreenControl.current?.enter(readerRoot.current);
        else if (
          result.action === "scrollBack" ||
          result.action === "scrollForward"
        ) {
          const lines = r400Hold.current.step(e.code, e.repeat);
          const view = viewport.current,
            article = content.current;
          if (lines && view && article) {
            geometryHeld.current = false;
            geometry.current = null;
            voiceManual();
            const line = parseFloat(getComputedStyle(article).lineHeight) || 64;
            engine.position = Math.max(
              0,
              Math.min(
                engine.maximum,
                engine.position +
                  (result.action === "scrollBack" ? -1 : 1) * line * lines,
              ),
            );
            syncView(view);
            // Preserve the new semantic anchor for immediate typography/reflow changes.
            rememberGeometry();
            showControls();
            setFrame((x) => x + 1);
          }
        } else if (result.action) command({ action: result.action });
        if (engine.playing) r400Hold.current.stop();
      } else r400Hold.current.stop();
      return;
    }
    r400Hold.current.stop();
    if (!keyboardSafe(e, blocked, hostReader)) return;
    if (e.key === "Escape") {
      if (document.fullscreenElement) {
        fullscreenControl.current?.exit();
        return;
      }
      exitReader();
      return;
    }
    if (!enabled) return;
    const action = (profile === "standard" ? standardKeys : mapping)[e.code];
    if (!action) return;
    e.preventDefault();
    if (action === "mirror")
      pref({
        mirrorHorizontal: !currentRef.current?.preferences.mirrorHorizontal,
      });
    else if (action === "preset") {
      const values = presets
        .split(",")
        .map(Number)
        .filter((n) => n >= 0.5 && n <= 3);
      command({
        action: "setSpeed",
        value: values.find((n) => n > engine.speed) ?? values[0] ?? 1,
      });
    } else command({ action });
  };
  useEffect(
    () =>
      bindReaderKeyboard(
        window,
        (e) => readerKey.current(e),
        (code) => r400Hold.current.stop(code),
        document,
      ),
    [],
  );
  useEffect(() => {
    r400Hold.current.stop();
  }, [
    reading,
    selected,
    enabled,
    profile,
    engine.playing,
    pairOpen,
    settingsOpen,
  ]);
  useEffect(() => {
    remote.current.onEvent = (e) => {
      const statuses: Record<string, Key> = {
        connecting: "connecting",
        waiting: "waiting",
        connected: "connected",
        reconnecting: "reconnecting",
        disconnected: "disconnected",
        unavailable: "unavailable",
        serverUnreachable: "serverUnreachable",
        expired: "expired",
      };
      if (e.voice) {
        const frame = e.voice;
        if (route === "/remote") {
          if (frame.type === "voiceOffer") setPhoneVoiceOffer(frame);
          if (frame.type === "voiceStop")
            setPhoneVoiceOffer((old) =>
              old?.session === frame.session ? null : old,
            );
        } else {
          const grant = voiceGrant.current;
          if (
            grant &&
            frame.session === grant.offer.session &&
            grant.target === controlTargetRef.current &&
            reading
          ) {
            if (
              grant.idle &&
              (frame.type === "voiceTranscript" ||
                (frame.type === "voiceStatus" && frame.status !== "error"))
            ) {
              const view = viewport.current;
              const script = currentRef.current;
              if (!view || !script) return;
              grant.idle = false;
              setVoiceSource("phone");
              voice.startRemote(script.body, prepareVoicePosition(view));
              showControls();
            }
            grant.lastSeen = Date.now();
            grant.heard = true;
            if (frame.type === "voiceTranscript")
              voice.receiveTranscript(frame.text, frame.restart);
            if (frame.type === "voiceStatus") {
              if (frame.status === "error") {
                if (frame.error === "voicePaused") {
                  // Safari can require another tap. Keep this grant alive so
                  // the phone can resume the same session without pairing.
                  setVoiceStatus("error");
                  setVoiceError("voicePhonePaused");
                } else {
                  stopVoice();
                  setVoiceError(frame.error || "voiceFailed");
                }
              } else {
                setVoiceStatus(frame.status);
                setVoiceError(null);
              }
            }
            if (frame.type === "voiceStop") {
              stopVoice();
              // A paired phone may leave its remote screen and return. Keep
              // the reader ready without starting either microphone.
              if (currentRef.current?.body.trim() && !document.hidden)
                offerPhoneVoice(recognitionLanguage(currentRef.current.body), true);
            }
          }
        }
      }
      if (statuses[e.type]) {
        setPhoneVoiceOffer(null);
        const grant = voiceGrant.current;
        if (grant) {
          stopVoice();
          if (!grant.idle) setVoiceError("voicePhoneDisconnected");
        }
      }
      if (statuses[e.type]) {
        setRemoteStatus(statuses[e.type]);
        if (desktop && e.type !== "waiting") setApproval(false);
      }
      if (e.type === "connected") {
        if (!voiceFollowSupported()) setVoiceSource("phone");
        lastHostState.current = "";
        pairGeneration.current++;
        setQRState("idle");
        clearTimeout(inviteTimer.current);
        setInviteDeadline(0);
        setPairOpen(false);
        setInvite("");
        setQR("");
        if (route !== "/remote") {
          previewInitializing.current = true;
          setPreviewPending(true);
        }
      }
      if (
        [
          "connecting",
          "waiting",
          "reconnecting",
          "disconnected",
          "unavailable",
          "serverUnreachable",
          "expired",
        ].includes(e.type)
      ) {
        sender.current?.disconnect();
        previewInitializing.current = false;
        setPreviewPending(false);
        receiver.current.allowed = false;
        receiver.current.clear();
        refreshPreview((x) => x + 1);
      }
      if (e.type === "previewPermission" && e.preview) {
        const permission = e.preview as PreviewPermission;
        if (route === "/remote") {
          receiver.current.permission(permission);
          refreshPreview((x) => x + 1);
        } else {
          const initial = previewInitializing.current;
          previewInitializing.current = false;
          // Ignore an initial/stale grant that no longer matches the user's choice.
          if (permission.allowed !== previewChoice.current) {
            sender.current?.disconnect();
            // Reconcile the saved choice once, rather than republishing matching grants on every reconnect.
            if (initial)
              remote.current.previewPermission(previewChoice.current);
            return;
          }
          setPreviewPending(false);
          sender.current?.permission(permission);
        }
      }
      if (
        (e.type === "previewContent" ||
          e.type === "previewPosition" ||
          e.type === "previewUnavailable") &&
        e.preview &&
        route === "/remote"
      ) {
        if (receiver.current.receive(e.preview as PreviewEnvelope))
          refreshPreview((x) => x + 1);
      }
      if (e.type === "quickSend" && e.transfer && route === "/studio") {
        const message = e.transfer;
        const link = remote.current;
        const socket = link.socket;
        const reply = (result: QuickSendAck["result"]) => {
          const receipt: QuickSendAck = {
            type: "quickSendAck",
            id: message.id,
            result,
          };
          if (result !== "failed")
            transferResults.current.set(message.id, receipt);
          if (link.socket === socket) link.send(receipt);
        };
        const old = transferResults.current.get(message.id);
        if (old) link.send(old);
        else if (!transferBusy.current.has(message.id)) {
          if (message.destination === "session") {
            if (incoming.current || !currentRef.current) reply("failed");
            else {
              incoming.current = {
                message,
                target: currentRef.current.scriptId,
              };
              setReceivedText(incoming.current);
              reply("delivered");
            }
          } else {
            transferBusy.current.add(message.id);
            const script = {
              ...createScript(
                message.body
                  .split(/\r?\n/)
                  .find((line) => line.trim())
                  ?.slice(0, 80) || t("untitled"),
                message.body,
              ),
              scriptId: message.id,
            };
            void storage
              .receiveScript(script)
              .then(
                (saved) => {
                  setScripts((list) =>
                    saved.deletedAt ||
                    list.some((item) => item.scriptId === saved.scriptId)
                      ? list
                      : [saved, ...list],
                  );
                  if (!saved.deletedAt) {
                    void flush();
                    setSelected(saved.scriptId);
                    setPanel("editor");
                    if (innerWidth <= 900) setLibraryOpen(false);
                    setRevisions(null);
                  }
                  reply("saved");
                },
                () => reply("failed"),
              )
              .finally(() => transferBusy.current.delete(message.id));
          }
        }
      }
      if (e.type === "previewRequest" && route !== "/remote")
        sender.current?.publish();
      if (e.type === "approval" && route === "/studio") {
        if (desktop || e.manual === true) {
          setApproval(true);
          setPairOpen(true);
        } else remote.current.send({ type: "allow" });
      }
      if (e.type === "unconfirmed") setNotice("unconfirmed");
      if (
        e.type === "stateRequest" &&
        currentRef.current &&
        route === "/studio"
      )
        publishHostState();
      if (e.type === "state" && e.state) setRemoteState(e.state);
      if (
        e.type === "command" &&
        e.command &&
        currentRef.current &&
        route === "/studio"
      ) {
        const socket = remote.current.socket,
          requested = e.command;
        const apply = () => {
          if (
            remote.current.socket !== socket ||
            socket?.readyState !== WebSocket.OPEN
          )
            return;
          if (
            "target" in requested &&
            requested.target !== controlTargetRef.current
          ) {
            const state = hostState();
            lastHostState.current = JSON.stringify(state);
            remote.current.send({ type: "ack", id: e.id, state });
            return;
          }
          const currentView = viewport.current;
          if (currentView)
            engine.maximum = currentRef.current?.body.trim()
              ? Math.max(0, currentView.scrollHeight - currentView.clientHeight)
              : 0;
          const acknowledge = () => {
            if (remote.current.socket !== socket) return;
            const state = hostState();
            lastHostState.current = JSON.stringify(state);
            remote.current.send({ type: "ack", id: e.id, state });
          };
          if (requested.action === "setPreference") {
            if (requested.key === "focusDimming") {
              dimmingRef.current = requested.value as boolean;
              setFocusDimming(requested.value as boolean);
            } else
              pref({
                [requested.key]: requested.value,
              } as Partial<ControlValues>);
            requestAnimationFrame(() => {
              if (
                remote.current.socket !== socket ||
                requested.target !== controlTargetRef.current
              ) {
                acknowledge();
                return;
              }
              const view = viewport.current;
              if (view) {
                engine.maximum = Math.max(
                  0,
                  view.scrollHeight - view.clientHeight,
                );
                restoreGeometryRef.current();
              }
              acknowledge();
            });
          } else {
            if (requested.action === "seek") {
              geometryHeld.current = false;
              geometry.current = null;
              voiceManual();
              if (
                requested.anchor !== undefined &&
                viewport.current &&
                previewChoice.current
              ) {
                scrollToTextOffset(
                  viewport.current,
                  previewOffsets,
                  requested.anchor,
                  effectiveFocus,
                );
                engine.position = viewPosition(viewport.current);
              } else {
                engine.position = requested.value * engine.maximum;
                if (viewport.current) syncView(viewport.current);
              }
              setFrame((x) => x + 1);
            } else {
              command(requested);
              if (viewport.current) syncView(viewport.current);
            }
            acknowledge();
          }
        };
        if (
          !reading &&
          !readable(currentRef.current.body) &&
          requested.action !== "setPreference"
        ) {
          remote.current.send({ type: "ack", id: e.id, state: hostState() });
          return;
        }
        if (reading || requested.action === "setPreference") apply();
        else
          void flush().then(() => {
            if (remote.current.socket !== socket) return;
            setLibraryOpen(false);
            setReading(true);
            requestAnimationFrame(apply);
          });
      }
      if (e.type === "ack" && e.state) setRemoteState(e.state);
    };
  });
  useEffect(() => {
    if (remoteStatus !== "connected" || route === "/remote") return;
    const snapshot = () => publishHostState();
    snapshot();
    const timer = setInterval(snapshot, 500);
    return () => clearInterval(timer);
  }, [
    reading,
    remoteStatus,
    previewAllowed,
    controlTarget,
    current?.preferences.alignment,
    effectiveFocus,
  ]);
  useEffect(() => {
    if (remoteStatus !== "connected" || route === "/remote") return;
    const update = () => {
      const view = viewport.current,
        article = content.current;
      if (!view || !article) {
        const index = Math.min(
          lastPreviewPosition.current.paragraph,
          previewOffsets.length - 1,
        );
        sender.current?.position(
          {
            playing: false,
            speed: engine.speed,
            position: engine.position,
          },
          Math.max(0, index),
          previewOffsets[Math.max(0, index)]?.offset || 0,
        );
        return;
      }
      const place = textPositionAtView(view, previewOffsets, effectiveFocus);
      const index = place.paragraph;
      const offset = Math.round(place.offset);
      lastPreviewPosition.current = {
        paragraph: index,
        offset,
      };
      sender.current?.position(
        {
          playing: engine.playing,
          speed: engine.speed,
          position: engine.position,
        },
        index,
        offset,
      );
    };
    update();
    const timer = setInterval(update, 200);
    return () => clearInterval(timer);
  }, [reading, remoteStatus, route, effectiveFocus, previewOffsets]);
  useEffect(() => {
    if (route !== "/remote") return;
    const acceptInvitation = () => {
      const hash = new URLSearchParams(location.hash.slice(1));
      const pair = hash.get("pair");
      const code = hash.get("code");
      if (code && !pair && /^\d{4}$/.test(code)) {
        history.replaceState({}, "", location.pathname + location.search);
        setRemoteStatus("connecting");
        void remote.current
          .controllerCode(code)
          .catch(() => setRemoteStatus("pairCodeInvalid"));
        return;
      }
      if (!pair) return;
      history.replaceState({}, "", location.pathname + location.search);
      try {
        remote.current.controller(pair);
        lastAck.current = "";
        setNotice(null);
      } catch {
        setApproval(false);
        setRemoteStatus("expired");
      }
    };
    acceptInvitation();
    window.addEventListener("hashchange", acceptInvitation);
    return () => {
      window.removeEventListener("hashchange", acceptInvitation);
      endRemote();
    };
  }, [route]);
  useEffect(() => {
    if (libraryLoaded && selected) localSet("teleo.selectedScript", selected);
  }, [libraryLoaded, selected]);
  useEffect(() => {
    if (!reading || !selected) return;
    localSet("teleo.lastReadScript", selected);
    setLastReadScript(selected);
  }, [reading, selected]);
  useEffect(() => {
    if (!libraryLoaded || route !== "/studio") return;
    void storage
      .welcome(localeRef.current, {
        automatic: true,
        ...welcomeContext.current,
      })
      .then((result) => {
        setWelcomeSettings(result.settings);
        if (result.selected) {
          const created = result.selected;
          setScripts((previous) =>
            previous.some((script) => script.scriptId === created.scriptId)
              ? previous
              : [created, ...previous],
          );
          setSelected(created.scriptId);
          setPanel("editor");
        }
      })
      .catch(() => setStatus("saveError"));
  }, [libraryLoaded, route]);
  useEffect(() => {
    if (!libraryLoaded || route !== "/studio") return;
    welcomeLocaleQueue.current = welcomeLocaleQueue.current
      .then(async () => {
        if (localeRef.current !== locale) return;
        // The existing writer protects drafts and other tabs; never translate an unsaved edit.
        try {
          await writer.current!.requireSaved();
        } catch {
          return;
        }
        if (localeRef.current !== locale) return;
        const result = await storage.welcome(locale, {
          localize: scriptsRef.current,
        });
        setWelcomeSettings((previous) => ({
          ...result.settings,
          autoCreate: previous.autoCreate,
        }));
        const apply = (previous: Script[]) =>
          previous.map((script) => {
            const change = result.localized.find(
              (change) =>
                change.before.scriptId === script.scriptId &&
                JSON.stringify(change.before) === JSON.stringify(script),
            );
            return change?.after || script;
          });
        scriptsRef.current = apply(scriptsRef.current);
        setScripts(apply);
      })
      .catch(() => setStatus("saveError"));
  }, [locale, libraryLoaded, route]);
  function cancelInvite() {
    endRemote();
    setInvite("");
    setRemoteStatus(null);
  }
  function endRemote() {
    setApproval(false);
    if (voiceGrant.current) stopVoice();
    incoming.current = null;
    setReceivedText(null);
    setReviewText(false);
    transferResults.current.clear();
    setQRState("idle");
    clearTimeout(inviteTimer.current);
    setInviteDeadline(0);
    pairGeneration.current++;
    setPairOpen(false);
    remote.current.close();
    sender.current?.disconnect();
    previewInitializing.current = false;
    receiver.current.allowed = false;
    receiver.current.clear();
    setPreviewPending(false);
    refreshPreview((x) => x + 1);
  }
  function dismissTransient() {
    closeSettings();
    setActionDialog(null);
    setRevisions(null);
    setImmersive(false);
    setLearn(null);
  }
  function navigate(path: string) {
    void flush();
    engine.suspend();
    setReading(false);
    endRemote();
    setRemoteStatus(null);
    history.pushState({}, "", path);
    dismissTransient();
    setRoute(path === "/" ? "/studio" : path);
  }
  async function add(s = createScript(t("untitled"))) {
    setSearch("");
    setFolder("");
    setFindOpen(false);
    setRevisions(null);
    if (!libraryLoaded) return;
    const completed = flush();
    setScripts((list) => [s, ...list]);
    setSelected(s.scriptId);
    setPanel("editor");
    if (innerWidth <= 900) setLibraryOpen(false);
    persist(s);
    if (!s.body)
      requestAnimationFrame(() => {
        bodyArea.current?.focus();
        bodyArea.current?.setSelectionRange(0, 0);
      });
    await completed;
  }
  function openLibraryScript(id: string) {
    if (!scripts.some((s) => s.scriptId === id)) return;
    void flush();
    setSelected(id);
    setPanel("editor");
    if (innerWidth <= 900) setLibraryOpen(false);
    setRevisions(null);
  }
  async function openLastScript() {
    try {
      await writer.current!.requireSaved();
      const available = await storage.list();
      const last =
        available.find((script) => script.scriptId === lastReadScript) ||
        available.find((script) => script.scriptId === selected) ||
        [...available].sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt),
        )[0];
      setScripts(available);
      if (!last) {
        setSelected("");
        setNotice("empty");
        return;
      }
      await startReader(last.scriptId);
    } catch {
      setNotice("saveError");
    }
  }
  async function restoreTrashScript(id: string) {
    const script = trash.find((s) => s.scriptId === id);
    if (!script || mutation.current) return false;
    mutation.current = "*";
    try {
      await writer.current!.requireSaved();
      const restored = { ...script, deletedAt: undefined };
      await storage.save(restored);
      setTrash((list) => list.filter((s) => s.scriptId !== id));
      setScripts((list) => [restored, ...list]);
      if (!selected) {
        setSelected(id);
        setPanel("editor");
      }
      return true;
    } catch (error) {
      setNotice(
        error instanceof Error && error.message === "saveConflict"
          ? "saveConflict"
          : "saveError",
      );
      return false;
    } finally {
      mutation.current = null;
    }
  }
  function editMode() {
    if (camera.state === "recording") {
      camera.stop();
      return;
    }
    if (camera.state === "saving") return;
    if (camera.state !== "off" && !camera.close(t("cameraDiscard"))) return;
    stopVoice();
    setFullscreenIssue(null);
    engine.suspend();
    setReading(false);
    setImmersive(false);
    setLibraryOpen(
      libraryBeforeReading.current && (!desktop || innerWidth > 900),
    );
    localSet("teleo.position." + selected, String(engine.position));
    remote.current.state({
      playing: false,
      speed: engine.speed,
      position: engine.position,
    });
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
  }
  function exitReader() {
    editMode();
  }
  async function startReader(id = selected) {
    if (
      !readable(scriptsRef.current.find((doc) => doc.scriptId === id)?.body)
    ) {
      if (id) setSelected(id);
      setPanel("editor");
      setLibraryOpen(innerWidth > 900 && libraryOpen);
      requestAnimationFrame(() => bodyArea.current?.focus());
      return;
    }
    await flush();
    if (!id) return;
    setSelected(id);
    setPanel("editor");
    setRevisions(null);
    setFullscreenIssue(null);
    if (!reading) libraryBeforeReading.current = libraryOpen;
    closeSettings();
    setLibraryOpen(false);
    if (
      mobileStudio ||
      innerWidth <= 600 ||
      (innerHeight <= 500 && innerWidth <= 1000)
    )
      setImmersive(true);
    setReading(true);
  }
  const radialImage = useMemo(() => {
    try { return remote.current.manualCode ? makeTeleoCode(remote.current.manualCode) : ""; }
    catch { return ""; }
  }, [invite]);
  const radialActive = Boolean(radialImage && !standardQR);
  const pairLanguage = locale;
  const pairText = (en: string, uk: string, ru: string) => pairLanguage === "ru" ? ru : pairLanguage === "uk" ? uk : en;
  async function showConnection() {
    closeSettings();
    if (remoteStatus !== null) setPairOpen(true);
    else await connect();
  }
  async function connect() {
    endRemote();
    const generation = pairGeneration.current;
    setPairOpen(true);
    closeSettings();
    setInvite("");
    setQR("");
    setQRState("loading");
    setStandardQR(false);
    try {
      setRemoteStatus("connecting");
      const url = await remote.current.host();
      if (generation !== pairGeneration.current) return;
      setInvite(url);
      setInviteDeadline(Date.now() + 120000);
      clearTimeout(inviteTimer.current);
      inviteTimer.current = setTimeout(() => {
        if (generation !== pairGeneration.current) return;
        pairGeneration.current++;
        setQRState("idle");
        remote.current.close();
        setApproval(false);
        setRemoteStatus("expired");
        setInvite("");
        setQR("");
        setInviteDeadline(0);
      }, 120000);
      let image: string;
      try {
        image = await makeInvitationQR(url);
      } catch {
        if (generation === pairGeneration.current) setQRState("error");
        return;
      }
      if (generation !== pairGeneration.current) return;
      setQR(image);
      setQRState("ready");
    } catch {
      if (generation === pairGeneration.current) {
        setQRState("idle");
        setRemoteStatus("serverUnreachable");
      }
    }
  }
  async function importFile(file: File) {
    try {
      if (file.size > 10_000_000) throw Error();
      const imported = file.name.toLowerCase().endsWith(".json")
        ? parseBundle(await file.text())
        : [createScript(importTitle(file.name), await readTextFile(file))];
      for (const script of imported) {
        await add({ ...script, scriptId: crypto.randomUUID() });
      }
    } catch (error) {
      setNotice(error instanceof ImportFileError ? error.key : "invalidImport");
    }
  }
  const button = (
    key: Key,
    fn: () => void,
    primary = false,
    disabled = false,
  ) => (
    <button
      className={primary ? "primary" : undefined}
      disabled={disabled}
      onClick={fn}
    >
      {t(key)}
    </button>
  );
  const lang = (
    <LanguageControl
      value={locale}
      onChange={setLocale}
      label={t("language")}
      closeLabel={t("close")}
    />
  );
  const previewConsent = (
    <label className="check preview-consent">
      <input
        type="checkbox"
        checked={previewAllowed}
        aria-label={t("allowPreview")}
        disabled={previewPending}
        aria-busy={previewPending}
        onChange={(e) => {
          const allowed = e.target.checked;
          previewChoice.current = allowed;
          setPreviewAllowed(allowed);
          localSet("teleo.previewAllowed", String(allowed));
          if (!allowed) sender.current?.disconnect();
          if (remoteStatus === "connected") {
            setPreviewPending(true);
            remote.current.previewPermission(allowed);
          }
        }}
      />
      <span className="pair-preview-text">
        <strong>{t("pairPreviewTitle")}</strong>
        <small>{t("pairPreviewDescription")}</small>
      </span>
    </label>
  );
  function closeSettings() {
    setSettingsOpen(false);
    setLearn(null);
    setTesting(false);
  }
  function openSettings() {
    if (reading) editMode();
    setPanel("library");
    setLibraryOpen(true);
    setSettingsOpen(true);
  }
  useEffect(() => {
    if (reading || !libraryOpen || route !== "/studio") {
      setSettingsOpen(false);
      setLearn(null);
      setTesting(false);
    }
  }, [reading, libraryOpen, route]);
  const settingsContent = (
    <section
      className="settings library-settings-content"
      aria-label={t("appSettings")}
    >
      <LanguageList value={locale} onChange={setLocale} label={t("language")} />
      <details className="voice-settings">
        <summary>{t("voiceFollow")}</summary>
        {voiceSourcePicker}
        <p>{t("voiceHelp")}</p>
        <p className="voice-privacy">
          {t(
            mode.kind === "apple" || mode.kind === "vosk"
              ? "voiceMacPrivacy"
              : "voicePrivacy",
          )}
        </p>
      </details>
      <details>
        <summary>{t("physical")}</summary>
        <p>{t("keyHelp")}</p>
        <label className="check">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          {t("enabled")}
        </label>
        <label>
          {t("profile")}
          <TeleoSelect
            label={t("profile")}
            value={profile}
            onChange={setProfile}
            options={(["standard", "twoButton", "custom", "r400"] as const).map(
              (value) => ({ value, label: t(value) }),
            )}
          />
        </label>
        {profile === "twoButton" && (
          <>
            {button("learnA", () => setLearn("togglePlay"))}
            {button("learnB", () => setLearn("preset"))}
            <label>
              {t("presets")}
              <input
                value={presets}
                onChange={(e) => setPresets(e.target.value)}
              />
            </label>
          </>
        )}
        {profile === "custom" && (
          <>
            <TeleoSelect
              label={t("custom")}
              value={learnAction}
              onChange={(v) => setLearnAction(v as Action)}
              options={actions
                .filter((a) => a !== "setSpeed")
                .map((value) => ({ value, label: t(value as Key) }))}
            />
            {button("learn", () => setLearn(learnAction))}
          </>
        )}
        {profile === "r400" && <p>{t("r400Help")}</p>}
        {learn && <p role="status">{t("learning")}</p>}
        {button("test", () => {
          setTesting(true);
          setKeyEvent("");
        })}
        <output>{keyEvent || t(testing ? "learning" : "noKey")}</output>
        {Object.entries(
          profile === "r400"
            ? r400Keys
            : profile === "standard"
              ? {
                  ...standardKeys,
                  ArrowLeft: "scrollBack",
                  ArrowRight: "scrollForward",
                }
              : mapping,
        ).map(([key, a]) => (
          <p key={key}>
            <kbd>{key}</kbd> → {t(a as Key)}
          </p>
        ))}
        {profile === "r400" ? (
          <p>
            <kbd>Escape</kbd> → {t("r400Escape")}
          </p>
        ) : (
          button("reset", () => setMapping({}))
        )}
      </details>
      <section className="welcome-preference">
        <button
          disabled={!libraryLoaded}
          onClick={async () => {
            try {
              await writer.current!.requireSaved();
              const result = await storage.welcome(localeRef.current, {
                restore: true,
              });
              setScripts(result.scripts);
              setWelcomeSettings(result.settings);
              if (result.selected) {
                setSelected(result.selected.scriptId);
                setPanel("editor");
                closeSettings();
                dismissTransient();
              }
            } catch {
              setStatus("saveError");
            }
          }}
        >
          <Icon name="book" />
          {t("openDemo")}
        </button>
        <button
          disabled={!current}
          onClick={() => {
            closeSettings();
            if (reading) editMode();
            setTour(true);
          }}
        >
          <Icon name="tour" />
          {t("tourReplay")}
        </button>
        <label className="check">
          <input
            type="checkbox"
            checked={welcomeSettings.autoCreate}
            disabled={!libraryLoaded}
            onChange={(event) => {
              const previous = welcomeSettings;
              const enabled = event.target.checked;
              setWelcomeSettings({ ...previous, autoCreate: enabled });
              localSet("teleo.demo.auto", String(enabled));
              void storage.autoWelcome(enabled).catch(() => {
                setWelcomeSettings(previous);
                localSet("teleo.demo.auto", String(previous.autoCreate));
                setStatus("saveError");
              });
            }}
          />
          {t("autoDemo")}
        </label>
        <p>{t("autoDemoHelp")}</p>
      </section>
      {desktop && (
        <button
          className="policy-link"
          onClick={() => {
            closeSettings();
            setPrivacyOpen(true);
          }}
        >
          {t("privacyTitle")}
        </button>
      )}
      <footer className="settings-about">
        <p className="settings-version">
          <span>{t("version")}</span>
          <span>{appVersion}</span>
        </p>
        {!desktop && <p className="settings-credit">Developed by MORPHINE</p>}
      </footer>
    </section>
  );

  useEffect(() => {
    const control = createReaderFullscreen(
      document,
      (active) => {
        setNativeFull(active);
        setImmersive(active);
        setFullscreenIssue(null);
      },
      (operation) => {
        setFullscreenIssue(operation);
        if (operation === "enter" && !document.fullscreenElement)
          setImmersive(true);
      },
    );
    fullscreenControl.current = control;
    return () => {
      control.dispose();
      fullscreenControl.current = null;
    };
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      fullscreenControl.current?.exit();
      return;
    }
    if (immersive && fullscreenIssue) {
      setImmersive(false);
      setFullscreenIssue(null);
      return;
    }
    setImmersive(true);
    fullscreenControl.current?.enter(readerRoot.current);
  };
  const expandedReader = nativeFull || (immersive && !!fullscreenIssue);
  const fullLabel = expandedReader
    ? macLabel(locale, "collapse")
    : t("fullscreen");
  useEffect(() => {
    if (!desktop) return;
    const action = (event: Event) => {
      if (settingsOpen && (event as CustomEvent).detail === "settings") {
        closeSettings();
        return;
      }
      if (
        route !== "/studio" ||
        !libraryLoaded ||
        document.querySelector("dialog[open]") ||
        tour
      )
        return;
      const name = (event as CustomEvent).detail;
      if (name === "help") {
        if (reading && engine.playing) command({ action: "pause" });
        setMacHelp(true);
        return;
      }
      if (name === "settings") {
        openSettings();
        return;
      }
      if (name === "export" || name === "exportJSON" || name === "backup") {
        if (name === "backup" && scripts.length)
          download("Teleo.json", exportBundle(scripts), "application/json");
        else documentActions.find(([key]) => key === name)?.[2]();
        return;
      }
      if (name === "new") {
        if (reading) editMode();
        void add();
      }
      if (name === "import") {
        if (settingsOpen) {
          closeSettings();
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLInputElement>(".library input[type=file]")
              ?.click(),
          );
        } else
          document
            .querySelector<HTMLInputElement>(".library input[type=file]")
            ?.click();
      }
    };
    window.addEventListener("teleo-menu", action);
    return () => window.removeEventListener("teleo-menu", action);
  });
  const saveProblem = status === "saveError" || status === "saveConflict";
  const saveLabel = t(
    status === "saving"
      ? "saving"
      : saveProblem
        ? "notSavedShort"
        : "savedShort",
  );
  const lengthLabel = scriptMeta(
    locale,
    wordCount,
    current?.preferences.speed || 1,
  );
  const documentMeta = saveLabel + " · " + lengthLabel;
  const documentActions: [Key, IconName, () => void][] = current
    ? [
        [
          "duplicate",
          "copy",
          () => void add(createScript(current.title, current.body)),
        ],
        [
          "export",
          "file",
          () => download((current.title || "teleo") + ".txt", current.body),
        ],
        [
          "exportJSON",
          "json",
          () =>
            download("teleo.json", exportBundle([current]), "application/json"),
        ],
        [
          "versions",
          "history",
          () => {
            void flush()
              .then(() => storage.revisions(current.scriptId))
              .then((list) => {
                setRevisions(list);
                if (mobileStudio) {
                  setLibraryOpen(false);
                  setPanel("editor");
                }
              })
              .catch(() => setStatus("saveError"));
          },
        ],
        [
          "delete",
          "trash",
          () => setActionDialog({ kind: "deleteScript", id: current.scriptId }),
        ],
      ]
    : [];

  const editorTools = current ? (
    <EditorTools
      area={bodyArea}
      t={t}
      locale={locale}
      speed={current.preferences.speed || 1}
      onFind={openFind}
      onRename={() =>
        setActionDialog({
          kind: "renameScript",
          id: current.scriptId,
          initial: current.title,
        })
      }
      documentItems={
        mobileStudio ? undefined : (
          <>
            <div className="tools-heading" role="presentation">
              {t("documentActions")}
            </div>
            {documentActions.map(([key, , run]) => (
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                key={key}
                className={
                  "tools-item tools-item-row" +
                  (key === "delete" ? " danger" : "")
                }
                onClick={() => setTimeout(run)}
              >
                <strong>{t(key)}</strong>
              </button>
            ))}
            <div className="tools-heading" role="presentation">
              {t("folder")}
            </div>
            <div
              className="tools-chips"
              role="group"
              aria-label={t("scriptFolder")}
            >
              {[
                { id: "", title: t("noFolder") },
                ...folders.map((f) => ({
                  id: f.folderId,
                  title: f.title,
                })),
              ].map((f) => (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  key={f.id || "none"}
                  className={
                    "tools-chip" +
                    ((current.folderId || "") === f.id ? " selected" : "")
                  }
                  aria-current={(current.folderId || "") === f.id || undefined}
                  onClick={() => edit({ folderId: f.id || undefined })}
                >
                  {f.title}
                </button>
              ))}
            </div>
          </>
        )
      }
    />
  ) : null;
  const actionToolbar = current ? (
    <div
      className="document-actions"
      role="toolbar"
      aria-label={t("documentActions")}
    >
      {documentActions.map(([key, icon, run]) => {
        if (key === "exportJSON") return null;
        if (key === "export")
          return (
            <Popover
              key={key}
              className="export-picker"
              triggerClassName="document-action document-action-export"
              width={188}
              align="center"
              label={t("exportMenu")}
              trigger={<Icon name="export" />}
            >
              {documentActions
                .filter(([k]) => k === "export" || k === "exportJSON")
                .map(([k, glyph, save]) => (
                  <button
                    key={k}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={save}
                  >
                    <Icon name={glyph} />
                    {k === "export" ? t("exportText") : "JSON"}
                  </button>
                ))}
            </Popover>
          );
        return (
          <React.Fragment key={key}>
            {key === "delete" && (
              <TeleoSelect
                className="editor-folder"
                triggerIcon={<Icon name="folder" />}
                align="center"
                label={t("scriptFolder")}
                value={current.folderId || ""}
                onChange={(value) => edit({ folderId: value || undefined })}
                options={[
                  { value: "", label: t("noFolder") },
                  ...folders.map((f) => ({
                    value: f.folderId,
                    label: f.title,
                  })),
                ]}
              />
            )}
            <IconButton
              className={"document-action document-action-" + key}
              name={icon}
              label={t(key)}
              onClick={run}
            />
          </React.Fragment>
        );
      })}
    </div>
  ) : null;
  return (
    <>
      <div
        ref={shellRoot}
        className={
          (desktop ? "mac " : "") +
          (mobileStudio || camera.state !== "off" ? "mobile-studio " : "") +
          "app-shell route-" +
          route.slice(1) +
          (libraryOpen ? " library-open" : " library-collapsed") +
          (reading ? " prompting" : "") +
          (immersive ? " immersive" : "") +
          " theme-dark"
        }
      >
        {route !== "/remote" && (
          <header
            inert={reading && immersive}
            className={route === "/studio" ? "topbar" : undefined}
          >
            {route === "/studio" ? (
              <>
                <div className="topbar-start">
                  <Wordmark playful />
                </div>
                <div className="topbar-title">
                  <TeleoSelect
                    className="script-selector"
                    label={t("currentScript")}
                    align="center"
                    value={selected}
                    onChange={(id) => {
                      void flush();
                      if (
                        reading &&
                        !readable(scripts.find((s) => s.scriptId === id)?.body)
                      )
                        editMode();
                      setSelected(id);
                      setRevisions(null);
                    }}
                    options={
                      current
                        ? scripts.map((script) => ({
                            value: script.scriptId,
                            label: script.title || t("untitled"),
                          }))
                        : [{ value: "", label: t("chooseScript") }]
                    }
                    detail={
                      current && (
                        <span
                          className={
                            "topbar-meta" + (saveProblem ? " error" : "")
                          }
                          title={documentMeta}
                        >
                          {saveLabel}
                          <span className="script-length">
                            {" "}
                            · {lengthLabel}
                          </span>
                        </span>
                      )
                    }
                  />
                </div>
                {mobileStudio && !reading && current && !libraryOpen && (
                  <div className="mobile-top-tools">{editorTools}</div>
                )}
                <div className="topbar-end">
                  <IconButton
                    className={
                      "tour-remote" +
                      (remoteStatus === "connected" ? " has-connection" : "")
                    }
                    name="remote"
                    label={t("remoteConnection")}
                    disabled={!current}
                    onClick={() => void showConnection()}
                  />
                  <button
                    type="button"
                    className={"topbar-read" + (reading ? " reading" : "")}
                    aria-label={reading ? t("exit") : t("read")}
                    disabled={!current || (!reading && !readable(current.body))}
                    title={
                      reading
                        ? t("exit")
                        : !readable(current?.body)
                          ? macLabel(locale, "empty")
                          : t("read")
                    }
                    onClick={() =>
                      reading ? exitReader() : void startReader()
                    }
                  >
                    {/* Two icons, not one recolored: WebKit can keep the old color. */}
                    {reading ? (
                      <Icon key="editor" name="back" />
                    ) : (
                      <Icon key="read" name="play" />
                    )}
                    <span>{reading ? t("exit") : t("read")}</span>
                  </button>
                  {!reading && (
                    <IconButton
                      className="topbar-library"
                      name="library"
                      label={t("library")}
                      active={libraryOpen}
                      onClick={() => {
                        if (libraryOpen) closeSettings();
                        setLibraryOpen(!libraryOpen);
                        setPanel("library");
                      }}
                    />
                  )}
                </div>
              </>
            ) : (
              <>
                <Wordmark />
              </>
            )}
          </header>
        )}
        {!online && (
          <p role="status" className="banner">
            {t("offline")}
          </p>
        )}
        {receivedText && route === "/studio" && (
          <div role="status" className="quick-send-received">
            <span>{t("quickSendReceived")}</span>
            <button onClick={() => setReviewText(true)}>
              {t("quickSendReview")}
            </button>
          </div>
        )}
        <Sheet
          open={reviewText && !!receivedText}
          title={t("quickSendReceived")}
          closeLabel={t("close")}
          onClose={() => setReviewText(false)}
          className="quick-send-review"
        >
          <div className="quick-send-content">
            <pre>{receivedText?.message.body}</pre>
            <p>{t("quickSendSessionHelp")}</p>
            <button
              disabled={receivedText?.target !== current?.scriptId}
              onClick={() => {
                if (
                  !receivedText ||
                  currentRef.current?.scriptId !== receivedText.target
                )
                  return;
                editMode();
                edit({ body: receivedText.message.body });
                incoming.current = null;
                setReceivedText(null);
                setReviewText(false);
              }}
            >
              {t("quickSendReplace")}
            </button>
            <button
              onClick={() => {
                incoming.current = null;
                setReceivedText(null);
                setReviewText(false);
              }}
            >
              {t("quickSendDiscard")}
            </button>
          </div>
        </Sheet>
        <Dictation
          open={dictationOpen && mobileStudio && !reading}
          t={t}
          language={recognitionLanguage(current?.body || "")}
          onClose={() => setDictationOpen(false)}
          onInsert={(text) => {
            const target = dictationSelection.current;
            const doc = currentRef.current;
            if (target && doc?.scriptId === target.id) {
              const prefix = doc.body.slice(0, target.start);
              const suffix = doc.body.slice(target.end);
              const inserted =
                (prefix && !/\s$/.test(prefix) ? " " : "") +
                text +
                (suffix && !/^\s/.test(suffix) ? " " : "");
              edit({ body: prefix + inserted + suffix });
              void flush();
            }
            setDictationOpen(false);
          }}
        />
        {notice && (
          <div role="alert" className="banner">
            {t(notice)} {button("close", () => setNotice(null))}
          </div>
        )}
        {route === "/help" || route === "/privacy" ? (
          <main className="prose">
            <div className="eyebrow">teleo. / {t(route.slice(1) as Key)}</div>
            <h1>{t(route === "/help" ? "helpTitle" : "privacyTitle")}</h1>
            <p>{t(route === "/help" ? "helpBody" : "privacyBody")}</p>
            <p>{t(route === "/help" ? "helpRemote" : "privacyRemote")}</p>
            <p>{t(route === "/help" ? "helpVoice" : "privacyVoice")}</p>
            {button("launch", () => navigate("/studio"), true)}
          </main>
        ) : route === "/remote" ? (
          <RemoteController
            t={t}
            voiceOffer={phoneVoiceOffer}
            onVoiceFrame={(frame) => {
              if (frame.type === "voiceStop") setPhoneVoiceOffer(null);
              return remote.current.voice(frame);
            }}
            status={remoteStatus}
            onPairCode={async (code) => {
              lastAck.current = "";
              setNotice(null);
              await remote.current.controllerCode(code);
            }}
            state={remoteState}
            preview={receiver.current}
            language={lang}
            onStudio={() => navigate("/studio")}
            onQuickSend={(message) => remote.current.quickSend(message)}
            onRequest={() => remote.current.requestPreview()}
            onCommand={(command: ControlCommand) => {
              lastAck.current = remote.current.command(command);
            }}
            onDisconnect={() => {
              endRemote();
              receiver.current.allowed = false;
              receiver.current.clear();
              setRemoteStatus("disconnected");
            }}
          />
        ) : route === "/studio" ? (
          <main
            inert={reading}
            aria-hidden={reading || undefined}
            className={
              "workspace panel-" +
              (current ? panel : "library") +
              (!current ? " no-script" : "")
            }
          >
            {current ? (
              <>
                <section className="editor">
                  <div className="editor-top">
                    <span
                      role="status"
                      className={
                        "save-status " + (saveProblem ? "error" : "sr-only")
                      }
                    >
                      {t(status)}
                    </span>
                    <div className="editor-heading">
                      <h2>{t("editorHeading")}</h2>
                      <p id="editor-hint">
                        {readable(current.body)
                          ? t("editorHint")
                          : macLabel(locale, "empty")}
                      </p>
                      <span className="editor-meta" aria-hidden="true">
                        {documentMeta}
                      </span>
                    </div>
                    <div className="editor-top-end">
                      {!mobileStudio && editorTools}
                    </div>
                  </div>
                  {findOpen && (
                    <FindBar
                      key={current.scriptId}
                      area={bodyArea}
                      t={t}
                      onClose={() => setFindOpen(false)}
                    />
                  )}
                  <div className="script-page">
                    <textarea
                      ref={bodyArea}
                      aria-label={t("body")}
                      aria-describedby="editor-hint"
                      placeholder={t("bodyPlaceholder")}
                      value={current.body}
                      onChange={(e) => edit({ body: e.target.value })}
                      onBlur={() => void flush()}
                      onKeyDown={(e) => {
                        if (
                          (e.metaKey || e.ctrlKey) &&
                          !e.altKey &&
                          e.key.toLowerCase() === "f"
                        ) {
                          e.preventDefault();
                          openFind();
                        }
                      }}
                    />
                  </div>
                  {!mobileStudio && actionToolbar}
                  {mobileStudio && (
                    <div className="mobile-dictation-footer">
                      <span>{t("dictationHint")}</span>
                      <IconButton
                        name="microphone"
                        label={t("dictation")}
                        onClick={() => {
                          dictationSelection.current = {
                            id: current.scriptId,
                            start:
                              bodyArea.current?.selectionStart ??
                              current.body.length,
                            end:
                              bodyArea.current?.selectionEnd ??
                              current.body.length,
                          };
                          setDictationOpen(true);
                        }}
                      />
                    </div>
                  )}
                  {revisions && (
                    <section className="revision-panel">
                      {button("close", () => setRevisions(null))}
                      <h3>{t("versions")}</h3>
                      {!revisions.length && <p>{t("noVersions")}</p>}
                      {revisions.map((r) => (
                        <div className="revision" key={r.revisionId}>
                          <time>
                            {new Intl.DateTimeFormat(locale, {
                              dateStyle: "short",
                              timeStyle: "short",
                            }).format(new Date(r.timestamp))}
                          </time>
                          <pre>{r.body.slice(0, 160)}</pre>
                          {button("restore", () => {
                            edit({ title: r.title, body: r.body });
                            void flush();
                            setRevisions(null);
                          })}
                        </div>
                      ))}
                    </section>
                  )}
                </section>
              </>
            ) : (
              <section className="empty">
                <span className="empty-mark" aria-hidden="true">
                  teleo.
                </span>
                <span className="eyebrow">{t("tagline")}</span>
                <h2>{t("emptyTitle")}</h2>
                <p>{t("empty")}</p>
                {button("newScript", () => void add(), true, !libraryLoaded)}
              </section>
            )}
            <LibraryPanel
              t={t}
              locale={locale}
              scripts={scripts}
              trash={trash}
              folders={folders}
              selected={selected}
              search={search}
              folder={folder}
              ready={libraryLoaded}
              settingsOpen={settingsOpen}
              settingsContent={settingsContent}
              mobileActions={mobileStudio ? actionToolbar : undefined}
              onOpenSettings={openSettings}
              onCloseSettings={closeSettings}
              onCreate={() => void add()}
              onSearch={setSearch}
              onFolder={setFolder}
              onOpen={openLibraryScript}
              onOpenLast={() => void openLastScript()}
              onAction={setActionDialog}
              onImport={(file) => {
                if (reading) editMode();
                void importFile(file);
              }}
              onRestore={restoreTrashScript}
            />
          </main>
        ) : (
          <main className="prose">
            <h1>{t("notFound")}</h1>
          </main>
        )}
        {reading && current && (
          <section
            ref={readerRoot}
            className={
              "reader dark" +
              (controlsVisible ||
              camera.state !== "off" ||
              (!engine.playing && !voiceOn)
                ? ""
                : " quiet") +
              (engine.playing ? " is-playing" : "") +
              (voiceOn ? " is-listening" : "") +
              (camera.state !== "off"
                ? " camera-mode" + (camera.nearLens ? " camera-near-lens" : "")
                : "")
            }
            aria-label={t("read")}
            onPointerMove={showControls}
            onClick={showControls}
          >
            <div className="reader-top">
              {(immersive || mobileStudio) && (
                <button
                  type="button"
                  className="reader-exit"
                  title={t("exit")}
                  aria-label={t("exit")}
                  onClick={exitReader}
                >
                  <Icon name="back" />
                  <span>{t("exit")}</span>
                </button>
              )}
              <span className="reader-script-title">
                {!mobileStudio && immersive
                  ? current.title || t("untitled")
                  : ""}
              </span>
              {voiceOn && voiceSource === "local" && (
                <span className={"voice-status " + voiceStatus} role="status">
                  <span className="voice-dot" aria-hidden="true" />
                  {t(
                    voiceStatus === "listening"
                      ? "voiceListening"
                      : "voiceStarting",
                  )}
                </span>
              )}
              <Popover
                kind="dialog"
                width={300}
                maxHeight={480}
                align="end"
                className="voice-source-picker"
                label={macLabel(locale, "voiceMenu")}
                trigger={
                  <>
                    {mobileStudio ? (
                      <Icon name="settings" />
                    ) : (
                      <span>{macLabel(locale, "voiceShort")}</span>
                    )}
                    <Icon name="chevron" />
                  </>
                }
              >
                {voiceSourcePicker}
              </Popover>
              <IconButton
                name="microphone"
                label={t(voiceOn ? "voiceFollowStop" : "voiceFollow")}
                active={voiceOn}
                title={mode.ready ? undefined : voiceHint}
                className="reader-voice"
                onClick={() => (voiceOn ? stopVoice() : startVoice())}
              />
              <IconButton
                name={expandedReader ? "shrink" : "fullscreen"}
                label={fullLabel}
                className="compact-fullscreen"
                active={expandedReader}
                onClick={toggleFullscreen}
              />
              {(mobileStudio || camera.state !== "off") && (
                <>
                  <IconButton
                    name="camera"
                    label={t(
                      camera.state === "off" ? "cameraOpen" : "cameraClose",
                    )}
                    active={camera.state !== "off"}
                    className="reader-camera"
                    onClick={() => {
                      rememberGeometry();
                      if (camera.state === "off") {
                        if (voiceOn) stopVoice();
                        void camera.open();
                      } else if (camera.close(t("cameraDiscard"))) stopVoice();
                    }}
                  />
                  {camera.state !== "off" && (
                    <IconButton
                      name={
                        camera.state === "recording" ? "stopRecord" : "record"
                      }
                      label={t(
                        camera.state === "recording"
                          ? "cameraStop"
                          : "cameraRecord",
                      )}
                      active={camera.state === "recording"}
                      disabled={
                        camera.state !== "preview" &&
                        camera.state !== "recording"
                      }
                      className="reader-record"
                      onClick={() =>
                        camera.state === "recording"
                          ? camera.stop()
                          : camera.record()
                      }
                    />
                  )}
                </>
              )}
            </div>
            {voiceSource === "phone" &&
              remoteStatus === "connected" &&
              !voiceError && (
                <p
                  className={"voice-status voice-phone-status " + voiceStatus}
                  role="status"
                >
                  <Icon name="remote" />
                  {t(
                    voiceStatus === "listening"
                      ? "voicePhoneListening"
                      : voiceOn
                        ? "voicePhoneWaiting"
                        : "voicePhoneGuide",
                  )}
                </p>
              )}
            {fullscreenIssue && (
              <p className="reader-fullscreen-feedback" role="status">
                {t(
                  fullscreenIssue === "enter"
                    ? "fullscreenUnavailable"
                    : "fullscreenExitUnavailable",
                )}
              </p>
            )}
            {voiceError && (
              <p className="reader-fullscreen-feedback" role="alert">
                {t(voiceError)}
              </p>
            )}
            <div className="reader-stage">
              {camera.state !== "off" && <CameraPreview camera={camera} />}
              <div
                className={
                  "reading-viewport" +
                  (focusDimming && current.preferences.focusLine
                    ? " dim-surroundings"
                    : "")
                }
                style={
                  {
                    "--focus-position": `${camera.state !== "off" && camera.nearLens ? 18 : focusPosition}%`,
                  } as React.CSSProperties
                }
                ref={viewport}
                onPointerDown={(e) => takeOverScroll(e.currentTarget)}
                onWheel={(e) => {
                  takeOverScroll(e.currentTarget);
                  voiceManual();
                }}
                onTouchStart={(e) => takeOverScroll(e.currentTarget)}
                onTouchMove={voiceManual}
                onClick={(e) => voiceTap(e.clientX, e.clientY)}
                onScroll={(e) => {
                  if (!engine.playing && !geometryHeld.current)
                    engine.position = viewPosition(e.currentTarget);
                }}
              >
                <article
                  ref={content}
                  style={{
                    fontSize: current.preferences.fontSize,
                    lineHeight: current.preferences.lineHeight,
                    letterSpacing,
                    maxWidth: current.preferences.textWidth,
                    textAlign: current.preferences.alignment,
                    transform: `scale(${current.preferences.mirrorHorizontal ? -1 : 1},${current.preferences.mirrorVertical ? -1 : 1})`,
                  }}
                >
                  {bodyParagraphs.map((p, i) => (
                    <p data-paragraph key={i} dir="auto">
                      {p || "\u00a0"}
                    </p>
                  ))}
                </article>
              </div>
              {current.preferences.focusLine && (
                <div
                  className="guide"
                  style={{
                    top: `${camera.state !== "off" && camera.nearLens ? 18 * (innerWidth > innerHeight && innerHeight <= 520 ? 1 : 0.46) : focusPosition}%`,
                  }}
                />
              )}
              {engine.countdown > 0 && (
                <div className="countdown">{Math.ceil(engine.countdown)}</div>
              )}
            </div>
            {(mobileStudio || camera.state !== "off") && (
              <CameraStatus camera={camera} t={t} />
            )}
            <ReaderDock
              fullLabel={fullLabel}
              expandedReader={expandedReader}
              letterSpacing={letterSpacing}
              setLetterSpacing={setLetterSpacing}
              moveLine={(direction) => {
                if (!viewport.current || !content.current) return;
                geometryHeld.current = false;
                geometry.current = null;
                voiceManual();
                const line =
                  parseFloat(getComputedStyle(content.current).lineHeight) ||
                  64;
                engine.position = Math.max(
                  0,
                  Math.min(engine.maximum, engine.position + direction * line),
                );
                syncView(viewport.current);
                rememberGeometry();
                showControls();
                setFrame((v) => v + 1);
              }}
              engine={engine}
              preferences={current.preferences}
              t={t}
              command={command}
              preference={pref}
              beforeLayout={rememberGeometry}
              dimming={focusDimming}
              setDimming={setFocusDimming}
              focusPosition={focusPosition}
              setFocusPosition={setFocusPosition}
              fullscreen={toggleFullscreen}
              seek={(position) => {
                geometryHeld.current = false;
                geometry.current = null;
                voiceManual();
                engine.command({ action: "pause" });
                engine.position = position;
                if (viewport.current) syncView(viewport.current);
                setFrame((x) => x + 1);
              }}
            />
          </section>
        )}
        {privacyOpen && (
          <Sheet
            open={privacyOpen}
            className="mac-help"
            title={t("privacyTitle")}
            closeLabel={t("close")}
            onClose={() => setPrivacyOpen(false)}
          >
            <div className="mac-help-body">
              <p>{t("privacyBody")}</p>
              <p>{t("privacyRemote")}</p>
              <p>{t("privacyVoice")}</p>
            </div>
          </Sheet>
        )}
        {desktop && macHelp && (
          <Sheet
            open={macHelp}
            className="mac-help"
            title={t("help")}
            closeLabel={t("close")}
            onClose={() => setMacHelp(false)}
          >
            <div className="mac-help-body">
              <h3>{t("editor")}</h3>
              <p>{macLabel(locale, "helpEditor")}</p>
              <h3>{t("read")}</h3>
              <p>
                {t("tourReadBody")} {macLabel(locale, "helpExit")}
              </p>
              <h3>{macLabel(locale, "remote")}</h3>
              <p>
                {t("tourPhoneBody")} {macLabel(locale, "helpRemote")}
              </p>
              <h3>{t("voiceFollow")}</h3>
              <p>{t("voiceHelp")}</p>
            </div>
          </Sheet>
        )}
        {pairOpen && (
          <Sheet
            open={pairOpen}
            className="pairing-sheet"
            title={t("remoteConnection")}
            closeLabel={t("close")}
            onClose={() =>
              desktop &&
              (approval ||
                remoteStatus === "waiting" ||
                remoteStatus === "connecting")
                ? cancelInvite()
                : setPairOpen(false)
            }
          >
            <div className="pairing-composition">
              <div className="pair-panel">
                <h3>
                  {t(
                    remoteStatus === "connected" ||
                      remoteStatus === "reconnecting"
                      ? "remoteConnection"
                      : pairingIssue === "localPairingOnly"
                        ? "localPairingTitle"
                        : "pairTitle",
                  )}
                </h3>
                {approval ? (
                  <p className="pair-helper">{t("approval")}</p>
                ) : (
                  <p className="pair-helper">
                    {radialActive && invite && (remoteStatus === "waiting" || remoteStatus === "connecting")
                      ? pairText("Open Teleo on your iPhone, scan the code and confirm on Mac.", "Відкрийте Teleo на iPhone, скануйте код і підтвердьте на Mac.", "Откройте Teleo на iPhone, отсканируйте код и подтвердите на Mac.")
                      : t(
                      remoteStatus === "connected" ||
                        remoteStatus === "reconnecting"
                        ? "previewSettingHelp"
                        : pairingIssue
                          ? pairingIssue === "localPairingOnly"
                            ? "pairLocal"
                            : pairingIssue
                          : "pairHelper",
                    )}
                  </p>
                )}
                {!approval &&
                  invite &&
                  (remoteStatus === "waiting" ||
                    remoteStatus === "connecting") && (
                    <div className="pair-visual">
                      {qrState === "ready" && (
                        <div className="qr-surface">
                          <img
                            src={radialActive ? radialImage : qr}
                            alt={radialActive ? "Teleo Code" : t("invite")}
                            onError={() => radialActive ? setStandardQR(true) : setQRState("error")}
                          />
                        </div>
                      )}
                      {qrState === "ready" && radialImage && (
                        <button type="button" className="pair-code-switch" onClick={() => setStandardQR(!standardQR)}>
                          {radialActive ? pairText("Use standard QR", "Звичайний QR-код", "Обычный QR-код") : "Teleo Code"}
                        </button>
                      )}
                      {qrState === "loading" && (
                        <div className="qr-placeholder" aria-hidden="true">
                          <span className="pair-spinner" />
                        </div>
                      )}
                      {!!remote.current.manualCode && (
                        <div className="pair-manual">
                          <span>{t("pairCodeTitle")}</span>
                          <strong
                            className="pair-digits"
                            aria-label={
                              t("pairCodeEnter") +
                              ": " +
                              remote.current.manualCode
                            }
                          >
                            {remote.current.manualCode
                              .split("")
                              .map((digit, index) => (
                                <span key={index}>{digit}</span>
                              ))}
                          </strong>
                          <small>
                            {t("pairCodeOpen")}{" "}
                            <b>{new URL(invite).host}/remote</b>
                          </small>
                          <small>{t("pairCodeHint")}</small>
                        </div>
                      )}
                    </div>
                  )}
                {!approval && (
                  <p className="pair-status" role="status">
                    {t(
                      qrState === "loading"
                        ? "qrLoading"
                        : remoteStatus === "waiting"
                          ? "pairWaiting"
                          : remoteStatus || "connecting",
                    )}
                  </p>
                )}
                {previewConsent}
                {approval && (
                  <div className="mac-approve">
                    <button onClick={cancelInvite}>{t("deny")}</button>
                    <button
                      className="primary"
                      onClick={() => {
                        remote.current.send({ type: "allow" });
                        setApproval(false);
                        setInvite("");
                        setQR("");
                        setRemoteStatus("connecting");
                      }}
                    >
                      {t("allow")}
                    </button>
                  </div>
                )}
                {inviteDeadline > 0 && (
                  <span className="sr-only">{t("inviteLifetime")}</span>
                )}
                {!approval &&
                  invite &&
                  (remoteStatus === "waiting" ||
                    remoteStatus === "connecting") && (
                    <div className="pair-actions">
                      <button
                        type="button"
                        className="pair-copy"
                        aria-label={t("pairCopyLink")}
                        title={t("pairCopyLink")}
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(invite)
                            .then(() => setNotice("copied"))
                            .catch(() => setNotice("unavailable"));
                        }}
                      >
                        <Icon name="copy" />
                        <span>{t("pairCopyLink")}</span>
                      </button>
                      <a
                        className="pair-open-link"
                        href={invite}
                        aria-label={t("invite")}
                        title={t("pairOpenLink")}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Icon name="export" />
                      </a>
                      {desktop && (
                        <button
                          type="button"
                          className="pair-cancel"
                          onClick={cancelInvite}
                        >
                          {macLabel(locale, "cancelInvite")}
                        </button>
                      )}
                    </div>
                  )}
                {qrState === "error" && (
                  <>
                    <p role="alert">{t("qrError")}</p>
                    {button("renewInvite", () => void connect())}
                  </>
                )}
                {(remoteStatus === "disconnected" ||
                  remoteStatus === "unavailable" ||
                  remoteStatus === "serverUnreachable" ||
                  remoteStatus === "expired") &&
                  button("reconnect", () => void connect())}
                {(remoteStatus === "connected" ||
                  remoteStatus === "reconnecting") &&
                  button("revoke", () => {
                    endRemote();
                    setRemoteStatus("disconnected");
                    setInvite("");
                  })}
              </div>
            </div>
          </Sheet>
        )}
        {actionDialog && (
          <ActionDialog
            key={actionDialog.kind + (actionDialog.id || "")}
            t={t}
            title={t(
              actionDialog.kind === "deleteScript"
                ? "confirmDelete"
                : actionDialog.kind === "purgeScript"
                  ? "confirmPurge"
                  : actionDialog.kind,
            )}
            label={
              actionDialog.kind === "newFolder" ||
              actionDialog.kind === "renameFolder" ||
              actionDialog.kind === "renameScript"
                ? t(
                    actionDialog.kind === "renameScript"
                      ? "title"
                      : "folderName",
                  )
                : undefined
            }
            initial={actionDialog.initial}
            confirm={t(
              actionDialog.kind === "purgeScript"
                ? "deleteForever"
                : actionDialog.kind.startsWith("delete")
                  ? "confirm"
                  : actionDialog.kind === "newFolder"
                    ? "create"
                    : "save",
            )}
            danger={
              actionDialog.kind.startsWith("delete") ||
              actionDialog.kind === "purgeScript"
            }
            onClose={() => setActionDialog(null)}
            onSubmit={async (value) => {
              const { kind, id } = actionDialog;
              if (kind === "newFolder" || kind === "renameFolder") {
                const normalized = value.normalize("NFKC").toLocaleLowerCase();
                if (
                  folders.some(
                    (f) =>
                      f.folderId !== id &&
                      f.title.trim().normalize("NFKC").toLocaleLowerCase() ===
                        normalized,
                  )
                )
                  return "duplicateName";
                const entry = {
                  folderId: id || crypto.randomUUID(),
                  title: value,
                };
                await storage.folder(entry);
                setFolders(await storage.folders());
              } else if (kind === "renameScript" && id) {
                mutation.current = "*";
                try {
                  await writer.current!.requireSaved();
                  const script =
                    currentRef.current?.scriptId === id
                      ? currentRef.current
                      : scriptsRef.current.find((s) => s.scriptId === id);
                  if (!script) return;
                  if (script.title === value) return;
                  const renamed = {
                    ...script,
                    title: value,
                    updatedAt: new Date().toISOString(),
                  };
                  await storage.save(renamed, true);
                  if (currentRef.current?.scriptId === id)
                    currentRef.current = renamed;
                  setScripts((list) =>
                    list.map((s) => (s.scriptId === id ? renamed : s)),
                  );
                } finally {
                  mutation.current = null;
                }
              } else if (kind === "deleteFolder" && id) {
                mutation.current = "*";
                try {
                  await writer.current!.requireSaved();
                  await storage.removeFolder(id);
                  if (currentRef.current?.folderId === id)
                    currentRef.current = {
                      ...currentRef.current,
                      folderId: undefined,
                    };
                  setFolders(await storage.folders());
                  setScripts(await storage.list());
                  setTrash(await storage.trash());
                  setFolder("");
                } finally {
                  mutation.current = null;
                }
              } else if (kind === "deleteScript" && id) {
                const script = scripts.find((s) => s.scriptId === id);
                if (!script) return;
                mutation.current = id;
                try {
                  await writer.current!.requireSaved();
                  // A failed deletion must not be retried by background autosave after Cancel.
                  const deleted = {
                    ...(currentRef.current?.scriptId === id
                      ? currentRef.current
                      : script),
                    deletedAt: new Date().toISOString(),
                  };
                  await storage.save(deleted, true);
                  setTrash((list) => [
                    deleted,
                    ...list.filter((s) => s.scriptId !== id),
                  ]);
                  const remaining = scriptsRef.current.filter(
                    (s) => s.scriptId !== id,
                  );
                  setScripts(remaining);
                  if (selected === id)
                    setSelected(remaining[0]?.scriptId || "");
                  if (!remaining.length) {
                    endRemote();
                    setRemoteStatus(null);
                    setInvite("");
                  }
                } finally {
                  mutation.current = null;
                }
              } else if (kind === "purgeScript" && id) {
                await storage.purge(id);
                setTrash((list) => list.filter((s) => s.scriptId !== id));
              }
            }}
          />
        )}
        {tour && current && route === "/studio" && (
          <Tour
            t={t}
            reading={reading}
            onReader={(open) => {
              if (open) {
                tourOpenedReader.current = true;
                void startReader();
              } else editMode();
            }}
            onClose={() => {
              setTour(false);
              if (tourOpenedReader.current) {
                tourOpenedReader.current = false;
                editMode();
              }
            }}
          />
        )}
      </div>
    </>
  );
}
// Keep the root across Vite module replacement; never attach React twice.
const reactRoot =
  import.meta.hot?.data.reactRoot ??
  createRoot(document.getElementById("root")!);
if (import.meta.hot) import.meta.hot.data.reactRoot = reactRoot;
reactRoot.render(
  window.isSecureContext ? (
    <App />
  ) : (
    <main className="prose">
      <h1>teleo.</h1>
      <p>
        {
          dictionaries[
            detectLocale(
              [...(navigator.languages || []), navigator.language],
              localGet("teleo.locale"),
            )
          ].securePairingRequired
        }
      </p>
    </main>
  ),
);
// The Mac app carries the page inside itself and needs no offline copy.
if (
  import.meta.env.PROD &&
  !import.meta.env.VITE_DESKTOP &&
  "serviceWorker" in navigator
)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
