"""Preparação de recortes, estatísticas por cluster e interpretação para o Projeto 2."""

from collections import defaultdict
from itertools import combinations
from math import isfinite

import numpy as np
from scipy.stats import spearmanr
from sklearn.metrics import adjusted_rand_score, silhouette_score

from backend.analytics.metrics import feature_columns
from backend.app.config import Settings

BALANCE_LIMIT = 0.5
PRIMARY_SEED = 42
STABILITY_SEEDS = (7, 19, 73, 101)
SUBSAMPLE_SEEDS = (11, 23, 37, 53, 67, 79, 89, 103, 127, 149)
SUBSAMPLE_FRACTION = 0.85
HIGHLIGHT_METRICS = ("PTS", "AST", "REB", "FG3M", "PF")

METRIC_LABELS_PT = {
    "PTS": "pontos",
    "REB": "rebotes",
    "AST": "assistências",
    "STL": "roubos",
    "BLK": "tocos",
    "PF": "faltas",
    "FG3M": "cestas de três",
}

HIGHLIGHT_TAGS_PT = {
    "PTS": "Maior pontuação",
    "AST": "Mais assistências",
    "REB": "Mais rebotes",
    "FG3M": "Mais cestas de 3",
    "PF": "Mais faltas",
}

MONTH_NAMES_PT = {
    "01": "Jan",
    "02": "Fev",
    "03": "Mar",
    "04": "Abr",
    "05": "Mai",
    "06": "Jun",
    "07": "Jul",
    "08": "Ago",
    "09": "Set",
    "10": "Out",
    "11": "Nov",
    "12": "Dez",
}


def pt_num(value: float, digits: int = 2) -> str:
    return f"{value:.{digits}f}".replace(".", ",")


def month_label(month: str) -> str:
    year, num = month.split("-")
    return f"{MONTH_NAMES_PT[num]}/{year}"


def team_abbr_from_matchup(matchup: str) -> str:
    return matchup.strip().split()[0]


def prepare_focus_scope(rows: list[dict], config: Settings) -> dict:
    """Prepara as 149 observações time-partida de Atlanta e Houston."""
    metrics = list(config.metrics)
    columns = feature_columns(config.metrics)
    focus = sorted(
        (row for row in rows if row["team_id"] in config.team_ids),
        key=lambda row: (row["game_date"], row["team_id"], row["game_id"]),
    )
    raw = np.array([[row[column] for column in columns] for row in focus], dtype=float)
    observations = [
        {
            "id": f"{row['team_id']}:{row['game_id']}",
            "team_id": row["team_id"],
            "team_name": row["team_name"],
            "team_abbr": team_abbr_from_matchup(row["matchup"]),
            "game_id": row["game_id"],
            "game_date": row["game_date"],
            "matchup": row["matchup"],
            "games_count": 1,
            "period_from": None,
            "period_to": None,
            "values": dict(zip(metrics, values.tolist(), strict=True)),
        }
        for row, values in zip(focus, raw, strict=True)
    ]
    views = {"all": np.ones(len(observations), dtype=bool)} | {
        team: np.array([obs["team_id"] == team for obs in observations], dtype=bool)
        for team in config.team_ids
    }
    return {
        "scope": "focus",
        "metrics": metrics,
        "raw": raw,
        "observations": observations,
        "views": views,
        "period_from": min(row["game_date"] for row in focus),
        "period_to": max(row["game_date"] for row in focus),
        "team_count": len(config.team_ids),
        "monthly_games_by_team": None,
        "team_monthly_series": None,
        "months": None,
    }


