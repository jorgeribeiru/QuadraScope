import numpy as np
from sklearn.ensemble import RandomForestRegressor


def model(x, y):
    return RandomForestRegressor(n_estimators=48, min_samples_leaf=4, random_state=42).fit(x, y)


def permutation_errors(fit, x, y):
    rng = np.random.default_rng(42)
    repetitions = 5
    baseline = np.mean(abs(fit.predict(x) - y))
    batches = []
    for j in range(x.shape[1]):
        for _ in range(repetitions):
            batch = x.copy()
            batch[:, j] = rng.permutation(batch[:, j])
            batches.append(batch)
    predicted = fit.predict(np.concatenate(batches)).reshape(x.shape[1], repetitions, -1)
    return np.mean(abs(predicted - y), axis=2) - baseline
