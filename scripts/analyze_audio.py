#!/usr/bin/env python3
"""Analyze an audio file using the Khmer AI voice detection guide."""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any

import librosa
import numpy as np
import soundfile as sf
from scipy.fft import dct
from scipy.signal import resample_poly

TARGET_SAMPLE_RATE = 16_000
FRAME_LENGTH = 400
FRAME_HOP = 160
FFT_SIZE = 512
FILTER_COUNT = 26
SILENCE_TRIM_DB = 30.0
EPSILON = 1e-10

FEATURE_RULES = (
    {
        "name": "lfcc1_std",
        "auc": 0.9684,
        "threshold": 74.07,
        "operator": ">=",
        "direction": "high",
        "coefficient": 1,
        "filterbank": "linear",
        "statistic": "std",
    },
    {
        "name": "lfcc2_mean",
        "auc": 0.9508,
        "threshold": 53.74,
        "operator": "<=",
        "direction": "low",
        "coefficient": 2,
        "filterbank": "linear",
        "statistic": "mean",
    },
    {
        "name": "mfcc6_std",
        "auc": 0.9356,
        "threshold": 17.09,
        "operator": ">=",
        "direction": "high",
        "coefficient": 6,
        "filterbank": "mel",
        "statistic": "std",
    },
)


def _frame_audio(audio: np.ndarray) -> np.ndarray:
    if audio.size < FRAME_LENGTH:
        audio = np.pad(audio, (0, FRAME_LENGTH - audio.size))
    frame_count = 1 + math.ceil((audio.size - FRAME_LENGTH) / FRAME_HOP)
    padded_size = (frame_count - 1) * FRAME_HOP + FRAME_LENGTH
    if padded_size > audio.size:
        audio = np.pad(audio, (0, padded_size - audio.size))
    starts = np.arange(frame_count) * FRAME_HOP
    return np.stack([audio[start : start + FRAME_LENGTH] for start in starts])


def prepare_audio(audio: np.ndarray, sample_rate: int) -> np.ndarray:
    """Convert to 16 kHz mono, trim quiet edges, and normalize like the notebook."""
    if sample_rate <= 0:
        raise ValueError("The audio sample rate must be greater than zero.")
    if audio.size == 0:
        raise ValueError("The audio file is empty.")
    if not np.isfinite(audio).all():
        raise ValueError("The audio contains non-finite sample values.")

    if audio.ndim == 2:
        audio = audio.mean(axis=1)
    elif audio.ndim != 1:
        raise ValueError("Expected mono or multi-channel audio samples.")

    if sample_rate != TARGET_SAMPLE_RATE:
        divisor = math.gcd(sample_rate, TARGET_SAMPLE_RATE)
        audio = resample_poly(
            audio,
            TARGET_SAMPLE_RATE // divisor,
            sample_rate // divisor,
        )

    frames = _frame_audio(audio)
    frame_rms = np.sqrt(np.mean(frames**2, axis=1))
    peak_rms = float(frame_rms.max(initial=0.0))
    if peak_rms == 0:
        raise ValueError("No non-silent audio was found in the file.")

    active_frames = np.flatnonzero(
        frame_rms >= peak_rms * (10 ** (-SILENCE_TRIM_DB / 20))
    )
    start = int(active_frames[0] * FRAME_HOP)
    end = min(int(active_frames[-1] * FRAME_HOP + FRAME_LENGTH), audio.size)
    trimmed = audio[start:end]
    peak = float(np.max(np.abs(trimmed)))
    return trimmed / (peak + 1e-9) * 0.9