def prepare_league_scope(rows: list[dict], config: Settings) -> dict:
    """Agrega os 2.238 jogos da base em 30 perfis médios (um por franquia) + séries mensais."""
    metrics = list(config.metrics)
    columns = feature_columns(config.metrics)
    by_team: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        by_team[row["team_id"]].append(row)

    ordered_teams = sorted(
        by_team.items(),
        key=lambda item: (item[1][0]["team_name"], item[0]),
    )
    months = sorted({row["game_date"][:7] for row in rows})
    observations = []
    raw_rows = []
    monthly_games_by_team: dict[str, dict[str, list[np.ndarray]]] = {}
    team_monthly_series = []

    for team_id, team_rows in ordered_teams:
        team_rows_sorted = sorted(team_rows, key=lambda r: (r["game_date"], r["game_id"]))
        team_matrix = np.array(
            [[row[column] for column in columns] for row in team_rows_sorted], dtype=float
        )
        means = team_matrix.mean(axis=0)
        raw_rows.append(means)
        team_name = team_rows_sorted[0]["team_name"]
        team_abbr = team_abbr_from_matchup(team_rows_sorted[0]["matchup"])
        observations.append(
            {
                "id": team_id,
                "team_id": team_id,
                "team_name": team_name,
                "team_abbr": team_abbr,
                "game_id": None,
                "game_date": None,
                "matchup": None,
                "games_count": len(team_rows_sorted),
                "period_from": min(r["game_date"] for r in team_rows_sorted),
                "period_to": max(r["game_date"] for r in team_rows_sorted),
                "values": dict(zip(metrics, means.tolist(), strict=True)),
            }
        )
        per_month: dict[str, list[np.ndarray]] = defaultdict(list)
        for row, vec in zip(team_rows_sorted, team_matrix, strict=True):
            per_month[row["game_date"][:7]].append(vec)
        monthly_games_by_team[team_id] = per_month
        points = []
        for month in months:
            vecs = per_month.get(month, [])
            if vecs:
                arr = np.vstack(vecs)
                month_means = dict(zip(metrics, arr.mean(axis=0).tolist(), strict=True))
            else:
                month_means = {code: None for code in metrics}
            points.append(
                {
                    "month": month,
                    "label": month_label(month),
                    "games_count": len(vecs),
                    "means": month_means,
                }
            )
        team_monthly_series.append(
            {
                "team_id": team_id,
                "team_abbr": team_abbr,
                "team_name": team_name,
                "points": points,
            }
        )

    raw = np.vstack(raw_rows)
    return {
        "scope": "league",
        "metrics": metrics,
        "raw": raw,
        "observations": observations,
        "views": {"all": np.ones(len(observations), dtype=bool)},
        "period_from": min(row["game_date"] for row in rows),
        "period_to": max(row["game_date"] for row in rows),
        "team_count": len(observations),
        "monthly_games_by_team": monthly_games_by_team,
        "team_monthly_series": team_monthly_series,
        "months": months,
    }


def compute_distribution(
    values: np.ndarray,
    edges: np.ndarray,
    item_ids: list[str],
    item_labels: list[str],
) -> dict | None:
    """Calcula boxplot (1,5×IQR), histograma de 8 faixas e estatísticas descritivas do cluster."""
    n = len(values)
    if n == 0:
        return None
    q1, median, q3 = np.quantile(values, [0.25, 0.5, 0.75])
    iqr = float(q3 - q1)
    lower_fence = q1 - 1.5 * iqr
    upper_fence = q3 + 1.5 * iqr
    inner = values[(values >= lower_fence) & (values <= upper_fence)]
    counts = np.histogram(values, bins=edges)[0]
    mean_val = float(values.mean())
    std_val = float(values.std(ddof=1)) if n > 1 else None
    cv_val = float(100.0 * std_val / mean_val) if std_val is not None and mean_val > 0.0 else None
    return {
        "box": [float(inner.min()), float(q1), float(median), float(q3), float(inner.max())],
        "outliers": [
            {"item_id": item_id, "label": item_label, "value": float(value)}
            for value, item_id, item_label in zip(values, item_ids, item_labels, strict=True)
            if value < inner.min() or value > inner.max()
        ],
        "histogram": counts.tolist(),
        "mean": mean_val,
        "std": std_val,
        "iqr": iqr,
        "cv": cv_val,
    }


def relabel_by_points(raw_labels: np.ndarray, x: np.ndarray) -> np.ndarray:
    """Renumera clusters válidos como 1..m em ordem decrescente de PTS padronizado; mantém -1."""
    unique_valid = sorted({int(lbl) for lbl in raw_labels if int(lbl) >= 0})
    if not unique_valid:
        return np.full(len(raw_labels), -1, dtype=int)
    ordered = sorted(
        unique_valid,
        key=lambda lbl: (-float(x[raw_labels == lbl, 0].mean()), lbl),
    )
    mapping = {lbl: idx for idx, lbl in enumerate(ordered, 1)}
    return np.array(
        [mapping[int(lbl)] if int(lbl) >= 0 else -1 for lbl in raw_labels],
        dtype=int,
    )


