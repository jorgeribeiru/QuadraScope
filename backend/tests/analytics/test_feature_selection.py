from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest
from threadpoolctl import threadpool_limits

from backend.analytics.feature_selection import pearson, spearman
from backend.analytics.feature_selection.report import analyze, rank
from backend.analytics.feature_selection.temporal import CANDIDATES, prepare, samples
from backend.analytics.metrics import COLUMNS

pytestmark = pytest.mark.analytics


def history_rows():
    mapping = {c.original: c.canonical for c in COLUMNS}
    rng = np.random.default_rng(10)
    rows = []
    for i in range(75):
        row = {mapping[name]: float(rng.normal()) for name in CANDIDATES}
        rows.append(
            row
            | dict(
                team_id="42", game_date=str(date(2025, 1, 1) + timedelta(days=i)), game_id=str(i)
            )
        )
    return rows


def test_history_excludes_game_and_keeps_teams_separate():
    rows = history_rows()
    history, values = samples(rows[::-1])
    assert history.iloc[0]["PTS"] == pytest.approx(np.mean([r["points"] for r in rows[:5]]))
    rows[5]["points"] += 200
    changed, new_values = samples(rows)
    assert changed.iloc[0].equals(history.iloc[0])
    assert new_values.iloc[0]["PTS"] != values.iloc[0]["PTS"]
    assert changed.iloc[1]["PTS"] == pytest.approx(history.iloc[1]["PTS"] + 40)
    rows[-1]["team_id"] = "43"
    with pytest.raises(ValueError):
        samples(rows)


def test_holdout_does_not_select_features():
    history, values = samples(history_rows())
    with threadpool_limits(limits=1):
        base = analyze(history, values, "PTS")
        values.loc[base["test"]["start"] :, "PTS"] += 50
        modified = analyze(history, values, "PTS")
    assert base["rankings"] == modified["rankings"]
    assert base["alpha"] == modified["alpha"]
    assert base["errors"] != modified["errors"]
    assert set(base["rankings"]) == {
        "vif",
        "pearson",
        "spearman",
        "mi",
        "p_value",
        "forest",
        "lasso",
    }
    assert "PTS" not in base["diagnostics"]
    assert "reason" in analyze(history.iloc[:8], values.iloc[:8], "PTS")


def test_redundancy_extremes_and_ties():
    a = np.arange(20)
    b = a**2
    frame = pd.DataFrame(dict(OREB=a, DREB=b, REB=a + b, constant=0.0, missing=np.nan))
    clean, _, diagnoses = prepare(frame)
    assert set(clean) == {"OREB", "DREB"}
    assert diagnoses["REB"]["vif_before"] is None
    assert diagnoses["missing"]["missing"] == 20
    assert pearson.scores(np.column_stack([a, -a]), a)[0] == pytest.approx([1, -1])
    assert spearman.scores(b[:, None], a) == pytest.approx([1])
    assert [
        r["position"] for r in rank(["B", "A", "C"], [-2, 2, 0], absolute=True, omit_zero=True)
    ] == [1, 1, None]
