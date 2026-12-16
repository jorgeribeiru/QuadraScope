"""Seleção por equipe e alvo. Cada divisão aprende suas transformações no treino."""

from collections import defaultdict

import numpy as np
from scipy.stats import rankdata
from sklearn.model_selection import TimeSeriesSplit

from . import forest, information, lasso, pearson, significance, spearman, vif
from .temporal import prepare


def number(value):
    return float(value) if value is not None and np.isfinite(value) else None


def rank(names, values, *, ascending=False, absolute=False, omit_zero=False):
    rows = []
    eligible = []
    for name, value in zip(names, values, strict=True):
        score = number(value)
        row = dict(feature=name, score=score, position=None)
        rows.append(row)
        if score is not None and not (omit_zero and score == 0):
            eligible.append(row)
    order = [abs(r["score"]) if absolute else r["score"] for r in eligible]
    for row, position in zip(
        eligible, rankdata(np.array(order) * (1 if ascending else -1), method="min"), strict=True
    ):
        row["position"] = int(position)
    return sorted(rows, key=lambda r: (r["position"] or float("inf"), r["feature"]))


def fit_methods(train, target, validation, actual, alpha):
    x, medians, diagnostics = prepare(train)
    features = x.columns
    xv = validation[features].fillna(medians).to_numpy()
    matrix = x.to_numpy()
    rf = forest.model(matrix, target)
    linear = lasso.model(matrix, target, alpha)
    r, p = pearson.scores(matrix, target)
    adjusted, raw, coef = significance.scores(matrix, target)
    rankings = {
        "pearson": rank(features, r, absolute=True),
        "spearman": rank(features, spearman.scores(matrix, target), absolute=True),
        "p_value": rank(features, adjusted, ascending=True),
        "vif": rank(features, vif.scores(x), ascending=True),
        "mi": rank(features, information.scores(matrix, target)),
        "forest": rank(features, rf.feature_importances_),
        "lasso": rank(features, linear[-1].coef_, absolute=True, omit_zero=True),
    }
    # Sensibilidade aos extremos: limitar somente X às cercas do IQR do treino.
    q1, q3 = x.quantile(0.25), x.quantile(0.75)
    trimmed = x.clip(q1 - 1.5 * (q3 - q1), q3 + 1.5 * (q3 - q1), axis=1)
    variable = trimmed.columns[trimmed.nunique() > 1]
    robust = (
        dict(zip(variable, pearson.scores(trimmed[variable].to_numpy(), target)[0], strict=True))
        if len(variable)
        else {}
    )
    for j, name in enumerate(features):
        diagnostics[name].update(
            pearson_trimmed=number(robust.get(name)),
            pearson_p=number(p[j]),
            p_raw=number(raw[j]),
            beta=number(coef[j]),
        )
    error = {
        key: float(np.mean(abs(model.predict(xv) - actual)))
        for key, model in [("forest", rf), ("lasso", linear)]
    }
    return rankings, diagnostics, error, rf, xv


def analyze(history, values, target):
    keep = values[target].notna()
    x = history.loc[keep].drop(columns=target)
    y = values.loc[keep, target].to_numpy()
    end = len(y) - int(np.ceil(len(y) * 0.2))
    if end < 32:
        return dict(
            target=target,
            available=len(y),
            reason="São necessários 32 jogos de desenvolvimento para as três validações.",
        )
    folds = list(TimeSeriesSplit(n_splits=3, test_size=max(2, end // 8)).split(x.iloc[:end]))

    first_train = folds[0][0]
    if np.ptp(y[first_train]) == 0 or x.iloc[first_train].nunique().max() < 2:
        return dict(
            target=target,
            available=len(y),
            reason="Histórico inicial sem variabilidade do alvo ou das candidatas.",
        )

    evidence = defaultdict(list)
    permutations = defaultdict(list)
    periods = []

    def interval(indices):
        return dict(start=str(x.index[indices[0]]), end=str(x.index[indices[-1]]), n=len(indices))

    for a, b in folds:
        alpha = lasso.choose_alpha(x.iloc[a], y[a])
        ranks, _, _, rf, xv = fit_methods(x.iloc[a], y[a], x.iloc[b], y[b], alpha)
        for key, rows in ranks.items():
            evidence[key].append({r["feature"]: r["position"] for r in rows})
        names = [name for name in x if name in {r["feature"] for r in ranks["forest"]}]
        for name, differences in zip(names, forest.permutation_errors(rf, xv, y[b]), strict=True):
            permutations[name].extend(differences)
        periods.append(dict(train=interval(a), validation=interval(b)))
    alpha = lasso.choose_alpha(x.iloc[:end], y[:end])
    ranks, diagnostics, errors, _, _ = fit_methods(
        x.iloc[:end], y[:end], x.iloc[end:], y[end:], alpha
    )
    for method, rows in ranks.items():
        for row in rows:
            pos = [fold.get(row["feature"]) for fold in evidence[method]]
            row["top_counts"] = [sum(v is not None and v <= k for v in pos) for k in (3, 5, 10)]
    for name, changes in permutations.items():
        diagnostics[name].update(
            permutation=float(np.mean(changes)), permutation_sd=float(np.std(changes))
        )
    baseline = history.loc[keep, target].iloc[end:].to_numpy()
    usable = np.isfinite(baseline)
    errors["baseline"] = (
        number(np.mean(abs(baseline[usable] - y[end:][usable]))) if usable.any() else None
    )
    return dict(
        target=target,
        train=interval(range(end)),
        test=interval(range(end, len(y))),
        folds=periods,
        alpha=alpha,
        errors=errors,
        rankings=ranks,
        diagnostics=diagnostics,
    )