def extract_features(audio: np.ndarray) -> dict[str, float]:
    """Extract the three features using the attached notebook pipeline."""
    frames = _frame_audio(audio)
    windowed_frames = frames * np.hamming(FRAME_LENGTH)
    power_spectrum = np.abs(np.fft.rfft(windowed_frames, n=FFT_SIZE, axis=1)) ** 2
    frequencies = np.fft.rfftfreq(FFT_SIZE, d=1 / TARGET_SAMPLE_RATE)
    points = np.linspace(0.0, TARGET_SAMPLE_RATE / 2, 42)
    filters = np.zeros((40, frequencies.size))
    for index in range(40):
        left, center, right = points[index:index + 3]
        rising = (frequencies - left) / max(center - left, EPSILON)
        falling = (right - frequencies) / max(right - center, EPSILON)
        filters[index] = np.maximum(0.0, np.minimum(rising, falling))
    log_energies = np.log(np.maximum(power_spectrum @ filters.T, EPSILON))
    lfcc = dct(log_energies, type=2, axis=1, norm="ortho")[:, :20]
    mfcc = librosa.feature.mfcc(y=audio, sr=TARGET_SAMPLE_RATE, n_mfcc=20)
    return {
        "lfcc1_std": float(np.std(lfcc[0])),
        "lfcc2_mean": float(np.mean(lfcc[1])),
        "mfcc6_std": float(np.std(mfcc[5])),
    }


def classify_features(values: dict[str, float]) -> dict[str, Any]:
    feature_results = []
    for rule in FEATURE_RULES:
        value = values[rule["name"]]
        is_ai = value >= rule["threshold"] if rule["direction"] == "high" else (
            value <= rule["threshold"]
        )
        feature_results.append(
            {
                "name": rule["name"],
                "value": value,
                "threshold": rule["threshold"],
                "comparison": f"{rule['operator']} {rule['threshold']:.4f}",
                "vote": "AI" if is_ai else "Human",
                "auc": rule["auc"],
            }
        )

    ai_votes = sum(feature["vote"] == "AI" for feature in feature_results)
    return {
        "features": feature_results,
        "ai_votes": ai_votes,
        "total_votes": len(FEATURE_RULES),
        "ai_feature_vote_percentage": ai_votes / len(FEATURE_RULES) * 100,
        "result": "Likely AI-generated" if ai_votes >= 2 else "Human-like",
    }


def analyze_file(path: Path) -> tuple[np.ndarray, dict[str, Any]]:
    audio, sample_rate = sf.read(path, dtype="float64", always_2d=True)
    prepared = prepare_audio(audio, sample_rate)
    features = extract_features(prepared)
    return prepared, classify_features(features)


def _format_report(report: dict[str, Any]) -> str:
    ai_votes = report["ai_votes"]
    lines = [
        f"Result: {report['result']}",
        (
            f"AI feature-vote percentage: "
            f"{report['ai_feature_vote_percentage']:.1f}% "
            f"({ai_votes}/{report['total_votes']} AI votes)"
        ),
        "",
        "Feature measurements and votes:",
    ]
    for feature in report["features"]:
        operator = feature["comparison"].split()[0]
        lines.append(
            f"- {feature['name']}: {feature['value']:.4f} "
            f"({operator} threshold {feature['threshold']:.4f}) "
            f"-> {feature['vote']} vote"
        )

    lines.extend(
        [
            "",
            (
                f"{ai_votes} out of {report['total_votes']} features voted AI. "
                f"The system classified this recording as {report['result']}."
            ),
            (
                "The AI feature-vote percentage is not the probability that "
                "the audio is AI-generated."
            ),
            (
                "Thresholds came from the guide's 100 recordings. Feature "
                "extraction settings can change these values; validate the "
                "thresholds using the original settings and a separate test set."
            ),
        ]
    )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Analyze an audio file using the Khmer AI voice detection guide."
    )
    parser.add_argument("audio_file", type=Path, help="Path to a supported audio file")
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print the measurements and result as JSON",
    )
    parser.add_argument(
        "--prepared-wav",
        type=Path,
        help="Optionally save the 16 kHz mono, silence-trimmed audio as WAV",
    )
    args = parser.parse_args(argv)

    try:
        prepared, report = analyze_file(args.audio_file)
        if args.prepared_wav:
            sf.write(args.prepared_wav, prepared, TARGET_SAMPLE_RATE, subtype="PCM_16")
    except (OSError, RuntimeError, ValueError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 2

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(_format_report(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
