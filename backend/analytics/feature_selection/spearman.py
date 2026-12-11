from scipy.stats import rankdata

from .pearson import scores as pearson


def scores(x, y):
    return pearson(rankdata(x, axis=0), rankdata(y))[0]
