"""Leitura independente do release de agrupamento."""

from collections import Counter
from math import isclose, sqrt
from pathlib import Path
from statistics import correlation, fmean, pstdev, quantiles

from backend.app.config import Settings
from backend.artifacts.kmeans_models import KMeansArtifact, KMeansManifest, Score
from backend.artifacts.models import CurrentPointer
from backend.artifacts.serialization import canonical_bytes, digest, read_json, validate_model
from backend.artifacts.validation import require

DIRECTORY = "projeto-2"


def validate_report(report: dict, config: Settings) -> None:
    require(report["metrics"] == list(config.metrics), "Métricas de agrupamento incompatíveis.")
    require(report["team_ids"] == list(config.team_ids), "Times de agrupamento incompatíveis.")
    games = report["games"]
    teams = Counter(game["team_id"] for game in games)
    require(set(teams) == set(config.team_ids), "Cobertura de times inválida.")
    keys = {(game["team_id"], game["game_id"]) for game in games}
    require(len(keys) == len(games) and len(games) > 4, "Partidas duplicadas ou insuficientes.")
    metrics = set(config.metrics)
    require(all(set(game["values"]) == metrics for game in games), "Métricas incompletas.")
    summaries = report["team_summaries"]
    require(
        [summary["team_id"] for summary in summaries] == list(config.team_ids), "Times inválidos."
    )
    for summary in summaries:
        selected = [game for game in games if game["team_id"] == summary["team_id"]]
        points = [game["values"]["PTS"] for game in selected]
        assists = [game["values"]["AST"] for game in selected]
        r = summary["points_assists_r"]
        expected_r = correlation(points, assists) if pstdev(points) and pstdev(assists) else None
        require(
            len(selected) == summary["size"]
            and isclose(fmean(points), summary["points_mean"])
            and isclose(fmean(assists), summary["assists_mean"])
            and (r is None if expected_r is None else r is not None and isclose(r, expected_r)),
            "Resumo ofensivo incompatível.",
        )
    values = {code: [game["values"][code] for game in games] for code in metrics}
    means = {code: fmean(series) for code, series in values.items()}
    scales = {code: pstdev(series) or 1.0 for code, series in values.items()}
    edges = report["histogram_edges"]
    require(set(edges) == metrics, "Classes do histograma incompletas.")
    for code, bounds in edges.items():
        require(
            len(bounds) == 9
            and all(left < right for left, right in zip(bounds, bounds[1:], strict=False)),
            "Limites de classe inválidos.",
        )
        require(
            min(values[code]) >= bounds[0] and max(values[code]) <= bounds[-1],
            "Valores fora do domínio das classes.",
        )
    configurations = report["configurations"]
    require([item["k"] for item in configurations] == [2, 3, 4], "Configurações incompletas.")
    for item in configurations:
        labels = list(range(1, item["k"] + 1))
        assignments = item["assignments"]
        require(
            len(assignments) == len(games) and set(assignments) == set(labels),
            "Atribuições de agrupamento inválidas.",
        )
        require([row["id"] for row in item["clusters"]] == labels, "Grupos incompatíveis.")
        require(set(item["profiles"]) == {"all", *teams}, "Seleções incompletas.")
        counts = Counter(assignments)
        require(min(counts.values()) == item["smallest_cluster"], "Menor grupo inconsistente.")
        for cluster in item["clusters"]:
            label = cluster["id"]
            members = [
                game for game, group in zip(games, assignments, strict=True) if group == label
            ]
            centers = cluster["standardized_means"]
            require(
                cluster["size"] == counts[label]
                and set(cluster["means"]) == set(centers) == metrics,
                "Perfil de grupo incompleto.",
            )
            require(
                all(
                    isclose(cluster["means"][code], fmean(game["values"][code] for game in members))
                    and isclose(
                        centers[code],
                        (cluster["means"][code] - means[code]) / scales[code],
                        abs_tol=1e-12,
                    )
                    for code in metrics
                )
                and isclose(
                    cluster["balance_distance"], sqrt(fmean(value**2 for value in centers.values()))
                ),
                "Médias de grupo inconsistentes.",
            )
        for team, rows in item["profiles"].items():
            selected = [
                (game, label)
                for game, label in zip(games, assignments, strict=True)
                if team == "all" or game["team_id"] == team
            ]
            require([row["id"] for row in rows] == labels, "Grupos da seleção incompatíveis.")
            for row in rows:
                members = [game for game, label in selected if row["id"] == label]
                require(
                    row["size"] == len(members) and set(row["distributions"]) == metrics,
                    "Contagem da seleção inconsistente.",
                )
                for code, distribution in row["distributions"].items():
                    if not members:
                        require(distribution is None, "Distribuição sem observações.")
                        continue
                    require(distribution is not None, "Distribuição ausente.")
                    box, counts = distribution["box"], distribution["histogram"]
                    expected = [0] * 8
                    bounds = edges[code]
                    observed = [game["values"][code] for game in members]
                    for value in observed:
                        index = min(sum(value >= edge for edge in bounds[1:]), 7)
                        expected[index] += 1
                    quartiles = (
                        quantiles(observed, n=4, method="inclusive")
                        if len(observed) > 1
                        else observed * 3
                    )
                    q1, _, q3 = quartiles
                    margin = 1.5 * (q3 - q1)
                    inner = [value for value in observed if q1 - margin <= value <= q3 + margin]
                    outliers = [
                        {"game_id": game["game_id"], "value": value}
                        for game, value in zip(members, observed, strict=True)
                        if not min(inner) <= value <= max(inner)
                    ]
                    require(
                        all(
                            isclose(a, b)
                            for a, b in zip(box, [min(inner), *quartiles, max(inner)], strict=True)
                        )
                        and counts == expected
                        and distribution["outliers"] == outliers,
                        "Distribuição inválida.",
                    )
    best = max(configurations, key=lambda item: (item["silhouette"], -item["k"]))
    require(report["recommended_k"] == best["k"], "Recomendação de K incompatível.")


class KMeansRepository:
    def __init__(self, processed: Path, config: Settings):
        root = (processed / DIRECTORY).resolve()
        pointer = validate_model(CurrentPointer, read_json(root / "current.json"))
        releases = (root / "releases").resolve()
        release = (releases / pointer["release_id"]).resolve()
        require(
            releases.is_relative_to(root) and release == releases / pointer["release_id"],
            "Caminho de release de agrupamento inválido.",
        )
        manifest_path = release / "manifest.json"
        manifest = validate_model(KMeansManifest, read_json(manifest_path))
        identity = {key: value for key, value in manifest.items() if key != "release_id"}
        require(
            pointer["release_id"] == manifest["release_id"] == digest(canonical_bytes(identity))
            and pointer["manifest_sha256"] == digest(manifest_path.read_bytes())
            and manifest["dataset_sha256"] == config.expected_dataset_sha256,
            "Identidade do release de agrupamento incompatível.",
        )
        report_path = release / "kmeans.json"
        report = read_json(report_path)
        require(
            digest(report_path.read_bytes()) == manifest["report_sha256"],
            "Hash do agrupamento incompatível.",
        )
        self.report = validate_model(KMeansArtifact, report)
        validate_report(self.report, config)
        self.manifest = manifest
        self.release_path = release

    def result(self, k: int) -> dict:
        configurations = self.report["configurations"]
        fields = Score.model_fields
        return {key: value for key, value in self.report.items() if key != "configurations"} | {
            "manifest": self.manifest,
            "scores": [{key: item[key] for key in fields} for item in configurations],
            "configuration": next(item for item in configurations if item["k"] == k),
        }
