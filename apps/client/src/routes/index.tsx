import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  Check,
  ChevronRight,
  Download,
  FileAudio,
  FileText,
  Info,
  Menu,
  Mic,
  Settings,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import {
  analyzeAudioFile,
  type AudioAnalysisReport,
} from '../lib/audio-analysis'
import {
  loadAnalysisHistory,
  MAX_ANALYSIS_HISTORY,
  saveAnalysisHistory,
  type AnalysisHistoryEntry,
} from '../lib/analysis-history'

export const Route = createFileRoute('/')({
  component: Home,
})

function BrandMark({ large = false }: { large?: boolean }) {
  return (
    <div className={`brand-mark${large ? ' brand-mark-large' : ''}`} aria-label="Khmer Voice microphone logo">
      <Mic aria-hidden="true" />
      {large && <span className="brand-wave" aria-hidden="true"><i /><i /><i /><i /><i /></span>}
    </div>
  )
}

function ResultTemplate({
  fileName,
  audioPreviewUrl,
  report,
  onViewHistory,
  onViewHistoryLabel = 'View History',
  onAnalyzeAnother,
  storageWarning,
}: {
  fileName: string
  audioPreviewUrl: string | null
  report: AudioAnalysisReport
  onViewHistory: () => void
  onViewHistoryLabel?: string
  onAnalyzeAnother: () => void
  storageWarning?: string
}) {
  function openPage(navigate: () => void) {
    navigate()
    requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLElement>('#main-panel h1')
      if (heading) {
        heading.tabIndex = -1
        heading.focus({ preventScroll: true })
      }
      window.scrollTo({
        top: 0,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    })
  }

  return (
    <section className="tab-page container result-page">
      <div className="result-title-row">
        <div>
          <span className="eyebrow">Voice analysis</span>
          <h1>Analysis results</h1>
        </div>
        <button className="download-report-button" onClick={() => window.print()}>
          <Download size={15} /> Download PDF Report
        </button>
      </div>

      <div className="result-audio-card">
        <BrandMark large />
        <div className="result-audio-info">
          <small>Analyzed audio</small>
          <strong>{fileName}</strong>
        </div>
        <div className="result-waveform" aria-hidden="true">
          {[14,22,32,20,40,28,48,25,38,18,44,28,50,35,22,40,30,46,26,36,20,32].map((height, index) => (
            <span key={index} style={{ height }} />
          ))}
        </div>
        {audioPreviewUrl && (
          <audio controls src={audioPreviewUrl} aria-label={`Preview ${fileName}`}>
            Your browser does not support audio playback.
          </audio>
        )}
        {!audioPreviewUrl && (
          <small className="result-audio-not-stored">Audio isn&apos;t stored in history</small>
        )}
      </div>

      <section className="result-verdict-card" aria-labelledby="analysis-verdict-title">
        <span className="result-kicker">Estimated result</span>
        <h2 id="analysis-verdict-title">{report.result}</h2>
        <p className="result-provisional-output">
          This estimate is based on three audio features. It can’t confirm how the recording was made.
        </p>
        <div className="result-divider" />
        <h3>Share of features that voted AI</h3>
        <p className="result-vote-share">
          {report.aiFeatureVotePercentage.toFixed(1)}%
          <span>({report.aiVotes} of {report.totalVotes} features voted AI)</span>
        </p>
        <p className="result-provisional-output">
          Even 100% means only that all three features voted AI. It doesn’t mean the detector is certain.
        </p>
      </section>

      <section className="result-signals" aria-labelledby="why-result-title">
        <div className="result-signals-heading">
          <span>01</span>
          <div>
            <h2 id="why-result-title">Feature votes</h2>
            <p>Each measured value is compared with its AI threshold.</p>
          </div>
        </div>
        <div className="signal-card-list">
          {report.features.map((feature, index) => (
          <article className={`signal-card signal-card-${feature.vote.toLowerCase()}`} key={feature.name}>
            <span className="signal-number">{String(index + 1).padStart(2, '0')}</span>
            <span className="feature-vote-badge">{feature.vote} vote</span>
            <strong className="feature-name">{feature.name}</strong>
            <p>
              Value: {feature.value.toFixed(4)}<br />
              AI threshold: {feature.operator === '>=' ? '≥' : '≤'} {feature.threshold.toFixed(4)}<br />
              AUC: {feature.auc.toFixed(4)}
            </p>
          </article>
          ))}
        </div>
        <p className="result-explanation">
          Two or more AI votes give a “Likely AI-generated” result. Zero or one gives a “Human-like” result.
        </p>
      </section>

      <div className="result-disclaimer">
        <Info size={16} />
        <p>
          <strong>The detector’s accuracy in this browser hasn’t been validated.</strong>
          {' '}Use other evidence before drawing conclusions about a recording.
          Audio is analyzed locally in this browser.
        </p>
      </div>

      <div className="result-actions">
        <button className="result-history-button" onClick={() => openPage(onViewHistory)}>{onViewHistoryLabel}</button>
        <button className="result-another-button" onClick={() => openPage(onAnalyzeAnother)}>
          <Upload size={15} /> Analyze Another Clip
        </button>
      </div>
      {storageWarning && <p className="history-message" role="alert">{storageWarning}</p>}
    </section>
  )
}

