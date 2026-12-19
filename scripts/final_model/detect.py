"""
Human vs AI speech detector - final 3-feature model (frozen).

Thresholds are read from model.json and are NEVER re-learned here.
Both Python entry points use this module and the adjacent frozen model.

Usage:
    python detect.py <file.wav | folder> [more files or folders ...] [--csv results.csv]
"""
import argparse
import glob
import json
import os

import librosa
import numpy as np
import scipy.fft

HERE = os.path.dirname(os.path.abspath(__file__))
SR = 16000


def load_model(path=os.path.join(HERE, "model.json")):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


# ------------------------------------------------------------------ feature extraction
def _linear_filterbank(n_filt=40, n_fft=512):
    freqs = np.linspace(0, SR / 2, 1 + n_fft // 2)
    pts = np.linspace(0, SR / 2, n_filt + 2)
    fb = np.zeros((n_filt, len(freqs)))
    for i in range(n_filt):
        lo, c, hi = pts[i], pts[i + 1], pts[i + 2]
        fb[i] = np.maximum(0, np.minimum((freqs - lo) / (c - lo), (hi - freqs) / (hi - c)))
    return fb


FB = _linear_filterbank()


def extract(path):
    """Return the 3 features for one audio file."""
    return extract_prepared(prepare_file(path))


def prepare_file(path):
    y, _ = librosa.load(path, sr=SR, mono=True)
    if not y.size:
        raise ValueError("The audio file is empty.")
    if not np.isfinite(y).all():
        raise ValueError("The audio contains non-finite sample values.")
    if not np.any(y):
        raise ValueError("No non-silent audio was found in the file.")
    y, _ = librosa.effects.trim(y, top_db=30)

    return y


def extract_prepared(y):
    mfcc = librosa.feature.mfcc(y=y, sr=SR, n_mfcc=20)
    S = np.abs(librosa.stft(y, n_fft=512, win_length=400, hop_length=160)) ** 2
    lfcc = scipy.fft.dct(librosa.power_to_db(FB @ S), type=2, axis=0, norm="ortho")
    return {
        "lfcc1_std": float(lfcc[0].std()),
        "lfcc2_mean": float(lfcc[1].mean()),
        "mfcc6_std": float(mfcc[5].std()),
    }


# ------------------------------------------------------------------ decision
def vote(value, rule):
    if rule["ai_if"] == ">=":
        return value >= rule["threshold"]
    if rule["ai_if"] == "<=":
        return value <= rule["threshold"]
    raise ValueError(f"Unknown rule direction: {rule['ai_if']}")


def classify(features, model):
    votes = {r["feature"]: bool(vote(features[r["feature"]], r)) for r in model["rules"]}
    n_ai = sum(votes.values())
    verdict = "AI (fake)" if n_ai >= model["min_ai_votes"] else "Human (real)"
    return verdict, n_ai, votes


def collect(paths):
    files = []
    for p in paths:
        if os.path.isdir(p):
            files += sorted(glob.glob(os.path.join(p, "*.wav")))
        else:
            files.append(p)
    return files


def main():
    ap = argparse.ArgumentParser(description="Human vs AI speech detector (3-feature vote).")
    ap.add_argument("inputs", nargs="+", help="WAV files and/or folders containing WAV files")
    ap.add_argument("--csv", help="optional path to save the results as CSV")
    args = ap.parse_args()

    model = load_model()
    files = collect(args.inputs)
    if not files:
        raise SystemExit("No .wav files found.")

    rows = []
    for fp in files:
        f = extract(fp)
        verdict, n_ai, votes = classify(f, model)
        rows.append({"file": os.path.basename(fp), **{k: round(v, 3) for k, v in f.items()},
                     **{f"{k}_vote": ("AI" if v else "Human") for k, v in votes.items()},
                     "ai_votes": f"{n_ai}/{len(model['rules'])}", "verdict": verdict})

    print("Rules (fixed):")
    for r in model["rules"]:
        print(f"  {r['feature']:<11} AI if {r['ai_if']} {r['threshold']:.2f}")
    print()
    w = max(len(r["file"]) for r in rows)
    print(f"{'file':<{w}}  lfcc1_std  lfcc2_mean  mfcc6_std  AI votes  verdict")
    for r in rows:
        print(f"{r['file']:<{w}}  {r['lfcc1_std']:>9.2f}  {r['lfcc2_mean']:>10.2f}  "
              f"{r['mfcc6_std']:>9.2f}  {r['ai_votes']:>8}  {r['verdict']}")

    if args.csv:
        import csv
        with open(args.csv, "w", newline="", encoding="utf-8") as fh:
            wr = csv.DictWriter(fh, fieldnames=list(rows[0]))
            wr.writeheader()
            wr.writerows(rows)
        print(f"\nSaved {args.csv}")


if __name__ == "__main__":
    main()