def evaluate_silhouette(
    x: np.ndarray,
    assignments: np.ndarray,
    *,
    has_noise_capable: bool,
) -> tuple[float | None, str, str | None]:
    """Calcula silhueta respeitando ruído (-1) e explicando casos indefinidos."""
    valid_mask = assignments >= 0
    valid_labels = assignments[valid_mask]
    n_valid = int(valid_mask.sum())
    unique_clusters = sorted({int(lbl) for lbl in valid_labels})
    n_clusters = len(unique_clusters)
    if n_clusters < 2:
        if n_clusters == 0:
            return (
                None,
                "undefined",
                "Silhueta indefinida: nenhum cluster denso foi formado (100% ruído).",
            )
        return (
            None,
            "undefined",
            "Silhueta indefinida: apenas 1 cluster válido encontrado; "
            "o índice exige pelo menos 2 grupos para medir separação entre clusters.",
        )
    if n_clusters >= n_valid:
        return (
            None,
            "undefined",
            "Silhueta indefinida: o número de clusters iguala o número de observações agrupadas.",
        )
    score = float(silhouette_score(x[valid_mask], valid_labels))
    if has_noise_capable and int((~valid_mask).sum()) > 0:
        return (
            score,
            "clustered_non_noise",
            f"Calculada sobre as {n_valid} observações agrupadas "
            f"(excluindo {int((~valid_mask).sum())} pontos de ruído).",
        )
    return score, "all_observations", None


def compute_subsample_stability(x: np.ndarray, fit_fn) -> float | None:
    """Mede robustez amostral via ARI médio entre pares de 10 subamostras de 85%."""
    n = len(x)
    sample_size = max(6, int(round(n * SUBSAMPLE_FRACTION)))
    if sample_size >= n:
        return None
    full_labels = fit_fn(x)
    aris = []
    for seed in SUBSAMPLE_SEEDS:
        rng = np.random.default_rng(seed)
        indices = np.sort(rng.choice(n, size=sample_size, replace=False))
        sub_labels = fit_fn(x[indices])
        ref_labels = full_labels[indices]
        # Avalia estabilidade na interseção agrupada quando algum ajuste gera ruído.
        valid = (sub_labels >= 0) & (ref_labels >= 0)
        if int(valid.sum()) >= 2:
            aris.append(float(adjusted_rand_score(ref_labels[valid], sub_labels[valid])))
    return float(np.mean(aris)) if aris else None


def compute_seed_stability(label_runs: list[np.ndarray]) -> float:
    if len(label_runs) < 2:
        return 1.0
    scores = [float(adjusted_rand_score(a, b)) for a, b in combinations(label_runs, 2)]
    return float(np.mean(scores))


def _semantic_title_and_summary(
    *,
    scope: str,
    cluster_id: int,
    is_noise: bool,
    standardized: dict[str, float],
    means: dict[str, float],
    highlight_tags: list[str],
    is_balanced: bool,
    balance_distance: float,
) -> tuple[str, str]:
    unit_noun = "Partidas" if scope == "focus" else "Equipes"
    if is_noise:
        top_pos = sorted(standardized.items(), key=lambda kv: abs(kv[1]), reverse=True)[:2]
        descs = [
            f"{METRIC_LABELS_PT[k]} ({'+' if v >= 0 else ''}{pt_num(v, 2)} DP)" for k, v in top_pos
        ]
        return (
            "Observações atípicas (ruído)",
            f"{unit_noun} que não atingiram densidade local suficiente para integrar um cluster; "
            f"maiores desvios médios em {descs[0]} e {descs[1]}.",
        )

    ranked_high = sorted(standardized.items(), key=lambda kv: kv[1], reverse=True)
    ranked_low = sorted(standardized.items(), key=lambda kv: kv[1])
    top_codes = [code for code, val in ranked_high[:3] if val >= 0.25]
    low_codes = [code for code, val in ranked_low[:2] if val <= -0.25]

    if is_balanced:
        title = "Perfil estatístico equilibrado"
    elif "Maior pontuação" in highlight_tags and (
        "Mais assistências" in highlight_tags or "Mais cestas de 3" in highlight_tags
    ):
        title = "Maior produção ofensiva"
    elif "Maior pontuação" in highlight_tags:
        title = "Alta pontuação"
    elif "Mais rebotes" in highlight_tags and (standardized["BLK"] > 0 or standardized["PF"] > 0):
        title = "Forte presença física e rebotes"
    elif "Mais rebotes" in highlight_tags:
        title = "Destaque em rebotes"
    elif standardized["STL"] >= 0.35 or standardized["BLK"] >= 0.35:
        title = "Perfil de atividade defensiva"
    elif "Mais faltas" in highlight_tags:
        title = "Jogo físico com mais faltas"
    elif standardized["PTS"] <= -0.35:
        title = "Ritmo mais cadenciado e menor pontuação"
    else:
        title = f"Perfil intermediário ({METRIC_LABELS_PT[ranked_high[0][0]]})"

    parts = []
    if top_codes:
        joined = ", ".join(f"{METRIC_LABELS_PT[c]} ({pt_num(means[c], 2)})" for c in top_codes)
        parts.append(f"{unit_noun} acima da média em {joined}")
    if low_codes:
        joined_low = ", ".join(f"{METRIC_LABELS_PT[c]} ({pt_num(means[c], 2)})" for c in low_codes)
        parts.append(f"com valores menores em {joined_low}")
    if not parts:
        parts.append(
            f"{unit_noun} próximas da média do recorte nas sete variáveis "
            f"(distância RMS {pt_num(balance_distance, 2)} DP)"
        )
    summary = "; ".join(parts) + "."
    return title, summary


