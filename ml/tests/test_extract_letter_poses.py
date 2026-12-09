"""Test the geometry helpers of extract_letter_poses.py (no MediaPipe needed)."""

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from extract_letter_poses import (  # noqa: E402
    SEGMENTS,
    aggregate,
    calibrate_yaw,
    curl_side,
    mirror,
    segment_directions,
    to_hand_space,
)


def _open_hand() -> np.ndarray:
    """Right-hand-like landmarks: wrist at the origin, fingers along +Y, thumb side at +X."""
    points = np.zeros((21, 3))
    for base, x in ((5, 0.3), (9, 0.0), (13, -0.3), (17, -0.6)):
        for joint in range(4):
            points[base + joint] = (x, 1.0 + 0.5 * joint, 0.0)
    points[1:5] = [(0.5, 0.4, 0), (0.8, 0.7, 0), (1.0, 1.0, 0), (1.1, 1.3, 0)]
    return points


def _curl(points: np.ndarray, z: float) -> np.ndarray:
    curled = points.copy()
    for base in (5, 9, 13, 17):
        curled[base + 3, 2] = z  # tip displaced toward one side of the palm
    return curled


def test_open_hand_fingers_point_along_y():
    directions = segment_directions(to_hand_space(_open_hand()))
    for name in ("Index1", "Middle2", "Pinky3"):
        assert np.allclose(directions[name], (0, 1, 0), atol=1e-6)


def test_hand_space_is_invariant_to_rotation_and_translation():
    points = _open_hand()
    rotation = np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1]], dtype=float)  # 90 degrees about Z
    moved = points @ rotation.T + np.array([5.0, -2.0, 3.0])
    assert np.allclose(to_hand_space(points), to_hand_space(moved), atol=1e-9)


def test_mirror_flips_curl_side():
    local = to_hand_space(_curl(_open_hand(), -0.8))
    assert curl_side(local) < 0
    assert curl_side(mirror(local)) > 0


def test_aggregate_ignores_outlier_poses():
    good = segment_directions(to_hand_space(_open_hand()))
    outlier = {name: [0.0, 0.0, -1.0] for name in SEGMENTS}
    directions, used = aggregate([good] * 8 + [outlier] * 2, keep=0.5)
    assert used == 5
    assert np.allclose(directions["Index1"], (0, 1, 0), atol=1e-6)


def test_yaw_calibration_straightens_extended_fingers():
    lean = np.radians(12)
    tilted = [float(np.sin(lean)), float(np.cos(lean)), 0.0]
    letters = {"B": {"directions": {f"{f}1": list(tilted) for f in ("Index", "Middle", "Ring", "Pinky")}}}
    letters["B"]["directions"]["Thumb1"] = [1.0, 0.0, 0.0]
    correction = calibrate_yaw(letters)
    assert np.isclose(np.degrees(correction), 12.0, atol=1e-6)
    assert np.allclose(letters["B"]["directions"]["Middle1"], (0, 1, 0), atol=1e-9)
