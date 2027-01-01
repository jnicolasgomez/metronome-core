import type {
  MetronomeConfig,
  MetronomeState,
  StateChangeCallback,
  TickCallback,
} from './types'

/**
 * Core metronome logic using Web Audio API for precise timing.
 * Framework-agnostic - works with Vanilla JS/TS, React, Vue, Svelte, etc.
 *
 * Uses a lookahead scheduler pattern for rock-solid timing:
 * - `setTimeout` handles the scheduling loop (can drift, that's OK)
 * - Web Audio API handles actual playback (microsecond precision)
 *
 * @remarks
 * - **SSR-safe instantiation**: `new MetronomeCore()` does not access `window` or `AudioContext`
 *   until {@link start}, {@link toggle}, or {@link handle} is called.
 * - **Browser autoplay policy**: Call {@link start} / {@link toggle} from a user gesture
 *   (`click`, `keydown`, `pointerdown`) so the browser allows `AudioContext.resume()`.
 * - **Indexing**: {@link pulse} is **1-indexed** (`1..meter`, or `0` when stopped), while
 *   {@link toggleAccent} and {@link setAccent} take a **0-indexed** `beatIndex` (`0..meter - 1`).
 * - **Cleanup**: Always call {@link dispose} on component unmount to stop timers and close the `AudioContext`.
 *
 * @example
 * ```ts
 * import { MetronomeCore } from 'metronome-core'
 *
 * const metronome = new MetronomeCore({ bpm: 120, meter: 4 })
 * const offTick = metronome.onTick((pulse, isAccented, time) => {
 *   console.log(`Beat ${pulse} (${isAccented ? 'accent' : 'normal'}) @ ${time.toFixed(3)}s`)
 * })
 *
 * // Trigger inside a user interaction handler:
 * await metronome.start()
 *
 * // Clean up when done:
 * offTick()
 * metronome.dispose()
 * ```
 */
export class MetronomeCore {
  // Audio context and nodes
  private audioContext: AudioContext | null = null
  private oscillator: OscillatorNode | null = null
  private gainNode: GainNode | null = null

  // Timing state
  private nextTickTime = 0.0
  private lastTickTime = 0.0
  private timeOffset = 0.0
  private scheduleIntervalId: ReturnType<typeof setTimeout> | null = null

  // Configuration
  private readonly lookahead: number
  private readonly scheduleAheadTime: number
  private readonly minBpm: number
  private readonly maxBpm: number
  private readonly accentFrequency: number
  private readonly normalFrequency: number

  // Current state
  private _isPlaying = false
  private _pulse = 0
  private _meter: number
  private _bpm: number
  private _accents: boolean[]

  // Callbacks
  private stateChangeCallbacks: StateChangeCallback[] = []
  private tickCallbacks: TickCallback[] = []

  /**
   * Create a new `MetronomeCore` instance.
   * Safe to call in SSR environments (`AudioContext` is created lazily on {@link start}).
   *
   * @param config - Optional initial configuration ({@link MetronomeConfig})
   */
  constructor(config: MetronomeConfig = {}) {
    this._bpm = config.bpm ?? 90
    this._meter = config.meter ?? 4
    this._accents = config.accents ?? this.createDefaultAccents(this._meter)
    this.lookahead = config.lookahead ?? 25
    this.scheduleAheadTime = config.scheduleAheadTime ?? 0.1
    this.minBpm = config.minBpm ?? 30
    this.maxBpm = config.maxBpm ?? 300
    this.accentFrequency = config.accentFrequency ?? 1200
    this.normalFrequency = config.normalFrequency ?? 800
  }

  // ─────────────────────────────────────────────────────────────
  // Public API - State Getters
  // ─────────────────────────────────────────────────────────────

  /** Whether the metronome is currently playing. */
  get isPlaying(): boolean {
    return this._isPlaying
  }

  /**
   * Current beat within the measure.
   * **1-indexed** (`1` through `meter`) while playing, or `0` when stopped.
   */
  get pulse(): number {
    return this._pulse
  }

  /** Current meter (number of beats per measure). Setting this resets accents to default (`[true, false, ...]`); use {@link setMeter} to provide custom accents. */
  get meter(): number {
    return this._meter
  }

  /** Current tempo in beats per minute. Assigning a new value clamps it to `[minBpm, maxBpm]`. */
  get bpm(): number {
    return this._bpm
  }

  /** Shallow copy of the 0-indexed accents array (`true` = accented beat). */
  get accents(): boolean[] {
    return [...this._accents]
  }

  /** Full immutable snapshot of the current {@link MetronomeState}. */
  get state(): MetronomeState {
    return {
      isPlaying: this._isPlaying,
      pulse: this._pulse,
      meter: this._meter,
      bpm: this._bpm,
      accents: [...this._accents],
    }
  }

  // ─────────────────────────────────────────────────────────────
  // Public API - State Setters
  // ─────────────────────────────────────────────────────────────