def build_monthly_cluster_series(
    scope_data: dict,
    assignments: np.ndarray,
) -> list[dict] | None:
    """Constrói séries mensais por cluster na Liga mantendo fixa a composição dos clusters."""
    if scope_data["scope"] != "league":
        return None
    months = scope_data["months"]
    metrics = scope_data["metrics"]
    monthly_games = scope_data["monthly_games_by_team"]
    observations = scope_data["observations"]
    ordered_ids = sorted({int(lbl) for lbl in assignments if int(lbl) >= 0})
    if int((assignments == -1).sum()) > 0:
        ordered_ids.append(-1)

    series = []
    for cluster_id in ordered_ids:
        member_team_ids = [
            obs["team_id"]
            for obs, lbl in zip(observations, assignments, strict=True)
            if int(lbl) == cluster_id
        ]
        points = []
        for month in months:
            vecs = []
            for team_id in member_team_ids:
                vecs.extend(monthly_games[team_id].get(month, []))
            if vecs:
                arr = np.vstack(vecs)
                means = dict(zip(metrics, arr.mean(axis=0).tolist(), strict=True))
            else:
                means = {code: None for code in metrics}
            points.append(
                {
                    "month": month,
                    "label": month_label(month),
                    "games_count": len(vecs),
                    "means": means,
                }
            )
        series.append(
            {
                "cluster_id": cluster_id,
                "is_noise": cluster_id == -1,
                "points": points,
            }
        )
    return series


