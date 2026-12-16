import type {
  AudioAnalysisReport,
  AudioFeatureVote,
} from './audio-analysis'

export const ANALYSIS_HISTORY_STORAGE_KEY = 'khmer-voice.analysis-history.v1'
export const MAX_ANALYSIS_HISTORY = 50

export type AnalysisHistoryEntry = {
  id: string
  fileName: string
  analyzedAt: string
  report: AudioAnalysisReport
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFeatureVote(value: unknown): value is AudioFeatureVote {
  if (!isRecord(value)) return false
  return (
    (value.name === 'lfcc1_std' ||
      value.name === 'lfcc2_mean' ||
      value.name === 'mfcc6_std') &&
    typeof value.value === 'number' &&
    Number.isFinite(value.value) &&
    typeof value.threshold === 'number' &&
    Number.isFinite(value.threshold) &&
    (value.operator === '>=' || value.operator === '<=') &&
    (value.vote === 'AI' || value.vote === 'Human') &&
    typeof value.auc === 'number' &&
    Number.isFinite(value.auc)
  )
}

function isAnalysisReport(value: unknown): value is AudioAnalysisReport {
  if (!isRecord(value) || !Array.isArray(value.features)) return false
  if (!value.features.every(isFeatureVote) || value.features.length !== 3) {
    return false
  }
  if (
    typeof value.aiVotes !== 'number' ||
    !Number.isInteger(value.aiVotes) ||
    value.aiVotes < 0 ||
    value.aiVotes > 3 ||
    value.totalVotes !== 3 ||
    typeof value.aiFeatureVotePercentage !== 'number' ||
    !Number.isFinite(value.aiFeatureVotePercentage) ||
    (value.result !== 'Likely AI-generated' && value.result !== 'Human-like')
  ) {
    return false
  }

  const aiVotes = value.features.filter((feature) => feature.vote === 'AI').length
  return (
    aiVotes === value.aiVotes &&
    value.result === (aiVotes >= 2 ? 'Likely AI-generated' : 'Human-like') &&
    Math.abs(value.aiFeatureVotePercentage - (aiVotes / 3) * 100) < 0.001
  )
}

function isHistoryEntry(value: unknown): value is AnalysisHistoryEntry {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.fileName === 'string' &&
    value.fileName.length > 0 &&
    typeof value.analyzedAt === 'string' &&
    Number.isFinite(Date.parse(value.analyzedAt)) &&
    isAnalysisReport(value.report)
  )
}

export function parseAnalysisHistory(
  serialized: string | null,
): AnalysisHistoryEntry[] {
  if (serialized === null) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(serialized)
  } catch (error) {
    throw new Error('Saved analysis history is corrupted.', { cause: error })
  }

  if (!Array.isArray(parsed) || !parsed.every(isHistoryEntry)) {
    throw new Error('Saved analysis history has an invalid format.')
  }

  return parsed.slice(0, MAX_ANALYSIS_HISTORY)
}

export function loadAnalysisHistory(
  storage: Pick<Storage, 'getItem'>,
): AnalysisHistoryEntry[] {
  return parseAnalysisHistory(storage.getItem(ANALYSIS_HISTORY_STORAGE_KEY))
}

export function saveAnalysisHistory(
  entries: AnalysisHistoryEntry[],
  storage: Pick<Storage, 'setItem'>,
): AnalysisHistoryEntry[] {
  const recentEntries = entries.slice(0, MAX_ANALYSIS_HISTORY)
  storage.setItem(
    ANALYSIS_HISTORY_STORAGE_KEY,
    JSON.stringify(recentEntries),
  )
  return recentEntries
}
