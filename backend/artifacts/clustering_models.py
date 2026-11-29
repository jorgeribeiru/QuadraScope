"""Contratos Pydantic estritos dos artefatos offline e da API do Projeto 2."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat

Scope = Literal["focus", "league"]
Algorithm = Literal["kmeans", "hierarchical", "dbscan", "gmm", "spectral"]
MetricCode = Literal["PTS", "REB", "AST", "STL", "BLK", "PF", "FG3M"]
HighlightMetric = Literal["PTS", "AST", "REB", "FG3M", "PF"]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ArtifactChecksum(Contract):
    sha256: str
    size_bytes: int = Field(gt=0)


class ParameterNote(Contract):
    name: str
    value: str
    reason: str


class Observation(Contract):
    id: str
    team_id: str
    team_name: str
    team_abbr: str
    game_id: str | None = None
    game_date: date | None = None
    matchup: str | None = None
    games_count: int = Field(gt=0)
    period_from: date | None = None
    period_to: date | None = None
    values: dict[MetricCode, FiniteFloat]


class Outlier(Contract):
    item_id: str
    label: str
    value: FiniteFloat


class ClusterDistribution(Contract):
    box: list[FiniteFloat] = Field(min_length=5, max_length=5)
    outliers: list[Outlier]
    histogram: list[int] = Field(min_length=8, max_length=8)
    mean: FiniteFloat
    std: FiniteFloat | None = Field(default=None, ge=0)
    iqr: FiniteFloat = Field(ge=0)
    cv: FiniteFloat | None = Field(default=None, ge=0)


class ClusterProfile(Contract):
    id: int
    is_noise: bool
    name: str
    semantic_title: str
    semantic_summary: str
    highlight_tags: list[str]
    size: int = Field(gt=0)
    share: FiniteFloat = Field(ge=0, le=1)
    means: dict[MetricCode, FiniteFloat]
    standardized_means: dict[MetricCode, FiniteFloat]
    balance_distance: FiniteFloat = Field(ge=0)
    is_balanced: bool
    mean_posterior: FiniteFloat | None = Field(default=None, ge=0, le=1)


class ClusterView(Contract):
    id: int
    is_noise: bool
    size: int = Field(ge=0)
    distributions: dict[MetricCode, ClusterDistribution | None]


class MonthlySeriesPoint(Contract):
    month: str
    label: str
    games_count: int = Field(ge=0)
    means: dict[MetricCode, FiniteFloat | None]


class ClusterMonthlySeries(Contract):
    cluster_id: int
    is_noise: bool
    points: list[MonthlySeriesPoint]


class TeamMonthlySeries(Contract):
    team_id: str
    team_abbr: str
    team_name: str
    points: list[MonthlySeriesPoint]


class ConfigScore(Contract):
    config_id: str
    label: str
    k: int | None = Field(default=None, ge=2, le=4)
    eps: FiniteFloat | None = Field(default=None, gt=0)
    min_samples: int | None = Field(default=None, ge=2)
    n_clusters: int = Field(ge=0)
    clustered_count: int = Field(ge=0)
    noise_count: int = Field(ge=0)
    coverage: FiniteFloat = Field(ge=0, le=1)
    silhouette: FiniteFloat | None = Field(default=None, ge=-1, le=1)
    silhouette_scope: Literal["all_observations", "clustered_non_noise", "undefined"]
    silhouette_reason: str | None = None
    smallest_cluster: int | None = Field(default=None, ge=1)
    largest_cluster: int | None = Field(default=None, ge=1)
    seed_stability: FiniteFloat = Field(ge=-1, le=1)
    seed_stability_kind: Literal["stochastic_seeds", "deterministic"]
    subsample_stability: FiniteFloat | None = Field(default=None, ge=-1, le=1)
    inertia: FiniteFloat | None = Field(default=None, ge=0)
    bic: FiniteFloat | None = None
    aic: FiniteFloat | None = None
    mean_log_likelihood: FiniteFloat | None = None
    mean_posterior: FiniteFloat | None = Field(default=None, ge=0, le=1)


class ConfigurationDetail(ConfigScore):
    assignments: list[int]
    assignment_posteriors: list[FiniteFloat] | None = None
    clusters: list[ClusterProfile]
    profiles: dict[str, list[ClusterView]]
    monthly_cluster_series: list[ClusterMonthlySeries] | None = None
    leaders: dict[HighlightMetric, list[int]]
    balanced_cluster_id: int | None = None
    nearest_balance_cluster_id: int | None = None


class MergeStep(Contract):
    step: int = Field(gt=0)
    resulting_clusters: int = Field(ge=1)
    distance: FiniteFloat = Field(ge=0)


class AlgorithmDiagnostics(Contract):
    merge_distances: list[MergeStep] | None = None
    k_distance_curves: dict[str, list[FiniteFloat]] | None = None
    graph_connected: bool | None = None
    covariance_type: str | None = None
    linkage: str | None = None
    affinity: str | None = None
    n_neighbors: int | None = None


class AlgorithmReference(Contract):
    scope: Scope
    algorithm: Algorithm
    algorithm_name: str
    metrics: list[MetricCode]
    parameters: dict[str, str | int | float | bool]
    parameter_justifications: list[ParameterNote]
    stability_seeds: list[int]
    subsample_runs: int = Field(gt=0)
    subsample_fraction: FiniteFloat = Field(gt=0, lt=1)
    balance_limit: FiniteFloat = Field(gt=0)
    period_from: date
    period_to: date
    histogram_edges: dict[MetricCode, list[FiniteFloat]]
    observations: list[Observation]
    team_monthly_series: list[TeamMonthlySeries] | None = None
    diagnostics: AlgorithmDiagnostics
    recommended_config: str
    recommendation_reason: str


class AlgorithmArtifact(AlgorithmReference):
    configurations: list[ConfigurationDetail]


class AlgorithmComparisonRow(Contract):
    algorithm: Algorithm
    algorithm_name: str
    recommended_config: str
    config_label: str
    n_clusters: int = Field(ge=0)
    clustered_count: int = Field(ge=0)
    noise_count: int = Field(ge=0)
    coverage: FiniteFloat = Field(ge=0, le=1)
    silhouette: FiniteFloat | None = Field(default=None, ge=-1, le=1)
    silhouette_scope: Literal["all_observations", "clustered_non_noise", "undefined"]
    smallest_cluster: int | None = Field(default=None, ge=1)
    largest_cluster: int | None = Field(default=None, ge=1)
    seed_stability: FiniteFloat = Field(ge=-1, le=1)
    seed_stability_kind: Literal["stochastic_seeds", "deterministic"]
    subsample_stability: FiniteFloat | None = Field(default=None, ge=-1, le=1)
    cluster_sizes: list[int]
    native_metric_label: str
    native_metric_value: FiniteFloat | None = None
    summary_note: str


class AgreementCell(Contract):
    algorithm_a: Algorithm
    algorithm_b: Algorithm
    ari: FiniteFloat | None = Field(default=None, ge=-1, le=1)
    evaluated_n: int = Field(ge=0)
    coverage_ratio: FiniteFloat = Field(ge=0, le=1)


class TeamPointsAssistsRow(Contract):
    team_id: str
    team_name: str
    team_abbr: str
    size: int = Field(gt=0)
    points_mean: FiniteFloat
    assists_mean: FiniteFloat
    rebounds_mean: FiniteFloat
    points_assists_r: FiniteFloat | None = Field(default=None, ge=-1, le=1)


class PointsAssistsAnalysis(Contract):
    overall_pearson_r: FiniteFloat | None = Field(default=None, ge=-1, le=1)
    overall_spearman_rho: FiniteFloat | None = Field(default=None, ge=-1, le=1)
    interpretation: str
    team_rows: list[TeamPointsAssistsRow]


class ReboundsPointsHighlight(Contract):
    team_id: str
    team_name: str
    team_abbr: str
    rebounds_mean: FiniteFloat
    points_mean: FiniteFloat
    rebounds_rank: int = Field(ge=1)
    points_rank: int = Field(ge=1)
    note: str


class SimilarTeamPair(Contract):
    team_a_id: str
    team_a_name: str
    team_a_abbr: str
    team_b_id: str
    team_b_name: str
    team_b_abbr: str
    distance: FiniteFloat = Field(ge=0)


class ScopeSummary(Contract):
    scope: Scope
    observation_count: int = Field(gt=0)
    team_count: int = Field(gt=0)
    period_from: date
    period_to: date
    metrics: list[MetricCode]
    algorithms: list[AlgorithmComparisonRow]
    agreement_matrix: list[AgreementCell]
    recommended_algorithm: Algorithm
    decision_summary: str
    points_assists: PointsAssistsAnalysis
    rebounds_vs_points: list[ReboundsPointsHighlight]
    similar_team_pairs: list[SimilarTeamPair] | None = None
    focus_team_neighbors: dict[str, list[SimilarTeamPair]] | None = None


class ProjectTwoSummary(Contract):
    scopes: dict[Scope, ScopeSummary]


class ProjectTwoManifest(Contract):
    schema_version: Literal["2.0.0"]
    analysis_version: Literal["2.0.0"]
    release_id: str
    dataset_sha256: str
    artifacts: dict[str, ArtifactChecksum]
    dependencies: dict[str, str]
    scopes: dict[Scope, dict[Algorithm, list[str]]]


class ClusteringResponse(AlgorithmReference):
    manifest: ProjectTwoManifest
    scores: list[ConfigScore]
    configuration: ConfigurationDetail


class ProjectTwoComparisonResponse(Contract):
    manifest: ProjectTwoManifest
    summary: ScopeSummary


class ClusteringQuery(Contract):
    scope: Scope = "focus"
    algorithm: Algorithm = "kmeans"
    config: str | None = None


class ProjectTwoComparisonQuery(Contract):
    scope: Scope = "focus"
