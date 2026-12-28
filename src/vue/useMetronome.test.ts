import { createApp, defineComponent, nextTick } from 'vue'
import { vi, describe, it, expect, afterEach } from 'vitest'
import { useMetronome, type UseMetronomeReturn } from './index'
import type { MetronomeConfig } from '../core/types'

class MockAudioContext {
  private _currentTime = 0
  get currentTime() {
    return this._currentTime
  }
  state = 'running'
  resume = vi.fn().mockResolvedValue(undefined)
  createOscillator = vi.fn(() => ({
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    disconnect: vi.fn(),
    frequency: {
      setValueAtTime: vi.fn(),
    },
  }))
  createGain = vi.fn(() => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
    gain: {
      value: 0,
      setValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
  }))
  close = vi.fn()
}

vi.stubGlobal('AudioContext', MockAudioContext)

function mountComposable(config?: MetronomeConfig): {
  composable: UseMetronomeReturn
  unmount: () => void
} {
  let composable!: UseMetronomeReturn
  const el = document.createElement('div')
  const app = createApp(
    defineComponent({
      setup() {
        composable = useMetronome(config)
        return () => null
      },
    }),
  )
  app.mount(el)
  return {
    composable,
    unmount: () => app.unmount(),
  }
}

describe('useMetronome (Vue composable)', () => {
  const cleanups: Array<() => void> = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.()
    }
    vi.clearAllTimers()
  })

  it('initializes reactive refs with default values', () => {
    const { composable, unmount } = mountComposable()
    cleanups.push(unmount)

    expect(composable.isPlaying.value).toBe(false)
    expect(composable.pulse.value).toBe(0)
    expect(composable.meter.value).toBe(4)
    expect(composable.bpm.value).toBe(90)
    expect(composable.accents.value).toEqual([true, false, false, false])
    expect(composable.state.value.bpm).toBe(90)
  })

  it('initializes with custom config', () => {
    const { composable, unmount } = mountComposable({
      bpm: 132,
      meter: 3,
      accents: [true, true, false],
    })
    cleanups.push(unmount)

    expect(composable.bpm.value).toBe(132)
    expect(composable.meter.value).toBe(3)
    expect(composable.accents.value).toEqual([true, true, false])
  })

  it('updates isPlaying reactively across start, stop, toggle, and handle', async () => {
    const { composable, unmount } = mountComposable()
    cleanups.push(unmount)

    await composable.start()
    expect(composable.isPlaying.value).toBe(true)

    composable.stop()
    expect(composable.isPlaying.value).toBe(false)
    expect(composable.pulse.value).toBe(0)

    await composable.toggle()
    expect(composable.isPlaying.value).toBe(true)

    await composable.toggle()
    expect(composable.isPlaying.value).toBe(false)

    await composable.handle(145)
    expect(composable.isPlaying.value).toBe(true)
    expect(composable.bpm.value).toBe(145)
    expect(composable.getCore().bpm).toBe(145)
  })

  it('supports two-way reactive sync between bpm ref and MetronomeCore', async () => {
    const { composable, unmount } = mountComposable({ bpm: 100 })
    cleanups.push(unmount)

    composable.bpm.value = 128
    await nextTick()
    expect(composable.getCore().bpm).toBe(128)
    expect(composable.state.value.bpm).toBe(128)

    composable.getCore().bpm = 160
    expect(composable.bpm.value).toBe(160)
  })

  it('increases and decreases BPM reactively', () => {
    const { composable, unmount } = mountComposable({ bpm: 100 })
    cleanups.push(unmount)

    composable.increaseBpm(5)
    expect(composable.bpm.value).toBe(105)
    expect(composable.getCore().bpm).toBe(105)

    composable.decreaseBpm(15)
    expect(composable.bpm.value).toBe(90)
    expect(composable.getCore().bpm).toBe(90)
  })

  it('updates meter and accents reactively', () => {
    const { composable, unmount } = mountComposable()
    cleanups.push(unmount)

    composable.setMeter(3, [true, false, true])
    expect(composable.meter.value).toBe(3)
    expect(composable.accents.value).toEqual([true, false, true])

    composable.toggleAccent(1)
    expect(composable.accents.value).toEqual([true, true, true])

    composable.setAccent(2, false)
    expect(composable.accents.value).toEqual([true, true, false])
  })

  it('registers onTick callback and returns an unsubscribe function', () => {
    const { composable, unmount } = mountComposable()
    cleanups.push(unmount)

    const tickFn = vi.fn()
    const unsubscribe = composable.onTick(tickFn)
    expect(typeof unsubscribe).toBe('function')
    unsubscribe()
  })

  it('automatically stops and disposes the core instance when component unmounts', async () => {
    const { composable, unmount } = mountComposable({ bpm: 120 })

    await composable.start()
    expect(composable.isPlaying.value).toBe(true)

    unmount()
    expect(composable.getCore().isPlaying).toBe(false)

    // Core state changes after unmount should no longer update disconnected refs
    composable.getCore().bpm = 200
    expect(composable.bpm.value).toBe(120)
  })
})
