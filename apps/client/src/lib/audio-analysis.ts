const SAMPLE_RATE = 16_000
const RULES = [
  {
    name: 'lfcc1_std',
    threshold: 74.06718444824219,
    operator: '>=' as const,
    direction: 'high' as const,
    coefficient: 1,
    filterbank: 'linear' as const,
    statistic: 'std' as const,
    auc: 0.9684,
  },
  {
    name: 'lfcc2_mean',
    threshold: 53.74476623535156,
    operator: '<=' as const,
    direction: 'low' as const,
    coefficient: 2,
    filterbank: 'linear' as const,
    statistic: 'mean' as const,
    auc: 0.9508,
  },
  {
    name: 'mfcc6_std',
    threshold: 17.088768005371094,
    operator: '>=' as const,
    direction: 'high' as const,
    coefficient: 6,
    filterbank: 'mel' as const,
    statistic: 'std' as const,
    auc: 0.9356,
  },
] as const

export type AudioFeatureVote = {
  name: (typeof RULES)[number]['name']
  value: number
  threshold: number
  operator: '>=' | '<='
  vote: 'AI' | 'Human'
  auc: number
}

export type AudioAnalysisReport = {
  features: AudioFeatureVote[]
  aiVotes: number
  totalVotes: number
  aiFeatureVotePercentage: number
  result: 'Likely AI-generated' | 'Human-like'
}

type AudioFeatureValues = Record<AudioFeatureVote['name'], number>

// librosa.effects.trim uses centered RMS frames and a 30 dB cutoff.
function trimSilence(samples: Float32Array) {
  const energies: number[] = []
  let peak = 0
  for (let center = 0; center <= samples.length; center += 512) {
    let energy = 0
    for (
      let i = Math.max(0, center - 1024);
      i < Math.min(samples.length, center + 1024);
      i++
    ) {
      energy += samples[i]! ** 2
    }
    energies.push(energy)
    peak = Math.max(peak, energy)
  }
  if (!peak) throw new Error('No non-silent audio detected.')
  const active = (energy: number) => energy > peak / 1000
  let last = energies.length - 1
  while (!active(energies[last]!)) last--
  const trimmed = samples.subarray(
    energies.findIndex(active) * 512,
    (last + 1) * 512,
  )
  if (trimmed.length < SAMPLE_RATE)
    throw new Error('At least one second of audio is required after trimming.')
  return trimmed
}

function powerSpectrum(
  samples: Float32Array,
  center: number,
  window: Float64Array,
  fftSize: number,
) {
  const real = new Float64Array(fftSize)
  const imaginary = new Float64Array(fftSize)
  for (let i = 0; i < window.length; i++) {
    real[i] = (samples[center + i - window.length / 2] ?? 0) * window[i]!
  }

  for (let index = 1, reversed = 0; index < fftSize; index += 1) {
    let bit = fftSize >> 1
    while ((reversed & bit) !== 0) {
      reversed ^= bit
      bit >>= 1
    }
    reversed ^= bit
    if (index < reversed) {
      ;[real[index], real[reversed]] = [real[reversed]!, real[index]!]
      ;[imaginary[index], imaginary[reversed]] = [
        imaginary[reversed]!,
        imaginary[index]!,
      ]
    }
  }

  for (let size = 2; size <= fftSize; size *= 2) {
    const halfSize = size / 2
    const angle = (-2 * Math.PI) / size
    for (let block = 0; block < fftSize; block += size) {
      for (let offset = 0; offset < halfSize; offset += 1) {
        const twiddleReal = Math.cos(angle * offset)
        const twiddleImaginary = Math.sin(angle * offset)
        const even = block + offset
        const odd = even + halfSize
        const productReal =
          twiddleReal * real[odd]! - twiddleImaginary * imaginary[odd]!
        const productImaginary =
          twiddleReal * imaginary[odd]! + twiddleImaginary * real[odd]!
        real[odd] = real[even]! - productReal
        imaginary[odd] = imaginary[even]! - productImaginary
        real[even] = real[even]! + productReal
        imaginary[even] = imaginary[even]! + productImaginary
      }
    }
  }

  return Float64Array.from(
    { length: fftSize / 2 + 1 },
    (_, bin) => real[bin]! ** 2 + imaginary[bin]! ** 2,
  )
}

// Slaney mel scale used by librosa, linear below 1 kHz.
function melEdge(fraction: number) {
  const step = Math.log(6.4) / 27
  const mel = fraction * (15 + Math.log(8) / step)
  return mel < 15 ? (mel * 1000) / 15 : 1000 * Math.exp(step * (mel - 15))
}

function cepstra(
  samples: Float32Array,
  kind: 'linear' | 'mel',
  orders: number[],
) {
  const mel = kind === 'mel'
  const size = mel ? 2048 : 512
  const width = mel ? 2048 : 400
  const hop = mel ? 512 : 160
  const count = mel ? 128 : 40
  const window = Float64Array.from(
    { length: width },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / width),
  )
  const edges = Array.from({ length: count + 2 }, (_, i) =>
    mel ? melEdge(i / (count + 1)) : (8000 * i) / (count + 1),
  )
  const filters = Array.from({ length: count }, (_, i) => {
    const l = edges[i]!,
      c = edges[i + 1]!,
      r = edges[i + 2]!
    const start = Math.ceil((l * size) / SAMPLE_RATE)
    const weights = Float64Array.from(
      { length: Math.ceil((r * size) / SAMPLE_RATE) - start },
      (_, j) => {
        const hz = ((start + j) * SAMPLE_RATE) / size
        return (
          Math.min((hz - l) / (c - l), (r - hz) / (r - c)) *
          (mel ? 2 / (r - l) : 1)
        )
      },
    )
    return { start, weights }
  })
  // power_to_db clips relative to the peak across the entire spectrogram.
  let peak = -Infinity
  const frames: Float64Array[] = []
  for (let center = 0; center <= samples.length; center += hop) {
    const spectrum = powerSpectrum(samples, center, window, size)
    frames.push(
      Float64Array.from(filters, ({ start, weights }) => {
        let energy = 0
        for (let j = 0; j < weights.length; j++)
          energy += weights[j]! * spectrum[start + j]!
        const db = 10 * Math.log10(Math.max(energy, 1e-10))
        peak = Math.max(peak, db)
        return db
      }),
    )
  }
  return orders.map((order) => {
    const basis = Float64Array.from(
      { length: count },
      (_, i) =>
        Math.sqrt((order === 0 ? 1 : 2) / count) *
        Math.cos((Math.PI * (i + 0.5) * order) / count),
    )
    return frames.map((frame) =>
      frame.reduce(
        (sum, db, i) => sum + Math.max(db, peak - 80) * basis[i]!,
        0,
      ),
    )
  })
}

