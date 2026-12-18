import { useSyncExternalStore } from 'react';
import { Platform, Vibration } from 'react-native';

import { leaveLockScreen } from '../../modules/qyka-calls/src';

import { api, type CallInfo, type CallJoin } from '@/lib/api';
import { dismissCallNotifications } from '@/lib/push';

/*
 * Voice calls between an order's customer and its agent.
 *
 * The sound goes through LiveKit (a WebRTC service): both phones join the order's room with a token from the server.
 * The server's `calls` record is how the two phones agree on what's happening: the caller starts a call, which rings
 * the other phone (an instant push, and the app also checks for incoming calls every few seconds while it's open),
 * and the other person answers or declines. Either can hang up. One call at a time, held here, and shown by
 * <CallHost /> (mounted once for the signed-in app) wherever the person is in the app.
 *
 * LiveKit needs native code, so it only works in a real build (not Expo Go); it's loaded lazily, and without it the
 * call screen says calls aren't available in this version of the app.
 */

export type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'active' | 'ended';
export type CallPerson = {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
};

type State = {
  phase: CallPhase;
  call: CallInfo | null;
  /** Who's on the other end, shown from the first frame (before the server has answered). */
  person: CallPerson | null;
  muted: boolean;
  speaker: boolean;
  /** When the call was answered (ms), for the timer. */
  answeredAt: number | null;
  /** Shown briefly when a call ends: "No answer", "Call ended"... */
  note: string;
};

const IDLE: State = {
  phase: 'idle',
  call: null,
  person: null,
  muted: false,
  speaker: false,
  answeredAt: null,
  note: '',
};
let state: State = IDLE;
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  const was = state.phase;
  state = { ...state, ...patch };
  // An incoming call may have opened the app over the lock screen (Android): once it's no longer ringing, the
  // ringtone stops, and when it's over a locked phone is locked again.
  if (was === 'incoming' && state.phase !== 'incoming') void dismissCallNotifications();
  if (state.phase === 'idle' && was !== 'idle') leaveLockScreen();
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useCall = () => useSyncExternalStore(subscribe, () => state);
// Read fresh after an await (TypeScript would otherwise keep the narrowing from before it).
const phaseNow = (): CallPhase => state.phase;

/* ── LiveKit, loaded lazily ─────────────────────────────────────────── */

type LK = {
  Room: typeof import('livekit-client').Room;
  RoomEvent: typeof import('livekit-client').RoomEvent;
};
type RNLK = typeof import('@livekit/react-native');
let lk: LK | null = null;
let rnlk: RNLK | null = null;

function loadLiveKit(): boolean {
  if (lk && rnlk) return true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    rnlk = require('@livekit/react-native') as RNLK;
    rnlk.registerGlobals();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const client = require('livekit-client') as typeof import('livekit-client');
    lk = { Room: client.Room, RoomEvent: client.RoomEvent };
    return true;
  } catch (e) {
    if (__DEV__) console.warn('[calls] LiveKit is not in this build:', e);
    rnlk = null;
    lk = null;
    return false;
  }
}

export const callsAvailable = () => loadLiveKit();

let room: InstanceType<LK['Room']> | null = null;
let audioOn = false;

