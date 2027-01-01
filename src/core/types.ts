/**
 * Metronome configuration options.
 *
 * All properties are optional; sensible defaults are applied when omitted.
 */
export interface MetronomeConfig {
  /** Initial tempo in beats per minute (default: `90`, clamped between `minBpm` and `maxBpm`) */
  bpm?: number
  /** Initial meter / beats per measure (default: `4`, must be >= `1`) */
  meter?: number
  /**
   * Initial accents pattern (0-indexed boolean array matching `meter` length).
   * Default: `[true, false, ...]` (first beat accented, remaining beats unaccented).
   */
  accents?: boolean[]
  /** Scheduler polling interval in milliseconds (default: `25`) */
  lookahead?: number
  /** Web Audio lookahead window in seconds (default: `0.1`) */
  scheduleAheadTime?: number
  /** Minimum BPM allowed when clamping tempo updates (default: `30`) */
  minBpm?: number
  /** Maximum BPM allowed when clamping tempo updates (default: `300`) */
  maxBpm?: number
  /** Oscillator frequency for accented beats in Hz (default: `1200`) */
  accentFrequency?: number
  /** Oscillator frequency for normal (unaccented) beats in Hz (default: `800`) */
  normalFrequency?: number
}

/**
 * Immutable snapshot of the metronome's current state.
 */
export interface MetronomeState {
  /** Whether the metronome is currently playing */
  isPlaying: boolean
  /**
   * Current beat/pulse within the measure.
   * **1-indexed** (`1`..`meter`) while playing; `0` when stopped or before the first tick fires.
   */
  pulse: number
  /** Current meter (beats per measure) */
  meter: number
  /** Current tempo in beats per minute */
  bpm: number
  /** Copy of the 0-indexed accents array for each beat in the measure */
  accents: boolean[]
}

/**
 * Callback invoked whenever metronome state changes (start, stop, tick, BPM, meter, or accents update).
 *
 * @param state - Snapshot of the updated {@link MetronomeState}
 */
export type StateChangeCallback = (state: MetronomeState) => void

/**
 * Callback invoked on every scheduled beat.
 *
 * @param pulse - Current beat number (**1-indexed**: `1` through `meter`)
 * @param isAccented - Whether this beat is accented
 * @param time - Exact `AudioContext.currentTime` (in seconds) at which the click is scheduled
 */
export type TickCallback = (pulse: number, isAccented: boolean, time: number) => void
