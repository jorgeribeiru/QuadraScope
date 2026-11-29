"""Orquestrador offline completo do Projeto 2 (Partes 1, 2 e 3 · 5 algoritmos × 2 recortes)."""

import numpy as np
from sklearn.metrics import adjusted_rand_score
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

from backend.analytics.clustering_common import (
    compute_scope_questions,
    prepare_focus_scope,
    prepare_league_scope,
    pt_num,
)
from backend.analytics.clustering_methods import ALGORITHM_NAMES, ALGORITHMS, RUNNERS
from backend.app.config import Settings

SCOPES = ("focus", "league")


def _native_metric(algorithm: str, cfg: dict) -> tuple[str, float | None]:
    if algorithm == "kmeans":
        return "Inércia (WCSS)", cfg["inertia"]
    if algorithm == "gmm":
        return "BIC", cfg["bic"]
    if algorithm == "dbscan":
        return "Cobertura (%)", cfg["coverage"] * 100.0
    if algorithm == "hierarchical":
        return "Estab. subamostra (ARI)", cfg["subsample_stability"]
    return "Estab. subamostra (ARI)", cfg["subsample_stability"]


def _algorithm_summary_note(algorithm: str, cfg: dict) -> str:
    if algorithm == "dbscan":
        sil_txt = pt_num(cfg["silhouette"], 4) if cfg["silhouette"] is not None else "indefinida"
        return (
            f"Detecta {cfg['n_clusters']} grupos densos e isola {cfg['noise_count']} pontos "
            f"atípicos ({pt_num((1 - cfg['coverage']) * 100, 1)}% de ruído); silhueta {sil_txt} "
            "restrita aos pontos agrupados."
        )
    if algorithm == "gmm":
        return (
            f"Agrupamento probabilístico com confiança posterior média de "
            f"{pt_num((cfg['mean_posterior'] or 0) * 100, 1)}% e BIC de {pt_num(cfg['bic'], 2)}."
        )
    if algorithm == "hierarchical":
        return (
            "Partição determinística por variância mínima (Ward), permitindo acompanhar "
            "a hierarquia de fusões entre perfis."
        )
    if algorithm == "spectral":
        return (
            "Partição baseada no grafo de vizinhança local, capaz de capturar estruturas "
            "não estritamente esféricas no espaço 7D."
        )
    return (
        f"Partição centrada na média euclidiana com inércia {pt_num(cfg['inertia'], 2)} e "
        "interpretação direta dos centroides."
    )


