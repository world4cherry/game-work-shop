// C3 应用专用。只接收本地音轨，播放器和录音机都不写入关卡或工坊数据。
export type AudioDeck = ReturnType<typeof createAudio>
type RecordingState = 'idle' | 'requesting' | 'starting' | 'recording' | 'paused' | 'done' | 'error'
const limit = 20
const unit = (n: number) => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0
const silence = (stream: MediaStream) => stream.getTracks().forEach(track => track.stop())

// 直接取单声道 PCM，免去不同浏览器录制格式与解码格式不一致的问题。
// 仅送数据到本局内存，处理器的扬声器输出始终为零，避免话筒回授。
const captureModule = `
class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.part = new Float32Array(1024)
    this.used = 0
    this.port.onmessage = () => { this.disposed = true }
  }
  process(inputs) {
    if (this.disposed) return false
    const channel = inputs[0][0]
    if (channel) for (const sample of channel) {
      this.part[this.used++] = sample
      if (this.used === this.part.length) {
        this.port.postMessage(this.part, [this.part.buffer])
        this.part = new Float32Array(1024)
        this.used = 0
      }
    }
    return true
  }
}
registerProcessor('letter-capture', VoiceCapture)
`

type Chunk = (mono: Float32Array, rate: number) => void
type TrackFrames = new (options: {track: MediaStreamTrack}) => {readable: ReadableStream<AudioData>}

// Some browsers expose audio frames directly. Feature-detect this optional
// path: other implementations only accept video tracks or run in workers.
function openTrack(track: MediaStreamTrack) {
  const Processor = (window as Window & {MediaStreamTrackProcessor?: TrackFrames}).MediaStreamTrackProcessor
  if (!Processor) return
  try { return new Processor({track}).readable.getReader() }
  catch { return }
}

