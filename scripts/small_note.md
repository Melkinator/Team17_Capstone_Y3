# Repository scripts

### How to read the votes

The script averages channels, resamples to 16 kHz, trims quiet edges with a
30 dB cutoff, and normalizes the peak to approximately 0.9. It then compares
three measurements with thresholds defined in `FEATURE_RULES`.

| Report field | What the current script measures | Votes AI when |
| --- | --- | --- |
| `lfcc1_std` | Standard deviation across 20 LFCCs in the first frame | ≥ 74.07 |
| `lfcc2_mean` | Mean across 20 LFCCs in the second frame | ≤ 53.74 |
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

#### `lfcc1_std` — How different are the coefficients at the start?

The script takes the first 25 milliseconds after trimming and calculates the
standard deviation of its 20 LFCC values. A high score means those numbers
are spread far apart within that single frame. A low score means they cluster
closer together. This measurement cannot tell you how much the voice changes
over the rest of the recording.

#### `lfcc2_mean` — What is the average in the next frame?

The second frame starts 10 milliseconds after the first and covers roughly
10 to 35 milliseconds of the trimmed clip. The script adds its 20 LFCC values
and divides by 20. Positive and negative values can cancel out, so a low
average can occur even when individual values are large. This is the only
rule where a lower value favors an AI vote.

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

### Why the website can disagree

The [browser analyzer](../apps/client/src/lib/audio-analysis.ts) measures the
first and second linear-frequency cepstral coefficients (LFCCs) across time.
The Python matrix has one row per frame. Selecting `lfcc[0]` and `lfcc[1]`
therefore selects frames, even though the field names suggest coefficients.
Clips with only one frame cannot supply the second row.

Python also uses a Hamming window and natural logarithms for LFCCs, while
the browser uses a Hann window and decibels. Their preprocessing and threshold
precision differ too. Avoid using this script as a reference for browser parity.

