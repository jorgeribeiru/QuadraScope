"""Gera, valida e confere a reprodução do agrupamento do Projeto 2."""

import argparse
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory

from backend.analytics.kmeans import build_kmeans
from backend.app.config import Settings, settings
from backend.artifacts.build import atomic_pointer
from backend.artifacts.kmeans_models import KMeansArtifact
from backend.artifacts.serialization import canonical_bytes, digest, validate_model
from backend.artifacts.validation import require
from backend.repositories.artifacts import ArtifactRepository
from backend.repositories.kmeans import DIRECTORY, KMeansRepository, validate_report


def compute(config: Settings) -> tuple[bytes, dict]:
    source = ArtifactRepository(config=config)
    report = validate_model(KMeansArtifact, build_kmeans(source.get("games.json")["rows"], config))
    validate_report(report, config)
    content = canonical_bytes(report)
    identity = {
        "schema_version": "1.0.0",
        "analysis_version": "1.0.0",
        "dataset_sha256": source.manifest["source"]["sha256"],
        "report_sha256": digest(content),
        "dependencies": {
            name: version(name) for name in ("numpy", "scikit-learn", "scipy", "threadpoolctl")
        },
    }
    return content, identity | {"release_id": digest(canonical_bytes(identity))}


def publish(config: Settings = settings) -> str:
    content, manifest = compute(config)
    root = config.processed_data_dir / DIRECTORY
    releases = root / "releases"
    releases.mkdir(parents=True, exist_ok=True)
    release_id = manifest["release_id"]
    manifest_bytes = canonical_bytes(manifest)
    destination = releases / release_id
    with TemporaryDirectory(prefix=".build-", dir=root) as temporary:
        stage = Path(temporary) / "release"
        stage.mkdir()
        (stage / "kmeans.json").write_bytes(content)
        (stage / "manifest.json").write_bytes(manifest_bytes)
        try:
            stage.rename(destination)
        except OSError:
            if not destination.is_dir():
                raise
        for name, expected in (("kmeans.json", content), ("manifest.json", manifest_bytes)):
            require((destination / name).read_bytes() == expected, "Release existente divergente.")
    atomic_pointer(root, release_id, manifest_bytes)
    return release_id


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("build", "validate", "reproduce"))
    action = parser.parse_args().action
    if action == "build":
        print(f"Agrupamento publicado: {publish()}")
        return
    repository = KMeansRepository(settings.processed_data_dir, settings)
    if action == "reproduce":
        first = compute(settings)
        require(first == compute(settings), "Builds do agrupamento divergem.")
        require(first[1] == repository.manifest, "Build diverge da publicação do agrupamento.")
    print(f"Agrupamento validado: {repository.manifest['release_id']}")


if __name__ == "__main__":
    main()