async function readTrack(reader: ReadableStreamDefaultReader<AudioData>, signal: AbortSignal, receive: Chunk) {
  signal.addEventListener('abort', () => { void reader.cancel().catch(() => {}) }, {once: true})
  let mono = new Float32Array(0), extra = new Float32Array(0)
  try {
    while (!signal.aborted) {
      const {value: packet, done} = await reader.read()
      if (done) break
      try {
        if (signal.aborted) break
        const {numberOfFrames: count, numberOfChannels: channels, sampleRate} = packet
        if (!count || !channels) continue
        if (mono.length !== count) mono = new Float32Array(count)
        packet.copyTo(mono, {planeIndex: 0, format: 'f32-planar'})
        if (channels > 1) {
          if (extra.length !== count) extra = new Float32Array(count)
          for (let ch = 1; ch < channels; ch++) {
            packet.copyTo(extra, {planeIndex: ch, format: 'f32-planar'})
            for (let i = 0; i < count; i++) mono[i] += extra[i]
          }
          for (let i = 0; i < count; i++) mono[i] /= channels
        }
        receive(mono, sampleRate)
      } finally { packet.close() }
    }
  } finally {
    // A failed copy must also detach the reader before falling back.
    if (!signal.aborted) void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

// A second path on the same authorized track. Aborting a pending setup
// must not connect the microphone after a retry, reset, or page change.
function workletReader(context: AudioContext) {
  let prepared: Promise<void> | undefined
  return async (input: MediaStream, signal: AbortSignal, receive: Chunk, interrupt: () => void) => {
    if (!context.audioWorklet) throw new Error('缺少音频处理器')
    if (!prepared) {
      const url = URL.createObjectURL(new Blob([captureModule], {type: 'text/javascript'}))
      prepared = context.audioWorklet.addModule(url).catch(reason => {
        prepared = undefined
        throw reason
      }).finally(() => URL.revokeObjectURL(url))
    }
    await Promise.all([context.resume(), prepared])
    if (signal.aborted) return
    const node = new AudioWorkletNode(context, 'letter-capture', {channelCount: 1, channelCountMode: 'explicit'})
    let source: MediaStreamAudioSourceNode | undefined
    signal.addEventListener('abort', () => {
      source?.disconnect()
      node.port.onmessage = null
      node.port.postMessage('close')
      node.port.close()
      node.disconnect()
    }, {once: true})
    node.addEventListener('processorerror', interrupt, {signal})
    node.port.onmessage = ({data}) => { if (!signal.aborted) receive(data, context.sampleRate) }
    source = context.createMediaStreamSource(input)
    source.connect(node).connect(context.destination)
  }
}

function inputError(reason: unknown) {
  if (reason instanceof DOMException) {
    switch (reason.name) {
      case 'NotAllowedError': return '麦克风不可用。请在地址栏的网站权限中允许使用麦克风，再重试。'
      case 'NotFoundError': case 'OverconstrainedError': return '所选麦克风不可用。请接好设备，或换一个输入设备重试。'
      case 'NotReadableError': case 'AbortError': return '麦克风不可用。请检查系统输入设备是否被占用，再重试。'
    }
    return '麦克风不可用，请检查浏览器和系统的输入设置。'
  }
  return reason instanceof Error ? reason.message : '无法录音，请重试。'
}

function createRecorder(context: AudioContext, save: (buffer: AudioBuffer) => void, life: AbortSignal) {
  const useWorklet = workletReader(context)
  let session: AbortController | undefined
  let stream: MediaStream | undefined
  let path: AbortController | undefined
  let timer: number | undefined
  let state: RecordingState = 'idle', error = ''
  let pcm: Float32Array | undefined
  let frames = 0, rate = context.sampleRate, level = 0, gain = 1, heard = false
  let inputs: {id:string, label:string}[] = []
  let pausedOnGrant = false, signalSamples = 0, discovery = 0, attempted = false

  // Never request a device to populate the selector. Only use names the
  // browser already exposes after the player has tried to record.
  async function refreshInputs() {
    if (!attempted || life.aborted || !navigator.mediaDevices?.enumerateDevices) return
    const run = ++discovery
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      if (life.aborted || run !== discovery) return
      inputs = devices.filter(d => d.kind === 'audioinput' && d.label && d.deviceId && d.deviceId !== 'default')
        .map(d => ({id: d.deviceId, label: d.label}))
    } catch { /* Recording works even if device enumeration is unavailable. */ }
  }
  navigator.mediaDevices?.addEventListener?.('devicechange', refreshInputs, {signal: life})

  function release() {
    window.clearTimeout(timer)
    watch = undefined
    session?.abort()
    session = undefined
    path?.abort()
    path = undefined
    if (stream) silence(stream)
    stream = undefined
    pcm = undefined
    level = 0
  }
  function cancel() {
    release()
    state = 'idle'
    error = ''
    frames = 0
    heard = false
  }
  function fail(message: string) {
    cancel()
    state = 'error'
    error = message
    return 0
  }
  function stop() {
    if (state === 'requesting') cancel()
    if (state === 'starting' || state === 'recording' || state === 'paused') {
      const lost = stream?.getAudioTracks().some(t => t.readyState !== 'live' || t.muted)
      if (lost && state !== 'paused') return fail('麦克风输入中断，未改写留言带。')
      if (!pcm || !heard) return fail('没有录到声音，请检查麦克风是否静音或换一个输入设备。')
      if (frames < rate * .2) return fail('录音太短，请等到开始录制后再说一句话。')
      try {
        const buffer = context.createBuffer(1, frames, rate)
        buffer.getChannelData(0).set(pcm.subarray(0, frames))
        release()
        save(buffer)
        state = 'done'
      } catch { return fail('无法生成回听音频，未改写留言带。') }
    }
    return frames / rate
  }

  // Wall time only detects a blocked reader. The displayed and playable
  // time is measured in real input samples, including across a manual pause.
  let lastPacket = 0
  let watch: (() => void) | undefined
  function pause(paused: boolean) {
    if (state === 'requesting') { pausedOnGrant = paused; return }
    if (!stream || !['starting', 'recording', 'paused'].includes(state)) return
    for (const track of stream.getAudioTracks()) track.enabled = !paused
    window.clearTimeout(timer)
    if (paused) {
      state = 'paused'
      level = 0
    } else {
      state = frames ? 'recording' : 'starting'
      lastPacket = performance.now()
      watch?.()
    }
  }

  function capture(input: MediaStream, track: MediaStreamTrack, signal: AbortSignal) {
    const interrupted = () => {
      if (!signal.aborted) fail('麦克风输入中断。请检查设备，再试一次。')
    }
    track.addEventListener('ended', interrupted, {signal})
    const receive: Chunk = (block, sampleRate) => {
      if (signal.aborted || state === 'paused' || !track.enabled || track.muted || !block.length) return
      if (!pcm) {
        if (!(sampleRate >= 8000 && sampleRate <= 96000)) return
        rate = sampleRate
        pcm = new Float32Array(limit * rate)
      } else if (rate !== sampleRate) return interrupted()
      state = 'recording'
      lastPacket = performance.now()
      let peak = 0
      for (let i = 0; i < block.length && frames < pcm.length; i++) {
        const value = Math.min(1, Math.max(-1, block[i] * gain))
        pcm[frames++] = value
        const magnitude = Math.abs(value)
        if (magnitude >= 1/32768) signalSamples++
        peak = Math.max(peak, magnitude)
      }
      level = Math.max(peak, level * .85)
      // Ignore a single device click or floating point residue. Count just
      // 2 ms above one 16-bit step over the entire take, never trim speech.
      heard = signalSamples >= rate * .002
      if (frames === pcm.length) stop()
    }

    // Never mix readers, request a second stream, or silently join together
    // segments separated by a dropout. Only switch before the first packet.
    const direct = openTrack(track)
    let onTrack = !!direct
    const fallback = () => {
      if (signal.aborted) return
      path?.abort()
      onTrack = false
      lastPacket = performance.now()
      const work = path = new AbortController()
      void useWorklet(input, work.signal, receive, interrupted).catch(interrupted)
    }
    watch = () => {
      if (signal.aborted || state === 'paused') return
      const grace = frames ? 2500 : onTrack ? 1200 : 2000
      const remaining = lastPacket + grace - performance.now()
      if (remaining <= 0) {
        if (frames) return interrupted()
        if (!onTrack) {
          fail(track.muted ? '麦克风输入已静音。请解除静音或更换输入设备。' :
            '已授权，但没有收到音频数据。请检查麦克风或更换输入设备。')
          return
        }
        fallback()
      }
      timer = window.setTimeout(watch!, Math.max(1, remaining > 0 ? remaining : 2000))
    }
    state = 'starting'
    if (pausedOnGrant) pause(true)
    lastPacket = performance.now()
    if (direct) {
      const source = path = new AbortController()
      const ended = () => {
        if (source.signal.aborted || signal.aborted) return
        if (frames) interrupted()
        else fallback()
      }
      void readTrack(direct, source.signal, receive).then(ended, ended)
    } else fallback()
    watch()
  }

  async function start(deviceId?: string, paused = false) {
    if (session) throw new Error('录音已经开始。')
    state = 'requesting'
    pausedOnGrant = paused
    signalSamples = 0
    attempted = true
    error = ''
    frames = 0
    heard = false
    const request = session = new AbortController()
    const {signal} = request
    const timeout = window.setTimeout(() => request.abort(new Error('录音授权超时，请重试。')), 20_000)
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('此页面无法使用麦克风，请使用本机站点或示例留言。')
      }
      const audio: MediaTrackConstraints = {channelCount: {ideal: 1}}
      if (deviceId) audio.deviceId = {exact: deviceId}
      const permission = navigator.mediaDevices.getUserMedia({audio}).then(result => {
        // A previous request can finish after a reset or after a later retry.
        if (signal.aborted) return silence(result)
        stream = result
      })
      await Promise.race([
        permission,
        new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once: true}))
      ])
      signal.throwIfAborted()
      const track = stream?.getAudioTracks().find(t => t.readyState === 'live')
      if (!stream || !track) throw new Error('录音设备不可用。')
      void refreshInputs()
      capture(stream, track, signal)
    } catch (reason) {
      if (request !== session) throw signal.reason
      void refreshInputs()
      const message = inputError(reason)
      fail(message)
      throw new Error(message)
    } finally {
      window.clearTimeout(timeout)
    }
  }

  return {
    start, pause, stop, cancel,
    setGain: (n: number) => { gain = unit(n) },
    read: () => ({state, error, seconds: frames / rate, level: performance.now()-lastPacket>250 ? 0 : level, heard, limit}),
    get inputs() { return inputs }
  }
}

