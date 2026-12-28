import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

// Verify ESM entrypoints
const esmCore = await import('../dist/index.js')
const esmVue = await import('../dist/vue/index.js')

assert.equal(typeof esmCore.MetronomeCore, 'function', 'ESM export MetronomeCore must be a function')
assert.equal(typeof esmVue.useMetronome, 'function', 'ESM export useMetronome must be a function')

// Verify CommonJS entrypoints
const cjsCore = require('../dist/index.cjs')
const cjsVue = require('../dist/vue/index.cjs')

assert.equal(typeof cjsCore.MetronomeCore, 'function', 'CJS export MetronomeCore must be a function')
assert.equal(typeof cjsVue.useMetronome, 'function', 'CJS export useMetronome must be a function')

console.log('Verified ESM and CJS runtime exports for "." and "./vue".')
