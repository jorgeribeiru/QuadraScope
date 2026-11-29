"""Leitura e validação independente do release de agrupamento do Projeto 2."""

from collections import Counter
from math import isclose, sqrt
from pathlib import Path
from statistics import fmean, pstdev, quantiles, stdev

from backend.app.config import Settings
from backend.artifacts.clustering_models import (
    AlgorithmArtifact,
    ConfigScore,
    ProjectTwoManifest,
    ProjectTwoSummary,
)
from backend.artifacts.models import CurrentPointer
from backend.artifacts.serialization import canonical_bytes, digest, read_json, validate_model
from backend.artifacts.validation import require

DIRECTORY = "projeto-2"
SCOPES = ("focus", "league")
ALGORITHMS = ("kmeans", "hierarchical", "dbscan", "gmm", "spectral")


def _artifact_relpath(scope: str, algorithm: str) -> str:
    return f"{scope}/{algorithm}.json"


def _validate_distribution(
    distribution: dict,
    observed: list[float],
    members: list[dict],
    bounds: list[float],
) -> None:
    box, counts = distribution["box"], distribution["histogram"]
    expected = [0] * 8
    for value in observed:
        index = min(sum(value >= edge for edge in bounds[1:]), 7)
        expected[index] += 1
    quartiles = quantiles(observed, n=4, method="inclusive") if len(observed) > 1 else observed * 3
    q1, _, q3 = quartiles
    iqr = q3 - q1
    margin = 1.5 * iqr
    inner = [value for value in observed if q1 - margin <= value <= q3 + margin]
    outliers = [
        {
            "item_id": obs["game_id"] or obs["team_id"],
            "label": obs["matchup"] or obs["team_abbr"],
            "value": value,
        }
        for obs, value in zip(members, observed, strict=True)
        if not min(inner) <= value <= max(inner)
    ]
    mean_val = fmean(observed)
    std_val = stdev(observed) if len(observed) > 1 else None
    cv_val = (100.0 * std_val / mean_val) if std_val is not None and mean_val > 0 else None
    require(
        all(
            isclose(a, b, rel_tol=1e-9, abs_tol=1e-9)
            for a, b in zip(box, [min(inner), *quartiles, max(inner)], strict=True)
        )
        and counts == expected
        and len(distribution["outliers"]) == len(outliers)
        and all(
            a["item_id"] == b["item_id"]
            and a["label"] == b["label"]
            and isclose(a["value"], b["value"], rel_tol=1e-9, abs_tol=1e-9)
            for a, b in zip(distribution["outliers"], outliers, strict=True)
        )
        and isclose(distribution["mean"], mean_val, rel_tol=1e-9, abs_tol=1e-9)
        and isclose(distribution["iqr"], iqr, rel_tol=1e-9, abs_tol=1e-9)
        and (
            distribution["std"] is None
            if std_val is None
            else distribution["std"] is not None
            and isclose(distribution["std"], std_val, rel_tol=1e-9, abs_tol=1e-9)
        )
        and (
            distribution["cv"] is None
            if cv_val is None
            else distribution["cv"] is not None
            and isclose(distribution["cv"], cv_val, rel_tol=1e-9, abs_tol=1e-9)
        ),
        "Distribuição de cluster inconsistente.",
    )