  set bpm(value: number) {
    this._bpm = Math.max(this.minBpm, Math.min(this.maxBpm, value))
    this.notifyStateChange()
  }

  set meter(value: number) {
    if (value < 1) return
    this._meter = value
    // Reset accents to match new meter
    this._accents = this.createDefaultAccents(value)
    this.notifyStateChange()
  }

  set accents(value: boolean[]) {
    this._accents = [...value]
    this.notifyStateChange()
  }

  /**
   * Increase BPM by a given amount (clamped to `maxBpm`).
   *
   * @param amount - BPM delta to add (default: `1`)
   */
  increaseBpm(amount = 1): void {
    this.bpm = this._bpm + amount
  }

  /**
   * Decrease BPM by a given amount (clamped to `minBpm`).
   *
   * @param amount - BPM delta to subtract (default: `1`)
   */
  decreaseBpm(amount = 1): void {
    this.bpm = this._bpm - amount
  }

  /**
   * Set the meter (beats per measure) and optionally provide a custom accents array.
   * Values `< 1` are ignored.
   *
   * @param meter - Beats per measure (`>= 1`)
   * @param accents - Optional 0-indexed boolean array of length `meter`. Defaults to accenting only beat 0.
   */
  setMeter(meter: number, accents?: boolean[]): void {
    if (meter < 1) return
    this._meter = meter
    this._accents = accents ?? this.createDefaultAccents(meter)
    this.notifyStateChange()
  }

  /**
   * Toggle accent on a specific beat (**0-indexed**: `0` is beat 1).
   * Out-of-range indices are safely ignored.
   *
   * @param beatIndex - 0-based beat index (`0` to `meter - 1`)
   */
  toggleAccent(beatIndex: number): void {
    if (beatIndex >= 0 && beatIndex < this._accents.length) {
      this._accents[beatIndex] = !this._accents[beatIndex]
      this.notifyStateChange()
    }
  }

  /**
   * Set accent state on a specific beat (**0-indexed**: `0` is beat 1).
   * Out-of-range indices are safely ignored.
   *
   * @param beatIndex - 0-based beat index (`0` to `meter - 1`)
   * @param value - `true` for accented, `false` for normal
   */
  setAccent(beatIndex: number, value: boolean): void {
    if (beatIndex >= 0 && beatIndex < this._accents.length) {
      this._accents[beatIndex] = value
      this.notifyStateChange()
    }
  }

  // ─────────────────────────────────────────────────────────────
  // Public API - Playback Control
  // ─────────────────────────────────────────────────────────────

  /**
   * Initialize/resume the browser `AudioContext` and start playback.
   * No-op if already playing. Call from a user gesture handler to satisfy browser autoplay policies.
   */
  async start(): Promise<void> {
    if (this._isPlaying) return

    await this.initAudioContext()

    this._isPlaying = true
    this._pulse = 0
    this.nextTickTime = this.audioContext!.currentTime + this.timeOffset

    this.scheduleLoop()
    this.notifyStateChange()
  }

  /**
   * Stop playback, reset `pulse` to `0`, and preserve timing offset for seamless resume.
   * No-op if already stopped.
   */
  stop(): void {
    if (!this._isPlaying) return

    this._isPlaying = false
    this._pulse = 0

    // Save offset for resume
    if (this.audioContext) {
      this.timeOffset = this.nextTickTime - this.audioContext.currentTime
    }

    // Clear scheduler
    if (this.scheduleIntervalId !== null) {
      clearTimeout(this.scheduleIntervalId)
      this.scheduleIntervalId = null
    }

    // Reset audio nodes
    this.cleanupAudioNodes()
    this.notifyStateChange()
  }

  /**
   * Toggle between playing and stopped states.
   * Call from a user gesture handler when starting playback.
   */
  async toggle(): Promise<void> {
    if (this._isPlaying) {
      this.stop()
    } else {
      await this.start()
    }
  }

  /**
   * Optionally update BPM (clamped to `[minBpm, maxBpm]`) and toggle play/stop.
   *
   * @param newBpm - Optional BPM to apply before toggling
   */
  async handle(newBpm?: number): Promise<void> {
    if (newBpm !== undefined) {
      this._bpm = Math.max(this.minBpm, Math.min(this.maxBpm, newBpm))
    }
    await this.toggle()
  }

  // ─────────────────────────────────────────────────────────────
  // Public API - Event Callbacks
  // ─────────────────────────────────────────────────────────────

  /**
   * Register a listener for any state change (play/stop, tick, BPM, meter, or accents).
   *
   * @param callback - Listener receiving the latest {@link MetronomeState}
   * @returns Unsubscribe function to remove this listener
   */
  onStateChange(callback: StateChangeCallback): () => void {
    this.stateChangeCallbacks.push(callback)
    return () => {
      const index = this.stateChangeCallbacks.indexOf(callback)
      if (index > -1) this.stateChangeCallbacks.splice(index, 1)
    }
  }

