// ─── Home route ───────────────────────────────────────────────────────────────
// The main survival timer. All timer state, interval-set cycling, audio, and
// jump-scare logic lives here. Navigation to Login / Stats is in root.tsx.
import { useEffect, useRef, useState, useCallback } from "react";
import type { CSSProperties, FormEvent } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/home";
import knockSoundUrl from "../../sounds/Realistic Door Knock (Meme Troll Noise) - Sound Effect for editing.mp3";

type Phase = "focus" | "break";
type SurvivalRecord = {
  sessions: number;
  minutes: number;
  streak: number;
  lastSessionDate: string | null;
};

type IntervalSlot = {
  id: string;
  focusMinutes: number;
  breakMinutes: number;
};

type IntervalSet = {
  id: string;
  name: string;
  slots: IntervalSlot[];
};

// ─── Asset manifests ───────────────────────────────────────────────────────
// All paths are relative to /public so Vite serves them as static assets.

/** Six ambient horror tracks shuffled and queued during focus sessions. */
const BG_TRACKS = [
  "/sounds/bg/freesound_community-horror-ambient-14590.mp3",
  "/sounds/bg/lachm-sound-ambience-sonido-ambiente-12-14133.mp3",
  "/sounds/bg/lachm-sound-ambience-sonido-ambiente-16-14138.mp3",
  "/sounds/bg/lachm-sound-ambience-sonido-ambiente-18-14140.mp3",
  "/sounds/bg/lachm-sound-ambience-sonido-ambiente-25-14214.mp3",
  "/sounds/bg/musicnation782-dark-horror-ambience-296781.mp3",
];

/** One-shot creature stings played at every phase transition. */
const SCARE_STINGS = [
  "/sounds/scare/brvhrtz-creature-01-brvhrtz-232041.mp3",
  "/sounds/scare/diogodasilvasimoes-monster-creature-angry-roar-aggressive-lion-tiger-beast-attack-447077.mp3",
];

/** Ghost breath loops continuously during the break phase. */
const GHOST_BREATH_SRC = "/sounds/break/tanweraman-horror-ghost-breath-392363.mp3";

/**
 * Walking-stick tapping that layers over the ghost breath during breaks.
 * Plays on loop at a lower volume for an extra layer of dread.
 */
const WALKING_STICK_SRC = "/sounds/break/freesound_community-ghostly-walking-stick-tapping-69352.mp3";

/**
 * Scare images shown as full-screen jump-scare popups at the focus→break
 * transition. A different image is picked at random each time.
 */
const SCARE_IMAGES = [
  "/images/ayoubzinelaarab-zombie-1801470.jpg",
  "/images/thedigitalartist-zombie-2541277_1920.jpg",
];

// ─── Constants ─────────────────────────────────────────────────────────────
const STORAGE_KEY = "last-light-survival-record"; // aggregate totals (sessions, minutes, streak)
const SETS_STORAGE_KEY = "last-light-interval-sets"; // saved custom interval sets
const LOG_KEY = "last-light-session-log";            // per-session log array (read by stats page)
const FOCUS_OPTIONS = [25, 45, 60];                  // preset focus durations in minutes
const DEFAULT_BREAK_MINUTES = 5;                     // default break slider position
const SCARE_DISPLAY_MS = 2800;                       // how long the jump-scare image stays on screen

const DEFAULT_RECORD: SurvivalRecord = {
  sessions: 0,
  minutes: 0,
  streak: 0,
  lastSessionDate: null,
};

// ─── Helpers ───────────────────────────────────────────────────────────────
function uid() {
  return Math.random().toString(36).slice(2, 9);
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function isSurvivalRecord(value: unknown): value is SurvivalRecord {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.sessions === "number" &&
    typeof r.minutes === "number" &&
    typeof r.streak === "number" &&
    (typeof r.lastSessionDate === "string" || r.lastSessionDate === null)
  );
}

