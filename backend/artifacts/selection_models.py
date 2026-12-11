from datetime import date
from typing import Literal, get_args

from pydantic import RootModel, model_validator

from backend.artifacts.models import Contract, Hash

Target = Literal["PTS", "REB", "AST", "STL", "BLK", "PF", "FG3M"]
Method = Literal["pearson", "spearman", "p_value", "vif", "mi", "forest", "lasso"]


class SelectionPeriod(Contract):
    start: date
    end: date
    n: int


class Fold(Contract):
    train: SelectionPeriod
    validation: SelectionPeriod


class FeatureRank(Contract):
    feature: str
    score: float | None
    position: int | None
    top_counts: tuple[int, int, int]


class Diagnostic(Contract):
    reason: str
    missing: int
    extremes: int
    skew: float | None
    vif_before: float | None
    vif_after: float | None
    pearson_trimmed: float | None = None
    pearson_p: float | None = None
    p_raw: float | None = None
    beta: float | None = None
    permutation: float | None = None
    permutation_sd: float | None = None


class SelectionReport(Contract):
    target: Target
    team_id: str
    train: SelectionPeriod
    test: SelectionPeriod
    folds: list[Fold]
    alpha: float
    errors: dict[str, float | None]
    rankings: dict[Method, list[FeatureRank]]
    diagnostics: dict[str, Diagnostic]

    @model_validator(mode="after")
    def consistent(self):
        if set(self.rankings) != set(get_args(Method)) or self.target in self.diagnostics:
            raise ValueError("Catálogo do ranking incompatível com o alvo.")
        if len(self.folds) != 3 or self.train.end >= self.test.start:
            raise ValueError("Partição cronológica inválida.")
        for fold in self.folds:
            if (
                not self.train.start
                == fold.train.start
                <= fold.train.end
                < fold.validation.start
                <= fold.validation.end
                <= self.train.end
            ):
                raise ValueError("Validação fora do período de desenvolvimento.")
        for rows in self.rankings.values():
            names = {row.feature for row in rows}
            if len(names) != len(rows) or not names <= self.diagnostics.keys():
                raise ValueError("Candidatas duplicadas ou fora do catálogo.")
            for row in rows:
                a, b, c = row.top_counts
                if not 0 <= a <= b <= c <= len(self.folds) or (
                    row.position is not None
                    and (row.score is None or not 1 <= row.position <= len(rows))
                ):
                    raise ValueError("Posição ou estabilidade inválida.")
        return self


class InsufficientSelection(Contract):
    target: Target
    team_id: str
    available: int
    reason: str


class SelectionPayload(RootModel[SelectionReport | InsufficientSelection]):
    pass


class PublishedSelectionReport(SelectionReport):
    release_id: Hash


class PublishedInsufficientSelection(InsufficientSelection):
    release_id: Hash


class SelectionResponse(RootModel[PublishedSelectionReport | PublishedInsufficientSelection]):
    pass


class SelectionQuery(Contract):
    team_id: str
    target: Target


class SelectionMeta(Contract):
    release_id: Hash
    source: Hash
    teams: dict[str, str]
    targets: list[Target]
    window: int
    dependencies: dict[str, str]
    version: str
    files: dict[str, Hash]
