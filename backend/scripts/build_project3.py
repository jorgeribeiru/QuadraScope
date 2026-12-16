"""Publicação atômica e reprodução dos rankings."""

import argparse
from collections import defaultdict
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory

from threadpoolctl import threadpool_limits

from backend.analytics.feature_selection.report import analyze
from backend.analytics.feature_selection.temporal import TARGETS, WINDOW, samples
from backend.app.config import settings
from backend.artifacts.build import atomic_pointer
from backend.artifacts.selection_models import SelectionPayload
from backend.artifacts.serialization import canonical_bytes, digest, validate_model
from backend.artifacts.validation import require
from backend.repositories.artifacts import ArtifactRepository
from backend.repositories.selection import SelectionRepository


def build(config=settings, *, reproduce=False):
    source = ArtifactRepository(config=config)
    groups = defaultdict(list)
    for row in source.get("games.json")["rows"]:
        groups[row["team_id"]].append(row)
    root = config.processed_data_dir / "projeto-3"
    releases = root / "releases"
    releases.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=root) as tmp, threadpool_limits(limits=1):
        stage = Path(tmp) / "release"
        stage.mkdir()
        inventory = {}
        teams = {}
        for team, rows in sorted(groups.items()):
            teams[team] = rows[0]["team_name"]
            history, values = samples(rows)
            for target in TARGETS:
                report = analyze(history, values, target)
                body = canonical_bytes(validate_model(SelectionPayload, report | {"team_id": team}))
                name = f"{team}-{target}.json"
                (stage / name).write_bytes(body)
                inventory[name] = digest(body)
        meta = dict(
            source=source.manifest["source"]["sha256"],
            teams=teams,
            targets=TARGETS,
            window=WINDOW,
            files=inventory,
            version="1.0.0",
            dependencies={
                n: version(n) for n in ("numpy", "scipy", "statsmodels", "pandas", "scikit-learn")
            },
        )
        release = digest(canonical_bytes(meta))
        manifest = canonical_bytes(meta | {"release_id": release})
        (stage / "manifest.json").write_bytes(manifest)
        if reproduce:
            repo = SelectionRepository(config.processed_data_dir)
            require(repo.meta["release_id"] == release, "Build do Projeto 3 diverge.")
            repo.validate()
        else:
            dest = releases / release
            try:
                stage.rename(dest)
            except OSError:
                if not dest.is_dir():
                    raise
                for file in stage.iterdir():
                    require(
                        file.read_bytes() == (dest / file.name).read_bytes(),
                        "Release existente inválido.",
                    )
            atomic_pointer(root, release, manifest)
        return release


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["build", "validate", "reproduce"])
    action = parser.parse_args().action
    if action == "validate":
        SelectionRepository(settings.processed_data_dir).validate()
    else:
        print(build(reproduce=action == "reproduce"))
