import { ref, readonly, shallowRef, watch, onUnmounted, type Ref, type DeepReadonly } from 'vue'
import { MetronomeCore } from '../core/MetronomeCore'
import type { MetronomeConfig, MetronomeState, TickCallback } from '../core/types'

/**
 * Return value of the {@link useMetronome} Vue 3 composable.
 */
export interface UseMetronomeReturn {
  /** Readonly reactive playing state (`true` while running) */
  isPlaying: DeepReadonly<Ref<boolean>>
  /** Readonly reactive beat counter (**1-indexed** `1..meter` while playing, `0` when stopped) */
  pulse: DeepReadonly<Ref<number>>
  /** Readonly reactive meter (beats per measure). Use `setMeter()` to update. */
  meter: DeepReadonly<Ref<number>>
  /** Writable reactive BPM ref (supports `v-model="bpm"`, `bpm.value = 120`, `increaseBpm()`, and `decreaseBpm()`) */
  bpm: Ref<number>
  /** Reactive 0-indexed accents array. Prefer `toggleAccent()`, `setAccent()`, or `setMeter()` so updates sync to the audio engine. */
  accents: Ref<boolean[]>
  /** Full readonly reactive snapshot of {@link MetronomeState} */
  state: DeepReadonly<Ref<MetronomeState>>

  // Methods
  /** Start playback (call from a user gesture handler to unlock browser `AudioContext`) */
  start: () => Promise<void>
  /** Stop playback and reset `pulse` to `0` */
  stop: () => void
  /** Toggle between play and stop */
  toggle: () => Promise<void>
  /** Optionally update BPM and toggle play/stop */
  handle: (newBpm?: number) => Promise<void>
  /** Increase BPM by `amount` (default: `1`, clamped to `maxBpm`) */
  increaseBpm: (amount?: number) => void
  /** Decrease BPM by `amount` (default: `1`, clamped to `minBpm`) */
  decreaseBpm: (amount?: number) => void
  /** Set meter (beats per measure) with optional 0-indexed custom accents array */
  setMeter: (meter: number, accents?: boolean[]) => void
  /** Toggle accent on a specific beat (**0-indexed**: `0` is beat 1) */
  toggleAccent: (beatIndex: number) => void
  /** Set accent state on a specific beat (**0-indexed**: `0` is beat 1) */
  setAccent: (beatIndex: number, value: boolean) => void
  /** Register tick listener `(pulse, isAccented, time) => void`; returns an unsubscribe function */
  onTick: (callback: TickCallback) => () => void
  /** Escape hatch returning the underlying {@link MetronomeCore} instance */
  getCore: () => MetronomeCore
  /** Stop playback and close `AudioContext` (automatically called in `onUnmounted`) */
  dispose: () => void
}

/**
 * Vue 3 composable wrapper for {@link MetronomeCore} (import from `'metronome-core/vue'`).
 *
 * Provides reactive refs synchronized with the core Web Audio scheduler and automatically
 * disposes the underlying `AudioContext` when the host component unmounts.
 * Safe to call during SSR setup in Nuxt 3 (`AudioContext` is only created when `start()`/`toggle()` runs on the client).
 *
 * @param config - Optional initial configuration ({@link MetronomeConfig})
 * @returns Reactive state refs and playback/tempo control methods ({@link UseMetronomeReturn})
 *
 * @example
 * ```vue
 * <script setup lang="ts">
 * import { watch } from 'vue'
 * import { useMetronome } from 'metronome-core/vue'
 *
 * const { isPlaying, pulse, bpm, toggle, increaseBpm, decreaseBpm } = useMetronome({
 *   bpm: 120,
 *   meter: 4,
 * })
 *
 * watch(pulse, (newPulse) => {
 *   if (newPulse > 0) console.log(`Beat ${newPulse}`)
 * })
 * </script>
 *
 * <template>
 *   <button @click="toggle">{{ isPlaying ? 'Stop' : 'Start' }}</button>
 *   <p>BPM: {{ bpm }}</p>
 *   <p>Beat: {{ pulse }}</p>
 * </template>
 * ```
 */
export function useMetronome(config: MetronomeConfig = {}): UseMetronomeReturn {
  // Create the core instance
  const core = new MetronomeCore(config)

  // Reactive state refs
  const isPlaying = ref(false)
  const pulse = ref(0)
  const meter = ref(core.meter)
  const bpm = ref(core.bpm)
  const accents = ref<boolean[]>([...core.accents])
  const state = shallowRef<MetronomeState>(core.state)

  // Two-way binding for bpm ref - flags to prevent circular updates
  let bpmSyncPending = false
  let isUpdatingFromCore = false

  // Sync core state changes to Vue refs
  const unsubscribeStateChange = core.onStateChange((newState) => {
    isPlaying.value = newState.isPlaying
    pulse.value = newState.pulse
    meter.value = newState.meter
    accents.value = [...newState.accents]
    state.value = newState

    // Two-way sync for bpm (don't update if it came from the ref)
    if (bpm.value !== newState.bpm && !bpmSyncPending) {
      isUpdatingFromCore = true
      bpm.value = newState.bpm
      isUpdatingFromCore = false
    }
  })

  // Create a custom ref wrapper for bpm that syncs back to core
  const syncBpmToCore = () => {
    if (!bpmSyncPending && !isUpdatingFromCore && bpm.value !== core.bpm) {
      bpmSyncPending = true
      core.bpm = bpm.value
      bpmSyncPending = false
    }
  }

  // Watch for changes to bpm ref and sync to core
  watch(bpm, () => {
    syncBpmToCore()
  })

  // Wrapped methods that sync bpm before action
  const start = async (): Promise<void> => {
    syncBpmToCore()
    await core.start()
  }

  const stop = (): void => {
    core.stop()
  }

  const toggle = async (): Promise<void> => {
    syncBpmToCore()
    await core.toggle()
  }

  const handle = async (newBpm?: number): Promise<void> => {
    if (newBpm !== undefined) {
      bpm.value = newBpm
    }
    syncBpmToCore()
    await core.handle()
  }

  const increaseBpm = (amount = 1): void => {
    core.increaseBpm(amount)
    bpm.value = core.bpm
  }

  const decreaseBpm = (amount = 1): void => {
    core.decreaseBpm(amount)
    bpm.value = core.bpm
  }

  const setMeter = (newMeter: number, newAccents?: boolean[]): void => {
    core.setMeter(newMeter, newAccents)
    meter.value = core.meter
    accents.value = [...core.accents]
  }

  const toggleAccent = (beatIndex: number): void => {
    core.toggleAccent(beatIndex)
    accents.value = [...core.accents]
  }

  const setAccent = (beatIndex: number, value: boolean): void => {
    core.setAccent(beatIndex, value)
    accents.value = [...core.accents]
  }

  const onTick = (callback: TickCallback): (() => void) => {
    return core.onTick(callback)
  }

  const getCore = (): MetronomeCore => core

  const dispose = (): void => {
    unsubscribeStateChange()
    core.dispose()
  }

  // Auto-cleanup on component unmount
  onUnmounted(() => {
    dispose()
  })

  return {
    // Reactive state (readonly where appropriate)
    isPlaying: readonly(isPlaying),
    pulse: readonly(pulse),
    meter: readonly(meter),
    bpm, // Writable for v-model support
    accents, // Writable for direct manipulation
    state: readonly(state),

    // Methods
    start,
    stop,
    toggle,
    handle,
    increaseBpm,
    decreaseBpm,
    setMeter,
    toggleAccent,
    setAccent,
    onTick,
    getCore,
    dispose,
  }
}
