import numpy as np


def vif_values(x):
    values = {}
    for name in x:
        y = x[name].to_numpy()
        others = np.column_stack([np.ones(len(y)), x.drop(columns=name)])
        residual = y - others @ np.linalg.lstsq(others, y, rcond=None)[0]
        ratio = np.sum(residual**2) / np.sum((y - y.mean()) ** 2)
        values[name] = float(1 / ratio) if ratio > 1e-12 else None
    return values


def scores(x):
    return list(vif_values(x).values())
