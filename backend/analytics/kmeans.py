"""Ajuste offline de K-Means no recorte conjunto de Atlanta e Houston."""

from itertools import combinations

import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import adjusted_rand_score, silhouette_score
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

from backend.analytics.metrics import feature_columns
from backend.app.config import Settings

K_VALUES = (2, 3, 4)
PARAMETERS = {"init": "k-means++", "n_init": 30, "random_state": 42}
BALANCE_LIMIT = 0.5
STABILITY_SEEDS = (7, 19, 73, 101)


def _distribution(values, edges, ids):
    if not len(values):
        return None
    q1, median, q3 = np.quantile(values, [0.25, 0.5, 0.75])
    iqr = q3 - q1
    inner = values[(values >= q1 - 1.5 * iqr) & (values <= q3 + 1.5 * iqr)]
    counts = np.histogram(values, bins=edges)[0]
    return {
        "box": [float(inner.min()), float(q1), float(median), float(q3), float(inner.max())],
        "outliers": [
            {"value": float(value), "game_id": game_id}
            for value, game_id in zip(values, ids, strict=True)
            if value < inner.min() or value > inner.max()
        ],
        "histogram": counts.tolist(),
    }


def _configuration(k, x, raw, games, metrics, views, edges):
    model = KMeans(n_clusters=k, **PARAMETERS).fit(x)
    # Numeração reproduzível dentro de cada K, em ordem decrescente de PTS médio.
    ordered = sorted(range(k), key=lambda label: (-model.cluster_centers_[label, 0], label))
    rank = {label: i for i, label in enumerate(ordered, 1)}
    assignments = np.array([rank[label] for label in model.labels_])
    clusters = []
    for label in range(1, k + 1):
        mask = assignments == label
        center = x[mask].mean(axis=0)
        clusters.append(
            {
                "id": label,
                "size": int(mask.sum()),
                "means": dict(zip(metrics, raw[mask].mean(axis=0).tolist(), strict=True)),
                "standardized_means": dict(zip(metrics, center.tolist(), strict=True)),
                "balance_distance": float(np.sqrt(np.mean(center**2))),
            }
        )
    profiles = {}
    for view, view_mask in views.items():
        profiles[view] = []
        for label in range(1, k + 1):
            mask = (assignments == label) & view_mask
            ids = [row["game_id"] for row, include in zip(games, mask, strict=True) if include]
            profiles[view].append(
                {
                    "id": label,
                    "size": int(mask.sum()),
                    "distributions": {
                        code: _distribution(raw[mask, i], edges[code], ids)
                        for i, code in enumerate(metrics)
                    },
                }
            )
    runs = [model.labels_] + [
        KMeans(n_clusters=k, **(PARAMETERS | {"random_state": seed})).fit_predict(x)
        for seed in STABILITY_SEEDS
    ]
    return {
        "k": k,
        "silhouette": float(silhouette_score(x, assignments)),
        "inertia": float(model.inertia_),
        "stability": float(np.mean([adjusted_rand_score(a, b) for a, b in combinations(runs, 2)])),
        "smallest_cluster": min(cluster["size"] for cluster in clusters),
        "assignments": assignments.tolist(),
        "clusters": clusters,
        "profiles": profiles,
    }


def build_kmeans(rows: list[dict], config: Settings) -> dict:
    metrics = config.metrics
    columns = feature_columns(metrics)
    focus = sorted(
        (row for row in rows if row["team_id"] in config.team_ids),
        key=lambda row: (row["game_date"], row["team_id"], row["game_id"]),
    )
    raw = np.array([[row[column] for column in columns] for row in focus], dtype=float)
    games = [
        {key: row[key] for key in ("game_id", "team_id", "game_date", "matchup")}
        | {"values": dict(zip(metrics, values.tolist(), strict=True))}
        for row, values in zip(focus, raw, strict=True)
    ]
    views = {"all": np.ones(len(games), dtype=bool)} | {
        team: np.array([row["team_id"] == team for row in games]) for team in config.team_ids
    }
    with threadpool_limits(limits=1):
        scaler = StandardScaler()
        x = scaler.fit_transform(raw)
        edges = {code: np.histogram_bin_edges(raw[:, i], bins=8) for i, code in enumerate(metrics)}
        configurations = [_configuration(k, x, raw, games, metrics, views, edges) for k in K_VALUES]
    recommended = max(configurations, key=lambda result: (result["silhouette"], -result["k"]))
    pts, ast = (metrics.index(code) for code in ("PTS", "AST"))
    team_summaries = []
    for team in config.team_ids:
        pairs = raw[views[team]][:, [pts, ast]]
        correlation = float(np.corrcoef(pairs.T)[0, 1]) if np.all(pairs.std(axis=0) > 0) else None
        team_summaries.append(
            {
                "team_id": team,
                "size": len(pairs),
                "points_mean": float(pairs[:, 0].mean()),
                "assists_mean": float(pairs[:, 1].mean()),
                "points_assists_r": correlation,
            }
        )
    return {
        "metrics": list(metrics),
        "team_ids": list(config.team_ids),
        "parameters": PARAMETERS,
        "stability_seeds": [PARAMETERS["random_state"], *STABILITY_SEEDS],
        "balance_limit": BALANCE_LIMIT,
        "histogram_edges": {key: value.tolist() for key, value in edges.items()},
        "games": games,
        "team_summaries": team_summaries,
        "configurations": configurations,
        "recommended_k": recommended["k"],
    }
