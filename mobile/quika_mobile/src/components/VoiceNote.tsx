import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';

import { Text } from '@/components/Text';
import { confirmDialog } from '@/lib/dialog';
import { useColors } from '@/lib/theme';

/*
 * The shopping list as a voice note, for people who would rather say it than type it (older customers especially, and
 * anyone used to WhatsApp voice notes). The customer records it when ordering; the agent plays it while shopping.
 * Kept small on purpose: one voice, AAC at 64 kbps, so a two-minute list is about 1 MB on a mobile data plan.
 */

/** Longest list we take, in seconds. Recording stops by itself here. */
export const MAX_SECONDS = 180;

const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000 };

export const clockTime = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

const MIC = ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M12 19v3'];

function MicIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      {MIC.map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}

function PlayPause({ playing, color }: { playing: boolean; color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill={color}>
      {playing ? (
        <>
          <Rect x={6} y={5} width={4} height={14} rx={1.2} />
          <Rect x={14} y={5} width={4} height={14} rx={1.2} />
        </>
      ) : (
        <Path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
      )}
    </Svg>
  );
}

/**
 * Plays a voice note: a big play button, a progress bar and the time, like a WhatsApp voice note.
 * `source` is a link on our storage or a file on this phone.
 */
export function VoiceNotePlayer({ source, seconds, label }: { source: string; seconds?: number | null; label?: string }) {
  const colors = useColors();
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);
  const total = status.duration > 0 ? status.duration : seconds ?? 0;
  const progress = total > 0 ? Math.min(status.currentTime / total, 1) : 0;

  // Back to the start once it has played through, so the next tap plays it again.
  useEffect(() => {
    if (status.didJustFinish) void player.seekTo(0);
  }, [status.didJustFinish, player]);

  const toggle = () => {
    if (status.playing) player.pause();
    else player.play();
  };

  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-brand-orange/[0.12] p-3">
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause the voice note' : 'Play the voice note'}
        className="h-14 w-14 items-center justify-center rounded-full bg-brand-orange active:opacity-80">
        <PlayPause playing={status.playing} color="#1A1A1A" />
      </Pressable>
      <View className="flex-1 gap-1.5">
        {label ? <Text className="text-sm font-bold text-ink">{label}</Text> : null}
        <View className="h-2 overflow-hidden rounded-full bg-surface">
          <View className="h-full rounded-full bg-brand-orange-dark" style={{ width: `${progress * 100}%` }} />
        </View>
        <Text className="text-xs font-semibold" style={{ color: colors.muted }}>
          {status.playing || status.currentTime > 0 ? `${clockTime(status.currentTime)} / ${clockTime(total)}` : clockTime(total)}
        </Text>
      </View>
    </View>
  );
}

/** The red dot that pulses while recording. */
function Pulse() {
  const o = useSharedValue(1);
  useEffect(() => {
    o.value = withRepeat(withTiming(0.25, { duration: 700 }), -1, true);
  }, [o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={style} className="h-3 w-3 rounded-full bg-red-600" />;
}

export type RecordedNote = { uri: string; seconds: number };

/**
 * Records the list. One big button: tap to start, tap to stop. Then it can be played back, or deleted and said again.
 * Asks for the microphone only when they first tap, and explains how to allow it if they said no before.
 */
export function VoiceNoteRecorder({ value, onChange }: { value: RecordedNote | null; onChange: (v: RecordedNote | null) => void }) {
  const colors = useColors();
  const recorder = useAudioRecorder(PRESET);
  const state = useAudioRecorderState(recorder, 250);
  const [problem, setProblem] = useState('');
  const stopping = useRef(false);
  const elapsed = Math.floor(state.durationMillis / 1000);

  const start = async () => {
    setProblem('');
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      if (!permission.canAskAgain) {
        const open = await confirmDialog({
          title: 'Allow the microphone',
          message: 'To record your list, turn on Microphone for Qyka in your phone settings.',
          confirmLabel: 'Open settings',
        });
        if (open) void Linking.openSettings();
      } else setProblem('Qyka needs the microphone to record your list.');
      return;
    }
    // iPhone only records with recording switched on; it is switched off again afterwards (see stop) so the note
    // plays through the loudspeaker, not the earpiece.
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
  };

  const stop = async () => {
    if (stopping.current) return;
    stopping.current = true;
    try {
      const seconds = Math.max(1, Math.round(recorder.currentTime || state.durationMillis / 1000));
      await recorder.stop();
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      if (recorder.uri && seconds >= 2) onChange({ uri: recorder.uri, seconds });
      else setProblem('That was too short. Hold on and say your whole list.');
    } finally {
      stopping.current = false;
    }
  };

  // Stops by itself at the limit.
  useEffect(() => {
    if (state.isRecording && elapsed >= MAX_SECONDS) void stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsed, state.isRecording]);

  if (value && !state.isRecording) {
    return (
      <View className="gap-3">
        <VoiceNotePlayer source={value.uri} seconds={value.seconds} label="Your voice note" />
        <Pressable
          onPress={async () => {
            const ok = await confirmDialog({ title: 'Record it again?', message: 'This voice note will be deleted.', confirmLabel: 'Record again', danger: true });
            if (ok) onChange(null);
          }}
          accessibilityRole="button"
          className="min-h-[48px] items-center justify-center rounded-full border border-line-strong bg-surface active:bg-sunken">
          <Text className="font-bold text-ink">Delete and record again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="items-center gap-3 py-2">
      <Pressable
        onPress={() => void (state.isRecording ? stop() : start())}
        accessibilityRole="button"
        accessibilityLabel={state.isRecording ? 'Stop recording' : 'Start recording your list'}
        className={'h-24 w-24 items-center justify-center rounded-full active:opacity-85 ' + (state.isRecording ? 'bg-red-600' : 'bg-brand-orange')}>
        {state.isRecording ? <View className="h-8 w-8 rounded-lg bg-white" /> : <MicIcon size={40} color="#1A1A1A" />}
      </Pressable>
      {state.isRecording ? (
        <View className="items-center gap-1">
          <View className="flex-row items-center gap-2">
            <Pulse />
            <Text className="text-2xl font-extrabold text-ink">{clockTime(elapsed)}</Text>
          </View>
          <Text className="text-sm" style={{ color: colors.muted }}>
            Recording. Tap the button when you&apos;ve finished.
          </Text>
        </View>
      ) : (
        <Text className="text-center text-base font-bold text-ink">Tap and say your list</Text>
      )}
      {problem ? <Text className="text-center text-sm font-semibold text-red-700">{problem}</Text> : null}
    </View>
  );
}
