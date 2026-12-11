from sklearn.feature_selection import mutual_info_regression


def scores(x, y):
    return mutual_info_regression(x, y, random_state=42, n_neighbors=3)
