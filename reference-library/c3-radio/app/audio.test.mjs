// Run from the development checkout with node --test reference-library/c3-radio/app/audio.test.mjs.
// No player page, real input device, remote media or audible output is used here.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire, stripTypeScriptTypes} from 'node:module'
import {test} from 'node:test'

const {chromium} = createRequire(new URL('../../../workshop/package.json', import.meta.url))('playwright')

function testTone(hz) {
  const rate = 16000, count = rate * 3
  const wav = Buffer.alloc(44 + count * 2)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(count * 2, 40)
  for (let i = 0; i < count; i++) wav.writeInt16LE(8500 * Math.sin(2 * Math.PI * hz * i / rate), 44 + 2 * i)
  return wav
}

async function setup() {
  const RealContext = window.AudioContext
  const testInput = new RealContext()
  // Feed a known waveform into a local stream. No connection to the speakers.
  const oscillator = testInput.createOscillator()
  const micGain = testInput.createGain()
  oscillator.frequency.value = 630
  micGain.gain.value = .3
  oscillator.connect(micGain)
  oscillator.start()
  const probe = window.probe = {calls: 0, mode: 'allow'}
  function grant() {
    const input = testInput.createMediaStreamDestination()
    micGain.connect(input)
    probe.track = input.stream.getAudioTracks()[0]
    return input.stream
  }
  Object.defineProperty(navigator, 'mediaDevices', {value: {
    async getUserMedia() {
      probe.calls++
      if (probe.mode === 'deny') throw new DOMException('simulation', 'NotAllowedError')
      if (probe.mode === 'wait') return new Promise(resolve => { probe.allow = () => resolve(grant()) })
      return grant()
    }
  }})
  window.AudioContext = class extends RealContext {
    constructor() {
      super()
      const analyser = this.createAnalyser()
      analyser.fftSize = 4096
      const mute = this.createGain()
      mute.gain.value = 0
      analyser.connect(mute).connect(super.destination)
      this.output = analyser
      probe.ctx = this
    }
    get destination() { return this.output }
  }
  probe.wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  probe.measure = async (ms = 220) => {
    await probe.wait(ms)
    const analyser = probe.ctx.output
    const data = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(data)
    let crossings = 0, power = 0
    for (let i = 1; i < data.length; i++) {
      if (data[i - 1] <= 0 && data[i] > 0) crossings++
      power += data[i] ** 2
    }
    return {hz: crossings * probe.ctx.sampleRate / data.length, rms: Math.sqrt(power / data.length)}
  }
  probe.create = (await import('./audio.js')).createAudio
  const audio = window.audio = probe.create({intro: './intro.wav', letter: './letter.wav'})
  await testInput.resume()
  await Promise.all([audio.load(), audio.load(), audio.unlock()])
  return {calls: probe.calls, duration: audio.duration('intro')}
}

