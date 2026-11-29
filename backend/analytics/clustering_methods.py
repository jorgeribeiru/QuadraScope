"""Implementação offline dos 5 algoritmos de agrupamento do Projeto 2."""

from collections.abc import Callable

import numpy as np
from scipy.cluster.hierarchy import linkage as ward_linkage
from scipy.sparse.csgraph import connected_components
from sklearn.cluster import DBSCAN, AgglomerativeClustering, KMeans, SpectralClustering
from sklearn.mixture import GaussianMixture
from sklearn.neighbors import NearestNeighbors, kneighbors_graph

from backend.analytics.clustering_common import (
    BALANCE_LIMIT,
    PRIMARY_SEED,
    STABILITY_SEEDS,
    SUBSAMPLE_FRACTION,
    SUBSAMPLE_SEEDS,
    build_configuration_detail,
    compute_seed_stability,
    compute_subsample_stability,
    pt_num,
    relabel_by_points,
)

K_VALUES = (2, 3, 4)

DBSCAN_GRIDS: dict[str, tuple[tuple[float, int], ...]] = {
    "focus": (
        (1.6, 5),
        (1.6, 6),
        (1.8, 5),
        (1.8, 6),
        (2.0, 5),
    ),
    "league": (
        (1.8, 2),
        (1.8, 3),
        (2.0, 2),
        (2.0, 4),
        (2.2, 3),
    ),
}

SPECTRAL_NEIGHBORS: dict[str, int] = {"focus": 10, "league": 8}
GMM_COVARIANCE: dict[str, str] = {"focus": "tied", "league": "diag"}
ALGORITHMS = ("kmeans", "hierarchical", "dbscan", "gmm", "spectral")
ALGORITHM_NAMES = {
    "kmeans": "K-Means",
    "hierarchical": "Hierarchical Clustering (Ward)",
    "dbscan": "DBSCAN",
    "gmm": "Gaussian Mixture Model (GMM)",
    "spectral": "Spectral Clustering",
}


def _pick_parametric_recommended(configurations: list[dict]) -> tuple[dict, str]:
    valid = [cfg for cfg in configurations if cfg["silhouette"] is not None]
    best = max(valid, key=lambda cfg: (cfg["silhouette"], -cfg["k"]))
    reason = (
        f"Configuração {best['label']} obteve a maior silhueta média "
        f"({pt_num(best['silhouette'], 4)}) no recorte, com menor grupo de "
        f"{best['smallest_cluster']} observações e estabilidade por subamostragem "
        f"de {pt_num(best['subsample_stability'], 4)}."
        if best["subsample_stability"] is not None
        else f"Configuração {best['label']} obteve a maior silhueta média "
        f"({pt_num(best['silhouette'], 4)}) no recorte."
    )
    return best, reason


def _pick_dbscan_recommended(configurations: list[dict]) -> tuple[dict, str]:
    with_sil = [cfg for cfg in configurations if cfg["silhouette"] is not None]
    adequate = [cfg for cfg in with_sil if cfg["coverage"] >= 0.50]
    pool = adequate or with_sil or configurations
    best = max(
        pool,
        key=lambda cfg: (
            cfg["silhouette"] if cfg["silhouette"] is not None else -2.0,
            cfg["coverage"],
        ),
    )
    if best["silhouette"] is None:
        reason = (
            f"Nenhuma configuração da grade produziu ≥ 2 clusters válidos; "
            f"{best['label']} manteve a maior cobertura ({pt_num(best['coverage'] * 100, 1)}%)."
        )
    else:
        reason = (
            f"{best['label']} equilibra melhor separação e cobertura mínima (≥ 50%): "
            f"encontrou {best['n_clusters']} grupos com silhueta {pt_num(best['silhouette'], 4)} "
            f"sobre {best['clustered_count']} observações agrupadas "
            f"({pt_num(best['coverage'] * 100, 1)}%) e {best['noise_count']} pontos de ruído. "
            "Configurações com raio menor elevam a silhueta descartando grande parte dos dados."
        )
    return best, reason


