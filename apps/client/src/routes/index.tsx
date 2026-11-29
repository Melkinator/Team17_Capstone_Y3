import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  Check,
  ChevronRight,
  Download,
  FileAudio,
  FileText,
  History,
  Info,
  Menu,
  Mic,
  Search,
  Settings,
  Upload,
  UserRound,
  X,
} from 'lucide-react'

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
  file,
  audioPreviewUrl,
  onViewHistory,
  onAnalyzeAnother,
}: {
  file: File
  audioPreviewUrl: string | null
  onViewHistory: () => void
  onAnalyzeAnother: () => void
}) {
  return (
    <section className="tab-page container result-page">
      <div className="result-title-row">
        <div>
          <span className="eyebrow">Analysis complete</span>
          <h1>Your result</h1>
        </div>
        <button className="download-report-button" onClick={() => window.print()}>
          <Download size={15} /> Download PDF Report
        </button>
      </div>

      <div className="result-audio-card">
        <BrandMark large />
        <div className="result-audio-info">
          <small>Analyzed audio</small>
          <strong>{file.name}</strong>
        </div>
        <div className="result-waveform" aria-hidden="true">
          {[14,22,32,20,40,28,48,25,38,18,44,28,50,35,22,40,30,46,26,36,20,32].map((height, index) => (
            <span key={index} style={{ height }} />
          ))}
        </div>
        {audioPreviewUrl && (
          <audio controls src={audioPreviewUrl} aria-label={`Preview ${file.name}`}>
            Your browser does not support audio playback.
          </audio>
        )}
      </div>

      <section className="result-verdict-card" aria-labelledby="demo-verdict-title">
        <span className="result-kicker">Demo verdict</span>
        <h2 id="demo-verdict-title">Likely genuine voice</h2>
        <div className="result-divider" />
        <h3>Demo classification scores</h3>
        <div className="score-row">
          <div className="score-label"><span>Genuine voice</span><strong>94%</strong></div>
          <div className="score-track" role="meter" aria-label="Genuine voice demo score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={94}>
            <span className="score-genuine" />
          </div>
        </div>
        <div className="score-row">
          <div className="score-label"><span>AI-generated voice</span><strong>6%</strong></div>
          <div className="score-track" role="meter" aria-label="AI-generated voice demo score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={6}>
            <span className="score-ai" />
          </div>
        </div>
      </section>

      <section className="result-signals" aria-labelledby="why-result-title">
        <div className="result-signals-heading">
          <span>01</span>
          <div>
            <h2 id="why-result-title">Why this result?</h2>
            <p>Here are the main signals that influenced this demo verdict.</p>
          </div>
        </div>
        <div className="signal-card-list">
          <article className="signal-card">
            <span className="signal-number">01</span>
            <span className="signal-icon"><Mic size={18} /></span>
            <p>Natural pauses and small breathing sounds appear throughout the clip.</p>
          </article>
          <article className="signal-card">
            <span className="signal-number">02</span>
            <span className="signal-icon"><History size={18} /></span>
            <p>Pitch and speaking rhythm change in a way that is typical of human speech.</p>
          </article>
          <article className="signal-card">
            <span className="signal-number">03</span>
            <span className="signal-icon"><Search size={18} /></span>
            <p>We found very few of the smooth transitions often left by voice generators.</p>
          </article>
        </div>
      </section>

      <div className="result-disclaimer">
        <Info size={16} />
        <p><strong>This is a demo result.</strong> The verdict, scores, and signal explanations are placeholders; no audio model ran.</p>
      </div>

      <div className="result-actions">
        <button className="result-history-button" onClick={onViewHistory}>View History</button>
        <button className="result-another-button" onClick={onAnalyzeAnother}>
          <Upload size={15} /> Analyze Another Clip
        </button>
      </div>
    </section>
  )
}

