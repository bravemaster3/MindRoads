/** Plain tones, made on this device. Nothing is loaded. */
let audio: AudioContext | null = null;

export const playNotes = (midi: readonly number[]) => {
  audio ??= new AudioContext();
  const now = audio.currentTime;
  const volume = audio.createGain();
  volume.gain.setValueAtTime(0, now);
  volume.gain.linearRampToValueAtTime(0.3 / Math.max(1, midi.length), now + 0.01);
  volume.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
  volume.connect(audio.destination);
  for (const note of midi) {
    const tone = audio.createOscillator();
    tone.type = "triangle";
    tone.frequency.value = 440 * 2 ** ((note - 69) / 12);
    tone.connect(volume);
    tone.start(now);
    tone.stop(now + 1.25);
  }
};
