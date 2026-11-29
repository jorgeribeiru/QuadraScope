"""Validação científica independente dos 5 algoritmos nos recortes focus e league."""

import csv
import statistics
from collections import defaultdict

import numpy as np
import pytest
from sklearn.metrics import adjusted_rand_score, silhouette_score

from backend.analytics.clustering import SCOPES, build_project_two
from backend.analytics.clustering_methods import ALGORITHMS
from backend.app.config import Settings, settings
from backend.artifacts.build import build_dataset
from backend.repositories.artifacts import ArtifactRepository
from backend.scripts.build_project2 import compute, publish

pytestmark = pytest.mark.analytics


@pytest.fixture(scope="module")
def project2_env(tmp_path_factory):
    config = Settings(project_root=tmp_path_factory.mktemp("p2-science"))
    config.raw_data_dir.mkdir(parents=True)
    config.dataset_path.write_bytes(settings.dataset_path.read_bytes())
    build_dataset(config)
    source = ArtifactRepository(config=config)
    bundle = build_project_two(source.get("games.json")["rows"], config)
    return config, bundle


@pytest.mark.parametrize("scope", SCOPES)
@pytest.mark.parametrize("algorithm", ALGORITHMS)
def test_all_algorithms_produce_valid_silhouettes_clusters_and_descriptive_stats(
    project2_env, scope, algorithm
):
    _, bundle = project2_env
    art = bundle["artifacts"][scope][algorithm]
    obs = art["observations"]
    metrics = art["metrics"]
    expected_n = 149 if scope == "focus" else 30
    assert len(obs) == expected_n

    matrix = np.array([[row["values"][code] for code in metrics] for row in obs], dtype=float)
    scaled = (matrix - matrix.mean(axis=0)) / matrix.std(axis=0)

    if algorithm == "dbscan":
        assert any(cfg["silhouette"] is None for cfg in art["configurations"])
        assert any(cfg["silhouette"] is not None for cfg in art["configurations"])
    else:
        assert [cfg["k"] for cfg in art["configurations"]] == [2, 3, 4]

    for cfg in art["configurations"]:
        labels = np.array(cfg["assignments"], dtype=int)
        assert len(labels) == expected_n
        valid_mask = labels >= 0
        valid_clusters = sorted({int(lbl) for lbl in labels[valid_mask]})
        assert cfg["n_clusters"] == len(valid_clusters)
        assert cfg["clustered_count"] == int(valid_mask.sum())
        assert cfg["noise_count"] == int((~valid_mask).sum())

        if len(valid_clusters) >= 2:
            expected_sil = float(silhouette_score(scaled[valid_mask], labels[valid_mask]))
            assert cfg["silhouette"] == pytest.approx(expected_sil, abs=1e-9)
        else:
            assert cfg["silhouette"] is None
            assert cfg["silhouette_scope"] == "undefined"
            assert cfg["silhouette_reason"]

        if algorithm == "kmeans":
            expected_inertia = sum(
                float(((scaled[labels == cid] - scaled[labels == cid].mean(axis=0)) ** 2).sum())
                for cid in valid_clusters
            )
            assert cfg["inertia"] == pytest.approx(expected_inertia, rel=1e-6)

        if algorithm == "gmm":
            assert cfg["bic"] is not None and cfg["aic"] is not None
            assert cfg["assignment_posteriors"] is not None
            assert len(cfg["assignment_posteriors"]) == expected_n
            assert all(0.0 <= p <= 1.0 for p in cfg["assignment_posteriors"])

        if scope == "league":
            assert cfg["monthly_cluster_series"] is not None
            assert len(cfg["monthly_cluster_series"]) == len(cfg["clusters"])
            assert all(len(series["points"]) == 6 for series in cfg["monthly_cluster_series"])

        # Confere estatísticas descritivas acopladas ao boxplot.
        for view_row in cfg["profiles"]["all"]:
            cid = view_row["id"]
            members = matrix[labels == cid]
            dist_pts = view_row["distributions"]["PTS"]
            assert dist_pts is not None
            assert dist_pts["mean"] == pytest.approx(float(members[:, 0].mean()), abs=1e-9)
            if len(members) > 1:
                assert dist_pts["std"] == pytest.approx(float(members[:, 0].std(ddof=1)), abs=1e-9)
            else:
                assert dist_pts["std"] is None

    if algorithm == "spectral":
        assert art["diagnostics"]["graph_connected"] is True
    if algorithm == "hierarchical":
        assert len(art["diagnostics"]["merge_distances"]) == 10
    if algorithm == "dbscan":
        assert len(art["diagnostics"]["k_distance_curves"]) >= 2


def test_league_profiles_and_reb_vs_pts_highlights_match_raw_csv(project2_env):
    config, bundle = project2_env
    with config.dataset_path.open(encoding="utf-8-sig", newline="") as handle:
        raw_rows = list(csv.DictReader(handle))

    by_team: dict[str, list[dict]] = defaultdict(list)
    for row in raw_rows:
        by_team[row["Team_ID"]].append(row)

    league_art = bundle["artifacts"]["league"]["kmeans"]
    assert len(league_art["observations"]) == 30
    for obs in league_art["observations"]:
        own = by_team[obs["team_id"]]
        assert obs["games_count"] == len(own)
        for code in league_art["metrics"]:
            expected = statistics.fmean(float(r[code]) for r in own)
            assert obs["values"][code] == pytest.approx(expected, abs=1e-9)

    league_summary = bundle["summary"]["scopes"]["league"]
    assert len(league_summary["agreement_matrix"]) == 25
    assert len(league_summary["similar_team_pairs"]) == 8
    assert set(league_summary["focus_team_neighbors"]) == set(config.team_ids)
    # Houston Rockets lidera rebotes na liga com pontuação intermediária.
    top_reb = league_summary["rebounds_vs_points"][0]
    assert top_reb["team_id"] == "1610612745"
    assert top_reb["rebounds_rank"] == 1
    assert top_reb["points_rank"] > 5


def test_agreement_matrix_is_symmetric_and_matches_adjusted_rand_score(project2_env):
    _, bundle = project2_env
    for scope in SCOPES:
        summary = bundle["summary"]["scopes"][scope]
        by_pair = {(c["algorithm_a"], c["algorithm_b"]): c for c in summary["agreement_matrix"]}
        for algo in ALGORITHMS:
            assert by_pair[(algo, algo)]["ari"] == pytest.approx(1.0)
        km_art = bundle["artifacts"][scope]["kmeans"]
        hi_art = bundle["artifacts"][scope]["hierarchical"]
        km_lbl = next(
            c["assignments"]
            for c in km_art["configurations"]
            if c["config_id"] == km_art["recommended_config"]
        )
        hi_lbl = next(
            c["assignments"]
            for c in hi_art["configurations"]
            if c["config_id"] == hi_art["recommended_config"]
        )
        expected = float(adjusted_rand_score(km_lbl, hi_lbl))
        assert by_pair[("kmeans", "hierarchical")]["ari"] == pytest.approx(expected, abs=1e-9)
        assert by_pair[("hierarchical", "kmeans")]["ari"] == pytest.approx(expected, abs=1e-9)


def test_project2_build_is_reproducible_and_atomic(project2_env):
    config, _ = project2_env
    first = compute(config)
    second = compute(config)
    assert first == second
    release_id = publish(config)
    assert release_id == first[1]["release_id"]