  /**
   * Register a listener invoked on each scheduled beat.
   *
   * @param callback - Listener receiving `(pulse, isAccented, audioContextTime)`
   * @returns Unsubscribe function to remove this listener
   */
  onTick(callback: TickCallback): () => void {
    this.tickCallbacks.push(callback)
    return () => {
      const index = this.tickCallbacks.indexOf(callback)
      if (index > -1) this.tickCallbacks.splice(index, 1)
    }
  }

  /**
   * Stop playback, clear all registered listeners, and close the underlying `AudioContext`.
   * Always call this when tearing down a component or view to prevent memory/audio leaks.
   */
  dispose(): void {
    this.stop()
    this.stateChangeCallbacks = []
    this.tickCallbacks = []
    if (this.audioContext) {
      this.audioContext.close()
      this.audioContext = null
    }
  }

  // ─────────────────────────────────────────────────────────────
  // Private Methods - Audio
  // ─────────────────────────────────────────────────────────────

  private async initAudioContext(): Promise<void> {
    if (!this.audioContext) {
      this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
    }

    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume()
    }
  }

  private createOscillator(): void {
    if (!this.audioContext || this.oscillator) return

    this.oscillator = this.audioContext.createOscillator()
    this.gainNode = this.audioContext.createGain()

    this.oscillator.type = 'sine'
    this.oscillator.connect(this.gainNode)
    this.gainNode.connect(this.audioContext.destination)
    this.gainNode.gain.value = 0
    this.oscillator.start()
  }

  private cleanupAudioNodes(): void {
    if (this.oscillator) {
      this.oscillator.stop()
      this.oscillator.disconnect()
      this.oscillator = null
    }
    if (this.gainNode) {
      this.gainNode.disconnect()
      this.gainNode = null
    }
  }

  private playTick(time: number): void {
    if (!this.audioContext) return

    // Create oscillator on first tick
    if (!this.oscillator) {
      this.createOscillator()
    }

    if (!this.oscillator || !this.gainNode) return

    // Determine frequency based on accent
    const isAccented = this._accents[this._pulse - 1] ?? false
    const frequency = isAccented ? this.accentFrequency : this.normalFrequency

    // Schedule frequency change precisely
    this.oscillator.frequency.setValueAtTime(frequency, time)

    // Envelope: Attack-Decay for clean click sound
    const attackTime = 0.001  // 1ms attack
    const decayTime = 0.05    // 50ms decay

    this.gainNode.gain.cancelScheduledValues(time)
    this.gainNode.gain.setValueAtTime(0, time)
    this.gainNode.gain.linearRampToValueAtTime(1.5, time + attackTime)
    this.gainNode.gain.exponentialRampToValueAtTime(0.01, time + attackTime + decayTime)
    this.gainNode.gain.setValueAtTime(0, time + attackTime + decayTime + 0.01)
  }

  // ─────────────────────────────────────────────────────────────
  // Private Methods - Scheduling
  // ─────────────────────────────────────────────────────────────

  private scheduleLoop(): void {
    if (!this._isPlaying || !this.audioContext) return

    const currentTime = this.audioContext.currentTime

    // Schedule all ticks within the lookahead window
    while (this.nextTickTime < currentTime + this.scheduleAheadTime) {
      const tickTime = this.nextTickTime
      this.tick(tickTime)

      // Calculate next tick time
      const interval = this.calculateInterval()
      this.nextTickTime += interval
      this.lastTickTime = tickTime
    }

    // Schedule next check
    const nextCheckTime = Math.max(0, this.lookahead - (currentTime - this.lastTickTime) * 1000)
    this.scheduleIntervalId = setTimeout(() => this.scheduleLoop(), nextCheckTime)
  }

  private tick(time: number): void {
    // Advance pulse (1-based, wraps at meter)
    if (this._pulse >= this._meter) {
      this._pulse = 1
    } else {
      this._pulse += 1
    }

    // Play audio
    this.playTick(time)

    // Notify tick callbacks
    const isAccented = this._accents[this._pulse - 1] ?? false
    for (const callback of this.tickCallbacks) {
      callback(this._pulse, isAccented, time)
    }

    // Notify state change (for reactive frameworks)
    this.notifyStateChange()
  }

  private calculateInterval(): number {
    return 60 / this._bpm
  }

  // ─────────────────────────────────────────────────────────────
  // Private Methods - Utilities
  // ─────────────────────────────────────────────────────────────

  private createDefaultAccents(meter: number): boolean[] {
    const accents = new Array(meter).fill(false)
    if (meter > 0) accents[0] = true // First beat accented by default
    return accents
  }

  private notifyStateChange(): void {
    const state = this.state
    for (const callback of this.stateChangeCallbacks) {
      callback(state)
    }
  }
}
