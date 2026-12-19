#!/usr/bin/env python3
"""Analyze an audio file using the Khmer AI voice detection guide."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf

if __package__:
    from .final_model import detect
else:
    from final_model import detect


def classify_features(values: dict[str, float]) -> dict[str, Any]:
    model = detect.load_model()
    verdict, ai_votes, votes = detect.classify(values, model)
    features = [
        {
            "name": rule["feature"],
            "value": values[rule["feature"]],
            "threshold": rule["threshold"],
            "comparison": f"{rule['ai_if']} {rule['threshold']:.4f}",
            "vote": "AI" if votes[rule["feature"]] else "Human",
            "auc": rule["auc"],
        }
        for rule in model["rules"]
    ]
    return {
        "features": features,
        "ai_votes": ai_votes,
        "total_votes": len(features),
        "ai_feature_vote_percentage": ai_votes / len(features) * 100,
        "result": {"AI (fake)": "Likely AI-generated", "Human (real)": "Human-like"}[verdict],
    }


def analyze_file(path: Path) -> tuple[np.ndarray, dict[str, Any]]:
    prepared = detect.prepare_file(path)
    return prepared, classify_features(detect.extract_prepared(prepared))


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
                "The frozen rules were developed on 100 recordings. "
                "The vote share does not measure "
                "accuracy on new recordings."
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
            sf.write(args.prepared_wav, prepared, detect.SR, subtype="PCM_16")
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