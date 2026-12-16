"""Amostras pré-jogo com histórico estritamente anterior da mesma equipe."""

import numpy as np
import pandas as pd

from backend.analytics.metrics import COLUMNS

from .vif import vif_values

CANDIDATES = (
    "FGM FGA FG_PCT FG3M FG3A FG3_PCT FTM FTA FT_PCT OREB DREB REB AST STL BLK TOV PF PTS".split()
)
TARGETS = "PTS REB AST STL BLK PF FG3M".split()
WINDOW = 5


def samples(rows):
    frame = pd.DataFrame(rows).sort_values(["game_date", "game_id"])
    if frame.team_id.nunique() != 1 or frame.game_date.duplicated().any():
        raise ValueError("O histórico exige uma equipe e datas distintas.")
    columns = {c.canonical: c.original for c in COLUMNS if c.original in CANDIDATES}
    values = frame.rename(columns=columns).set_index("game_date")[CANDIDATES].astype(float)
    history = values.shift(1).rolling(WINDOW).mean()
    return history.iloc[WINDOW:], values.iloc[WINDOW:]


def prepare(train):
    diagnostics = {}
    medians = train.median()
    x = train.fillna(medians).copy()
    for name in train:
        col = x[name].dropna()
        q1, q3 = col.quantile([0.25, 0.75])
        diagnostics[name] = dict(
            missing=int(train[name].isna().sum()),
            extremes=int(((col < q1 - 1.5 * (q3 - q1)) | (col > q3 + 1.5 * (q3 - q1))).sum()),
            skew=float(col.skew()) if col.nunique() > 1 else 0.0,
            reason="Incluída",
            vif_before=None,
            vif_after=None,
        )
        if col.nunique() < 2:
            x = x.drop(columns=name)
            diagnostics[name]["reason"] = "Excluída por ausência de variação ou dados."
        elif col.value_counts(normalize=True).max() >= 0.9:
            diagnostics[name]["reason"] = "Incluída com alerta de baixa variabilidade (90% iguais)."
    correlations = x.corr()
    before = vif_values(x)
    for name in x:
        diagnostics[name]["vif_before"] = before[name]
    # Priorizar componentes observados quando o total histórico é combinação exata.
    for name in ["REB", "PTS", *x.columns]:
        if (
            name in x
            and np.linalg.matrix_rank(np.column_stack([np.ones(len(x)), x])) < len(x.columns) + 1
        ):
            subset = x.drop(columns=name)
            if np.linalg.matrix_rank(
                np.column_stack([np.ones(len(x)), subset])
            ) == np.linalg.matrix_rank(np.column_stack([np.ones(len(x)), x])):
                x = subset
                diagnostics[name]["reason"] = "Excluída por dependência linear exata no treino."
    for name, value in vif_values(x).items():
        diagnostics[name]["vif_after"] = value
        if value is not None and value >= 5:
            diagnostics[name]["reason"] += " VIF elevado (≥5)."
    for name in correlations:
        peers = correlations[name].drop(name)
        strong = peers[peers.abs() >= 0.85]
        if not strong.empty:
            evidence = ", ".join(f"{key} ({score:.2f})" for key, score in strong.items())
            diagnostics[name]["reason"] += f" Correlação entre candidatas: {evidence}."
    return x, medians, diagnostics