function mean(values: number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length
}

function standardDeviation(values: number[]): number {
  const average = mean(values)
  return Math.sqrt(
    values.reduce((total, value) => total + (value - average) ** 2, 0) /
      values.length,
  )
}

export function extractAudioFeatures(
  samples: Float32Array,
): AudioFeatureValues {
  const linear = cepstra(samples, 'linear', [0, 1])
  const mel = cepstra(samples, 'mel', [5])
  return {
    lfcc1_std: standardDeviation(linear[0]!),
    lfcc2_mean: mean(linear[1]!),
    mfcc6_std: standardDeviation(mel[0]!),
  }
}

export function classifyAudioFeatures(
  values: AudioFeatureValues,
): AudioAnalysisReport {
  const features: AudioFeatureVote[] = RULES.map((rule) => {
    const value = values[rule.name]
    const isAi =
      rule.direction === 'high'
        ? value >= rule.threshold
        : value <= rule.threshold

    return {
      name: rule.name,
      value,
      threshold: rule.threshold,
      operator: rule.operator,
      vote: isAi ? 'AI' : 'Human',
      auc: rule.auc,
    }
  })
  const aiVotes = features.filter((feature) => feature.vote === 'AI').length

  return {
    features,
    aiVotes,
    totalVotes: features.length,
    aiFeatureVotePercentage: (aiVotes / features.length) * 100,
    result: aiVotes >= 2 ? 'Likely AI-generated' : 'Human-like',
  }
}

export function analyzeAudioSamples(
  samples: Float32Array,
): AudioAnalysisReport {
  const prepared = trimSilence(samples)
  return classifyAudioFeatures(extractAudioFeatures(prepared))
}

export type DecodedOggOpusAudio = {
  channelData: Float32Array[]
  samplesDecoded: number
  sampleRate: number
}

export async function decodeOggOpusFile(
  audioData: ArrayBuffer,
): Promise<DecodedOggOpusAudio> {
  const { OggOpusDecoder } = await import('ogg-opus-decoder')
  const decoder = new OggOpusDecoder()

  try {
    await decoder.ready
    const decoded = await decoder.decodeFile(new Uint8Array(audioData))
    if (decoded.errors.length > 0) {
      throw new Error(
        decoded.errors[0]?.message ?? 'The OGG audio is corrupted.',
      )
    }
    if (decoded.samplesDecoded === 0 || decoded.channelData.length === 0) {
      throw new Error('The OGG file contains no decodable audio.')
    }
    return decoded
  } finally {
    decoder.free()
  }
}

async function decodeOggOpus(
  audioData: ArrayBuffer,
  context: AudioContext,
): Promise<AudioBuffer> {
  const decoded = await decodeOggOpusFile(audioData)
  const audioBuffer = context.createBuffer(
    decoded.channelData.length,
    decoded.samplesDecoded,
    decoded.sampleRate,
  )
  decoded.channelData.forEach((channel, index) => {
    audioBuffer.getChannelData(index).set(channel)
  })
  return audioBuffer
}

export async function analyzeAudioFile(
  file: File,
): Promise<AudioAnalysisReport> {
  const context = new AudioContext({ sampleRate: SAMPLE_RATE })
  let decoded: AudioBuffer
  try {
    try {
      const audioData = await file.arrayBuffer()
      decoded = await context.decodeAudioData(audioData.slice(0))
    } catch (nativeDecodeError) {
      if (!file.name.toLowerCase().endsWith('.ogg')) {
        throw nativeDecodeError
      }

      try {
        decoded = await decodeOggOpus(await file.arrayBuffer(), context)
      } catch (opusDecodeError) {
        throw new Error(
          'This OGG file could not be decoded. OGG files may use unsupported codecs; try OGG/Vorbis, WAV, or MP3.',
          { cause: opusDecodeError },
        )
      }
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith('This OGG file could not be decoded.')
    ) {
      throw error
    }
    throw new Error(
      'This browser could not decode the audio. Try a WAV, MP3, or M4A file.',
      { cause: error },
    )
  } finally {
    await context.close()
  }

  if (!Number.isFinite(decoded.duration) || decoded.duration <= 0) {
    throw new Error('The audio file has no playable audio.')
  }

  const outputLength = Math.ceil(decoded.duration * SAMPLE_RATE)
  const resampler = new OfflineAudioContext(1, outputLength, SAMPLE_RATE)
  const source = resampler.createBufferSource()
  source.buffer = decoded
  source.connect(resampler.destination)
  source.start()
  const preparedAudio = await resampler.startRendering()
  return analyzeAudioSamples(preparedAudio.getChannelData(0))
}