def _artifact_shell(
    *,
    scope_data: dict,
    algorithm: str,
    parameters: dict,
    parameter_justifications: list[dict],
    edges: dict[str, np.ndarray],
    diagnostics: dict,
    configurations: list[dict],
    recommended: dict,
    recommendation_reason: str,
) -> dict:
    return {
        "scope": scope_data["scope"],
        "algorithm": algorithm,
        "algorithm_name": ALGORITHM_NAMES[algorithm],
        "metrics": scope_data["metrics"],
        "parameters": parameters,
        "parameter_justifications": parameter_justifications,
        "stability_seeds": [PRIMARY_SEED, *STABILITY_SEEDS],
        "subsample_runs": len(SUBSAMPLE_SEEDS),
        "subsample_fraction": SUBSAMPLE_FRACTION,
        "balance_limit": BALANCE_LIMIT,
        "period_from": scope_data["period_from"],
        "period_to": scope_data["period_to"],
        "histogram_edges": {key: value.tolist() for key, value in edges.items()},
        "observations": scope_data["observations"],
        "team_monthly_series": scope_data["team_monthly_series"],
        "diagnostics": diagnostics,
        "recommended_config": recommended["config_id"],
        "recommendation_reason": recommendation_reason,
        "configurations": configurations,
    }


def run_kmeans(scope_data: dict, x: np.ndarray, edges: dict[str, np.ndarray]) -> dict:
    params = {"init": "k-means++", "n_init": 30, "random_state": PRIMARY_SEED}
    configurations = []
    for k in K_VALUES:
        model = KMeans(n_clusters=k, **params).fit(x)
        assignments = relabel_by_points(model.labels_, x)
        seed_runs = [model.labels_] + [
            KMeans(n_clusters=k, **(params | {"random_state": seed})).fit_predict(x)
            for seed in STABILITY_SEEDS
        ]
        sub_stab = compute_subsample_stability(
            x, lambda data, kk=k: KMeans(n_clusters=kk, **params).fit_predict(data)
        )
        configurations.append(
            build_configuration_detail(
                scope_data=scope_data,
                x=x,
                edges=edges,
                assignments=assignments,
                config_meta={"config_id": str(k), "label": f"K = {k}", "k": k},
                has_noise_capable=False,
                seed_stability=compute_seed_stability(seed_runs),
                seed_stability_kind="stochastic_seeds",
                subsample_stability=sub_stab,
                extra_scores={"inertia": float(model.inertia_)},
            )
        )
    recommended, reason = _pick_parametric_recommended(configurations)
    justifications = [
        {
            "name": "n_clusters (K)",
            "value": "2, 3 e 4",
            "reason": "Permite comparar partições de granularidade crescente "
            "exigidas no enunciado.",
        },
        {
            "name": "init",
            "value": "k-means++",
            "reason": "Espaça os centroides iniciais proporcionalmente à distância quadrática, "
            "reduzindo convergência prematura a mínimos locais ruins.",
        },
        {
            "name": "n_init",
            "value": "30",
            "reason": "Executa 30 inicializações independentes e retém a de menor inércia (WCSS).",
        },
        {
            "name": "random_state",
            "value": str(PRIMARY_SEED),
            "reason": "Garante reprodutibilidade determinística das inicializações "
            "no ambiente fixo.",
        },
    ]
    return _artifact_shell(
        scope_data=scope_data,
        algorithm="kmeans",
        parameters=params,
        parameter_justifications=justifications,
        edges=edges,
        diagnostics={},
        configurations=configurations,
        recommended=recommended,
        recommendation_reason=reason,
    )


