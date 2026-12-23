import type { ActionKind } from '@/features/review/session';
import { getPreferences } from '@/lib/preferences';

let context: AudioContext | undefined;

/** A soft mallet. Everything is made here, so there are no sound files to load. */
function note(frequency: number, delay = 0, volume = 0.12, length = 0.22): void {
  if (!context) return;
  const start = context.currentTime + delay;
  const tone = context.createOscillator();
  const level = context.createGain();
  tone.type = 'triangle';
  tone.frequency.value = frequency;
  level.gain.setValueAtTime(0, start);
  level.gain.linearRampToValueAtTime(volume, start + 0.006);
  level.gain.exponentialRampToValueAtTime(0.001, start + length);
  tone.connect(level).connect(context.destination);
  tone.start(start);
  tone.stop(start + length);
}

/** Paper being crumpled: a few short crackles of filtered noise. */
function crumple(): void {
  if (!context) return;
  const { sampleRate, currentTime } = context;
  const buffer = context.createBuffer(1, sampleRate * 0.28, sampleRate);
  const samples = buffer.getChannelData(0);
  let level = 0;
  for (let i = 0; i < samples.length; i++) {
    if (Math.random() < 0.004) level = Math.random();
    level *= 0.994;
    samples[i] = (Math.random() * 2 - 1) * level * (1 - i / samples.length);
  }
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const volume = context.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = 2600;
  volume.gain.value = 0.5;
  source.connect(filter).connect(volume).connect(context.destination);
  source.start(currentTime);
}

/** Five notes that sound right in any order, so a run plays its own tune. */
const scale = [523.25, 587.33, 659.25, 783.99, 880];

export function playSound(what: ActionKind | 'done', runLength = 0): void {
  if (!getPreferences().sounds) return;
  context ??= new AudioContext();
  void context.resume();
  const step = Math.max(runLength - 1, 0);
  const octave = 1 + Math.min(Math.floor(step / scale.length), 1);
  const pitch = (scale[step % scale.length] ?? 523.25) * octave;
  switch (what) {
    case 'keep':
    case 'move':
      note(pitch);
      note(pitch * 1.5, 0.05, 0.05);
      break;
    case 'later':
      note(440, 0, 0.08);
      note(349.23, 0.08, 0.08);
      break;
    case 'trash':
      crumple();
      break;
    case 'done':
      for (const [index, frequency] of [523.25, 659.25, 783.99, 1046.5].entries()) {
        note(frequency, index * 0.09, 0.12, 0.5);
      }
      break;
    default:
      note(392, 0, 0.05, 0.12);
  }
}
