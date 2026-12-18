const SAMPLE_RATE = 16_000
const FRAME_LENGTH = 400
const FRAME_HOP = 160
const FFT_SIZE = 512
const FILTER_COUNT = 40
const CEPSTRAL_COUNT = 20
const EPSILON = 1e-10
const SILENCE_TRIM_DB = 30

const RULES = [
  {
    name: 'lfcc1_std',
    threshold: 74.07,
    operator: '>=' as const,
    direction: 'high' as const,
    coefficient: 1,
    filterbank: 'linear' as const,
    statistic: 'std' as const,
    auc: 0.9684,
  },
  {
    name: 'lfcc2_mean',
    threshold: 53.74,
    operator: '<=' as const,
    direction: 'low' as const,
    coefficient: 2,
    filterbank: 'linear' as const,
    statistic: 'mean' as const,
    auc: 0.9508,
  },
  {
    name: 'mfcc6_std',
    threshold: 17.09,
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

function frameCountFor(length: number): number {
  return Math.max(1, 1 + Math.ceil((length - FRAME_LENGTH) / FRAME_HOP))
}

function frameStart(frameIndex: number): number {
  return frameIndex * FRAME_HOP
}

function trimSilence(samples: Float32Array): Float32Array {
  if (samples.length === 0) {
    throw new Error('The audio file is empty.')
  }

  const frameCount = frameCountFor(samples.length)
  let peakRms = 0
  const frameRms = new Float64Array(frameCount)

  for (let frame = 0; frame < frameCount; frame += 1) {
    const start = frameStart(frame)
    let energy = 0
    for (let index = 0; index < FRAME_LENGTH; index += 1) {
      const sample = samples[start + index] ?? 0
      energy += sample * sample
    }
    const rms = Math.sqrt(energy / FRAME_LENGTH)
    frameRms[frame] = rms
    peakRms = Math.max(peakRms, rms)
  }

  if (peakRms === 0) {
    throw new Error('No non-silent audio was found in the file.')
  }

  const threshold = peakRms * 10 ** (-SILENCE_TRIM_DB / 20)
  let firstActive = 0
  while (firstActive < frameCount && frameRms[firstActive]! < threshold) {
    firstActive += 1
  }
  let lastActive = frameCount - 1
  while (lastActive >= firstActive && frameRms[lastActive]! < threshold) {
    lastActive -= 1
  }

  const start = frameStart(firstActive)
  const end = Math.min(frameStart(lastActive) + FRAME_LENGTH, samples.length)
  const trimmed = samples.slice(start, end)
  let peak = 0
  for (const sample of trimmed) peak = Math.max(peak, Math.abs(sample))
  if (peak === 0) throw new Error('No non-silent audio was found in the file.')
  return Float32Array.from(trimmed, (sample) => (sample / (peak + 1e-9)) * 0.9)
}

function hzToMel(frequency: number): number {
  return 2595 * Math.log10(1 + frequency / 700)
}

function melToHz(mel: number): number {
  return 700 * (10 ** (mel / 2595) - 1)
}

function createFilterbank(kind: 'linear' | 'mel'): Float64Array[] {
  const maxFrequency = SAMPLE_RATE / 2
  const low = kind === 'mel' ? hzToMel(0) : 0
  const high = kind === 'mel' ? hzToMel(maxFrequency) : maxFrequency
  const points = Array.from({ length: FILTER_COUNT + 2 }, (_, index) => {
    const scale = low + ((high - low) * index) / (FILTER_COUNT + 1)
    return kind === 'mel' ? melToHz(scale) : scale
  })

  return Array.from({ length: FILTER_COUNT }, (_, filterIndex) => {
    const left = points[filterIndex]!
    const center = points[filterIndex + 1]!
    const right = points[filterIndex + 2]!
    return Float64Array.from({ length: FFT_SIZE / 2 + 1 }, (_, bin) => {
      const frequency = (bin * SAMPLE_RATE) / FFT_SIZE
      const rising = (frequency - left) / Math.max(center - left, EPSILON)
      const falling = (right - frequency) / Math.max(right - center, EPSILON)
      return Math.max(0, Math.min(rising, falling))
    })
  })
}

const LINEAR_FILTERBANK = createFilterbank('linear')
const MEL_FILTERBANK = createFilterbank('mel')

function powerSpectrum(
  samples: Float32Array,
  start: number,
): Float64Array {
  const real = new Float64Array(FFT_SIZE)
  const imaginary = new Float64Array(FFT_SIZE)

  for (let index = 0; index < FRAME_LENGTH; index += 1) {
    const sample = samples[start + index] ?? 0
    const window = 0.54 - 0.46 * Math.cos((2 * Math.PI * index) / (FRAME_LENGTH - 1))
    real[index] = sample * window
  }

  for (let index = 1, reversed = 0; index < FFT_SIZE; index += 1) {
    let bit = FFT_SIZE >> 1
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

  for (let size = 2; size <= FFT_SIZE; size *= 2) {
    const halfSize = size / 2
    const angle = (-2 * Math.PI) / size
    for (let block = 0; block < FFT_SIZE; block += size) {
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
    { length: FFT_SIZE / 2 + 1 },
    (_, bin) => real[bin]! ** 2 + imaginary[bin]! ** 2,
  )
}

function getCepstralCoefficients(
  samples: Float32Array,
  start: number,
  filterbank: Float64Array[],
): Float64Array {
  const spectrum = powerSpectrum(samples, start)
  const logEnergies = filterbank.map((filter) => {
    let energy = 0
    for (let bin = 0; bin < spectrum.length; bin += 1) {
      energy += spectrum[bin]! * filter[bin]!
    }
    return Math.log(Math.max(energy, EPSILON))
  })

  return Float64Array.from({ length: CEPSTRAL_COUNT }, (_, coefficient) => {
    let sum = 0
    for (let filter = 0; filter < FILTER_COUNT; filter += 1) {
      sum +=
        logEnergies[filter]! *
        Math.cos((Math.PI / FILTER_COUNT) * (filter + 0.5) * coefficient)
    }
    const normalization =
      coefficient === 0
        ? Math.sqrt(1 / FILTER_COUNT)
        : Math.sqrt(2 / FILTER_COUNT)
    return sum * normalization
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

export function extractAudioFeatures(samples: Float32Array): AudioFeatureValues {
  const frameCount = frameCountFor(samples.length)
  const lfcc1Values = new Array<number>(frameCount)
  const lfcc2Values = new Array<number>(frameCount)
  const mfcc6Values = new Array<number>(frameCount)

  for (let frame = 0; frame < frameCount; frame += 1) {
    const start = frameStart(frame)
    const linear = getCepstralCoefficients(samples, start, LINEAR_FILTERBANK)
    const mel = getCepstralCoefficients(samples, start, MEL_FILTERBANK)
    lfcc1Values[frame] = linear[0]!
    lfcc2Values[frame] = linear[1]!
    mfcc6Values[frame] = mel[5]!
  }

  return {
    lfcc1_std: standardDeviation(lfcc1Values),
    lfcc2_mean: mean(lfcc2Values),
    mfcc6_std: standardDeviation(mfcc6Values),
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

export function analyzeAudioSamples(samples: Float32Array): AudioAnalysisReport {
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
      throw new Error(decoded.errors[0]?.message ?? 'The OGG audio is corrupted.')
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

export async function analyzeAudioFile(file: File): Promise<AudioAnalysisReport> {
  const context = new AudioContext()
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
