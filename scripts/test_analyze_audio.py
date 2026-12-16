import unittest

import numpy as np

from analyze_audio import (
    TARGET_SAMPLE_RATE,
    classify_features,
    extract_features,
    prepare_audio,
)


class AnalyzeAudioTests(unittest.TestCase):
    def test_threshold_equality_votes_ai_and_requires_two_ai_votes(self):
        report = classify_features(
            {
                "lfcc1_std": 74.0672,
                "lfcc2_mean": 53.7448,
                "mfcc6_std": 17.0887,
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

        prepared = prepare_audio(stereo, sample_rate)

        self.assertEqual(prepared.ndim, 1)
        self.assertLess(prepared.size, 2 * TARGET_SAMPLE_RATE)
        self.assertGreater(float(np.max(np.abs(prepared))), 0.1)

    def test_feature_extraction_returns_all_finite_measurements(self):
        sample_count = TARGET_SAMPLE_RATE
        audio = 0.2 * np.sin(
            2 * np.pi * 440 * np.arange(sample_count) / TARGET_SAMPLE_RATE
        )

        features = extract_features(audio)

        self.assertEqual(set(features), {"lfcc1_std", "lfcc2_mean", "mfcc6_std"})
        self.assertTrue(all(np.isfinite(value) for value in features.values()))


if __name__ == "__main__":
    unittest.main()