def validate_algorithm_artifact(artifact: dict, config: Settings) -> None:
    require(artifact["metrics"] == list(config.metrics), "Métricas incompatíveis.")
    scope = artifact["scope"]
    observations = artifact["observations"]
    metrics = list(config.metrics)
    metric_set = set(metrics)

    if scope == "focus":
        teams = Counter(obs["team_id"] for obs in observations)
        require(set(teams) == set(config.team_ids), "Cobertura de times inválida em focus.")
        keys = {(obs["team_id"], obs["game_id"]) for obs in observations}
        require(len(keys) == len(observations) and len(observations) > 4, "Partidas inválidas.")
        expected_views = {"all", *config.team_ids}
    else:
        keys = {obs["team_id"] for obs in observations}
        require(len(keys) == len(observations) == 30, "Cobertura da liga exige 30 equipes.")
        expected_views = {"all"}

    require(
        all(set(obs["values"]) == metric_set for obs in observations),
        "Métricas incompletas nas observações.",
    )
    values = {code: [obs["values"][code] for obs in observations] for code in metrics}
    means = {code: fmean(series) for code, series in values.items()}
    scales = {code: pstdev(series) or 1.0 for code, series in values.items()}

    edges = artifact["histogram_edges"]
    require(set(edges) == metric_set, "Classes do histograma incompletas.")
    for code, bounds in edges.items():
        require(
            len(bounds) == 9
            and all(left < right for left, right in zip(bounds, bounds[1:], strict=False))
            and min(values[code]) >= bounds[0] - 1e-12
            and max(values[code]) <= bounds[-1] + 1e-12,
            "Limites de classe do histograma inválidos.",
        )

    configurations = artifact["configurations"]
    require(len(configurations) >= 3, "Configurações insuficientes.")
    config_ids = [item["config_id"] for item in configurations]
    require(len(set(config_ids)) == len(config_ids), "IDs de configuração duplicados.")
    require(artifact["recommended_config"] in config_ids, "Configuração recomendada inexistente.")

    for cfg in configurations:
        assignments = cfg["assignments"]
        require(len(assignments) == len(observations), "Tamanho de atribuições inválido.")
        valid_ids = sorted({lbl for lbl in assignments if lbl >= 0})
        noise_count = sum(1 for lbl in assignments if lbl == -1)
        require(cfg["n_clusters"] == len(valid_ids), "n_clusters inconsistente.")
        require(cfg["noise_count"] == noise_count, "noise_count inconsistente.")
        require(
            cfg["clustered_count"] == len(observations) - noise_count,
            "clustered_count inconsistente.",
        )
        require(
            isclose(cfg["coverage"], cfg["clustered_count"] / len(observations), abs_tol=1e-12),
            "coverage inconsistente.",
        )
        expected_cluster_ids = [*valid_ids, *([-1] if noise_count > 0 else [])]
        require(
            [c["id"] for c in cfg["clusters"]] == expected_cluster_ids,
            "IDs de clusters inconsistentes.",
        )
        require(set(cfg["profiles"]) == expected_views, "Vistas de perfil incompletas.")
        counts = Counter(assignments)
        if valid_ids:
            valid_counts = [counts[cid] for cid in valid_ids]
            require(cfg["smallest_cluster"] == min(valid_counts), "smallest_cluster inconsistente.")
            require(cfg["largest_cluster"] == max(valid_counts), "largest_cluster inconsistente.")
        else:
            require(
                cfg["smallest_cluster"] is None and cfg["largest_cluster"] is None,
                "Tamanhos de grupo devem ser nulos sem clusters válidos.",
            )

        if cfg["n_clusters"] < 2:
            require(
                cfg["silhouette"] is None and cfg["silhouette_scope"] == "undefined",
                "Silhueta deve ser indefinida com menos de 2 clusters.",
            )
        else:
            require(cfg["silhouette"] is not None, "Silhueta ausente com ≥ 2 clusters.")

        for cluster in cfg["clusters"]:
            cid = cluster["id"]
            members = [
                obs for obs, lbl in zip(observations, assignments, strict=True) if lbl == cid
            ]
            require(
                cluster["size"] == len(members)
                and cluster["is_noise"] == (cid == -1)
                and isclose(cluster["share"], len(members) / len(observations), abs_tol=1e-12),
                "Tamanho ou proporção de cluster inconsistente.",
            )
            centers = cluster["standardized_means"]
            require(
                all(
                    isclose(
                        cluster["means"][code],
                        fmean(obs["values"][code] for obs in members),
                        rel_tol=1e-9,
                        abs_tol=1e-9,
                    )
                    and isclose(
                        centers[code],
                        (cluster["means"][code] - means[code]) / scales[code],
                        rel_tol=1e-9,
                        abs_tol=1e-9,
                    )
                    for code in metrics
                )
                and isclose(
                    cluster["balance_distance"],
                    sqrt(fmean(value**2 for value in centers.values())),
                    rel_tol=1e-9,
                    abs_tol=1e-9,
                ),
                "Médias ou balance_distance inconsistentes.",
            )

        for view_name, view_rows in cfg["profiles"].items():
            require(
                [row["id"] for row in view_rows] == expected_cluster_ids,
                "Grupos da vista inconsistentes.",
            )
            selected = [
                (obs, lbl)
                for obs, lbl in zip(observations, assignments, strict=True)
                if view_name == "all" or obs["team_id"] == view_name
            ]
            for row in view_rows:
                members = [obs for obs, lbl in selected if lbl == row["id"]]
                require(
                    row["size"] == len(members) and set(row["distributions"]) == metric_set,
                    "Contagem da vista inconsistente.",
                )
                for code, dist in row["distributions"].items():
                    if not members:
                        require(dist is None, "Distribuição deve ser nula para grupo vazio.")
                        continue
                    require(dist is not None, "Distribuição ausente.")
                    observed = [obs["values"][code] for obs in members]
                    _validate_distribution(dist, observed, members, edges[code])


