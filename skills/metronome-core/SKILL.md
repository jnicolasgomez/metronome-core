---
name: metronome-core
description: Integrate metronome-core for precise Web Audio API tempo, beat, click-track, and time-signature scheduling in Vanilla JS/TS, React/Next.js, Svelte, or Vue 3/Nuxt 3 applications. Use whenever building or modifying a metronome, rhythm trainer, BPM counter, practice timer, or audio beat scheduler.
---
# Using `metronome-core`

`metronome-core` provides jitter-free browser audio timing using Chris Wilson's Web Audio API lookahead scheduler pattern (`setTimeout` scheduling loop + hardware-clock `OscillatorNode`/`GainNode` envelopes).

## 1. Choose the Right Entrypoint

- **Vanilla JS/TS, React, Next.js, Svelte, Solid, Angular**:
  ```ts
  import { MetronomeCore, type MetronomeConfig, type MetronomeState } from 'metronome-core'
  ```
- **Vue 3 / Nuxt 3** (requires `vue >= 3.0.0`):
  ```ts
  import { useMetronome } from 'metronome-core/vue'
  ```

Never import `metronome-core/vue` in non-Vue projects.

## 2. Follow Required Lifecycle & Audio Rules

1. **User Gesture Requirement**: Browser autoplay rules suspend `AudioContext` until a user interacts with the page. Only call `await metronome.start()`, `await metronome.toggle()`, or `await metronome.handle()` from a user event (`click`, `keydown`, `pointerdown`).
2. **SSR Compatibility**: `new MetronomeCore(config)` and `useMetronome(config)` do **not** touch `window` or `AudioContext` until `start()` is invoked. Instantiating during SSR render is safe, provided `start()` only runs on the client.
3. **1-Based `pulse` vs 0-Based `accents`**:
   - `pulse` is **1-indexed** (`1..meter`) while playing, and `0` when stopped.
   - `accents`, `toggleAccent(beatIndex)`, and `setAccent(beatIndex, value)` are **0-indexed** (`0..meter - 1`).
   - When rendering beat indicators from `accents.map((isAccented, index) => ...)`, check `pulse === index + 1` for the active beat.
4. **Prevent Audio/Timer Leaks**:
   - In React, Svelte, or Vanilla JS, always call `metronome.dispose()` on component unmount (and call unsubscribe functions returned by `onTick` / `onStateChange` if detaching listeners early).
   - In Vue 3, `useMetronome()` registers `onUnmounted(() => dispose())` automatically (unless called outside a component `setup()` scope, in which case call `dispose()` manually).
5. **Meter & Accents Updates**:
   - Assigning `metronome.meter = 6` resets accents to `[true, false, false, false, false, false]`.
   - Call `metronome.setMeter(6, [true, false, false, true, false, false])` to change meter and set custom compound accents atomically.
   - In Vue `useMetronome()`, update accents via `toggleAccent()`, `setAccent()`, or `setMeter()` rather than mutating `accents.value` in place.

## 3. Framework Templates

### React / Next.js (`'use client'`)

```tsx
'use client'
import { useEffect, useRef, useState } from 'react'
import { MetronomeCore, type MetronomeConfig, type MetronomeState } from 'metronome-core'

export function useMetronomeReact(config?: MetronomeConfig) {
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
    const off = core.onStateChange(setState)
    return () => {
      off()
      core.dispose()
      coreRef.current = null
    }
  }, [])

  return {
    ...state,
    start: () => coreRef.current?.start(),
    stop: () => coreRef.current?.stop(),
    toggle: () => coreRef.current?.toggle(),
    setBpm: (bpm: number) => {
      if (coreRef.current) coreRef.current.bpm = bpm
    },
    increaseBpm: (delta = 1) => coreRef.current?.increaseBpm(delta),
    decreaseBpm: (delta = 1) => coreRef.current?.decreaseBpm(delta),
    setMeter: (meter: number, accents?: boolean[]) => coreRef.current?.setMeter(meter, accents),
    toggleAccent: (beatIndex: number) => coreRef.current?.toggleAccent(beatIndex),
  }
}
```

### Vue 3 / Nuxt 3

```vue
<script setup lang="ts">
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
} = useMetronome({ bpm: 120, meter: 4 })
</script>

<template>
  <button @click="toggle">{{ isPlaying ? 'Stop' : 'Start' }}</button>
  <input v-model.number="bpm" type="range" min="30" max="300" />
  <div>
    <button
      v-for="(isAccented, index) in accents"
      :key="index"
      @click="toggleAccent(index)"
      :aria-pressed="isAccented"
    >
      Beat {{ index + 1 }} <span v-if="pulse === index + 1">(now)</span>
    </button>
  </div>
</template>
```
