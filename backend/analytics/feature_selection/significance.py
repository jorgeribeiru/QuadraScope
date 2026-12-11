import numpy as np
import statsmodels.api as sm
from statsmodels.stats.multitest import multipletests


def scores(x, y):
    design = sm.add_constant(x, has_constant="add")
    if len(y) <= design.shape[1] or np.linalg.matrix_rank(design) < design.shape[1]:
        return np.full((3, x.shape[1]), np.nan)
    fit = sm.OLS(y, design).fit(cov_type="HAC", cov_kwds={"maxlags": 4}, use_t=True)
    raw = np.asarray(fit.pvalues)[1:]
    return multipletests(raw, method="holm")[1], raw, np.asarray(fit.params)[1:]
