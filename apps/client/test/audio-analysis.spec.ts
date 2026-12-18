import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import {
  analyzeAudioSamples,
  classifyAudioFeatures,
  decodeOggOpusFile,
} from '../src/lib/audio-analysis'

describe('classifyAudioFeatures', () => {
  it('uses the inclusive thresholds and needs at least two AI votes', () => {
    const report = classifyAudioFeatures({
      lfcc1_std: 74.07,
      lfcc2_mean: 53.74,
      mfcc6_std: 17.08,
    })

    expect(report.features.map(({ vote }) => vote)).toEqual([
      'AI',
      'AI',
      'Human',
    ])
    expect(report.aiVotes).toBe(2)
    expect(report.aiFeatureVotePercentage).toBeCloseTo(66.7, 1)
    expect(report.result).toBe('Likely AI-generated')
  })

  it('classifies one AI vote as human-like without calling it a probability', () => {
    const report = classifyAudioFeatures({
      lfcc1_std: 60,
      lfcc2_mean: 65,
      mfcc6_std: 18,
    })

    expect(report.aiVotes).toBe(1)
    expect(report.aiFeatureVotePercentage).toBeCloseTo(33.3, 1)
    expect(report.result).toBe('Human-like')
  })
})

describe('analyzeAudioSamples', () => {
  it('rejects silence instead of returning a misleading classification', () => {
    expect(() => analyzeAudioSamples(new Float32Array(16_000))).toThrow(
      'No non-silent audio',
    )
  })

  it('matches the Python detector on a 16 kHz two-tone signal', () => {
    const samples = Float32Array.from(
      { length: 32000 },
      (_, i) =>
        0.2 * Math.sin(i * 0.14) +
        (i % 4000 < 1900 ? 0.1 * Math.sin(i * 0.36) : 0),
    )
    const report = analyzeAudioSamples(samples)
    const expected = [60.690962, 69.075463, 5.955079]
    report.features.forEach(({ value }, i) =>
      expect(value).toBeCloseTo(expected[i]!, 3),
    )
    expect(report.aiVotes).toBe(0)
  })

  it('extracts finite feature values from prepared PCM samples', () => {
    const sampleRate = 16_000
    const samples = Float32Array.from(
      { length: sampleRate },
      (_, index) => 0.25 * Math.sin((2 * Math.PI * 440 * index) / sampleRate),
    )

    const report = analyzeAudioSamples(samples)

    expect(report.features).toHaveLength(3)
    expect(report.features.every(({ value }) => Number.isFinite(value))).toBe(
      true,
    )
  })
})

describe('decodeOggOpusFile', () => {
  it('decodes Opus audio stored in an OGG container', async () => {
    const encoded = await readFile('test/fixtures/short-opus.ogg')
    const audioData = new ArrayBuffer(encoded.byteLength)
    new Uint8Array(audioData).set(encoded)

    const decoded = await decodeOggOpusFile(audioData)

    expect(decoded.sampleRate).toBe(48_000)
    expect(decoded.samplesDecoded).toBeGreaterThan(0)
    expect(decoded.channelData.length).toBeGreaterThan(0)
    expect(decoded.channelData[0]?.some((sample) => sample !== 0)).toBe(true)
  })
})