def run_hierarchical(scope_data: dict, x: np.ndarray, edges: dict[str, np.ndarray]) -> dict:
    params = {"linkage": "ward", "metric": "euclidean"}
    z = ward_linkage(x, method="ward")
    tail = min(10, len(z))
    merge_distances = [
        {
            "step": int(len(z) - tail + idx + 1),
            "resulting_clusters": int(tail - idx),
            "distance": float(z[len(z) - tail + idx, 2]),
        }
        for idx in range(tail)
    ]
    configurations = []
    for k in K_VALUES:
        model = AgglomerativeClustering(n_clusters=k, **params).fit(x)
        assignments = relabel_by_points(model.labels_, x)
        sub_stab = compute_subsample_stability(
            x, lambda data, kk=k: AgglomerativeClustering(n_clusters=kk, **params).fit_predict(data)
        )
        configurations.append(
            build_configuration_detail(
                scope_data=scope_data,
                x=x,
                edges=edges,
                assignments=assignments,
                config_meta={"config_id": str(k), "label": f"K = {k}", "k": k},
                has_noise_capable=False,
                seed_stability=1.0,
                seed_stability_kind="deterministic",
                subsample_stability=sub_stab,
            )
        )
    recommended, reason = _pick_parametric_recommended(configurations)
    justifications = [
        {
            "name": "n_clusters (K)",
            "value": "2, 3 e 4",
            "reason": "Define o corte horizontal do dendrograma para comparação "
            "direta com K-Means.",
        },
        {
            "name": "linkage",
            "value": "ward",
            "reason": "Minimiza o aumento da soma dos quadrados intra-cluster a cada fusão, "
            "evitando efeito de encadeamento (single) e grupos unitários extremos.",
        },
        {
            "name": "metric",
            "value": "euclidean",
            "reason": "Requerida pelo critério de Ward sobre as sete variáveis padronizadas.",
        },
        {
            "name": "Determinismo",
            "value": "Sem semente aleatória",
            "reason": "A aglomeração hierárquica é determinística para dados fixos; a robustez "
            "é avaliada por subamostragem (10 execuções de 85%).",
        },
    ]
    return _artifact_shell(
        scope_data=scope_data,
        algorithm="hierarchical",
        parameters=params,
        parameter_justifications=justifications,
        edges=edges,
        diagnostics={"linkage": "ward", "merge_distances": merge_distances},
        configurations=configurations,
        recommended=recommended,
        recommendation_reason=reason,
    )


def run_dbscan(scope_data: dict, x: np.ndarray, edges: dict[str, np.ndarray]) -> dict:
    scope = scope_data["scope"]
    grid = DBSCAN_GRIDS[scope]
    distinct_ms = sorted({ms for _, ms in grid})
    k_distance_curves: dict[str, list[float]] = {}
    for ms in distinct_ms:
        nn = NearestNeighbors(n_neighbors=ms, metric="euclidean").fit(x)
        dists = np.sort(nn.kneighbors(x)[0][:, ms - 1])
        k_distance_curves[f"k={ms}"] = [float(val) for val in dists.tolist()]

    configurations = []
    for eps, min_samples in grid:
        config_id = f"eps{eps:.1f}_ms{min_samples}"
        label = f"eps = {eps:.1f} · min = {min_samples}".replace(".", ",")
        model = DBSCAN(eps=eps, min_samples=min_samples, metric="euclidean").fit(x)
        assignments = relabel_by_points(model.labels_, x)
        sub_stab = compute_subsample_stability(
            x,
            lambda data, e=eps, m=min_samples: DBSCAN(
                eps=e, min_samples=m, metric="euclidean"
            ).fit_predict(data),
        )
        configurations.append(
            build_configuration_detail(
                scope_data=scope_data,
                x=x,
                edges=edges,
                assignments=assignments,
                config_meta={
                    "config_id": config_id,
                    "label": label,
                    "eps": eps,
                    "min_samples": min_samples,
                },
                has_noise_capable=True,
                seed_stability=1.0,
                seed_stability_kind="deterministic",
                subsample_stability=sub_stab,
            )
        )
    recommended, reason = _pick_dbscan_recommended(configurations)
    params = {
        "metric": "euclidean",
        "grid_size": len(grid),
        "eps_range": f"{min(e for e, _ in grid):.1f}–{max(e for e, _ in grid):.1f}",
        "min_samples_range": f"{min(distinct_ms)}–{max(distinct_ms)}",
    }
    justifications = [
        {
            "name": "eps (raio da vizinhança)",
            "value": params["eps_range"],
            "reason": "Calibrado pela distribuição de k-distâncias no espaço padronizado 7D; "
            "inclui regimes densos (múltiplos grupos), intermediários e um regime amplo "
            "com 1 único cluster para evidenciar quando a silhueta fica indefinida.",
        },
        {
            "name": "min_samples",
            "value": params["min_samples_range"],
            "reason": (
                "Em 149 observações, 5–6 vizinhos equilibram detecção de núcleos e ruído."
                if scope == "focus"
                else "Em apenas 30 equipes (7D), valores de 2 a 4 evitam classificar "
                "toda a liga como ruído."
            ),
        },
        {
            "name": "Tratamento de ruído (-1)",
            "value": "Separado dos clusters",
            "reason": "Observações sem densidade local suficiente recebem rótulo -1, "
            "são exibidas à parte e excluídas do cálculo da silhueta (com cobertura reportada).",
        },
    ]
    return _artifact_shell(
        scope_data=scope_data,
        algorithm="dbscan",
        parameters=params,
        parameter_justifications=justifications,
        edges=edges,
        diagnostics={"k_distance_curves": k_distance_curves},
        configurations=configurations,
        recommended=recommended,
        recommendation_reason=reason,
    )


