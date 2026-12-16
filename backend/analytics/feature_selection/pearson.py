from scipy.stats import pearsonr


def scores(x, y):
    result = pearsonr(x, y[:, None], axis=0)
    return result.statistic, result.pvalue