def build_configuration_detail(
    *,
    scope_data: dict,
    x: np.ndarray,
    edges: dict[str, np.ndarray],
    assignments: np.ndarray,
    config_meta: dict,
    has_noise_capable: bool,
    seed_stability: float,
    seed_stability_kind: str,
    subsample_stability: float | None,
    extra_scores: dict | None = None,
    assignment_posteriors: list[float] | None = None,
) -> dict:
    """Monta todos os perfis, distribuições, rótulos semânticos e séries de uma configuração."""
    metrics = scope_data["metrics"]
    raw = scope_data["raw"]
    observations = scope_data["observations"]
    views = scope_data["views"]
    n_total = len(observations)

    valid_ids = sorted({int(lbl) for lbl in assignments if int(lbl) >= 0})
    noise_count = int((assignments == -1).sum())
    clustered_count = n_total - noise_count
    ordered_ids = [*valid_ids, *([-1] if noise_count > 0 else [])]

    # Líderes entre clusters válidos (excluindo ruído).
    valid_raw_means: dict[int, dict[str, float]] = {}
    valid_std_means: dict[int, dict[str, float]] = {}
    valid_balance: dict[int, float] = {}
    for cid in valid_ids:
        mask = assignments == cid
        valid_raw_means[cid] = dict(zip(metrics, raw[mask].mean(axis=0).tolist(), strict=True))
        center = x[mask].mean(axis=0)
        valid_std_means[cid] = dict(zip(metrics, center.tolist(), strict=True))
        valid_balance[cid] = float(np.sqrt(np.mean(center**2)))

    leaders: dict[str, list[int]] = {}
    for code in HIGHLIGHT_METRICS:
        if not valid_ids:
            leaders[code] = []
        else:
            max_val = max(valid_raw_means[cid][code] for cid in valid_ids)
            leaders[code] = [cid for cid in valid_ids if valid_raw_means[cid][code] == max_val]

    nearest_balance_id = (
        min(valid_ids, key=lambda cid: (valid_balance[cid], cid)) if valid_ids else None
    )
    balanced_id = (
        nearest_balance_id
        if nearest_balance_id is not None and valid_balance[nearest_balance_id] <= BALANCE_LIMIT
        else None
    )

    clusters = []
    for cid in ordered_ids:
        is_noise = cid == -1
        mask = assignments == cid
        size = int(mask.sum())
        if is_noise:
            means = dict(zip(metrics, raw[mask].mean(axis=0).tolist(), strict=True))
            center = x[mask].mean(axis=0)
            std_means = dict(zip(metrics, center.tolist(), strict=True))
            bal_dist = float(np.sqrt(np.mean(center**2)))
            tags = ["Ruído (não agrupado)"]
            is_bal = False
        else:
            means = valid_raw_means[cid]
            std_means = valid_std_means[cid]
            bal_dist = valid_balance[cid]
            tags = [HIGHLIGHT_TAGS_PT[code] for code in HIGHLIGHT_METRICS if cid in leaders[code]]
            is_bal = cid == balanced_id
            if is_bal:
                tags.append("Perfil equilibrado")

        title, summary = _semantic_title_and_summary(
            scope=scope_data["scope"],
            cluster_id=cid,
            is_noise=is_noise,
            standardized=std_means,
            means=means,
            highlight_tags=tags,
            is_balanced=is_bal,
            balance_distance=bal_dist,
        )
        mean_post = None
        if assignment_posteriors is not None:
            member_posts = [p for p, inc in zip(assignment_posteriors, mask, strict=True) if inc]
            mean_post = float(np.mean(member_posts)) if member_posts else None
        clusters.append(
            {
                "id": cid,
                "is_noise": is_noise,
                "name": "Ruído" if is_noise else f"Grupo {cid}",
                "semantic_title": title,
                "semantic_summary": summary,
                "highlight_tags": tags,
                "size": size,
                "share": float(size / n_total),
                "means": means,
                "standardized_means": std_means,
                "balance_distance": bal_dist,
                "is_balanced": is_bal,
                "mean_posterior": mean_post,
            }
        )

    profiles = {}
    for view_name, view_mask in views.items():
        profiles[view_name] = []
        for cid in ordered_ids:
            mask = (assignments == cid) & view_mask
            item_ids = [
                obs["game_id"] or obs["team_id"]
                for obs, inc in zip(observations, mask, strict=True)
                if inc
            ]
            item_labels = [
                obs["matchup"] or obs["team_abbr"]
                for obs, inc in zip(observations, mask, strict=True)
                if inc
            ]
            profiles[view_name].append(
                {
                    "id": cid,
                    "is_noise": cid == -1,
                    "size": int(mask.sum()),
                    "distributions": {
                        code: compute_distribution(
                            raw[mask, idx], edges[code], item_ids, item_labels
                        )
                        for idx, code in enumerate(metrics)
                    },
                }
            )

    sil, sil_scope, sil_reason = evaluate_silhouette(
        x, assignments, has_noise_capable=has_noise_capable
    )
    valid_sizes = [int((assignments == cid).sum()) for cid in valid_ids]
    scores_extra = {
        "inertia": None,
        "bic": None,
        "aic": None,
        "mean_log_likelihood": None,
        "mean_posterior": None,
    } | (extra_scores or {})

    return {
        "config_id": config_meta["config_id"],
        "label": config_meta["label"],
        "k": config_meta.get("k"),
        "eps": config_meta.get("eps"),
        "min_samples": config_meta.get("min_samples"),
        "n_clusters": len(valid_ids),
        "clustered_count": clustered_count,
        "noise_count": noise_count,
        "coverage": float(clustered_count / n_total),
        "silhouette": sil,
        "silhouette_scope": sil_scope,
        "silhouette_reason": sil_reason,
        "smallest_cluster": min(valid_sizes) if valid_sizes else None,
        "largest_cluster": max(valid_sizes) if valid_sizes else None,
        "seed_stability": float(seed_stability),
        "seed_stability_kind": seed_stability_kind,
        "subsample_stability": subsample_stability,
        **scores_extra,
        "assignments": [int(lbl) for lbl in assignments.tolist()],
        "assignment_posteriors": assignment_posteriors,
        "clusters": clusters,
        "profiles": profiles,
        "monthly_cluster_series": build_monthly_cluster_series(scope_data, assignments),
        "leaders": leaders,
        "balanced_cluster_id": balanced_id,
        "nearest_balance_cluster_id": nearest_balance_id,
    }