function Home() {
  const [activeTab, setActiveTab] = useState<'home' | 'upload' | 'history'>('home')
  const [showResult, setShowResult] = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [analysisReport, setAnalysisReport] = useState<AudioAnalysisReport | null>(null)
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null)
  const [analysisError, setAnalysisError] = useState('')
  const [fileError, setFileError] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [analysisHistory, setAnalysisHistory] = useState<AnalysisHistoryEntry[]>([])
  const [selectedHistoryEntry, setSelectedHistoryEntry] =
    useState<AnalysisHistoryEntry | null>(null)
  const [historyError, setHistoryError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const audioPreviewUrlRef = useRef<string | null>(null)

  const clearAudioPreview = () => {
    if (audioPreviewUrlRef.current) {
      URL.revokeObjectURL(audioPreviewUrlRef.current)
      audioPreviewUrlRef.current = null
    }
    setAudioPreviewUrl(null)
  }

  useEffect(() => () => {
    if (audioPreviewUrlRef.current) URL.revokeObjectURL(audioPreviewUrlRef.current)
  }, [])

  useEffect(() => {
    try {
      setAnalysisHistory(loadAnalysisHistory(window.localStorage))
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : 'Could not load saved analysis history.',
      )
    }
  }, [])

  const handleAudioFile = (file: File | undefined) => {
    setAnalysisError('')
    setFileError('')
    if (!file) return
    if (fileInputRef.current) fileInputRef.current.value = ''

    if (!/\.(mp3|wav|m4a|ogg)$/i.test(file.name)) {
      setSelectedFile(null)
      setAnalysisReport(null)
      clearAudioPreview()
      setFileError('Choose an MP3, WAV, M4A, or OGG audio file.')
      return
    }

    if (file.size > 25 * 1024 * 1024) {
      setSelectedFile(null)
      setAnalysisReport(null)
      clearAudioPreview()
      setFileError('Your audio file must be 25 MB or smaller.')
      return
    }

    clearAudioPreview()
    const previewUrl = URL.createObjectURL(file)
    audioPreviewUrlRef.current = previewUrl
    setAudioPreviewUrl(previewUrl)
    setSelectedFile(file)
    setAnalysisReport(null)
  }

  const analyzeSelectedAudio = async () => {
    if (!selectedFile || isAnalyzing) return

    setIsAnalyzing(true)
    setAnalysisError('')
    try {
      const report = await analyzeAudioFile(selectedFile)
      setAnalysisReport(report)
      setShowResult(true)
      const entry: AnalysisHistoryEntry = {
        id: crypto.randomUUID(),
        fileName: selectedFile.name,
        analyzedAt: new Date().toISOString(),
        report,
      }
      const updatedHistory = [entry, ...analysisHistory].slice(
        0,
        MAX_ANALYSIS_HISTORY,
      )
      setAnalysisHistory(updatedHistory)
      try {
        const savedHistory = saveAnalysisHistory(
          updatedHistory,
          window.localStorage,
        )
        setAnalysisHistory(savedHistory)
        setHistoryError('')
      } catch (error) {
        setHistoryError(
          error instanceof Error
            ? `Analysis completed, but history could not be saved: ${error.message}`
            : 'Analysis completed, but history could not be saved.',
        )
      }
    } catch (error) {
      setAnalysisError(
        error instanceof Error
          ? error.message
          : 'Audio analysis failed. Please try another file.',
      )
    } finally {
      setIsAnalyzing(false)
    }
  }

  const startAnotherAnalysis = () => {
    clearAudioPreview()
    setSelectedFile(null)
    setAnalysisReport(null)
    setAnalysisError('')
    setFileError('')
    setSelectedHistoryEntry(null)
    setShowResult(false)
    setActiveTab('upload')
  }

  return (
    <div className="khmer-app">
      <header className="topbar">
        <div className="brand-group">
          <button className="menu-button" aria-label="Open history menu" onClick={() => setSidebarOpen(true)}>
            <Menu size={24} />
          </button>

          <Link to="/" className="wordmark" aria-label="Go to home" onClick={() => setActiveTab('home')}>
            <BrandMark />
            <span>
              <strong>Khmer Voice</strong>
              <small>Clone Detection</small>
            </span>
          </Link>
        </div>

        <nav className="main-nav" aria-label="Main navigation" role="tablist">
          {(['home', 'upload', 'history'] as const).map((tab) => (
            <button
              key={tab}
              id={`tab-${tab}`}
              className={activeTab === tab ? 'active' : ''}
              role="tab"
              aria-selected={activeTab === tab}
              aria-controls="main-panel"
              onClick={() => {
                setActiveTab(tab)
                if (tab === 'history') setSelectedHistoryEntry(null)
              }}
            >
              {tab[0].toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </nav>

        <button className="profile-button" aria-label="Profile">
          <UserRound size={19} />
        </button>
      </header>

      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar${sidebarOpen ? ' sidebar-open' : ''}`} aria-hidden={!sidebarOpen}>
        <div className="sidebar-header">
          <div className="wordmark">
            <BrandMark />
            <span>
              <strong>Khmer Voice</strong>
              <small>Detection history</small>
            </span>
          </div>
          <button className="icon-button" aria-label="Close menu" onClick={() => setSidebarOpen(false)}>
            <X size={20} />
          </button>
        </div>

        <button className="new-analysis" onClick={() => { startAnotherAnalysis(); setSidebarOpen(false) }}>
          <Upload size={19} /> New analysis
        </button>
        <p className="sidebar-label">Recent analyses</p>
        <div className="sidebar-history">
          {analysisHistory.slice(0, 3).map((entry) => (
            <button
              key={entry.id}
              onClick={() => {
                setSelectedHistoryEntry(entry)
                setActiveTab('history')
                setSidebarOpen(false)
              }}
            >
              <span className="history-icon"><FileAudio size={17} /></span>
              <span>
                <strong>{entry.fileName}</strong>
                <small>{entry.report.result} · {entry.report.aiVotes}/{entry.report.totalVotes} AI votes</small>
              </span>
            </button>
          ))}
          {analysisHistory.length === 0 && (
            <small className="sidebar-history-empty">No saved analyses yet</small>
          )}
        </div>
        <div className="sidebar-footer">
          <button><UserRound size={19} /> Profile</button>
          <button><Settings size={19} /> Settings</button>
        </div>
      </aside>

      <main id="main-panel" role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
        {activeTab === 'home' && <>
        <section className="hero container">
          <div className="hero-copy">
            <span className="eyebrow">Khmer voice feature screening</span>
            <h1>Explore voice<br /><em>feature<br />analysis.</em></h1>
            <p>Measure three audio features and see how they compare with the guide&apos;s thresholds. These unvalidated prototype results are not a reliable AI-voice detector.</p>
            <p className="khmer" lang="km">ផ្ទៀងផ្ទាត់សំឡេងខ្មែររបស់អ្នកដោយងាយស្រួល និងច្បាស់លាស់។</p>
          </div>

          <div className="hero-visual" aria-hidden="true">
            <div className="visual-orbit orbit-one" />
            <div className="visual-orbit orbit-two" />
            <div className="logo-disc"><BrandMark large /></div>
            {[0, 1].map((tag) => (
              <div className={`sound-tag sound-tag-${tag === 0 ? 'one' : 'two'}`} key={tag}>
                <div className="waveform waveform-compact">
                  {[9.9,16.5,24.2,14.3,28.6,18.7,34.1,20.9,26.4,13.2,30.8,17.6,35.2,23.1,15.4,27.5,19.8,31.9,17.6,25.3,12.1,22,15.4,9.9].map((height, index) => (
                    <span key={index} style={{ height }} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="container home-upload">
          <button className="upload-card" onClick={startAnotherAnalysis}>
            <div className="upload-icon"><Upload size={29} /></div>
            <div>
              <h2>Analyze a voice clip</h2>
              <p>Measure three audio features locally. The guide&apos;s thresholds are not calibrated to this browser implementation.</p>
            </div>
            <span className="primary-action">Upload Audio <ChevronRight size={18} /></span>
          </button>
          <div className="trust-row">
            <span><Check size={17} /> Easy to understand</span>
            <span><Check size={17} /> Audio stays in your browser</span>
            <span><Check size={17} /> Three measured feature votes</span>
          </div>
        </section>
        </>}

        {activeTab === 'upload' && showResult && selectedFile && analysisReport ? (
          <ResultTemplate
            fileName={selectedFile.name}
            audioPreviewUrl={audioPreviewUrl}
            report={analysisReport}
            onViewHistory={() => {
              setShowResult(false)
              setSelectedHistoryEntry(null)
              setActiveTab('history')
            }}
            onAnalyzeAnother={startAnotherAnalysis}
            storageWarning={historyError || undefined}
          />
        ) : activeTab === 'upload' && (
          <section className="tab-page container upload-page">
            <div className="tab-heading">
              <span className="eyebrow">Step 1 of 2</span>
              <h1>Upload your audio</h1>
              <p>Select a recording to view feature measurements and provisional votes. The current thresholds are unvalidated for this implementation.</p>
            </div>
            <input
              ref={fileInputRef}
              className="hidden"
              type="file"
              accept=".mp3,.wav,.m4a,.ogg"
              aria-label="Choose an audio file"
              onChange={(event) => handleAudioFile(event.currentTarget.files?.[0])}
            />
            {selectedFile ? (
              <div className="selected-audio-card">
                <div className="selected-audio-heading">
                  <div className="selected-audio-info">
                    <span className="history-file-icon"><FileText size={17} /></span>
                    <span>
                      <strong>{selectedFile.name}</strong>
                      <small>{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Audio preview ready</small>
                    </span>
                  </div>
                  <button className="change-audio-button" onClick={() => fileInputRef.current?.click()}>
                    Change
                  </button>
                </div>
                <div className="audio-preview-row">
                  <div className="audio-waveform" aria-hidden="true">
                    {[14, 24, 34, 20, 42, 30, 48, 25, 38, 18, 44, 28, 50, 35, 22, 40, 30, 46, 26, 36, 20, 32, 24, 14].map((height, index) => (
                      <span key={index} style={{ height }} />
                    ))}
                  </div>
                  {audioPreviewUrl && (
                    <audio controls src={audioPreviewUrl} aria-label={`Preview ${selectedFile.name}`}>
                      Your browser does not support audio playback.
                    </audio>
                  )}
                </div>
              </div>
            ) : (
              <div
                className={`upload-dropzone${isDragging ? ' is-dragging' : ''}${fileError ? ' has-error' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setIsDragging(false)
                  handleAudioFile(event.dataTransfer.files[0])
                }}
              >
                <div className="upload-icon"><Upload size={29} /></div>
                <h2>Drop your audio file here</h2>
                <p>or choose a file from your device</p>
                <button className="choose-file-button" onClick={() => fileInputRef.current?.click()}>
                  Choose File
                </button>
                <small>MP3, WAV, M4A, or OGG · Max 25 MB</small>
                {fileError && <p className="upload-error" role="alert">{fileError}</p>}
              </div>
            )}
            <div className="upload-privacy">
              <Info size={15} />
              <p><strong>Your audio stays private.</strong> Analysis happens locally in this browser.</p>
            </div>
            <button
              className="primary-action analyze-button"
              disabled={!selectedFile || isAnalyzing}
              onClick={() => void analyzeSelectedAudio()}
            >
              {isAnalyzing ? 'Analyzing audio…' : 'Analyze Audio'}
              {!isAnalyzing && <ChevronRight size={18} />}
            </button>
            {analysisError && <p className="upload-error analysis-error" role="alert">{analysisError}</p>}
          </section>
        )}

        {activeTab === 'history' && (
          selectedHistoryEntry ? (
            <ResultTemplate
              fileName={selectedHistoryEntry.fileName}
              audioPreviewUrl={null}
              report={selectedHistoryEntry.report}
              onViewHistory={() => setSelectedHistoryEntry(null)}
              onViewHistoryLabel="Back to History"
              onAnalyzeAnother={startAnotherAnalysis}
              storageWarning={historyError || undefined}
            />
          ) : (
          <section className="tab-page container history-page">
            <div className="history-title-row">
              <div className="tab-heading">
                <span className="eyebrow">Saved in this browser</span>
                <h1>Analysis history</h1>
                <p>Browser accuracy hasn’t been verified. Only results are saved, not audio files.</p>
              </div>
              <button
                className="history-new-analysis"
                onClick={startAnotherAnalysis}
              >
                <Upload size={15} /> New Analysis
              </button>
            </div>
            <div className="history-table">
              <div className="history-table-summary">
                <span><strong>{analysisHistory.length}</strong> saved analyses</span>
                <span className="demo-history-badge">Stored locally</span>
              </div>
              <div className="history-table-scroll">
                <div role="table" aria-label="Audio analysis history">
                  <div role="rowgroup">
                    <div className="history-table-heading" role="row">
                      <span role="columnheader">Audio file</span>
                      <span role="columnheader">Analysis date</span>
                      <span role="columnheader">Prediction</span>
                      <span role="columnheader">AI feature votes</span>
                      <span role="columnheader" aria-label="Actions" />
                    </div>
                  </div>
                  <div role="rowgroup">
                    {analysisHistory.map((entry) => (
                      <div className="history-table-row" role="row" key={entry.id}>
                        <span className="history-file-cell" role="cell">
                          <span className="history-file-icon"><FileText size={16} /></span>
                          <strong>{entry.fileName}</strong>
                        </span>
                        <span className="history-date-cell" role="cell">
                          {new Date(entry.analyzedAt).toLocaleString()}
                        </span>
                        <span role="cell">
                          <span className={`verdict-badge ${entry.report.result === 'Human-like' ? 'verdict-genuine' : 'verdict-ai'}`}>
                            {entry.report.result}
                          </span>
                        </span>
                        <strong className="history-confidence" role="cell">
                          {entry.report.aiVotes}/{entry.report.totalVotes}
                          {' '}({entry.report.aiFeatureVotePercentage.toFixed(1)}%)
                        </strong>
                        <span role="cell">
                          <button
                            className="history-detail-button"
                            onClick={() => setSelectedHistoryEntry(entry)}
                          >
                            View Details <ChevronRight size={14} />
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            {analysisHistory.length === 0 && (
              <p className="history-empty">No saved analyses yet. Analyze an audio file to add it here.</p>
            )}
            {historyError && <p className="history-message" role="alert">{historyError}</p>}
          </section>
          )
        )}
      </main>

      <footer>
        <div className="container">
          <span>Khmer Voice Clone Detection</span>
          <span>Research prototype · 2025</span>
        </div>
      </footer>
    </div>
  )
}

export default Home
