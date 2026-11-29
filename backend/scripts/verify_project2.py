"""Auditoria independente CSV → artefatos do Projeto 2 (Partes 1, 2 e 3)."""

import csv
import hashlib
import json
import math
import statistics
from collections import defaultdict

from backend.app.config import settings
from backend.repositories.clustering import ALGORITHMS, SCOPES, ClusteringRepository

METRICS = ("PTS", "REB", "AST", "STL", "BLK", "PF", "FG3M")


def _close(actual: float, expected: float, label: str) -> None:
    assert math.isclose(actual, expected, rel_tol=1e-9, abs_tol=1e-9), (label, actual, expected)


def audit_project2() -> dict:
    repository = ClusteringRepository(settings.processed_data_dir, settings)
    raw = settings.dataset_path.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == repository.manifest["dataset_sha256"]

    with settings.dataset_path.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))

    by_team_game = {(r["Team_ID"], r["Game_ID"]): r for r in rows}
    by_team: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        by_team[row["Team_ID"]].append(row)

    checked_configs = 0
    for scope in SCOPES:
        summary = repository.summary["scopes"][scope]
        assert len(summary["algorithms"]) == len(ALGORITHMS)
        assert len(summary["agreement_matrix"]) == 25

        for algo in ALGORITHMS:
            art = repository.artifacts[scope][algo]
            observations = art["observations"]
            if scope == "focus":
                assert len(observations) == 149
                for obs in observations:
                    orig = by_team_game[(obs["team_id"], obs["game_id"])]
                    assert obs["game_date"] == orig["GAME_DATE"]
                    assert obs["matchup"] == orig["MATCHUP"]
                    for code in METRICS:
                        _close(obs["values"][code], float(orig[code]), f"focus/{algo}/{code}")
            else:
                assert len(observations) == 30
                for obs in observations:
                    own = by_team[obs["team_id"]]
                    assert obs["games_count"] == len(own)
                    assert obs["period_from"] == min(r["GAME_DATE"] for r in own)
                    assert obs["period_to"] == max(r["GAME_DATE"] for r in own)
                    for code in METRICS:
                        expected = statistics.fmean(float(r[code]) for r in own)
                        _close(
                            obs["values"][code], expected, f"league/{algo}/{obs['team_id']}/{code}"
                        )

            for cfg in art["configurations"]:
                checked_configs += 1
                assignments = cfg["assignments"]
                for cluster in cfg["clusters"]:
                    cid = cluster["id"]
                    members = [
                        obs
                        for obs, lbl in zip(observations, assignments, strict=True)
                        if lbl == cid
                    ]
                    assert len(members) == cluster["size"]
                    for code in METRICS:
                        expected = statistics.fmean(m["values"][code] for m in members)
                        _close(
                            cluster["means"][code],
                            expected,
                            f"{scope}/{algo}/{cfg['config_id']}/c{cid}/{code}",
                        )

    return {
        "status": "passed",
        "release_id": repository.manifest["release_id"],
        "scopes": list(SCOPES),
        "algorithms": list(ALGORITHMS),
        "configurations_checked": checked_configs,
    }


if __name__ == "__main__":
    print(json.dumps(audit_project2(), ensure_ascii=False))