function hiss(context: AudioContext) {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  const out = buffer.getChannelData(0)
  let seed = 7251, previous = 0
  for (let i = 0; i < out.length; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    const next = seed / 2147483648
    out[i] = next * .72 + previous * .28
    previous = next
  }
  return buffer
}

/** 所有时间单位为秒。load 可先调用，unlock 和 startRecording 由用户手势触发。 */
export function createAudio(tracks: Record<string, string>) {
  const context = new AudioContext()
  const master = context.createGain()
  master.connect(context.destination)
  const library = new Map<string, AudioBuffer>()
  const life = new AbortController()
  const {signal} = life
  let volume = 1, muted = false
  let loading: Promise<void> | undefined
  let noise: AudioBuffer | undefined

  async function unlock() {
    if (signal.aborted) return false
    try {
      if (context.state !== 'running') await context.resume()
      return context.state === 'running'
    } catch { return false }
  }

  async function decode(key: string, path: string) {
    if (!key || key === 'recording') throw new Error('无效的预置音轨名。')
    if (library.has(key)) return
    const url = new URL(path, location.href)
    const local = ['http:', 'https:', 'blob:'].includes(url.protocol) && url.origin === location.origin
    if (!local && !url.href.startsWith('data:audio/')) throw new Error('只允许本地音频。')
    const response = await fetch(url, {signal, redirect: 'error'})
    if (!response.ok) throw new Error('音轨加载失败 ' + key)
    const data = await context.decodeAudioData(await response.arrayBuffer())
    signal.throwIfAborted()
    library.set(key, data)
  }

  function load() {
    return loading ??= Promise.all(Object.entries(tracks).map(([key, path]) => decode(key, path)))
      .then(() => {}).catch(reason => { loading = undefined; throw reason })
  }

  function updateMaster() {
    master.gain.setTargetAtTime(muted ? 0 : volume * .86, context.currentTime, .01)
  }
  updateMaster()

  // 每次播放用新源，暂停保留带位。播放时间由音频时钟推进，独立于页面帧率。
  type Tape = {key: string, offset: number, started: number, voice?: AudioBufferSourceNode, ended: boolean}
  let tape: Tape | undefined
  const duration = (key: string) => library.get(key)?.duration ?? 0
  function transport() {
    const length = tape ? duration(tape.key) : 0
    const elapsed = tape?.voice ? context.currentTime - tape.started : 0
    const position = Math.min(length, (tape?.offset ?? 0) + elapsed)
    const ended = !!tape && (tape.ended || position >= length)
    return {key: tape?.key ?? null, position, duration: length, ended,
      playing: !!tape?.voice && !ended, paused: !!tape && !tape.voice && !ended}
  }

  function stop() {
    if (tape?.voice) {
      tape.voice.onended = null
      tape.voice.stop()
      tape.voice.disconnect()
    }
    tape = undefined
  }

  function play(key: string, offset = 0) {
    stop()
    const buffer = library.get(key)
    if (!buffer || !Number.isFinite(offset) || offset < 0 || offset >= buffer.duration) return false
    const voice = context.createBufferSource()
    voice.buffer = buffer
    voice.connect(master)
    voice.onended = () => {
      voice.disconnect()
      if (tape?.voice === voice) tape = {key, offset: buffer.duration, started: 0, ended: true}
    }
    tape = {key, offset, started: context.currentTime, voice, ended: false}
    voice.start(0, offset)
    return true
  }

  function pause() {
    if (!tape?.voice) return
    const {key} = tape
    const {position, ended} = transport()
    stop()
    tape = {key, offset: position, started: 0, ended}
  }

  function resume() {
    return !!tape && !tape.voice && !tape.ended && play(tape.key, tape.offset)
  }

  // 电台与噪声走两条增益通路。调台连续改增益，同台节目不会重新播放。
  function loop(buffer: AudioBuffer, offset: number) {
    const voice = context.createBufferSource(), channel = context.createGain()
    voice.buffer = buffer
    voice.loop = true
    channel.gain.value = 0
    voice.connect(channel).connect(master)
    const started = context.currentTime
    voice.start(0, offset)
    let level = 0
    function mix(n: number) {
      if (n === level) return
      level = n
      channel.gain.setTargetAtTime(n, context.currentTime, .018)
    }
    return {
      mix,
      position: () => (context.currentTime - started + offset) % buffer.duration,
      close() {
        mix(0)
        voice.onended = () => { voice.disconnect(); channel.disconnect() }
        voice.stop(context.currentTime + .09)
      }
    }
  }
  let program: ReturnType<typeof loop> | undefined, staticNoise: ReturnType<typeof loop> | undefined
  let tuned: string | null = null
  const offsets = new Map<string, number>()

  function station(key: string | null, clarity: number, staticLevel = 1 - clarity) {
    if (signal.aborted) return
    const buffer = key && key !== 'recording' ? library.get(key) : undefined
    if (!buffer) key = null
    if (key !== tuned) {
      if (program && tuned) {
        offsets.set(tuned, program.position())
        program.close()
      }
      tuned = key
      program = buffer && key ? loop(buffer, offsets.get(key) ?? 0) : undefined
    }
    program?.mix(unit(clarity))
    if (unit(staticLevel) > 0) {
      staticNoise ??= loop(noise ??= hiss(context), 0)
      staticNoise.mix(unit(staticLevel) * .14)
    } else if (staticNoise) {
      staticNoise.close()
      staticNoise = undefined
    }
  }

  const mic = createRecorder(context, buffer => {
    if (tape?.key === 'recording') stop()
    library.set('recording', buffer)
  }, signal)
  function clearRecording() {
    mic.cancel()
    if (tape?.key === 'recording') stop()
    library.delete('recording')
  }
  function reset() {
    stop()
    station(null, 0, 0)
    offsets.clear()
    clearRecording()
  }
  function dispose() {
    if (signal.aborted) return
    reset()
    life.abort()
    library.clear()
    noise = undefined
    master.disconnect()
    void context.close().catch(() => {})
  }
  window.addEventListener('pagehide', dispose, {signal})
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mic.read().state !== 'done') mic.cancel()
  }, {signal})

  return {
    load, unlock, play, stop, pause, resume, duration, station, reset, dispose, clearRecording,
    setVolume(value: number) {
      const next = unit(value)
      if (volume !== next) { volume = next; updateMaster() }
    },
    setMuted(value: boolean) {
      if (muted !== value) { muted = value; updateMaster() }
    },
    setMicGain: mic.setGain,
    get inputs() { return mic.inputs },
    async startRecording(deviceId?: string, paused = false) { signal.throwIfAborted(); await mic.start(deviceId, paused) },
    pauseRecording: mic.pause, stopRecording: mic.stop, cancelRecording: mic.cancel,
    get transport() { return transport() },
    get stationPosition() { return program?.position() ?? 0 },
    get recording() { return mic.read() }
  }
}
