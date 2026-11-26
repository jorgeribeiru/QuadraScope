"""Contratos do artefato offline e da consulta K-Means."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat

KValue = Literal[2, 3, 4]
MetricCode = Literal["PTS", "REB", "AST", "STL", "BLK", "PF", "FG3M"]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Game(Contract):
    game_id: str
    team_id: str
    game_date: date
    matchup: str
    values: dict[MetricCode, FiniteFloat]


class Cluster(Contract):
    id: int
    size: int = Field(gt=0)
    means: dict[MetricCode, FiniteFloat]
    standardized_means: dict[MetricCode, FiniteFloat]
    balance_distance: FiniteFloat = Field(ge=0)


class Outlier(Contract):
    game_id: str
    value: FiniteFloat


class ClusterDistribution(Contract):
    box: list[FiniteFloat] = Field(min_length=5, max_length=5)
    outliers: list[Outlier]
    histogram: list[int]


class ClusterView(Contract):
    id: int
    size: int = Field(ge=0)
    distributions: dict[MetricCode, ClusterDistribution | None]


class Score(Contract):
    k: KValue
    silhouette: FiniteFloat = Field(ge=-1, le=1)
    inertia: FiniteFloat = Field(ge=0)
    stability: FiniteFloat = Field(ge=-1, le=1)
    smallest_cluster: int = Field(gt=0)


class Configuration(Score):
    assignments: list[int]
    clusters: list[Cluster]
    profiles: dict[str, list[ClusterView]]


class Parameters(Contract):
    init: Literal["k-means++"]
    n_init: int = Field(gt=0)
    random_state: int


class TeamSummary(Contract):
    team_id: str
    size: int = Field(gt=0)
    points_mean: FiniteFloat
    assists_mean: FiniteFloat
    points_assists_r: FiniteFloat | None = Field(ge=-1, le=1)


class Reference(Contract):
    metrics: list[MetricCode]
    team_ids: list[str]
    parameters: Parameters
    stability_seeds: list[int]
    balance_limit: FiniteFloat = Field(gt=0)
    histogram_edges: dict[MetricCode, list[FiniteFloat]]
    games: list[Game]
    team_summaries: list[TeamSummary]
    recommended_k: KValue


class KMeansArtifact(Reference):
    configurations: list[Configuration]


class KMeansManifest(Contract):
    schema_version: Literal["1.0.0"]
    analysis_version: Literal["1.0.0"]
    release_id: str
    dataset_sha256: str
    report_sha256: str
    dependencies: dict[str, str]


class KMeansResponse(Reference):
    manifest: KMeansManifest
    scores: list[Score]
    configuration: Configuration


class KMeansQuery(Contract):
    k: int = Field(default=2, ge=2, le=4)
