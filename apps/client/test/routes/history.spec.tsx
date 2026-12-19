import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { saveAnalysisHistory } from '../../src/lib/analysis-history'
import { classifyAudioFeatures } from '../../src/lib/audio-analysis'
import { Route } from '../../src/routes/index'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: 'a',
}))

afterEach(() => window.localStorage.clear())

it('shows the saved predictions and explains browser accuracy once above the table', () => {
  saveAnalysisHistory([60, 80].map((value) => ({
    id: String(value),
    fileName: `${value}.wav`,
    analyzedAt: '2026-12-16T12:00:00.000Z',
    report: classifyAudioFeatures({ lfcc1_std: value, lfcc2_mean: 60, mfcc6_std: 18 }),
  })), window.localStorage)

  const Home = Route.options.component!
  render(<Home />)
  fireEvent.click(screen.getByRole('tab', { name: 'History' }))
  const table = within(screen.getByRole('table', { name: 'Audio analysis history' }))
  expect(table.getByText('Human-like')).toBeTruthy()
  expect(table.getByText('Likely AI-generated')).toBeTruthy()
  expect(screen.queryAllByText(/unvalidated/i)).toHaveLength(0)
  expect(screen.getByText(/Browser accuracy/)).toBeTruthy()
})
