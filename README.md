# metronome-core

Precise Web Audio API metronome with lookahead scheduling. Framework-agnostic TypeScript/JavaScript core (React, Next.js, Svelte, Vanilla JS) with a Vue 3 / Nuxt 3 composable wrapper.

![NPM Downloads](https://img.shields.io/npm/dw/metronome-core) ![NPM Last Update](https://img.shields.io/npm/last-update/metronome-core)

[NPM Package](https://www.npmjs.com/package/metronome-core)


## Features

- **Rock-solid timing** using Web Audio API lookahead scheduler
- **Framework-agnostic core** - zero runtime dependencies; use with React, Svelte, or vanilla JS/TS
- **Vue 3 / Nuxt 3 composable** - optional `metronome-core/vue` subpath with full TypeScript support
- **SSR-safe instantiation** - `AudioContext` is created lazily on `start()`
- **Configurable accents** - accent any beat in any time signature
- **BPM range** - 30 to 300 BPM (configurable via `minBpm` / `maxBpm`)
- **Pause/resume** - seamless timing preservation

## Demo

Try the metronome live: [randomchords.vercel.app](https://randomchords.vercel.app/#/)

## Installation

```bash
npm install metronome-core
```

## Usage

### Vanilla TypeScript / JavaScript

```typescript
import { MetronomeCore } from 'metronome-core'

const metronome = new MetronomeCore({
  bpm: 120,
  meter: 4,
  accents: [true, false, false, false], // Accent first beat
})

// Listen for beats (returns an unsubscribe function)
const offTick = metronome.onTick((pulse, isAccented, time) => {
  console.log(`Beat ${pulse} (${isAccented ? 'accented' : 'normal'}) @ ${time.toFixed(3)}s`)
})

// Listen for state changes (returns an unsubscribe function)
const offState = metronome.onStateChange((state) => {
  console.log('State:', state)
})

// Control playback (call start/toggle inside a user gesture such as a button click)
await metronome.start()
metronome.stop()
await metronome.toggle()

// Adjust tempo
metronome.bpm = 140
metronome.increaseBpm(5)
metronome.decreaseBpm(5)

// Change meter
metronome.setMeter(3) // 3/4 time
metronome.setMeter(6, [true, false, false, true, false, false]) // 6/8 with custom accents

// Toggle individual accents (0-indexed)
metronome.toggleAccent(2) // Toggle third beat accent

// Cleanup timers, listeners, and AudioContext
offTick()
offState()
metronome.dispose()
```

### React / Next.js

```tsx
'use client'
import { useEffect, useRef, useState } from 'react'
import { MetronomeCore, type MetronomeConfig, type MetronomeState } from 'metronome-core'

export function useMetronome(config?: MetronomeConfig) {
  const coreRef = useRef<MetronomeCore | null>(null)
  if (!coreRef.current) {
    coreRef.current = new MetronomeCore(config)
  }

  const [state, setState] = useState<MetronomeState>(() => coreRef.current!.state)

  useEffect(() => {
    if (!coreRef.current) {
      coreRef.current = new MetronomeCore(config)
    }
    const core = coreRef.current
    const unsubscribe = core.onStateChange(setState)
    return () => {
      unsubscribe()
      core.dispose()
      coreRef.current = null
    }
  }, [])

  return {
    ...state,
    toggle: () => coreRef.current?.toggle(),
    setBpm: (bpm: number) => {
      if (coreRef.current) coreRef.current.bpm = bpm
    },
    increaseBpm: (amount = 1) => coreRef.current?.increaseBpm(amount),
    decreaseBpm: (amount = 1) => coreRef.current?.decreaseBpm(amount),
    setMeter: (meter: number, accents?: boolean[]) => coreRef.current?.setMeter(meter, accents),
    toggleAccent: (index: number) => coreRef.current?.toggleAccent(index),
  }
}
```

### Vue 3 / Nuxt 3 Composable

```vue
<script setup lang="ts">
import { watch } from 'vue'
import { useMetronome } from 'metronome-core/vue'

const {
  isPlaying,
  pulse,
  bpm,
  meter,
  accents,
  toggle,
  increaseBpm,
  decreaseBpm,
  setMeter,
  toggleAccent,
} = useMetronome({
  bpm: 120,
  meter: 4,
})

// Watch for beat changes
watch(pulse, (newPulse) => {
  if (newPulse === 1) {
    console.log('New measure!')
  }
})
</script>

<template>
  <div>
    <button @click="toggle">
      {{ isPlaying ? 'Stop' : 'Start' }}
    </button>

    <div>
      <button @click="decreaseBpm(5)">-5</button>
      <span>{{ bpm }} BPM</span>
      <button @click="increaseBpm(5)">+5</button>
    </div>

    <div>
      <span>Beat: {{ pulse }} / {{ meter }}</span>
    </div>

    <div>
      <button
        v-for="(accent, i) in accents"
        :key="i"
        @click="toggleAccent(i)"
        :class="{ accented: accent, current: pulse === i + 1 }"
      >
        {{ i + 1 }}
      </button>
    </div>
  </div>
</template>
```

## API

### MetronomeCore

#### Constructor Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `bpm` | `number` | `90` | Initial beats per minute |
| `meter` | `number` | `4` | Beats per measure |
| `accents` | `boolean[]` | `[true, ...]` | Accent pattern (0-indexed; first beat accented by default) |
| `lookahead` | `number` | `25` | Lookahead time in ms |
| `scheduleAheadTime` | `number` | `0.1` | Schedule ahead time in seconds |
| `minBpm` | `number` | `30` | Minimum BPM allowed |
| `maxBpm` | `number` | `300` | Maximum BPM allowed |
| `accentFrequency` | `number` | `1200` | Frequency (Hz) for accented beats |
| `normalFrequency` | `number` | `800` | Frequency (Hz) for normal beats |

#### Properties

| Property | Type | Description |
|----------|------|-------------|
| `isPlaying` | `boolean` | Whether metronome is playing |
| `pulse` | `number` | Current beat (**1-based** `1..meter`, `0` when stopped) |
| `meter` | `number` | Current meter (assigning resets accents; use `setMeter()` for custom accents) |
| `bpm` | `number` | Current BPM (settable, clamped between `minBpm` and `maxBpm`) |
| `accents` | `boolean[]` | Current accent pattern (**0-based**) |
| `state` | `MetronomeState` | Full state snapshot |

#### Methods

| Method | Description |
|--------|-------------|
| `start()` | Initialize/resume `AudioContext` and start playback (`Promise<void>`) |
| `stop()` | Stop playback and reset `pulse` to `0` |
| `toggle()` | Toggle play/pause (`Promise<void>`) |
| `handle(bpm?)` | Toggle with optional BPM update (`Promise<void>`) |
| `increaseBpm(amount?)` | Increase BPM (default: `1`) |
| `decreaseBpm(amount?)` | Decrease BPM (default: `1`) |
| `setMeter(meter, accents?)` | Set meter with optional 0-indexed accents array |
| `toggleAccent(index)` | Toggle accent at beat index (**0-based**) |
| `setAccent(index, value)` | Set accent value at beat index (**0-based**) |
| `onStateChange(callback)` | Register state change listener; returns unsubscribe function |
| `onTick(callback)` | Register tick listener `(pulse, isAccented, time)`; returns unsubscribe function |
| `dispose()` | Stop timers, remove listeners, and close `AudioContext` |

### useMetronome (Vue Composable)

Imported from `metronome-core/vue`. Returns reactive refs synchronized with `MetronomeCore` and automatically calls `dispose()` in `onUnmounted`:

- `isPlaying` - readonly ref (`boolean`)
- `pulse` - readonly ref (`number`, 1-based while playing, `0` when stopped)
- `meter` - readonly ref (`number`)
- `bpm` - writable ref (`number`, supports `v-model`)
- `accents` - ref (`boolean[]`, update via `toggleAccent`, `setAccent`, or `setMeter`)
- `state` - readonly ref (`MetronomeState`, full state snapshot)

Plus all methods from `MetronomeCore` and `getCore()`.

## Important Notes & SSR / Autoplay Gotchas

- **Browser Autoplay Policy**: Browsers suspend `AudioContext` until a user interacts with the page. Always call `start()`, `toggle()`, or `handle()` inside a user gesture handler (`click`, `keydown`, `pointerdown`) rather than automatically on mount.
- **SSR Compatibility (Next.js, Nuxt 3, SvelteKit)**: `new MetronomeCore()` and `useMetronome()` do not reference `window` or `AudioContext` until playback starts, so they are safe to instantiate during server-side rendering.
- **1-based `pulse` vs 0-based `accents`**: `pulse` counts `1..meter` (`0` when stopped), while `accents`, `toggleAccent(index)`, and `setAccent(index, value)` use 0-based indices (`0..meter - 1`). When rendering beat buttons from `accents`, compare `pulse === index + 1`.
- **Resource Cleanup**: Always call `metronome.dispose()` when tearing down components in React, Svelte, or Vanilla JS (`useMetronome` handles this automatically on Vue component unmount).

## AI Coding Agents & LLM Docs

`metronome-core` ships machine-readable documentation and an installable agent skill:

- **`llms.txt`**: Bundled in the npm package (`node_modules/metronome-core/llms.txt`) and at the repository root for compact LLM context loading.
- **Agent Skill**: Install the `metronome-core` skill for Claude Code, Cursor, Antigravity, and skills-compatible agents:
  ```bash
  npx skills add jnicolasgomez/metronome-core
  ```
- **Context7 MCP**: Configured via `context7.json` with framework rules and versioned API snippets.

## How It Works

This metronome uses the **lookahead scheduler pattern** for precise timing:

1. **setTimeout** runs a scheduling loop every ~25ms
2. **Web Audio API** schedules actual audio events ~100ms ahead
3. The oscillator frequency and gain envelope are scheduled at exact audio context times

This separation ensures JavaScript timing jitter doesn't affect audio playback.

## License

MIT