def validate_summary(summary: dict, artifacts: dict[str, dict[str, dict]]) -> None:
    require(set(summary["scopes"]) == set(SCOPES), "Recortes incompletos no resumo.")
    for scope in SCOPES:
        scope_sum = summary["scopes"][scope]
        require(
            [row["algorithm"] for row in scope_sum["algorithms"]] == list(ALGORITHMS),
            "Algoritmos incompletos na comparação.",
        )
        require(len(scope_sum["agreement_matrix"]) == 25, "Matriz ARI deve ser 5×5.")
        for row in scope_sum["algorithms"]:
            art = artifacts[scope][row["algorithm"]]
            require(
                row["recommended_config"] == art["recommended_config"],
                "Recomendação diverge entre artefato e resumo.",
            )


class ClusteringRepository:
    """Snapshot readonly validado do Projeto 2 (ambos recortes e 5 algoritmos)."""

    def __init__(self, processed: Path, config: Settings):
        root = (processed / DIRECTORY).resolve()
        pointer = validate_model(CurrentPointer, read_json(root / "current.json"))
        releases = (root / "releases").resolve()
        release = (releases / pointer["release_id"]).resolve()
        require(
            releases.is_relative_to(root) and release == releases / pointer["release_id"],
            "Caminho de release do Projeto 2 inválido.",
        )
        manifest_path = release / "manifest.json"
        manifest = validate_model(ProjectTwoManifest, read_json(manifest_path))
        identity = {key: value for key, value in manifest.items() if key != "release_id"}
        require(
            pointer["release_id"] == manifest["release_id"] == digest(canonical_bytes(identity))
            and pointer["manifest_sha256"] == digest(manifest_path.read_bytes())
            and manifest["dataset_sha256"] == config.expected_dataset_sha256,
            "Identidade do release do Projeto 2 incompatível.",
        )

        expected_files = {"summary.json"} | {
            _artifact_relpath(scope, algo) for scope in SCOPES for algo in ALGORITHMS
        }
        require(set(manifest["artifacts"]) == expected_files, "Inventário de artefatos incompleto.")

        def load_checked(relpath: str, model):
            path = (release / relpath).resolve()
            require(path.is_relative_to(release) and path.is_file(), f"Artefato ausente: {relpath}")
            raw_bytes = path.read_bytes()
            meta = manifest["artifacts"][relpath]
            require(
                digest(raw_bytes) == meta["sha256"] and len(raw_bytes) == meta["size_bytes"],
                f"Hash ou tamanho divergente em {relpath}.",
            )
            return validate_model(model, read_json(path))

        summary = load_checked("summary.json", ProjectTwoSummary)
        artifacts: dict[str, dict[str, dict]] = {}
        for scope in SCOPES:
            artifacts[scope] = {}
            for algo in ALGORITHMS:
                art = load_checked(_artifact_relpath(scope, algo), AlgorithmArtifact)
                validate_algorithm_artifact(art, config)
                require(
                    manifest["scopes"][scope][algo]
                    == [cfg["config_id"] for cfg in art["configurations"]],
                    f"Catálogo de configurações divergente em {scope}/{algo}.",
                )
                artifacts[scope][algo] = art
        validate_summary(summary, artifacts)

        self.manifest = manifest
        self.summary = summary
        self.artifacts = artifacts
        self.release_path = release

    def clustering(self, scope: str, algorithm: str, config_id: str | None) -> dict:
        artifact = self.artifacts[scope][algorithm]
        target = config_id if config_id is not None else artifact["recommended_config"]
        configurations = artifact["configurations"]
        selected = next((cfg for cfg in configurations if cfg["config_id"] == target), None)
        if selected is None:
            valid = ", ".join(cfg["config_id"] for cfg in configurations)
            raise KeyError(
                f"Configuração inválida '{target}' para {algorithm} em {scope}. Opções: {valid}."
            )
        score_fields = ConfigScore.model_fields
        return {key: value for key, value in artifact.items() if key != "configurations"} | {
            "manifest": self.manifest,
            "scores": [{field: item[field] for field in score_fields} for item in configurations],
            "configuration": selected,
        }

    def comparison(self, scope: str) -> dict:
        return {
            "manifest": self.manifest,
            "summary": self.summary["scopes"][scope],
        }
