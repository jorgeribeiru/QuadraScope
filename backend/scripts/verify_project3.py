"""Conferência independente dos históricos, cortes e posições de Pearson pelo CSV."""

import csv
import math
import statistics
from collections import defaultdict

from backend.app.config import settings
from backend.artifacts.serialization import digest
from backend.repositories.selection import SelectionRepository


def audit():
    repo = SelectionRepository(settings.processed_data_dir)
    assert repo.meta["source"] == digest(settings.dataset_path.read_bytes())
    groups = defaultdict(list)
    with settings.dataset_path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            groups[row["Team_ID"]].append(row)
    assert set(groups) == set(repo.meta["teams"])
    checked = 0
    for team, games in groups.items():
        games.sort(key=lambda row: row["GAME_DATE"])
        for target in repo.meta["targets"]:
            report = repo.selection(team, target)
            window = repo.meta["window"]
            n = report["train"]["n"]
            assert n + window + report["test"]["n"] == len(games)
            assert games[window]["GAME_DATE"] == report["train"]["start"]
            assert games[window + n]["GAME_DATE"] == report["test"]["start"]
            y = [float(g[target]) for g in games[window : window + n]]
            features = report["rankings"]["pearson"]
            for r in features:
                feature = r["feature"]
                assert feature != target
                history = [
                    statistics.mean(float(g[feature]) for g in games[i - window : i])
                    for i in range(window, window + n)
                ]
                expected = statistics.correlation(history, y)
                assert math.isclose(r["score"], expected, abs_tol=1e-10)
                assert r["position"] == 1 + sum(abs(o["score"]) > abs(r["score"]) for o in features)
            checked += 1
    return checked


if __name__ == "__main__":
    print(f"{audit()} combinações auditadas pelo CSV.")