async function connect(join: CallJoin): Promise<void> {
  if (!loadLiveKit() || !lk || !rnlk) throw new Error('unavailable');
  const { AudioSession, AndroidAudioTypePresets } = rnlk;
  await AudioSession.configureAudio({
    android: {
      preferredOutputList: ['earpiece', 'headset', 'bluetooth', 'speaker'],
      audioTypeOptions: AndroidAudioTypePresets.communication,
    },
    ios: { defaultOutput: 'earpiece' },
  });
  await AudioSession.startAudioSession();
  audioOn = true;
  const r = new lk.Room({
    adaptiveStream: false,
    dynacast: false,
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  room = r;
  // The other person leaving the room (hung up, or lost signal) is checked against the server straight away.
  r.on(lk.RoomEvent.ParticipantDisconnected, () => void check());
  r.on(lk.RoomEvent.Disconnected, () => {
    if (room === r && state.phase === 'active') void finish('Call ended', true);
  });
  await r.connect(join.url, join.token);
  if (room !== r) return; // hung up while connecting
  await r.localParticipant.setMicrophoneEnabled(!state.muted);
  if (state.speaker) await route(true);
}

async function route(speaker: boolean) {
  if (!rnlk || !audioOn) return;
  const out = Platform.OS === 'ios' ? (speaker ? 'force_speaker' : 'default') : speaker ? 'speaker' : 'earpiece';
  await rnlk.AudioSession.selectAudioOutput(out).catch(() => undefined);
}

async function disconnect() {
  const r = room;
  room = null;
  if (r) await r.disconnect().catch(() => undefined);
  if (audioOn && rnlk) await rnlk.AudioSession.stopAudioSession().catch(() => undefined);
  audioOn = false;
}

/* ── Watching the call ──────────────────────────────────────────────── */

let poll: ReturnType<typeof setInterval> | null = null;
let giveUp: ReturnType<typeof setTimeout> | null = null;
let clear: ReturnType<typeof setTimeout> | null = null;

function watch(ms: number) {
  if (poll) clearInterval(poll);
  poll = setInterval(() => void check(), ms);
}

function stopTimers() {
  if (poll) clearInterval(poll);
  if (giveUp) clearTimeout(giveUp);
  poll = giveUp = null;
}

const ring = (on: boolean) => (on ? Vibration.vibrate([0, 900, 1100], true) : Vibration.cancel());

const ENDED_NOTE: Record<string, string> = {
  declined: 'Busy right now',
  missed: 'No answer',
  ended: 'Call ended',
};

/** Asks the server where the call is up to, and catches up. */
async function check() {
  const id = state.call?.id;
  if (!id || state.phase === 'idle' || state.phase === 'ended') return;
  try {
    const { call } = await api.getCall(id);
    if (state.call?.id !== id) return;
    if (call.status === 'active' && state.phase === 'outgoing') {
      set({ call, phase: 'active', answeredAt: Date.now() });
      watch(3000);
    } else if (call.status !== 'ringing' && call.status !== 'active') {
      // The caller gave up while it was ringing here: just stop ringing, no "call ended" screen.
      if (state.phase === 'incoming') return void finish('', false, true);
      await finish(state.phase === 'active' ? 'Call ended' : (ENDED_NOTE[call.status] ?? 'Call ended'), false);
    }
  } catch {
    /* a missed check is fine; the next one catches up */
  }
}

async function finish(note: string, tellServer: boolean, quiet = false) {
  const call = state.call;
  stopTimers();
  ring(false);
  await disconnect();
  if (tellServer && call) await api.endCall(call.id).catch(() => undefined);
  if (quiet) return void set(IDLE);
  set({ phase: 'ended', note });
  if (clear) clearTimeout(clear);
  clear = setTimeout(() => {
    if (state.phase === 'ended') set(IDLE);
  }, 1600);
}

const errorText = (e: unknown) =>
  e instanceof Error && e.message === 'unavailable'
    ? 'Calls need the latest version of the app.'
    : e instanceof Error && e.message
      ? e.message
      : "Couldn't connect the call.";

/* ── What the screens call ──────────────────────────────────────────── */

export const calls = {
  /** Ring the other person on this order. */
  async start(orderId: string, person: CallPerson | null) {
    if (state.phase !== 'idle' && state.phase !== 'ended') return;
    if (clear) clearTimeout(clear);
    set({ ...IDLE, phase: 'outgoing', person });
    if (!loadLiveKit()) return void finish('Calls need the latest version of the app.', false);
    try {
      const join = await api.startCall(orderId);
      if (phaseNow() !== 'outgoing') {
        // Hung up before the server answered: end the call it just started.
        void api.endCall(join.call.id).catch(() => undefined);
        return;
      }
      const answered = join.call.status === 'active';
      set({
        call: join.call,
        person: join.call.other,
        phase: answered ? 'active' : 'outgoing',
        answeredAt: answered ? Date.now() : null,
      });
      watch(answered ? 3000 : 1500);
      // Nobody answers within a minute: give up (the server counts it as missed after 45 seconds too).
      if (!answered) giveUp = setTimeout(() => void finish('No answer', true), 50_000);
      await connect(join);
    } catch (e) {
      await finish(errorText(e), !!state.call);
    }
  },

  /** Is anyone ringing this phone? Called every few seconds while the app is open, and when a call push arrives. */
  async checkIncoming() {
    if (state.phase !== 'idle') return;
    try {
      const { call } = await api.incomingCall();
      if (!call) {
        // Opened by a call that has already stopped ringing: nothing to show over the lock screen.
        leaveLockScreen();
        void dismissCallNotifications();
        return;
      }
      if (state.phase !== 'idle') return;
      set({ ...IDLE, phase: 'incoming', call, person: call.other });
      ring(true);
      watch(2000);
    } catch {
      /* try again next time */
    }
  },

  async answer() {
    const call = state.call;
    if (state.phase !== 'incoming' || !call) return;
    ring(false);
    if (!loadLiveKit()) return void finish('Calls need the latest version of the app.', true);
    try {
      const join = await api.answerCall(call.id);
      set({ call: join.call, phase: 'active', answeredAt: Date.now() });
      watch(3000);
      await connect(join);
    } catch (e) {
      await finish(errorText(e), true);
    }
  },

  /** Hang up, decline, or stop ringing: whichever fits. */
  hangUp() {
    if (state.phase === 'idle' || state.phase === 'ended') return;
    void finish('Call ended', true, state.phase === 'incoming');
  },

  async toggleMute() {
    const muted = !state.muted;
    set({ muted });
    await room?.localParticipant.setMicrophoneEnabled(!muted).catch(() => undefined);
  },

  async toggleSpeaker() {
    const speaker = !state.speaker;
    set({ speaker });
    await route(speaker);
  },

  /** Signing out: drop any call. */
  reset() {
    if (state.phase !== 'idle') void finish('', true, true);
  },
};
