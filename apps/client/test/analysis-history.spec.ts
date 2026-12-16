import { describe, expect, it } from 'vitest'
import {
  loadAnalysisHistory,
  MAX_ANALYSIS_HISTORY,
  saveAnalysisHistory,
  type AnalysisHistoryEntry,
} from '../src/lib/analysis-history'
import { classifyAudioFeatures } from '../src/lib/audio-analysis'

function createEntry(id: string): AnalysisHistoryEntry {
  return {
    id,
    fileName: `${id}.wav`,
    analyzedAt: '2026-12-16T12:00:00.000Z',
    report: classifyAudioFeatures({
      lfcc1_std: 80,
      lfcc2_mean: 60,
      mfcc6_std: 18,
    }),
  }
}

function createStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
}

describe('analysis history storage', () => {
  it('round-trips full analysis reports for history detail views', () => {
    const storage = createStorage()
    const entry = createEntry('session-1')

    saveAnalysisHistory([entry], storage)

    expect(loadAnalysisHistory(storage)).toEqual([entry])
  })

  it('keeps only the most recent 50 analyses', () => {
    const storage = createStorage()
    const entries = Array.from({ length: MAX_ANALYSIS_HISTORY + 2 }, (_, index) =>
      createEntry(`session-${index}`),
    )

    const saved = saveAnalysisHistory(entries, storage)

    expect(saved).toHaveLength(MAX_ANALYSIS_HISTORY)
    expect(loadAnalysisHistory(storage)).toEqual(entries.slice(0, MAX_ANALYSIS_HISTORY))
  })

  it('rejects malformed saved history instead of silently showing an empty list', () => {
    expect(() => loadAnalysisHistory({
      getItem: () => '{not json}',
    })).toThrow('Saved analysis history is corrupted')
  })
})