function Home() {
  const [activeTab, setActiveTab] = useState<'home' | 'upload' | 'history'>('home')
  const [showResult, setShowResult] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null)
  const [analysisMessage, setAnalysisMessage] = useState('')
  const [fileError, setFileError] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [historyMessage, setHistoryMessage] = useState('')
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

  const handleAudioFile = (file: File | undefined) => {
    setAnalysisMessage('')
    setFileError('')
    if (!file) return
    if (fileInputRef.current) fileInputRef.current.value = ''

    if (!/\.(mp3|wav|m4a|ogg)$/i.test(file.name)) {
      setSelectedFile(null)
      clearAudioPreview()
      setFileError('Choose an MP3, WAV, M4A, or OGG audio file.')
      return
    }

    if (file.size > 25 * 1024 * 1024) {
      setSelectedFile(null)
      clearAudioPreview()
      setFileError('Your audio file must be 25 MB or smaller.')
      return
    }

    clearAudioPreview()
    const previewUrl = URL.createObjectURL(file)
    audioPreviewUrlRef.current = previewUrl
    setAudioPreviewUrl(previewUrl)
    setSelectedFile(file)
  }

  const startAnotherAnalysis = () => {
    clearAudioPreview()
    setSelectedFile(null)
    setAnalysisMessage('')
    setFileError('')
    setShowResult(false)
    setActiveTab('upload')
  }

  const recentAnalyses = [
    { name: 'interview_sample_01.mp3', result: 'Likely genuine', score: '92%', date: 'May 18, 2025 · 10:42 AM', status: 'genuine' },
    { name: 'voice_message_kh.wav', result: 'Likely AI-generated', score: '87%', date: 'May 16, 2025 · 3:18 PM', status: 'ai' },
    { name: 'radio_clip.wav', result: 'Uncertain', score: '61%', date: 'May 12, 2025 · 9:05 AM', status: 'uncertain' },
  ]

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
              onClick={() => setActiveTab(tab)}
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

        <button className="new-analysis" onClick={() => { setActiveTab('upload'); setSidebarOpen(false) }}>
          <Upload size={19} /> New analysis
        </button>
        <p className="sidebar-label">Recent analyses</p>
        <div className="sidebar-history">
          {recentAnalyses.slice(0, 3).map(({ name, result, score }) => (
            <button key={name} onClick={() => { setActiveTab('history'); setSidebarOpen(false) }}>
              <span className="history-icon"><FileAudio size={17} /></span>
              <span>
                <strong>{name}</strong>
                <small>{result} · {score}</small>
              </span>
            </button>
          ))}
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
            <span className="eyebrow">Voice authenticity, made clearer</span>
            <h1>Know what&apos;s real.<br /><em>Hear the<br />difference.</em></h1>
            <p>Check whether a Khmer voice clip is likely genuine or AI-generated, and understand the signals behind the result.</p>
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
          <button className="upload-card" onClick={() => setActiveTab('upload')}>
            <div className="upload-icon"><Upload size={29} /></div>
            <div>
              <h2>Analyze a voice clip</h2>
              <p>Upload an MP3, WAV, M4A, or OGG file to get a demo authenticity check.</p>
            </div>
            <span className="primary-action">Upload Audio <ChevronRight size={18} /></span>
          </button>
          <div className="trust-row">
            <span><Check size={17} /> Easy to understand</span>
            <span><Check size={17} /> Audio stays in your browser</span>
            <span><Check size={17} /> Demo result in seconds</span>
          </div>
        </section>
        </>}

        {activeTab === 'upload' && showResult && selectedFile ? (
          <ResultTemplate
            file={selectedFile}
            audioPreviewUrl={audioPreviewUrl}
            onViewHistory={() => {
              setShowResult(false)
              setActiveTab('history')
            }}
            onAnalyzeAnother={startAnotherAnalysis}
          />
        ) : activeTab === 'upload' && (
          <section className="tab-page container upload-page">
            <div className="tab-heading">
              <span className="eyebrow">Step 1 of 2</span>
              <h1>Upload your audio</h1>
              <p>Select a clear Khmer voice recording for the best demo result.</p>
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
              <p><strong>Your audio is private.</strong> This prototype keeps the selected file in your browser.</p>
            </div>
            <button
              className="primary-action analyze-button"
              disabled={!selectedFile}
              onClick={() => setShowResult(true)}
            >
              Analyze Audio <ChevronRight size={18} />
            </button>
            {analysisMessage && <p className="upload-note" role="status">{analysisMessage}</p>}
          </section>
        )}

        {activeTab === 'history' && (
          <section className="tab-page container history-page">
            <div className="history-title-row">
              <div className="tab-heading">
                <span className="eyebrow">Your workspace</span>
                <h1>Analysis history</h1>
                <p>Review your previous demo voice authenticity checks.</p>
              </div>
              <button className="history-new-analysis" onClick={() => setActiveTab('upload')}>
                <Upload size={15} /> New Analysis
              </button>
            </div>
            <div className="history-table">
              <div className="history-table-summary">
                <span><strong>{recentAnalyses.length}</strong> total analyses</span>
                <span className="demo-history-badge">Demo history</span>
              </div>
              <div className="history-table-scroll">
                <div role="table" aria-label="Audio analysis history">
                  <div role="rowgroup">
                    <div className="history-table-heading" role="row">
                      <span role="columnheader">Audio file</span>
                      <span role="columnheader">Analysis date</span>
                      <span role="columnheader">Verdict</span>
                      <span role="columnheader">Confidence</span>
                      <span role="columnheader" aria-label="Actions" />
                    </div>
                  </div>
                  <div role="rowgroup">
                    {recentAnalyses.map(({ name, result, score, date, status }) => (
                      <div className="history-table-row" role="row" key={name}>
                        <span className="history-file-cell" role="cell">
                          <span className="history-file-icon"><FileText size={16} /></span>
                          <strong>{name}</strong>
                        </span>
                        <span className="history-date-cell" role="cell">{date}</span>
                        <span role="cell"><span className={`verdict-badge verdict-${status}`}>{result}</span></span>
                        <strong className="history-confidence" role="cell">{score}</strong>
                        <span role="cell">
                          <button
                            className="history-detail-button"
                            onClick={() => setHistoryMessage('Detailed reports are not available in demo history yet.')}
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
            {historyMessage && <p className="history-message" role="status">{historyMessage}</p>}
          </section>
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