def _build_scope_comparison(
    scope_data: dict,
    x: np.ndarray,
    artifacts_by_algo: dict[str, dict],
    config: Settings,
) -> dict:
    n_total = len(scope_data["observations"])
    rows = []
    recommended_assignments: dict[str, np.ndarray] = {}
    for algo in ALGORITHMS:
        artifact = artifacts_by_algo[algo]
        rec_id = artifact["recommended_config"]
        cfg = next(c for c in artifact["configurations"] if c["config_id"] == rec_id)
        recommended_assignments[algo] = np.array(cfg["assignments"], dtype=int)
        native_label, native_val = _native_metric(algo, cfg)
        valid_sizes = [c["size"] for c in cfg["clusters"] if not c["is_noise"]]
        rows.append(
            {
                "algorithm": algo,
                "algorithm_name": ALGORITHM_NAMES[algo],
                "recommended_config": rec_id,
                "config_label": cfg["label"],
                "n_clusters": cfg["n_clusters"],
                "clustered_count": cfg["clustered_count"],
                "noise_count": cfg["noise_count"],
                "coverage": cfg["coverage"],
                "silhouette": cfg["silhouette"],
                "silhouette_scope": cfg["silhouette_scope"],
                "smallest_cluster": cfg["smallest_cluster"],
                "largest_cluster": cfg["largest_cluster"],
                "seed_stability": cfg["seed_stability"],
                "seed_stability_kind": cfg["seed_stability_kind"],
                "subsample_stability": cfg["subsample_stability"],
                "cluster_sizes": valid_sizes,
                "native_metric_label": native_label,
                "native_metric_value": native_val,
                "summary_note": _algorithm_summary_note(algo, cfg),
            }
        )

    agreement = []
    for algo_a in ALGORITHMS:
        labels_a = recommended_assignments[algo_a]
        for algo_b in ALGORITHMS:
            labels_b = recommended_assignments[algo_b]
            valid = (labels_a >= 0) & (labels_b >= 0)
            eval_n = int(valid.sum())
            ari = (
                float(adjusted_rand_score(labels_a[valid], labels_b[valid]))
                if eval_n >= 2
                else None
            )
            agreement.append(
                {
                    "algorithm_a": algo_a,
                    "algorithm_b": algo_b,
                    "ari": ari,
                    "evaluated_n": eval_n,
                    "coverage_ratio": float(eval_n / n_total),
                }
            )

    # Tomada de decisão: prioriza cobertura integral (100%) e maior silhueta,
    # evitando recomendar método que descarta parcela relevante das observações como ruído.
    full_coverage = [r for r in rows if r["coverage"] == 1.0 and r["silhouette"] is not None]
    best_row = max(
        full_coverage or rows,
        key=lambda r: (
            r["silhouette"] if r["silhouette"] is not None else -2.0,
            r["subsample_stability"] if r["subsample_stability"] is not None else -2.0,
        ),
    )
    dbscan_row = next(r for r in rows if r["algorithm"] == "dbscan")
    scope_label = (
        "recorte Atlanta e Houston (149 observações time-partida)"
        if scope_data["scope"] == "focus"
        else "recorte da Liga completa (30 franquias da NBA)"
    )
    db_sil = (
        pt_num(dbscan_row["silhouette"], 4)
        if dbscan_row["silhouette"] is not None
        else "indefinida"
    )
    decision_summary = (
        f"No {scope_label}, a recomendação principal para tomada de decisão é "
        f"{best_row['algorithm_name']} ({best_row['config_label']}), que alcança silhueta de "
        f"{pt_num(best_row['silhouette'], 4)} com cobertura integral de 100% das observações, "
        f"menor grupo de {best_row['smallest_cluster']} itens e estabilidade por subamostragem "
        f"de {pt_num(best_row['subsample_stability'] or 0, 4)}. "
        f"O DBSCAN ({dbscan_row['config_label']}) atua como ferramenta complementar de diagnóstico "
        f"para isolar {dbscan_row['noise_count']} observações atípicas "
        f"({pt_num((1 - dbscan_row['coverage']) * 100, 1)}% de ruído), mas sua silhueta ({db_sil}) "
        "não deve ser comparada isoladamente sem considerar a perda de cobertura. "
        "Em todos os métodos, silhuetas abaixo de 0,25 indicam um contínuo estatístico sem "
        "fronteiras rígidas — os grupos representam regimes de desempenho úteis para análise "
        "tática, não categorias absolutas."
    )

    points_assists, reb_vs_pts, similar_pairs, focus_neighbors = compute_scope_questions(
        scope_data, x, config
    )
    return {
        "scope": scope_data["scope"],
        "observation_count": n_total,
        "team_count": scope_data["team_count"],
        "period_from": scope_data["period_from"],
        "period_to": scope_data["period_to"],
        "metrics": scope_data["metrics"],
        "algorithms": rows,
        "agreement_matrix": agreement,
        "recommended_algorithm": best_row["algorithm"],
        "decision_summary": decision_summary,
        "points_assists": points_assists,
        "rebounds_vs_points": reb_vs_pts,
        "similar_team_pairs": similar_pairs,
        "focus_team_neighbors": focus_neighbors,
    }


def build_project_two(rows: list[dict], config: Settings) -> dict:
    """Executa todos os 5 algoritmos nos recortes focus e league sob threadpool_limits(1)."""
    scope_builders = {
        "focus": prepare_focus_scope,
        "league": prepare_league_scope,
    }
    artifacts: dict[str, dict[str, dict]] = {}
    summaries: dict[str, dict] = {}
    with threadpool_limits(limits=1):
        for scope_name in SCOPES:
            scope_data = scope_builders[scope_name](rows, config)
            raw = scope_data["raw"]
            metrics = scope_data["metrics"]
            x = StandardScaler().fit_transform(raw)
            edges = {
                code: np.histogram_bin_edges(raw[:, idx], bins=8)
                for idx, code in enumerate(metrics)
            }
            artifacts[scope_name] = {}
            for algo in ALGORITHMS:
                artifacts[scope_name][algo] = RUNNERS[algo](scope_data, x, edges)
            summaries[scope_name] = _build_scope_comparison(
                scope_data, x, artifacts[scope_name], config
            )
    return {"summary": {"scopes": summaries}, "artifacts": artifacts}
