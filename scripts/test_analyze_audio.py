import io
import json
import tempfile
from contextlib import redirect_stdout, redirect_stderr
from pathlib import Path
import unittest

import numpy as np
import soundfile as sf

from analyze_audio import classify_features, main
from final_model import detect


class AnalyzeAudioTests(unittest.TestCase):
    def test_two_tone_matches_offline_extraction(self):
        i = np.arange(32000)
        samples = 0.2 * np.sin(i * 0.14) + np.where(i % 4000 < 1900, 0.1 * np.sin(i * 0.36), 0)
        values = detect.extract_prepared(samples.astype(np.float32))
        self.assertAlmostEqual(values["lfcc1_std"], 60.690962, places=3)
        self.assertAlmostEqual(values["lfcc2_mean"], 69.075463, places=3)
        self.assertAlmostEqual(values["mfcc6_std"], 5.955079, places=3)

    def test_threshold_equality_votes_ai_and_requires_two_ai_votes(self):
        report = classify_features(
            {
                "lfcc1_std": 74.06718444824219,
                "lfcc2_mean": 53.74476623535156,
                "mfcc6_std": 17.08,
            }
        )

        self.assertEqual([feature["vote"] for feature in report["features"]], [
            "AI",
            "AI",
            "Human",
        ])
        self.assertEqual(report["ai_votes"], 2)
        self.assertAlmostEqual(report["ai_feature_vote_percentage"], 200 / 3)
        self.assertEqual(report["result"], "Likely AI-generated")

    def test_one_ai_vote_is_human_like(self):
        report = classify_features(
            {
                "lfcc1_std": 60.0,
                "lfcc2_mean": 65.0,
                "mfcc6_std": 18.0,
            }
        )

        self.assertEqual(report["ai_votes"], 1)
        self.assertEqual(report["result"], "Human-like")

    def test_audio_is_resampled_to_mono_and_silence_trimmed(self):
        sample_rate = 8_000
        silence = np.zeros(sample_rate // 2)
        voice = 0.3 * np.sin(
            2 * np.pi * 440 * np.arange(sample_rate) / sample_rate
        )
        stereo = np.column_stack((np.concatenate((silence, voice, silence)),) * 2)

        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "stereo.wav"
            output = Path(directory) / "prepared.wav"
            sf.write(source, stereo, sample_rate)
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                self.assertEqual(main([str(source), "--json", "--prepared-wav", str(output)]), 0)
            report = json.loads(stdout.getvalue())
            prepared, rate = sf.read(output)
            expected = detect.extract(source)
            _, count, votes = detect.classify(expected, detect.load_model())

        self.assertEqual(rate, 16000)
        self.assertEqual(prepared.ndim, 1)
        self.assertLess(prepared.size, 2 * rate)
        self.assertGreater(float(np.max(np.abs(prepared))), 0.1)
        self.assertEqual(report["ai_votes"], count)
        self.assertEqual({f["name"]: f["value"] for f in report["features"]}, expected)
        self.assertEqual({f["name"]: f["vote"] == "AI" for f in report["features"]}, votes)

    def test_silent_input_reports_error(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "silent.wav"
            sf.write(path, np.zeros(16000), 16000)
            stderr = io.StringIO()
            with redirect_stderr(stderr):
                self.assertEqual(main([str(path)]), 2)
            self.assertIn("No non-silent audio", stderr.getvalue())

    def test_feature_extraction_returns_all_finite_measurements(self):
        audio = 0.2 * np.sin(2 * np.pi * 440 * np.arange(16000) / 16000)
        features = detect.extract_prepared(audio)

        self.assertEqual(set(features), {"lfcc1_std", "lfcc2_mean", "mfcc6_std"})
        self.assertTrue(all(np.isfinite(value) for value in features.values()))


if __name__ == "__main__":
    unittest.main()