def run_gmm(scope_data: dict, x: np.ndarray, edges: dict[str, np.ndarray]) -> dict:
    scope = scope_data["scope"]
    cov_type = GMM_COVARIANCE[scope]
    params = {
        "covariance_type": cov_type,
        "n_init": 30,
        "reg_covar": 1e-6,
        "random_state": PRIMARY_SEED,
    }
    configurations = []
    for k in K_VALUES:
        model = GaussianMixture(n_components=k, **params).fit(x)
        raw_labels = model.predict(x)
        probs = model.predict_proba(x)
        max_probs = [float(p) for p in probs.max(axis=1).tolist()]
        assignments = relabel_by_points(raw_labels, x)
        seed_runs = [raw_labels] + [
            GaussianMixture(n_components=k, **(params | {"random_state": seed})).fit_predict(x)
            for seed in STABILITY_SEEDS
        ]
        sub_stab = compute_subsample_stability(
            x, lambda data, kk=k: GaussianMixture(n_components=kk, **params).fit_predict(data)
        )
        configurations.append(
            build_configuration_detail(
                scope_data=scope_data,
                x=x,
                edges=edges,
                assignments=assignments,
                config_meta={"config_id": str(k), "label": f"K = {k}", "k": k},
                has_noise_capable=False,
                seed_stability=compute_seed_stability(seed_runs),
                seed_stability_kind="stochastic_seeds",
                subsample_stability=sub_stab,
                extra_scores={
                    "bic": float(model.bic(x)),
                    "aic": float(model.aic(x)),
                    "mean_log_likelihood": float(model.score(x)),
                    "mean_posterior": float(np.mean(max_probs)),
                },
                assignment_posteriors=max_probs,
            )
        )
    recommended, reason = _pick_parametric_recommended(configurations)
    cov_reason = (
        "Matriz de covariância compartilhada (tied) modela correlações entre as 7 variáveis "
        "sem explodir o número de parâmetros livres em 149 observações."
        if cov_type == "tied"
        else "Matriz diagonal (diag) evita superajuste e covariâncias singulares com apenas "
        "30 equipes em 7 dimensões (full exigiria 28 parâmetros de covariância por componente)."
    )
    justifications = [
        {
            "name": "n_components (K)",
            "value": "2, 3 e 4",
            "reason": "Número de componentes gaussianas da mistura, alinhado aos demais métodos.",
        },
        {"name": "covariance_type", "value": cov_type, "reason": cov_reason},
        {
            "name": "n_init / reg_covar",
            "value": "30 / 1e-6",
            "reason": "30 reinicializações do algoritmo EM reduzem mínimos locais; regularização "
            "garante matrizes definidas positivas.",
        },
        {
            "name": "random_state",
            "value": str(PRIMARY_SEED),
            "reason": "Reprodutibilidade exata da inicialização do EM e comparação de sementes.",
        },
    ]
    return _artifact_shell(
        scope_data=scope_data,
        algorithm="gmm",
        parameters=params,
        parameter_justifications=justifications,
        edges=edges,
        diagnostics={"covariance_type": cov_type},
        configurations=configurations,
        recommended=recommended,
        recommendation_reason=reason,
    )