test('C3 offline media, real audio clock, synthetic mic', {timeout: 100_000}, async t => {
  const code = stripTypeScriptTypes(await readFile(new URL('audio.ts', import.meta.url), 'utf8'))
  const browser = await chromium.launch({channel: 'msedge', headless: true, args: [
    '--mute-audio', '--use-fake-device-for-media-stream', '--deny-permission-prompts',
    '--autoplay-policy=no-user-gesture-required'
  ]})
  t.after(() => browser.close())
  const page = await browser.newPage()
  const requests = [], errors = []
  page.on('pageerror', e => errors.push(e.message))
  const base = 'http://localhost:19473/c3/'
  await page.route('**/*', route => {
    const url = route.request().url()
    requests.push(url)
    if (url === base) return route.fulfill({contentType: 'text/html', body: '<title>C3 audio probe</title>'})
    if (url === base + 'audio.js') return route.fulfill({contentType: 'text/javascript', body: code})
    if (url === base + 'intro.wav') return route.fulfill({contentType: 'audio/wav', body: testTone(240)})
    if (url === base + 'letter.wav') return route.fulfill({contentType: 'audio/wav', body: testTone(960)})
    return route.abort()
  })
  await page.goto(base)
  assert.deepEqual(await page.evaluate(setup), {calls: 0, duration: 3})
  assert.equal(requests.filter(s => s.endsWith('intro.wav')).length, 1)

  await t.test('tape offset, mute, volume, pause and real end', async () => {
    const result = await page.evaluate(async () => {
      audio.play('intro', .5)
      const a = await probe.measure()
      audio.setVolume(.2)
      const low = await probe.measure()
      audio.setMuted(true)
      const muted = await probe.measure()
      audio.pause()
      const paused = audio.transport
      await probe.wait(100)
      const still = audio.transport
      audio.setVolume(1)
      audio.setMuted(false)
      const resumed = audio.resume()
      const b = await probe.measure()
      audio.play('intro', 2.89)
      await probe.wait(350)
      const end = audio.transport
      const pastEnd = audio.play('intro', 3)
      audio.stop()
      return {a, low, muted, paused, still, resumed, b, end, pastEnd}
    })
    const {a, low, muted, paused, still, resumed, b, end, pastEnd} = result
    assert.ok(Math.abs(a.hz - 240) < 25 && a.rms > .1, JSON.stringify(result))
    assert.ok(Math.abs(low.rms / a.rms - .2) < .03)
    assert.ok(muted.rms < .001)
    assert.ok(paused.position > 1 && paused.paused)
    assert.deepEqual(paused, still)
    assert.ok(resumed && Math.abs(b.hz - 240) < 25)
    assert.ok(end.ended && !end.playing && end.position === end.duration && !pastEnd)
  })

  await t.test('station dial controls two independent channels and preserves position', async () => {
    const result = await page.evaluate(async () => {
      audio.station(null, 0, 1)
      const hiss = await probe.measure()
      audio.station('letter', 1, 0)
      const first = await probe.measure()
      for (let i = 0; i < 20; i++) {
        audio.station('letter', .75, .25)
        await probe.wait(5)
      }
      const position = audio.stationPosition
      audio.station(null, 0, 0)
      const off = await probe.measure()
      audio.station('letter', 1, 0)
      const next = audio.stationPosition
      const again = await probe.measure()
      audio.reset()
      return {hiss, first, off, again, position, next}
    })
    const {hiss, first, off, again, position, next} = result
    assert.ok(hiss.rms > .025 && hiss.hz > 2500, JSON.stringify(result))
    assert.ok(Math.abs(first.hz - 960) < 25 && first.rms > .1)
    assert.ok(position > .25 && Math.abs(position - next) < .03)
    assert.ok(off.rms < .001 && Math.abs(again.hz - 960) < 25)
  })

  await t.test('rapid station and tape replacement cannot leak a stale end event or audio', async () => {
    const {program, tape, clock, silent} = await page.evaluate(async () => {
      for (let i = 0; i < 17; i++) audio.station(i % 2 ? 'letter' : 'intro', 1, 0)
      const program = await probe.measure(310)
      audio.station(null, 0, 0)
      audio.play('intro', 2.95)
      audio.play('letter')
      const tape = await probe.measure(250)
      const clock = audio.transport
      audio.reset()
      return {program, tape, clock, silent: await probe.measure()}
    })
    assert.ok(Math.abs(program.hz - 240) < 25)
    assert.ok(Math.abs(tape.hz - 960) < 25)
    assert.ok(clock.playing && clock.key === 'letter' && clock.position > .1 && !clock.ended)
    assert.ok(silent.rms < .001)
  })

  await t.test('permission denial, delayed grant after reset and loss of input', async () => {
    const result = await page.evaluate(async () => {
      probe.mode = 'deny'
      await audio.startRecording().catch(() => {})
      const denial = audio.recording
      probe.mode = 'wait'
      const pending = audio.startRecording().catch(e => e.name)
      audio.reset()
      probe.allow()
      const cancelled = await pending
      await probe.wait(100)
      const released = probe.track.readyState
      probe.mode = 'allow'
      await audio.startRecording()
      await probe.wait(150)
      probe.track.dispatchEvent(new Event('ended'))
      const lost = audio.recording
      return {denial, cancelled, released, lost, device: probe.track.readyState}
    })
    assert.equal(result.denial.state, 'error')
    assert.equal(result.cancelled, 'AbortError')
    assert.equal(result.released, 'ended')
    assert.equal(result.lost.state, 'error')
    assert.equal(result.device, 'ended')
  })

  await t.test('late permission belongs to its request, never to a new recording', async () => {
    const result = await page.evaluate(async () => {
      probe.mode = 'wait'
      const old = audio.startRecording().catch(e => e.name)
      const allowOld = probe.allow
      audio.cancelRecording()
      probe.mode = 'allow'
      await audio.startRecording()
      const active = probe.track
      allowOld()
      await probe.wait(200)
      const snapshot = [await old, probe.track.readyState, active.readyState, audio.recording.state]
      audio.cancelRecording()
      return [...snapshot, active.readyState]
    })
    assert.deepEqual(result, ['AbortError', 'ended', 'live', 'recording', 'ended'])
  })

  await t.test('record pause, live meter, local playback of captured 630 Hz only, reset', async () => {
    const result = await page.evaluate(async () => {
      audio.setMicGain(.5)
      await audio.startRecording()
      const monitor = await probe.measure(500)
      const active = audio.recording
      audio.pauseRecording(true)
      const paused = audio.recording
      await probe.wait(250)
      const quiet = audio.recording
      audio.pauseRecording(false)
      await probe.wait(400)
      const duration = audio.stopRecording()
      const device = probe.track.readyState
      const ok = audio.play('recording')
      const replay = await probe.measure(240)
      audio.reset()
      return {active, paused, quiet, monitor, duration, device, ok, replay,
        forgotten: audio.duration('recording') === 0 && !audio.play('recording')}
    })
    assert.ok(result.monitor.rms < .001, JSON.stringify(result))
    assert.ok(result.active.level > .1 && result.active.level < .2)
    assert.equal(result.paused.state, 'paused')
    assert.deepEqual(result.paused, result.quiet)
    assert.ok(result.duration > .62 && result.ok)
    assert.equal(result.device, 'ended')
    assert.ok(Math.abs(result.replay.hz - 630) < 22 && result.replay.rms > .04)
    assert.equal(result.forgotten, true)
  })

  await t.test('20 seconds of actual samples stop automatically', async () => {
    await page.evaluate(() => audio.startRecording())
    await page.waitForFunction(() => audio.recording.state === 'done', {}, {timeout: 30000})
    assert.deepEqual(await page.evaluate(() => [
      audio.duration('recording'), audio.recording.seconds, probe.track.readyState
    ]), [20, 20, 'ended'])
  })

  await t.test('timeout, late grant, empty library and disposal release resources', async () => {
    const result = await page.evaluate(async () => {
      probe.mode = 'wait'
      await audio.startRecording().catch(() => {})
      const timeout = audio.recording
      probe.allow()
      await probe.wait(120)
      const released = probe.track.readyState
      audio.dispose()
      const noTracks = probe.create({})
      await noTracks.load()
      await noTracks.unlock()
      noTracks.station(null, 0, 1)
      const noise = await probe.measure()
      probe.mode = 'allow'
      await noTracks.startRecording()
      noTracks.dispose()
      await probe.wait(120)
      const device = probe.track.readyState, context = probe.ctx.state
      const remote = probe.create({other: 'https://invalid.example/sound.wav'})
      const refused = await remote.load().then(() => false, () => true)
      remote.dispose()
      return {timeout, released, noise, device, context, refused}
    })
    assert.equal(result.timeout.state, 'error')
    assert.match(result.timeout.error, /超时/)
    assert.equal(result.released, 'ended')
    assert.ok(result.noise.rms > .025)
    assert.equal(result.device, 'ended')
    assert.equal(result.context, 'closed')
    assert.ok(result.refused)
  })
  assert.deepEqual(errors, [])
  assert.ok(!requests.some(u => u.includes('invalid.example')))
})