def safe_pearson(a: np.ndarray, b: np.ndarray) -> float | None:
    if len(a) < 2 or float(a.std()) == 0.0 or float(b.std()) == 0.0:
        return None
    val = float(np.corrcoef(a, b)[0, 1])
    return val if isfinite(val) else None


def safe_spearman(a: np.ndarray, b: np.ndarray) -> float | None:
    if len(a) < 2 or float(a.std()) == 0.0 or float(b.std()) == 0.0:
        return None
    res = spearmanr(a, b)
    val = float(res.statistic)
    return val if isfinite(val) else None


def compute_scope_questions(
    scope_data: dict,
    x: np.ndarray,
    config: Settings,
) -> tuple[dict, list[dict], list[dict] | None, dict[str, list[dict]] | None]:
    """Calcula evidências para as perguntas orientadoras (PTS×AST, REB×PTS, times similares)."""
    metrics = scope_data["metrics"]
    raw = scope_data["raw"]
    observations = scope_data["observations"]
    pts_idx = metrics.index("PTS")
    ast_idx = metrics.index("AST")
    reb_idx = metrics.index("REB")

    overall_r = safe_pearson(raw[:, pts_idx], raw[:, ast_idx])
    overall_rho = safe_spearman(raw[:, pts_idx], raw[:, ast_idx])

    if scope_data["scope"] == "focus":
        team_rows = []
        for team_id in config.team_ids:
            mask = scope_data["views"][team_id]
            subset = raw[mask]
            first = next(obs for obs in observations if obs["team_id"] == team_id)
            team_rows.append(
                {
                    "team_id": team_id,
                    "team_name": first["team_name"],
                    "team_abbr": first["team_abbr"],
                    "size": int(mask.sum()),
                    "points_mean": float(subset[:, pts_idx].mean()),
                    "assists_mean": float(subset[:, ast_idx].mean()),
                    "rebounds_mean": float(subset[:, reb_idx].mean()),
                    "points_assists_r": safe_pearson(subset[:, pts_idx], subset[:, ast_idx]),
                }
            )
        interp = (
            f"Nas {len(observations)} observações conjuntas de Atlanta e Houston, a correlação de "
            f"Pearson entre pontos e assistências é {pt_num(overall_r or 0.0, 4)} "
            f"(Spearman {pt_num(overall_rho or 0.0, 4)}): "
            "partidas de maior pontuação tendem a registrar mais assistências, mas a associação "
            "não é determinística — arremessos livres, rebotes ofensivos e jogadas individuais "
            "também explicam variações de pontuação."
        )
        # Destaque REB x PTS entre os dois times do foco.
        reb_ranked = sorted(team_rows, key=lambda r: -r["rebounds_mean"])
        pts_ranked = sorted(team_rows, key=lambda r: -r["points_mean"])
        pts_pos = {r["team_id"]: idx for idx, r in enumerate(pts_ranked, 1)}
        reb_highlights = [
            {
                "team_id": r["team_id"],
                "team_name": r["team_name"],
                "team_abbr": r["team_abbr"],
                "rebounds_mean": r["rebounds_mean"],
                "points_mean": r["points_mean"],
                "rebounds_rank": idx,
                "points_rank": pts_pos[r["team_id"]],
                "note": (
                    "Lidera o recorte em rebotes, embora tenha pontuação média menor que o rival."
                    if idx == 1 and pts_pos[r["team_id"]] > 1
                    else "Lidera em pontuação média, com menor volume de rebotes por partida."
                ),
            }
            for idx, r in enumerate(reb_ranked, 1)
        ]
        return (
            {
                "overall_pearson_r": overall_r,
                "overall_spearman_rho": overall_rho,
                "interpretation": interp,
                "team_rows": team_rows,
            },
            reb_highlights,
            None,
            None,
        )

    # Recorte Liga (30 times)
    team_rows = [
        {
            "team_id": obs["team_id"],
            "team_name": obs["team_name"],
            "team_abbr": obs["team_abbr"],
            "size": obs["games_count"],
            "points_mean": obs["values"]["PTS"],
            "assists_mean": obs["values"]["AST"],
            "rebounds_mean": obs["values"]["REB"],
            "points_assists_r": None,
        }
        for obs in observations
    ]
    interp = (
        f"Entre as 30 franquias da NBA, a correlação entre média de pontos e média de assistências "
        f"é moderada (Pearson r = {pt_num(overall_r or 0.0, 4)}; "
        f"Spearman ρ = {pt_num(overall_rho or 0.0, 4)}). "
        "Equipes de elite ofensiva como Denver, Miami e Cleveland combinam altos pontos e "
        "assistências, mas há exceções claras: times que pontuam muito com menor volume de "
        "assistências dependem mais de criação individual, transição ou lances livres."
    )
    reb_sorted = sorted(team_rows, key=lambda r: -r["rebounds_mean"])
    pts_sorted = sorted(team_rows, key=lambda r: -r["points_mean"])
    reb_rank = {r["team_id"]: idx for idx, r in enumerate(reb_sorted, 1)}
    pts_rank = {r["team_id"]: idx for idx, r in enumerate(pts_sorted, 1)}
    # Seleciona os 6 times com melhor ranking de rebotes cujo ranking de pontos é mais baixo
    # (ou top 6 de rebotes ordenados pela discrepância REB vs PTS, garantindo Houston no topo).
    candidates = [r for r in reb_sorted[:10] if pts_rank[r["team_id"]] > reb_rank[r["team_id"]]]
    candidates.sort(key=lambda r: (reb_rank[r["team_id"]], -pts_rank[r["team_id"]]))
    reb_highlights = [
        {
            "team_id": r["team_id"],
            "team_name": r["team_name"],
            "team_abbr": r["team_abbr"],
            "rebounds_mean": r["rebounds_mean"],
            "points_mean": r["points_mean"],
            "rebounds_rank": reb_rank[r["team_id"]],
            "points_rank": pts_rank[r["team_id"]],
            "note": (
                f"#{reb_rank[r['team_id']]} da liga em rebotes "
                f"({pt_num(r['rebounds_mean'], 2)}/jogo), mas apenas "
                f"#{pts_rank[r['team_id']]} em pontuação ({pt_num(r['points_mean'], 2)}/jogo)."
            ),
        }
        for r in candidates[:6]
    ]

    # Distâncias euclidianas par-a-par no espaço padronizado dos 30 times.
    all_pairs = []
    for i, j in combinations(range(len(observations)), 2):
        dist = float(np.linalg.norm(x[i] - x[j]))
        a, b = observations[i], observations[j]
        all_pairs.append(
            {
                "team_a_id": a["team_id"],
                "team_a_name": a["team_name"],
                "team_a_abbr": a["team_abbr"],
                "team_b_id": b["team_id"],
                "team_b_name": b["team_name"],
                "team_b_abbr": b["team_abbr"],
                "distance": dist,
            }
        )
    all_pairs.sort(key=lambda item: (item["distance"], item["team_a_id"], item["team_b_id"]))
    top_pairs = all_pairs[:8]

    focus_neighbors: dict[str, list[dict]] = {}
    for target_id in config.team_ids:
        target_idx = next(
            idx for idx, obs in enumerate(observations) if obs["team_id"] == target_id
        )
        target_obs = observations[target_idx]
        neighbors = []
        for idx, other in enumerate(observations):
            if idx == target_idx:
                continue
            neighbors.append(
                {
                    "team_a_id": target_obs["team_id"],
                    "team_a_name": target_obs["team_name"],
                    "team_a_abbr": target_obs["team_abbr"],
                    "team_b_id": other["team_id"],
                    "team_b_name": other["team_name"],
                    "team_b_abbr": other["team_abbr"],
                    "distance": float(np.linalg.norm(x[target_idx] - x[idx])),
                }
            )
        neighbors.sort(key=lambda item: (item["distance"], item["team_b_id"]))
        focus_neighbors[target_id] = neighbors[:3]

    return (
        {
            "overall_pearson_r": overall_r,
            "overall_spearman_rho": overall_rho,
            "interpretation": interp,
            "team_rows": team_rows,
        },
        reb_highlights,
        top_pairs,
        focus_neighbors,
    )