function isIntervalSetArray(value: unknown): value is IntervalSet[] {
  if (!Array.isArray(value)) return false;
  return value.every(
    (item) =>
      item &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      typeof item.name === "string" &&
      Array.isArray(item.slots) &&
      item.slots.every(
        (s: unknown) =>
          s &&
          typeof s === "object" &&
          typeof (s as IntervalSlot).focusMinutes === "number" &&
          typeof (s as IntervalSlot).breakMinutes === "number",
      ),
  );
}

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60).toString().padStart(2, "0");
  const s = (seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function getUtcDate() {
  return new Date().toISOString().slice(0, 10);
}

function getPreviousUtcDate() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function meta({}: Route.MetaArgs) {
  return [
    { title: "LAST LIGHT — They're Getting Closer" },
    { name: "description", content: "A survival-horror focus timer. Hold the line. Don't make a sound." },
  ];
}

export default function Home() {
  // ── Core timer state ───────────────────────────────────────────────────
  const [phase, setPhase] = useState<Phase>("focus");
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(DEFAULT_BREAK_MINUTES);
  const [customMinutes, setCustomMinutes] = useState("");
  const [customError, setCustomError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showPauseWarning, setShowPauseWarning] = useState(false);
  const [record, setRecord] = useState<SurvivalRecord>(DEFAULT_RECORD);
  const [storageWarning, setStorageWarning] = useState("");

  // ── Interval sets ──────────────────────────────────────────────────────
  const [intervalSets, setIntervalSets] = useState<IntervalSet[]>([]);
  const [activeSetId, setActiveSetId] = useState<string | null>(null);
  const [activeSlotIndex, setActiveSlotIndex] = useState(0);
  const [showSetBuilder, setShowSetBuilder] = useState(false);
  const [builderName, setBuilderName] = useState("");
  const [builderSlots, setBuilderSlots] = useState<IntervalSlot[]>([
    { id: uid(), focusMinutes: 25, breakMinutes: 5 },
  ]);
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [builderError, setBuilderError] = useState("");

  // ── Jump-scare ─────────────────────────────────────────────────────────
  const [scareImage, setScareImage] = useState<string | null>(null);
  const [scareVisible, setScareVisible] = useState(false);
  const scareTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Audio refs ─────────────────────────────────────────────────────────
  // Each audio element is held in a ref so we can start/stop it without
  // triggering React re-renders. null means "not currently playing".
  const bgAudioRef    = useRef<HTMLAudioElement | null>(null); // ambient bg loop
  const bgQueueRef    = useRef<string[]>([]);                   // shuffled queue of bg tracks
  const ghostAudioRef = useRef<HTMLAudioElement | null>(null); // ghost breath loop (break)
  const stickAudioRef = useRef<HTMLAudioElement | null>(null); // walking-stick loop (break)
  const scareAudioRef = useRef<HTMLAudioElement | null>(null); // one-shot scare sting
  const knockAudioRef = useRef<HTMLAudioElement | null>(null); // pause warning knock
  const audioUnlockedRef = useRef(false);                      // true after first user gesture

  // ── Interval ref (the actual ticker) ──────────────────────────────────
  const tickerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Refs that mirror state so the ticker always sees current values ────
  // React state updates are asynchronous; inside a setInterval callback
  // you'd read stale state. We mirror every piece of state we need inside
  // the ticker into a ref that's updated synchronously on every render.
  const phaseRef = useRef<Phase>("focus");
  const secondsLeftRef = useRef(25 * 60);
  const isRunningRef = useRef(false);
  const soundEnabledRef = useRef(true);
  const intervalSetsRef = useRef<IntervalSet[]>([]);
  const activeSetIdRef = useRef<string | null>(null);
  const activeSlotIndexRef = useRef(0);
  const focusMinutesRef = useRef(25);
  const breakMinutesRef = useRef(DEFAULT_BREAK_MINUTES);
  const recordRef = useRef<SurvivalRecord>(DEFAULT_RECORD);

  // Keep every ref in sync with its state twin on each render
  phaseRef.current = phase;
  secondsLeftRef.current = secondsLeft;
  isRunningRef.current = isRunning;
  soundEnabledRef.current = soundEnabled;
  intervalSetsRef.current = intervalSets;
  activeSetIdRef.current = activeSetId;
  activeSlotIndexRef.current = activeSlotIndex;
  focusMinutesRef.current = focusMinutes;
  breakMinutesRef.current = breakMinutes;
  recordRef.current = record;

  // ── Derived values ─────────────────────────────────────────────────────
  const activeSet = intervalSets.find((s) => s.id === activeSetId) ?? null;
  const activeSlot = activeSet ? (activeSet.slots[activeSlotIndex] ?? activeSet.slots[0]) : null;
  const effectiveFocusMinutes = activeSlot ? activeSlot.focusMinutes : focusMinutes;
  const effectiveBreakSeconds = activeSlot ? activeSlot.breakMinutes * 60 : breakMinutes * 60;
  const phaseDuration = phase === "focus" ? effectiveFocusMinutes * 60 : effectiveBreakSeconds;
  const progress = Math.min(100, Math.max(0, ((phaseDuration - secondsLeft) / phaseDuration) * 100));
  const survivedMinutes =
    phase === "focus" ? Math.floor((phaseDuration - secondsLeft) / 60) : effectiveFocusMinutes;
  const totalRoundsInSet = activeSet ? activeSet.slots.length : null;

  // ── Audio helpers ──────────────────────────────────────────────────────
  function unlockAudio() {
    audioUnlockedRef.current = true;
  }

  function stopAudio(ref: React.MutableRefObject<HTMLAudioElement | null>) {
    if (!ref.current) return;
    ref.current.pause();
    ref.current.src = "";
    ref.current = null;
  }

  function playSting(src: string, volume = 0.75): HTMLAudioElement {
    const audio = new Audio(src);
    audio.volume = volume;
    void audio.play().catch(() => {});
    return audio;
  }

  function startBgAudio() {
    if (!audioUnlockedRef.current) return;
    stopAudio(bgAudioRef);
    if (bgQueueRef.current.length === 0) bgQueueRef.current = shuffle(BG_TRACKS);
    const src = bgQueueRef.current.pop()!;
    const audio = new Audio(src);
    audio.volume = 0.35;
    bgAudioRef.current = audio;
    audio.addEventListener("ended", () => {
      if (bgQueueRef.current.length === 0) bgQueueRef.current = shuffle(BG_TRACKS);
      const next = bgQueueRef.current.pop()!;
      if (bgAudioRef.current) {
        bgAudioRef.current.src = next;
        void bgAudioRef.current.play().catch(() => {});
      }
    });
    void audio.play().catch(() => {});
  }

  function stopBgAudio() {
    stopAudio(bgAudioRef);
  }

  /** Start the ghost-breath loop for the break phase. */
  function startGhostBreath() {
    if (!audioUnlockedRef.current) return;
    stopAudio(ghostAudioRef);
    const audio = new Audio(GHOST_BREATH_SRC);
    audio.loop = true;
    audio.volume = 0.55;
    ghostAudioRef.current = audio;
    void audio.play().catch(() => {});
  }

  /**
   * Start the walking-stick tapping loop. Layered under the ghost breath
   * at a lower volume so both play simultaneously during the break.
   */
  function startWalkingStick() {
    if (!audioUnlockedRef.current) return;
    stopAudio(stickAudioRef);
    const audio = new Audio(WALKING_STICK_SRC);
    audio.loop = true;
    audio.volume = 0.35;
    stickAudioRef.current = audio;
    void audio.play().catch(() => {});
  }

  /** Stop both break-phase loops (ghost breath + walking stick). */
  function stopGhostBreath() {
    stopAudio(ghostAudioRef);
    stopAudio(stickAudioRef);
  }

  function playScareSound() {
    if (!audioUnlockedRef.current) return;
    stopAudio(scareAudioRef);
    scareAudioRef.current = playSting(pickRandom(SCARE_STINGS), 0.8);
  }

  function playKnockingSound() {
    if (!audioUnlockedRef.current || !soundEnabledRef.current) return;
    stopAudio(knockAudioRef);
    knockAudioRef.current = playSting(knockSoundUrl, 0.75);
  }

  const triggerJumpScare = useCallback(() => {
    if (scareTimerRef.current) clearTimeout(scareTimerRef.current);
    const img = pickRandom(SCARE_IMAGES);
    setScareImage(img);
    setScareVisible(true);
    scareTimerRef.current = setTimeout(() => {
      setScareVisible(false);
      scareTimerRef.current = setTimeout(() => setScareImage(null), 600);
    }, SCARE_DISPLAY_MS);
  }, []);

  // ── The transition handler — called directly from the ticker ───────────
  // Reads everything from refs so it's always current, then calls setState
  // to push the new values into React for re-render.
  const handleTransition = useCallback(() => {
    const currentPhase = phaseRef.current;

    if (currentPhase === "focus") {
      // ── Focus → Break ────────────────────────────────────────────────
      const rec = recordRef.current;
      const fMin = activeSlot
        ? activeSlot.focusMinutes
        : focusMinutesRef.current;

      const today = getUtcDate();
      const nextRecord: SurvivalRecord = {
        sessions: rec.sessions + 1,
        minutes: rec.minutes + fMin,
        streak:
          rec.lastSessionDate === today
            ? rec.streak
            : rec.lastSessionDate === getPreviousUtcDate()
              ? rec.streak + 1
              : 1,
        lastSessionDate: today,
      };
      setRecord(nextRecord);
      recordRef.current = nextRecord;
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextRecord));
      } catch {
        setStorageWarning("Session complete, but this record could not be saved.");
      }

      // Audio: stop bg, play scare sting, then after 1.2s start both break loops
      if (soundEnabledRef.current) {
        stopBgAudio();
        playScareSound();
        setTimeout(() => {
          startGhostBreath();   // ghost breath loops continuously
          startWalkingStick();  // walking stick taps layer underneath
        }, 1200);
      }
      triggerJumpScare();

      // ── Write session to localStorage (offline fallback) ────────────
      try {
        const rawLog = window.localStorage.getItem(LOG_KEY);
        const existingLog: Array<{ date: string; focusMinutes: number }> =
          rawLog ? (JSON.parse(rawLog) as Array<{ date: string; focusMinutes: number }>) : [];
        existingLog.push({ date: today, focusMinutes: fMin });
        // Keep only the last 500 entries to cap localStorage usage
        if (existingLog.length > 500) existingLog.splice(0, existingLog.length - 500);
        window.localStorage.setItem(LOG_KEY, JSON.stringify(existingLog));
      } catch {
        // Storage full or unavailable — progress page will just show less data
      }

      // ── Sync to MongoDB via the API route (best-effort, fire-and-forget) ─
      // We don't await this or block the UI on it; if the user is not logged in
      // or the network fails, the localStorage fallback above is sufficient.
      fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ focusMinutes: fMin }),
      }).catch(() => { /* ignore — not logged in or offline */ });

      // Determine break duration from the current active slot or the slider
      const setId = activeSetIdRef.current;
      const slotIdx = activeSlotIndexRef.current;
      let breakSecs = breakMinutesRef.current * 60;
      if (setId) {
        const set = intervalSetsRef.current.find((s) => s.id === setId);
        if (set && set.slots[slotIdx]) {
          breakSecs = set.slots[slotIdx].breakMinutes * 60;
        }
      }

      // Push new state — React batches these automatically
      setPhase("break");
      phaseRef.current = "break";
      setSecondsLeft(breakSecs);
      secondsLeftRef.current = breakSecs;
    } else {
      // ── Break → Focus ────────────────────────────────────────────────
      if (soundEnabledRef.current) {
        stopGhostBreath();
        playScareSound();
        setTimeout(() => startBgAudio(), 1000);
      }

      const setId = activeSetIdRef.current;
      let nextSeconds = focusMinutesRef.current * 60;

      if (setId) {
        const set = intervalSetsRef.current.find((s) => s.id === setId);
        if (set && set.slots.length > 0) {
          const currentIdx = activeSlotIndexRef.current;
          const nextIdx = currentIdx + 1 < set.slots.length ? currentIdx + 1 : 0;
          nextSeconds = set.slots[nextIdx].focusMinutes * 60;
          // Update both ref and state for slot index
          activeSlotIndexRef.current = nextIdx;
          setActiveSlotIndex(nextIdx);
        }
      }

      setPhase("focus");
      phaseRef.current = "focus";
      setSecondsLeft(nextSeconds);
      secondsLeftRef.current = nextSeconds;
    }
  // activeSlot is derived from render state; it's the one value we need from render scope
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlot, triggerJumpScare]);

  // ── The single ticker ──────────────────────────────────────────────────
  // Runs every second when isRunning. When secondsLeft hits 0 it calls
  // handleTransition directly — no extra state flag needed.
  useEffect(() => {
    if (!isRunning) {
      if (tickerRef.current) {
        clearInterval(tickerRef.current);
        tickerRef.current = null;
      }
      return;
    }

    tickerRef.current = setInterval(() => {
      const next = secondsLeftRef.current - 1;
      if (next > 0) {
        secondsLeftRef.current = next;
        setSecondsLeft(next);
      } else {
        // Time's up — transition immediately
        secondsLeftRef.current = 0;
        setSecondsLeft(0);
        handleTransition();
      }
    }, 1000);

    return () => {
      if (tickerRef.current) {
        clearInterval(tickerRef.current);
        tickerRef.current = null;
      }
    };
  }, [isRunning, handleTransition]);

  // ── Sync bg audio with phase/running/sound ─────────────────────────────
  useEffect(() => {
    if (!audioUnlockedRef.current) return;
    if (phase === "focus" && isRunning && soundEnabled) {
      if (!bgAudioRef.current) startBgAudio();
    } else if (phase === "break" && isRunning && soundEnabled) {
      // ghost breath started in handleTransition; nothing to do here
    } else if (!isRunning || !soundEnabled) {
      stopBgAudio();
      stopGhostBreath();
    }
  }, [isRunning, phase, soundEnabled]);

  // ── Load saved data ────────────────────────────────────────────────────
  useEffect(() => {
    try {
      const savedRecord = window.localStorage.getItem(STORAGE_KEY);
      if (savedRecord) {
        const parsed: unknown = JSON.parse(savedRecord);
        if (isSurvivalRecord(parsed)) setRecord(parsed);
      }
      const savedSets = window.localStorage.getItem(SETS_STORAGE_KEY);
      if (savedSets) {
        const parsedSets: unknown = JSON.parse(savedSets);
        if (isIntervalSetArray(parsedSets)) setIntervalSets(parsedSets);
      }
    } catch {
      setStorageWarning("Survival records are unavailable in this browser.");
    }
  }, []);

  // ── Cleanup on unmount ─────────────────────────────────────────────────
  // Clear the ticker and all audio so nothing leaks when the component
  // is removed from the tree (e.g. navigating away).
  useEffect(() => {
    return () => {
      if (tickerRef.current) clearInterval(tickerRef.current);
      stopAudio(bgAudioRef);
      stopAudio(ghostAudioRef);
      stopAudio(stickAudioRef);
      stopAudio(scareAudioRef);
      stopAudio(knockAudioRef);
      if (scareTimerRef.current) clearTimeout(scareTimerRef.current);
    };
  }, []);

  // ── Controls ───────────────────────────────────────────────────────────
  function pauseWithWarning() {
    unlockAudio();
    playKnockingSound();
    setIsRunning(false);
    isRunningRef.current = false;
    setShowPauseWarning(true);
    stopBgAudio();
    stopGhostBreath();
  }

  function toggleTimer() {
    if (isRunning) {
      pauseWithWarning();
      return;
    }

    unlockAudio();
    setShowPauseWarning(false);
    setIsRunning(true);
    if (phase === "focus" && soundEnabled) {
      startBgAudio();
    }
  }

  function toggleSound() {
    unlockAudio();
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEnabledRef.current = next;
    if (!next) {
      // Muting — stop everything immediately
      stopBgAudio();
      stopGhostBreath(); // also stops walking stick (see stopGhostBreath)
      stopAudio(knockAudioRef);
    } else if (phase === "focus" && isRunning) {
      startBgAudio();
    } else if (phase === "break" && isRunning) {
      startGhostBreath();
      startWalkingStick();
    }
  }

  function exitSession() {
    setShowPauseWarning(false);
    setIsRunning(false);
    isRunningRef.current = false;
    if (tickerRef.current) {
      clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
    setPhase("focus");
    phaseRef.current = "focus";
    setActiveSlotIndex(0);
    activeSlotIndexRef.current = 0;
    stopBgAudio();
    stopGhostBreath();
    stopAudio(knockAudioRef);
    if (scareTimerRef.current) clearTimeout(scareTimerRef.current);
    setScareVisible(false);
    setScareImage(null);
    // Reset timer to current set's first slot or plain focusMinutes
    const setId = activeSetIdRef.current;
    if (setId) {
      const set = intervalSetsRef.current.find((s) => s.id === setId);
      if (set && set.slots.length > 0) {
        const secs = set.slots[0].focusMinutes * 60;
        setSecondsLeft(secs);
        secondsLeftRef.current = secs;
        return;
      }
    }
    const secs = focusMinutesRef.current * 60;
    setSecondsLeft(secs);
    secondsLeftRef.current = secs;
  }

  function selectDuration(minutes: number) {
    if (isRunning || phase === "break") return;
    setActiveSetId(null);
    activeSetIdRef.current = null;
    setFocusMinutes(minutes);
    focusMinutesRef.current = minutes;
    setCustomMinutes("");
    setCustomError("");
    setSecondsLeft(minutes * 60);
    secondsLeftRef.current = minutes * 60;
  }

  function applyCustomDuration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const minutes = Number(customMinutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
      setCustomError("Enter a whole number from 1 to 180.");
      return;
    }
    setCustomError("");
    setActiveSetId(null);
    activeSetIdRef.current = null;
    setFocusMinutes(minutes);
    focusMinutesRef.current = minutes;
    setSecondsLeft(minutes * 60);
    secondsLeftRef.current = minutes * 60;
  }

  function activateSet(setId: string) {
    if (isRunning || phase === "break") return;
    const set = intervalSets.find((s) => s.id === setId);
    if (!set || set.slots.length === 0) return;
    // If clicking the already-active set, deactivate it
    if (activeSetId === setId) {
      setActiveSetId(null);
      activeSetIdRef.current = null;
      setActiveSlotIndex(0);
      activeSlotIndexRef.current = 0;
      const secs = focusMinutesRef.current * 60;
      setSecondsLeft(secs);
      secondsLeftRef.current = secs;
      return;
    }
    setActiveSetId(setId);
    activeSetIdRef.current = setId;
    setActiveSlotIndex(0);
    activeSlotIndexRef.current = 0;
    const secs = set.slots[0].focusMinutes * 60;
    setSecondsLeft(secs);
    secondsLeftRef.current = secs;
  }

  // ── Set builder ────────────────────────────────────────────────────────
  function openBuilder(editId?: string) {
    if (editId) {
      const set = intervalSets.find((s) => s.id === editId);
      if (set) {
        setBuilderName(set.name);
        setBuilderSlots(set.slots.map((s) => ({ ...s })));
        setEditingSetId(editId);
      }
    } else {
      setBuilderName("");
      setBuilderSlots([{ id: uid(), focusMinutes: 25, breakMinutes: 5 }]);
      setEditingSetId(null);
    }
    setBuilderError("");
    setShowSetBuilder(true);
  }

  function closeBuilder() {
    setShowSetBuilder(false);
    setBuilderError("");
  }

  function addBuilderSlot() {
    setBuilderSlots((prev) => [...prev, { id: uid(), focusMinutes: 25, breakMinutes: 5 }]);
  }

  function removeBuilderSlot(id: string) {
    setBuilderSlots((prev) => prev.filter((s) => s.id !== id));
  }

  function updateBuilderSlot(id: string, field: "focusMinutes" | "breakMinutes", raw: string) {
    const val = parseInt(raw, 10);
    setBuilderSlots((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: isNaN(val) ? 0 : val } : s)),
    );
  }

  function saveSet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = builderName.trim();
    if (!trimmedName) { setBuilderError("Give your set a name."); return; }
    for (const slot of builderSlots) {
      if (slot.focusMinutes < 1 || slot.focusMinutes > 180) {
        setBuilderError("Focus time must be 1–180 min per round."); return;
      }
      if (slot.breakMinutes < 1 || slot.breakMinutes > 60) {
        setBuilderError("Break time must be 1–60 min per round."); return;
      }
    }
    if (builderSlots.length < 1) { setBuilderError("Add at least one round."); return; }

    let updatedSets: IntervalSet[];
    if (editingSetId) {
      updatedSets = intervalSets.map((s) =>
        s.id === editingSetId
          ? { ...s, name: trimmedName, slots: builderSlots.map((sl) => ({ ...sl })) }
          : s,
      );
    } else {
      updatedSets = [
        ...intervalSets,
        { id: uid(), name: trimmedName, slots: builderSlots.map((sl) => ({ ...sl })) },
      ];
    }
    setIntervalSets(updatedSets);
    intervalSetsRef.current = updatedSets;
    try {
      window.localStorage.setItem(SETS_STORAGE_KEY, JSON.stringify(updatedSets));
    } catch {
      setStorageWarning("Set saved locally but could not be persisted.");
    }
    setShowSetBuilder(false);
    setBuilderError("");
  }

  function deleteSet(setId: string) {
    const updatedSets = intervalSets.filter((s) => s.id !== setId);
    setIntervalSets(updatedSets);
    intervalSetsRef.current = updatedSets;
    if (activeSetId === setId) {
      setActiveSetId(null);
      activeSetIdRef.current = null;
      setActiveSlotIndex(0);
      activeSlotIndexRef.current = 0;
      const secs = focusMinutesRef.current * 60;
      setSecondsLeft(secs);
      secondsLeftRef.current = secs;
    }
    try { window.localStorage.setItem(SETS_STORAGE_KEY, JSON.stringify(updatedSets)); } catch {}
  }

  // ── Derived display ────────────────────────────────────────────────────
  const totalHours = Math.floor(record.minutes / 60);
  const remainingRecordMinutes = record.minutes % 60;
  const setRoundLabel =
    activeSet && totalRoundsInSet
      ? `ROUND ${activeSlotIndex + 1} / ${totalRoundsInSet} — ${activeSet.name}`
      : null;

  // ── Render ─────────────────────────────────────────────────────────────
  return (
    <main className={`app-shell ${phase === "break" ? "break-mode" : ""} ${isRunning ? "fullscreen-mode" : ""}`}>
      <div className="grain-overlay" aria-hidden="true" />

      {scareImage && (
        <div
          className={`scare-overlay ${scareVisible ? "scare-visible" : "scare-exit"}`}
          aria-hidden="true"
          role="presentation"
        >
          <div className="scare-vignette" />
          <img src={scareImage} alt="" className="scare-image" />
          <div className="scare-scanlines" />
          <div className="scare-flicker" />
          <span className="scare-text">IT FOUND YOU</span>
        </div>
      )}

      {showPauseWarning && (
        <div className="pause-warning-overlay">
          <section
            className="pause-warning-card"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="pause-warning-title"
            aria-describedby="pause-warning-description"
          >
            <p className="pause-warning-eyebrow">MOTION DETECTED // PERIMETER BREACH</p>
            <h2 id="pause-warning-title">LEAVING NOW WILL KILL YOUR STREAK</h2>
            <p id="pause-warning-description">
              The dead are at the door. Return to the session or abandon this run and risk losing your survival streak.
            </p>
            <div className="pause-warning-actions">
              <button type="button" className="pause-resume-button" onClick={toggleTimer} autoFocus>
                RETURN TO SESSION
              </button>
              <button type="button" className="pause-abandon-button" onClick={exitSession}>
                ABANDON RUN
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Ambient horror imagery */}
      <div className="ambient-horror" aria-hidden="true">
        <svg className="horror-eye horror-eye-left" viewBox="0 0 60 30">
          <ellipse cx="30" cy="15" rx="28" ry="13" fill="none" stroke="#1a0000" strokeWidth="1"/>
          <circle cx="30" cy="15" r="8" fill="#0d0000"/>
          <circle cx="30" cy="15" r="4" fill="#c0180a" opacity="0.7"/>
          <circle cx="27" cy="12" r="1.5" fill="rgba(255,200,180,0.4)"/>
        </svg>
        <svg className="horror-eye horror-eye-right" viewBox="0 0 60 30">
          <ellipse cx="30" cy="15" rx="28" ry="13" fill="none" stroke="#1a0000" strokeWidth="1"/>
          <circle cx="30" cy="15" r="8" fill="#0d0000"/>
          <circle cx="30" cy="15" r="4" fill="#c0180a" opacity="0.7"/>
          <circle cx="27" cy="12" r="1.5" fill="rgba(255,200,180,0.4)"/>
        </svg>
        <svg className="horror-skull" viewBox="0 0 80 90">
          <path d="M40 5C20 5 10 20 10 36c0 10 4 18 11 23v8h18v-8c7-5 11-13 11-23C50 20 60 5 40 5Z" fill="#0a0505" stroke="#2a0a0a" strokeWidth="0.8"/>
          <ellipse cx="29" cy="35" rx="8" ry="9" fill="#100505"/>
          <ellipse cx="51" cy="35" rx="8" ry="9" fill="#100505"/>
          <path d="M33 60h4v5h-4zm6 0h4v5h-4zm6 0h4v5h-4z" fill="#0a0505"/>
          <circle cx="29" cy="35" r="4" fill="#1e0303" opacity="0.6"/>
          <circle cx="51" cy="35" r="4" fill="#1e0303" opacity="0.6"/>
        </svg>
      </div>

      <header className="topbar">
        <a className="brand" href="/" aria-label="Last Light home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <path d="M16 3 28 25H4L16 3Z" />
              <path d="M16 11v7m0 3v.2" />
            </svg>
          </span>
          <span className="brand-name">LAST<span>LIGHT</span></span>
        </a>
        <div className="topbar-center">
          <span className="signal-dot" />
          <span>EMERGENCY BROADCAST</span>
          <span className="topbar-divider">/</span>
          <span className="topbar-muted">ALL SHELTER LINES DEAD</span>
        </div>
        <div className="topbar-right">
          <span className="coord-label">RACCOON CITY</span>
          <span className="coord-value">39°06&apos;N&nbsp; 84°30&apos;W</span>
        </div>
      </header>

      <section className="main-layout">
        <div className="primary-column">
          <div className="section-eyebrow">
            <span className="eyebrow-line" />
            <span>INCIDENT 09.28 // FIELD PROTOCOL</span>
          </div>
          <div className="title-row">
            <div>
              <p className="overline">PERSONNEL STATUS: COMPROMISED</p>
              <h1>LOCKDOWN <span>PHASE</span></h1>
              <p className="intro-copy">
                Don&apos;t move. Don&apos;t breathe. It can hear you.
              </p>
            </div>
            <div className="session-tag">
              <span className="tag-icon">◈</span>
              <span>SURVIVE PROTOCOL<br /><b>DO NOT OPEN THE DOOR</b></span>
            </div>
          </div>

          <section className="timer-card" aria-label="Focus session timer">
            {/* ── Background zombie silhouette (always visible, behind everything) ── */}
            {/* Pure SVG zombie: arms out, decomposing body, glowing eyes. No images. */}
            <svg
              className="timer-card-zombie"
              viewBox="0 0 160 320"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              {/* Head */}
              <path d="M58 40 C55 12 82 4 102 10 C122 17 128 40 122 60 C118 73 106 80 95 82 L93 94 L76 94 L74 82 C63 76 54 62 58 40Z" fill="#0d0303" stroke="#2a0808" strokeWidth="1"/>
              {/* Jaw */}
              <path d="M74 94 C70 100 68 110 71 115 C75 119 90 121 98 118 C104 115 102 104 96 94Z" fill="#0d0303" stroke="#2a0808" strokeWidth="0.8"/>
              {/* Teeth */}
              <rect x="76" y="109" width="4" height="6" rx="1" fill="#b0a090" opacity="0.65"/>
              <rect x="82" y="108" width="4" height="7" rx="1" fill="#b0a090" opacity="0.65"/>
              <rect x="88" y="108" width="3" height="6" rx="1" fill="#b0a090" opacity="0.6"/>
              <rect x="93" y="109" width="3" height="5" rx="1" fill="#b0a090" opacity="0.55"/>
              {/* Eyes */}
              <ellipse cx="76" cy="52" rx="8" ry="8" fill="#080202"/>
              <ellipse cx="76" cy="52" rx="4.5" ry="4.5" fill="#c0180a" opacity="0.85" className="zombie-eye-glow"/>
              <ellipse cx="76" cy="52" rx="2" ry="2" fill="#ff3010"/>
              <ellipse cx="108" cy="52" rx="8" ry="8" fill="#080202"/>
              <ellipse cx="108" cy="52" rx="4.5" ry="4.5" fill="#c0180a" opacity="0.85" className="zombie-eye-glow"/>
              <ellipse cx="108" cy="52" rx="2" ry="2" fill="#ff3010"/>
              {/* Nose cavity */}
              <ellipse cx="88" cy="66" rx="2.5" ry="3" fill="#060101"/>
              <ellipse cx="94" cy="66" rx="2.5" ry="3" fill="#060101"/>
              {/* Neck */}
              <path d="M80 94 L78 118 L98 118 L96 94Z" fill="#0d0303" stroke="#1e0808" strokeWidth="0.8"/>
              {/* Torso — ragged shirt */}
              <path d="M52 118 C46 128 42 148 44 170 L46 210 L58 214 L60 250 L118 250 L120 214 L132 210 L134 170 C136 148 132 128 126 118 L96 118 L90 128 L84 118Z" fill="#0d0808" stroke="#1e0808" strokeWidth="1"/>
              {/* Shirt tears */}
              <path d="M56 135 L52 148 M64 123 L61 136 M114 135 L118 146 M106 123 L109 135" stroke="#1a0404" strokeWidth="1.2" strokeLinecap="round"/>
              {/* Ribs */}
              <path d="M70 155 C65 159 64 167 70 169 C76 171 78 162 74 157Z" fill="#060101" stroke="#2a0808" strokeWidth="0.8"/>
              <path d="M73 169 C68 174 68 182 74 183 C80 184 82 175 78 170Z" fill="#060101" stroke="#2a0808" strokeWidth="0.8"/>
              <path d="M75 183 C71 188 71 194 76 195 C81 196 83 189 80 184Z" fill="#060101" stroke="#2a0808" strokeWidth="0.8"/>
              <path d="M98 155 C103 159 104 167 98 169 C92 171 90 162 94 157Z" fill="#060101" stroke="#2a0808" strokeWidth="0.8"/>
              <path d="M95 169 C100 174 100 182 94 183 C88 184 86 175 90 170Z" fill="#060101" stroke="#2a0808" strokeWidth="0.8"/>
              <path d="M93 183 C97 188 97 194 92 195 C87 196 85 189 88 184Z" fill="#060101" stroke="#2a0808" strokeWidth="0.8"/>
              {/* Left arm — outstretched */}
              <path d="M52 124 C40 126 22 128 8 126 C2 125 -1 130 1 136 C3 141 14 143 26 142 C40 140 50 138 56 134Z" fill="#0d0808" stroke="#1e0808" strokeWidth="1"/>
              {/* Left hand fingers */}
              <path d="M1 136 L-7 130 M0 138 L-7 136 M1 141 L-6 143 M3 143 L-3 148" stroke="#1e0808" strokeWidth="1.2" strokeLinecap="round"/>
              {/* Right arm */}
              <path d="M116 124 C128 120 148 118 162 121 C168 123 170 130 167 135 C164 140 152 141 140 139 C126 137 118 135 112 130Z" fill="#0d0808" stroke="#1e0808" strokeWidth="1"/>
              {/* Right hand fingers */}
              <path d="M167 135 L174 130 M168 137 L175 135 M167 140 L174 142 M165 142 L171 147" stroke="#1e0808" strokeWidth="1.2" strokeLinecap="round"/>
              {/* Legs */}
              <path d="M60 250 L55 300 L60 305 L70 305 L75 265 L82 250Z" fill="#0d0808" stroke="#1e0808" strokeWidth="1"/>
              <path d="M88 250 L93 265 L98 305 L108 305 L113 300 L107 250Z" fill="#0d0808" stroke="#1e0808" strokeWidth="1"/>
              {/* Feet */}
              <path d="M55 300 C49 302 47 308 51 311 C55 314 66 311 70 305Z" fill="#0d0808" stroke="#1e0808" strokeWidth="0.8"/>
              <path d="M113 300 C119 303 121 309 117 312 C113 315 102 311 98 305Z" fill="#0d0808" stroke="#1e0808" strokeWidth="0.8"/>
            </svg>
            <div className="timer-card-head">
              <div className="phase-label">
                <span className={`phase-indicator ${phase}`} />
                <span>
                  {phase === "focus"
                    ? setRoundLabel ?? "LOCKDOWN IN PROGRESS"
                    : "BREACH — SOMETHING GOT IN"}
                </span>
              </div>
              <span className="cycle-label">CYCLE {String(record.sessions + 1).padStart(2, "0")}</span>
            </div>

            {phase === "focus" && isRunning && (
              /* ── Focus session zombie silhouettes ─────────────────────────── */
              /* Three zombie silhouettes creep in from the edges during focus.  */
              /* They're dimmer than the break-time zombie to stay atmospheric.  */
              <div className="focus-silhouettes" aria-hidden="true">
                {/* Left zombie — approaching from left edge */}
                <svg className="focus-zombie focus-zombie--left" viewBox="0 0 100 200" fill="none">
                  <path d="M38 25C36 8 52 2 65 7C78 12 82 28 78 42C75 52 66 58 59 59L57 68L46 68L44 59C37 55 32 42 38 25Z" fill="#0a0202"/>
                  <ellipse cx="49" cy="34" rx="6" ry="6" fill="#040101"/>
                  <ellipse cx="49" cy="34" rx="3.5" ry="3.5" fill="#8a1008" opacity="0.8" className="zombie-eye-glow"/>
                  <ellipse cx="68" cy="34" rx="6" ry="6" fill="#040101"/>
                  <ellipse cx="68" cy="34" rx="3.5" ry="3.5" fill="#8a1008" opacity="0.8" className="zombie-eye-glow"/>
                  <path d="M44 59L43 74L57 74L56 59Z" fill="#0a0202"/>
                  <path d="M32 74C28 80 26 95 27 110L29 140L38 143L39 170L72 170L73 143L82 140L83 110C84 95 82 80 78 74L56 74L52 82L48 74Z" fill="#0a0202"/>
                  <path d="M36 80 C26 82 15 83 5 82 C0 81 -1 86 0 91 C1 95 10 97 18 96 C28 94 34 92 37 88Z" fill="#0a0202"/>
                  <path d="M78 80C88 78 98 79 104 82C108 84 108 90 106 94C104 98 95 99 86 97C76 95 72 93 71 88Z" fill="#0a0202"/>
                  <path d="M39 170L35 195L40 198L48 198L51 175L55 170Z" fill="#0a0202"/>
                  <path d="M56 170L59 175L62 198L70 198L75 195L71 170Z" fill="#0a0202"/>
                </svg>

                {/* Right zombie — approaching from right edge */}
                <svg className="focus-zombie focus-zombie--right" viewBox="0 0 100 200" fill="none">
                  <path d="M38 25C36 8 52 2 65 7C78 12 82 28 78 42C75 52 66 58 59 59L57 68L46 68L44 59C37 55 32 42 38 25Z" fill="#0a0202"/>
                  <ellipse cx="49" cy="34" rx="6" ry="6" fill="#040101"/>
                  <ellipse cx="49" cy="34" rx="3.5" ry="3.5" fill="#8a1008" opacity="0.8" className="zombie-eye-glow"/>
                  <ellipse cx="68" cy="34" rx="6" ry="6" fill="#040101"/>
                  <ellipse cx="68" cy="34" rx="3.5" ry="3.5" fill="#8a1008" opacity="0.8" className="zombie-eye-glow"/>
                  <path d="M44 59L43 74L57 74L56 59Z" fill="#0a0202"/>
                  <path d="M32 74C28 80 26 95 27 110L29 140L38 143L39 170L72 170L73 143L82 140L83 110C84 95 82 80 78 74L56 74L52 82L48 74Z" fill="#0a0202"/>
                  <path d="M36 80C26 82 15 83 5 82C0 81 -1 86 0 91C1 95 10 97 18 96C28 94 34 92 37 88Z" fill="#0a0202"/>
                  <path d="M78 80C88 78 98 79 104 82C108 84 108 90 106 94C104 98 95 99 86 97C76 95 72 93 71 88Z" fill="#0a0202"/>
                  <path d="M39 170L35 195L40 198L48 198L51 175L55 170Z" fill="#0a0202"/>
                  <path d="M56 170L59 175L62 198L70 198L75 195L71 170Z" fill="#0a0202"/>
                </svg>

                {/* Far background zombie — small, top of card, barely visible */}
                <svg className="focus-zombie focus-zombie--far" viewBox="0 0 60 120" fill="none">
                  <path d="M22 15C21 5 31 1 39 4C47 7 50 17 47 26C45 32 40 35 36 36L35 41L28 41L27 36C22 33 19 25 22 15Z" fill="#080101"/>
                  <ellipse cx="30" cy="20" rx="4" ry="4" fill="#020000"/>
                  <ellipse cx="30" cy="20" rx="2" ry="2" fill="#6a0808" opacity="0.7" className="zombie-eye-glow"/>
                  <ellipse cx="41" cy="20" rx="4" ry="4" fill="#020000"/>
                  <ellipse cx="41" cy="20" rx="2" ry="2" fill="#6a0808" opacity="0.7" className="zombie-eye-glow"/>
                  <path d="M27 41L26 46L35 46L34 41Z" fill="#080101"/>
                  <path d="M19 46C17 50 15 58 16 68L17 85L23 87L24 102L44 102L45 87L51 85L52 68C53 58 51 50 49 46L34 46L31 51L29 46Z" fill="#080101"/>
                  <path d="M19 50C13 51 7 52 2 51C-1 51 -1 55 0 58C1 61 7 62 13 61C18 60 21 58 22 55Z" fill="#080101"/>
                  <path d="M49 50C55 49 61 50 64 52C67 54 67 58 65 61C63 63 57 64 51 62C45 61 43 59 42 55Z" fill="#080101"/>
                </svg>
              </div>
            )}

            {phase === "break" && (
              <div className="breach-scene" aria-label="A creature is inside the perimeter">
                <div className="scene-scanlines" />
                <div className="scene-warning">⚠ BREACH IN PROGRESS</div>
                <div className="scene-warning-secondary">STAY AWAY FROM THE GLASS</div>
                <svg className="creature-silhouette" viewBox="0 0 180 190" aria-hidden="true">
                  <path d="M84 13c-16 0-27 12-27 29 0 10 5 18 11 23-5 5-12 8-18 17l-15 25 9 7 21-19-9 29 13 37h45l8-40 12 21 17-7-18-37-15-23c-5-7-12-11-20-14 8-5 13-14 13-24 0-14-11-24-27-24Zm-14 33 8-3 5 7-7 6-7-10Zm26 4 8-7 5 10-8 7-5-10ZM76 91l13 7 16-6-8 19-16 1-5-21Z" />
                  <path className="creature-glow" d="m70 46 8-3 5 7-7 6-7-10Zm26 4 8-7 5 10-8 7-5-10Z" />
                </svg>
                <span className="scene-caption">SUBJECT 01 // INSIDE PERIMETER</span>
                <span className="scene-crosshair">+</span>
              </div>
            )}

            <div className="timer-main">
              <div className="timer-digits" aria-live="polite" aria-atomic="true">
                {formatTime(secondsLeft)}
              </div>
              <p className="timer-caption">
                {phase === "focus"
                  ? isRunning
                    ? "DON\u2019T STOP. IF YOU STOP, THEY\u2019LL HEAR YOU."
                    : "THE DOOR IS BARRICADED. MOVE WHEN READY."
                  : "IT\u2019S RIGHT OUTSIDE. DON\u2019T MAKE A SOUND."}
              </p>
            </div>

            <div className="survival-progress">
              <div className="progress-meta">
                <span>{phase === "focus" ? "TIME SURVIVED" : "BREAK WINDOW"}</span>
                <span>
                  {phase === "focus"
                    ? `${survivedMinutes} MIN`
                    : `${Math.round(effectiveBreakSeconds / 60)} MIN`}
                </span>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-label={phase === "focus" ? "Focus session progress" : "Break progress"}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
              >
                <span className="progress-fill" style={{ width: `${progress}%` }} />
                <span className="progress-ticks" aria-hidden="true" />
              </div>
              <div className="progress-scale">
                <span>SAFE ROOM</span>
                <span>
                  {phase === "focus" ? `${effectiveFocusMinutes} MIN TARGET` : "RETURN TO LOCKDOWN"}
                </span>
              </div>
            </div>

            <div className="timer-controls">
              <button
                type="button"
                className="primary-button"
                onClick={toggleTimer}
                aria-label={isRunning ? "Pause timer" : "Start timer"}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  {isRunning ? <path d="M5 3h2v10H5zm4 0h2v10H9z" /> : <path d="m5 3 8 5-8 5V3Z" />}
                </svg>
                {isRunning ? "PAUSE" : "START"}
              </button>
              <button
                type="button"
                className={`sound-button ${soundEnabled ? "sound-on" : ""}`}
                onClick={toggleSound}
                aria-pressed={soundEnabled}
              >
                <svg viewBox="0 0 18 18" aria-hidden="true">
                  <path d="M3 7v4h3l4 3V4L6 7H3Z" />
                  {soundEnabled
                    ? <path d="M12 6a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10" />
                    : <path d="m12 7 4 4m0-4-4 4" />}
                </svg>
                <span>{soundEnabled ? "MUTE" : "UNMUTE"}</span>
              </button>
              <button
                type="button"
                className="reset-button"
                onClick={pauseWithWarning}
                aria-label="Exit session"
              >
                <svg viewBox="0 0 18 18" aria-hidden="true">
                  <path d="M3 3h12M3 9h12M3 15h12" />
                </svg>
                EXIT
              </button>
            </div>
          </section>

          {/* Duration controls */}
          <div className="bottom-grid">
            <section className="duration-panel" aria-label="Session duration">
              <div className="panel-heading">
                <span className="mini-square" />
                <span>LOCKDOWN DURATION</span>
                <span className="heading-rule" />
                <span className="heading-note">SELECT BEFORE DEPLOYMENT</span>
              </div>
              <div className="duration-options">
                {FOCUS_OPTIONS.map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    className={`duration-option ${!activeSetId && focusMinutes === minutes ? "selected" : ""}`}
                    onClick={() => selectDuration(minutes)}
                    disabled={isRunning || phase === "break"}
                    aria-pressed={!activeSetId && focusMinutes === minutes}
                  >
                    <strong>{String(minutes).padStart(2, "0")}</strong>
                    <span>MIN</span>
                  </button>
                ))}
                <p className="duration-hint">
                  {isRunning || phase === "break"
                    ? "RESET TO CHANGE DURATION"
                    : activeSetId
                      ? `SET: ${activeSet?.name ?? "—"}`
                      : FOCUS_OPTIONS.includes(focusMinutes)
                        ? `PRESET: ${focusMinutes} MIN`
                        : `CUSTOM: ${focusMinutes} MIN`}
                </p>
              </div>
              <form className="custom-duration" onSubmit={applyCustomDuration}>
                <label htmlFor="custom-minutes">
                  {FOCUS_OPTIONS.includes(focusMinutes) && !activeSetId ? "CUSTOM MIN" : "CUSTOM ACTIVE"}
                </label>
                <input
                  id="custom-minutes"
                  type="number"
                  min="1"
                  max="180"
                  step="1"
                  inputMode="numeric"
                  placeholder="1–180"
                  value={customMinutes}
                  onChange={(e) => {
                    const v = e.currentTarget.value;
                    const n = Number(v);
                    setCustomMinutes(v);
                    setCustomError(
                      v !== "" && (!Number.isInteger(n) || n < 1 || n > 180)
                        ? "Enter a whole number from 1 to 180."
                        : "",
                    );
                  }}
                  disabled={isRunning || phase === "break"}
                  aria-invalid={customError !== ""}
                  aria-describedby={customError ? "custom-minutes-error" : undefined}
                />
                <button type="submit" disabled={isRunning || phase === "break"}>SET</button>
                {customError && (
                  <span className="custom-duration-error" id="custom-minutes-error" role="alert">
                    {customError}
                  </span>
                )}
              </form>
            </section>

            <section className="break-duration-panel" aria-label="Break duration">
              <div className="panel-heading">
                <span className="mini-square" />
                <span>BREAK DURATION</span>
                <span className="heading-rule" />
              </div>
              <div className="break-slider-container">
                <label htmlFor="break-slider">{breakMinutes} MIN</label>
                <input
                  id="break-slider"
                  type="range"
                  min="1"
                  max="30"
                  step="1"
                  value={breakMinutes}
                  onChange={(e) => {
                    const v = Number(e.currentTarget.value);
                    setBreakMinutes(v);
                    breakMinutesRef.current = v;
                  }}
                  disabled={isRunning || phase === "break" || !!activeSetId}
                  aria-label="Break duration in minutes"
                />
                <div className="break-slider-labels">
                  <span>1</span>
                  <span>30</span>
                </div>
                {activeSetId && (
                  <p className="break-hint">Break duration set by active interval set</p>
                )}
              </div>
            </section>

            <div className="field-note">
              <span className="note-stamp">FIELD DISPATCH // EYES ONLY</span>
              <p>&ldquo;Keep working. It can&apos;t get through the door if you don&apos;t stop.&rdquo;</p>
              <span className="note-attribution">— LAST KNOWN TRANSMISSION</span>
            </div>
          </div>

          {/* Interval Sets */}
          <section className="interval-sets-panel" aria-label="Custom interval sets">
            <div className="panel-heading interval-sets-heading">
              <span className="mini-square" />
              <span>CUSTOM INTERVAL SETS</span>
              <span className="heading-rule" />
              <button
                type="button"
                className="new-set-button"
                onClick={() => openBuilder()}
                disabled={isRunning || phase === "break"}
                aria-label="Create new interval set"
              >
                + NEW SET
              </button>
            </div>

            {intervalSets.length === 0 && !showSetBuilder && (
              <p className="sets-empty">
                No sets configured. Build a custom sequence of focus + break rounds.
              </p>
            )}

            {intervalSets.length > 0 && (
              <div className="sets-list">
                {intervalSets.map((set) => (
                  <div key={set.id} className={`set-row ${activeSetId === set.id ? "set-active" : ""}`}>
                    <button
                      type="button"
                      className="set-activate-button"
                      onClick={() => activateSet(set.id)}
                      disabled={isRunning || phase === "break"}
                      aria-pressed={activeSetId === set.id}
                    >
                      <span className="set-active-indicator" />
                      <span className="set-name">{set.name}</span>
                      <span className="set-meta">
                        {set.slots.length} {set.slots.length === 1 ? "ROUND" : "ROUNDS"} ·{" "}
                        {set.slots.reduce((acc, s) => acc + s.focusMinutes, 0)} MIN FOCUS
                      </span>
                    </button>
                    {activeSetId === set.id && (
                      <div className="set-round-progress">
                        {set.slots.map((slot, idx) => (
                          <span
                            key={slot.id}
                            className={`set-round-pip ${
                              idx < activeSlotIndex
                                ? "pip-done"
                                : idx === activeSlotIndex
                                  ? "pip-current"
                                  : ""
                            }`}
                            title={`Round ${idx + 1}: ${slot.focusMinutes}min focus / ${slot.breakMinutes}min break`}
                          />
                        ))}
                      </div>
                    )}
                    <div className="set-actions">
                      <button
                        type="button"
                        className="set-edit-button"
                        onClick={() => openBuilder(set.id)}
                        disabled={isRunning || phase === "break"}
                        aria-label={`Edit ${set.name}`}
                      >
                        EDIT
                      </button>
                      <button
                        type="button"
                        className="set-delete-button"
                        onClick={() => deleteSet(set.id)}
                        disabled={isRunning || phase === "break"}
                        aria-label={`Delete ${set.name}`}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {showSetBuilder && (
              <form className="set-builder" onSubmit={saveSet} aria-label="Interval set builder">
                <div className="builder-header">
                  <span className="builder-title">{editingSetId ? "EDIT SET" : "NEW SET"}</span>
                  <button type="button" className="builder-close" onClick={closeBuilder} aria-label="Cancel">✕</button>
                </div>
                <div className="builder-name-row">
                  <label htmlFor="set-name">SET NAME</label>
                  <input
                    id="set-name"
                    type="text"
                    maxLength={32}
                    placeholder="e.g. DEEP WORK BLOCK"
                    value={builderName}
                    onChange={(e) => setBuilderName(e.currentTarget.value)}
                    autoComplete="off"
                  />
                </div>
                <div className="builder-slots">
                  <div className="builder-slots-header">
                    <span>RND</span>
                    <span>FOCUS MIN</span>
                    <span>BREAK MIN</span>
                    <span />
                  </div>
                  {builderSlots.map((slot, idx) => (
                    <div key={slot.id} className="builder-slot-row">
                      <span className="slot-num">{String(idx + 1).padStart(2, "0")}</span>
                      <input
                        type="number" min="1" max="180" step="1" inputMode="numeric"
                        value={slot.focusMinutes}
                        onChange={(e) => updateBuilderSlot(slot.id, "focusMinutes", e.currentTarget.value)}
                        aria-label={`Round ${idx + 1} focus minutes`}
                      />
                      <input
                        type="number" min="1" max="60" step="1" inputMode="numeric"
                        value={slot.breakMinutes}
                        onChange={(e) => updateBuilderSlot(slot.id, "breakMinutes", e.currentTarget.value)}
                        aria-label={`Round ${idx + 1} break minutes`}
                      />
                      <button
                        type="button" className="slot-remove"
                        onClick={() => removeBuilderSlot(slot.id)}
                        disabled={builderSlots.length <= 1}
                        aria-label={`Remove round ${idx + 1}`}
                      >✕</button>
                    </div>
                  ))}
                </div>
                <button
                  type="button" className="add-round-button"
                  onClick={addBuilderSlot} disabled={builderSlots.length >= 12}
                >
                  + ADD ROUND
                </button>
                {builderError && <p className="builder-error" role="alert">{builderError}</p>}
                <div className="builder-footer">
                  <button type="button" className="reset-button" onClick={closeBuilder}>CANCEL</button>
                  <button type="submit" className="primary-button">
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m5 3 8 5-8 5V3Z" /></svg>
                    DEPLOY SET
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>

        <aside className="sidebar">
          <section className="survival-panel">
            <div className="panel-heading sidebar-heading">
              <span className="mini-square" />
              <span>SURVIVAL RECORD</span>
            </div>
            <div className="record-display">
              <div
                className="record-ring"
                style={{ "--ring-progress": `${Math.min(record.sessions * 6, 100)}%` } as CSSProperties}
              >
                <div className="ring-inner">
                  <span className="ring-number">{String(record.sessions).padStart(2, "0")}</span>
                  <span className="ring-label">SESSIONS</span>
                </div>
              </div>
              <div className="record-summary">
                <span className="summary-label">TOTAL TIME SURVIVED</span>
                <strong>{totalHours}<small>H</small> {remainingRecordMinutes}<small>M</small></strong>
                <span className="summary-foot">AND COUNTING</span>
              </div>
            </div>
            <div className="survival-meter-label">
              <span>OPERATION PROGRESS</span>
              <span>{Math.min(record.sessions * 6, 100)}%</span>
            </div>
            <div
              className="survival-meter"
              aria-label={`${Math.min(record.sessions * 6, 100)} percent operation progress`}
            >
              <span style={{ width: `${Math.min(record.sessions * 6, 100)}%` }} />
            </div>
            <div className="record-divider" />
            <div className="streak-row">
              <div className="streak-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M13.5 2.5c.5 3-1.5 4-1.5 6.5 0 1.2.7 2 1.6 2.5.2-1.6 1.4-2.8 2.3-3.5 2.2 2 4.1 4.2 4.1 7.3A7.8 7.8 0 0 1 12 23a7.8 7.8 0 0 1-8-7.7c0-3.2 1.8-5.8 5.2-8.5-.2 2.6.1 4 1.1 4.8.8-3.8 2.9-5.2 3.2-9.1Z" />
                </svg>
              </div>
              <div className="streak-copy">
                <span>SURVIVAL STREAK</span>
                <strong>{record.streak} <small>{record.streak === 1 ? "DAY" : "DAYS"}</small></strong>
              </div>
              <span className="streak-status">
                <span className="signal-dot" />
                {record.streak ? "HOLDING" : "AWAITING"}
              </span>
            </div>
            <p className="streak-footnote">
              Complete a lockdown each day to keep your streak alive. Miss one and they close in.
            </p>
          </section>

          <section className="threat-panel" aria-label="Threat monitor">
            <div className="panel-heading sidebar-heading">
              <span className="mini-square alert-square" />
              <span>THREAT MONITOR</span>
              <span className="monitor-live"><i /> LIVE</span>
            </div>
            <div className="threat-visual">
              <div className="radar-grid">
                <span className="radar-sweep" />
                <span className="radar-blip blip-one" />
                <span className="radar-blip blip-two" />
                <span className="radar-blip blip-three" />
                <span className="radar-center">+</span>
              </div>
              <div className="threat-copy">
                <span>PERIMETER STATUS</span>
                <strong>{phase === "break" ? "BREACH ACTIVE" : "HOLDING"}</strong>
                <small>{phase === "break" ? "IT KNOWS YOU\u2019RE HERE" : "SOMETHING IS CIRCLING"}</small>
              </div>
            </div>
            <div className="threat-footer">
              <span>ZONE 04 — EAST WING</span>
              <span className="threat-level">THREAT LEVEL: {phase === "break" ? "CRITICAL" : "ELEVATED"}</span>
            </div>
          </section>

          <section className="protocol-panel">
            <div className="panel-heading sidebar-heading">
              <span className="mini-square" />
              <span>FIELD PROTOCOL</span>
            </div>
            <div className="protocol-steps">
              <div className={`protocol-step ${phase === "focus" ? "active" : "complete"}`}>
                <span className="step-number">{phase === "focus" ? "01" : "✓"}</span>
                <span>Barricade the door. Work.</span>
              </div>
              <div className={`protocol-step ${phase === "break" ? "active" : ""}`}>
                <span className="step-number">02</span>
                <span>Breach window. Don&apos;t look at it.</span>
              </div>
              <div className="protocol-step">
                <span className="step-number">03</span>
                <span>Push it back. Keep surviving.</span>
              </div>
            </div>
          </section>
        </aside>
      </section>

      <footer className="app-footer">
        <span><span className="footer-status" /> SYSTEM DEGRADED</span>
        <span>STAY QUIET. STAY ALIVE.</span>
        <span>LL-09 // THERE IS NO RESCUE COMING</span>
      </footer>

      {storageWarning && (
        <p className="storage-warning" role="status">{storageWarning}</p>
      )}
    </main>
  );
}
