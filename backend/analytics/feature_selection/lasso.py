from collections import defaultdict

import numpy as np
from sklearn.linear_model import Lasso
from sklearn.model_selection import TimeSeriesSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


def model(x, y, alpha):
    return make_pipeline(StandardScaler(), Lasso(alpha=alpha, max_iter=50000)).fit(x, y)


# Ajustar a penalização dentro de cada treino, inclusive nos blocos de estabilidade.
def choose_alpha(train, response):
    errors = defaultdict(list)
    for a, b in TimeSeriesSplit(n_splits=3).split(train):
        # Os primeiros blocos são curtos. O LASSO admite matrizes singulares.
        sub = train.iloc[a]
        medians = sub.median().dropna()
        xt = sub[medians.index].fillna(medians)
        xv = train.iloc[b][medians.index].fillna(medians)
        # Usar a mesma preferência por componentes nas identidades contábeis.
        for total, parts, weights in (
            ("REB", ["OREB", "DREB"], [1, 1]),
            ("PTS", ["FGM", "FG3M", "FTM"], [2, 1, 1]),
        ):
            if (
                total in xt
                and all(k in xt for k in parts)
                and np.allclose(xt[total], xt[parts] @ weights)
            ):
                xt = xt.drop(columns=total)
                xv = xv.drop(columns=total)
        for alpha in (0.1, 0.5, 1.0):
            preds = model(xt, response[a], alpha).predict(xv)
            errors[alpha].append(np.mean(abs(preds - response[b])))
    return min(errors, key=lambda a: np.mean(errors[a]))
