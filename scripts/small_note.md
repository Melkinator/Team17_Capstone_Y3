# Repository scripts

The single-file CLI and batch command share [the offline detector](final_model/detect.py).
It comes from the research package?s final_model directory. The extraction step
is split so the CLI can export prepared samples without decoding twice. Both
commands read the same full-precision model. The external research folder is
an independent snapshot and is unnecessary at runtime.

```sh
python scripts/analyze_audio.py recording.wav --json --prepared-wav prepared.wav
python scripts/final_model/detect.py recordings --csv results.csv
```

### How to read the votes

The script averages channels, resamples to 16 kHz, trims quiet edges with a
30 dB cutoff, and preserves the amplitude scale. It then compares
three measurements with thresholds from [the frozen model](final_model/model.json), rounded below for display.

| Report field | What the current script measures | Votes AI when |
| --- | --- | --- |
| `lfcc1_std` | Standard deviation of the first LFCC across frames | ≥ 74.07 |
| `lfcc2_mean` | Mean of the second LFCC across frames | ≤ 53.74 |
| `mfcc6_std` | Standard deviation of the sixth MFCC across frames | ≥ 17.09 |

Two or three AI votes produce **Likely AI-generated**. Zero or one produces
**Human-like**. For example, 66.7% means two features voted AI. The percentage
does not establish the recording's origin.

### What the three measurements mean

A **frame** is a short slice of audio. For each frame, the script measures
how much energy falls into different frequency bands. It summarizes that
pattern with numbers called **cepstral coefficients**. Each coefficient
combines information from several bands. For example, the sixth coefficient
does not represent the sixth frequency band.

- **LFCC** stands for *linear-frequency cepstral coefficient*. The analysis
  uses evenly spaced frequency bands, giving equal spacing in hertz across
  the spectrum.
- **MFCC** stands for *mel-frequency cepstral coefficient*. The mel scale
  uses finer spacing at lower frequencies and wider spacing at higher ones
  to approximate how people perceive pitch differences.
- **Mean** is the arithmetic average. **Standard deviation** (`std`) measures
  how far values typically fall from their average. A larger standard
  deviation means more variation among the values being compared.

#### LFCC measurements

The script applies a Hann window and converts linear filter energies to
decibels before the cosine transform. Each column represents a frame.
The standard deviation of row 0 measures how much the first coefficient
varies over time. The mean of row 1 summarizes the second coefficient.

#### `mfcc6_std` — How much does one aspect of the sound change over time?

The script follows the sixth MFCC through every frame of the prepared clip.
This coefficient describes one aspect of the shape of the frequency spectrum.
A higher score means that aspect varies more over time. Changes in speech
sounds or background noise can both affect the score.

**Worked example.** Suppose the three values are 80, 60, and 18. The first
and third reach their AI thresholds. The second votes Human because 60 is
above 53.74. That gives two AI votes and a **Likely AI-generated** result.
The same vote count applies whether the values barely cross their thresholds
or exceed them by a wide margin.

### Browser comparison

The [browser analyzer](../apps/client/src/lib/audio-analysis.ts) also measures
coefficients across frames. Audio decoding and resampling
can affect agreement. The browser requires one second after trimming.
Neither prototype has a validated accuracy estimate.