def run_spectral(scope_data: dict, x: np.ndarray, edges: dict[str, np.ndarray]) -> dict:
    scope = scope_data["scope"]
    n_neighbors = SPECTRAL_NEIGHBORS[scope]
    params = {
        "affinity": "nearest_neighbors",
        "n_neighbors": n_neighbors,
        "assign_labels": "kmeans",
        "n_init": 30,
        "random_state": PRIMARY_SEED,
    }
    graph = kneighbors_graph(x, n_neighbors=n_neighbors, mode="connectivity", include_self=True)
    affinity = 0.5 * (graph + graph.T)
    n_components, _ = connected_components(affinity, directed=False)
    graph_connected = bool(n_components == 1)

    configurations = []
    for k in K_VALUES:
        model = SpectralClustering(n_clusters=k, **params).fit(x)
        assignments = relabel_by_points(model.labels_, x)
        seed_runs = [model.labels_] + [
            SpectralClustering(n_clusters=k, **(params | {"random_state": seed})).fit_predict(x)
            for seed in STABILITY_SEEDS
        ]
        sub_stab = compute_subsample_stability(
            x,
            lambda data, kk=k: SpectralClustering(n_clusters=kk, **params).fit_predict(data),
        )
        configurations.append(
            build_configuration_detail(
                scope_data=scope_data,
                x=x,
                edges=edges,
                assignments=assignments,
                config_meta={"config_id": str(k), "label": f"K = {k}", "k": k},
                has_noise_capable=False,
                seed_stability=compute_seed_stability(seed_runs),
                seed_stability_kind="stochastic_seeds",
                subsample_stability=sub_stab,
            )
        )
    recommended, reason = _pick_parametric_recommended(configurations)
    justifications = [
        {
            "name": "n_clusters (K)",
            "value": "2, 3 e 4",
            "reason": "Número de autovetores do Laplaciano normalizado usados na partição.",
        },
        {
            "name": "affinity / n_neighbors",
            "value": f"nearest_neighbors ({n_neighbors})",
            "reason": "Constrói grafo de vizinhança local menos sensível à escala global do "
            "kernel RBF; verificado como grafo totalmente conexo "
            f"({'sim' if graph_connected else 'não'}).",
        },
        {
            "name": "assign_labels / n_init",
            "value": "kmeans / 30",
            "reason": "Particiona os embeddings espectrais com 30 reinicializações K-Means.",
        },
        {
            "name": "random_state",
            "value": str(PRIMARY_SEED),
            "reason": "Fixa o vetor inicial do solver espectral e do K-Means final.",
        },
    ]
    return _artifact_shell(
        scope_data=scope_data,
        algorithm="spectral",
        parameters=params,
        parameter_justifications=justifications,
        edges=edges,
        diagnostics={
            "affinity": "nearest_neighbors",
            "n_neighbors": n_neighbors,
            "graph_connected": graph_connected,
        },
        configurations=configurations,
        recommended=recommended,
        recommendation_reason=reason,
    )


RUNNERS: dict[str, Callable[[dict, np.ndarray, dict[str, np.ndarray]], dict]] = {
    "kmeans": run_kmeans,
    "hierarchical": run_hierarchical,
    "dbscan": run_dbscan,
    "gmm": run_gmm,
    "spectral": run_spectral,
}
