"""Gera, valida e confere a reprodução completa dos artefatos do Projeto 2."""

import argparse
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory

from backend.analytics.clustering import SCOPES, build_project_two
from backend.analytics.clustering_methods import ALGORITHMS
from backend.app.config import Settings, settings
from backend.artifacts.build import atomic_pointer
from backend.artifacts.clustering_models import (
    AlgorithmArtifact,
    ProjectTwoManifest,
    ProjectTwoSummary,
)
from backend.artifacts.serialization import canonical_bytes, digest, validate_model
from backend.artifacts.validation import require
from backend.repositories.artifacts import ArtifactRepository
from backend.repositories.clustering import (
    DIRECTORY,
    ClusteringRepository,
    validate_algorithm_artifact,
    validate_summary,
)


def compute(config: Settings) -> tuple[dict[str, bytes], dict]:
    source = ArtifactRepository(config=config)
    bundle = build_project_two(source.get("games.json")["rows"], config)

    summary = validate_model(ProjectTwoSummary, bundle["summary"])
    validated_artifacts: dict[str, dict[str, dict]] = {}
    files: dict[str, bytes] = {"summary.json": canonical_bytes(summary)}
    scopes_catalog: dict[str, dict[str, list[str]]] = {}

    for scope in SCOPES:
        validated_artifacts[scope] = {}
        scopes_catalog[scope] = {}
        for algo in ALGORITHMS:
            art = validate_model(AlgorithmArtifact, bundle["artifacts"][scope][algo])
            validate_algorithm_artifact(art, config)
            validated_artifacts[scope][algo] = art
            scopes_catalog[scope][algo] = [cfg["config_id"] for cfg in art["configurations"]]
            files[f"{scope}/{algo}.json"] = canonical_bytes(art)

    validate_summary(summary, validated_artifacts)

    inventory = {
        relpath: {"sha256": digest(content), "size_bytes": len(content)}
        for relpath, content in sorted(files.items())
    }
    identity = {
        "schema_version": "2.0.0",
        "analysis_version": "2.0.0",
        "dataset_sha256": source.manifest["source"]["sha256"],
        "artifacts": inventory,
        "dependencies": {
            name: version(name) for name in ("numpy", "scikit-learn", "scipy", "threadpoolctl")
        },
        "scopes": scopes_catalog,
    }
    manifest = validate_model(
        ProjectTwoManifest, identity | {"release_id": digest(canonical_bytes(identity))}
    )
    return files, manifest


def publish(config: Settings = settings) -> str:
    files, manifest = compute(config)
    root = config.processed_data_dir / DIRECTORY
    releases = root / "releases"
    releases.mkdir(parents=True, exist_ok=True)
    release_id = manifest["release_id"]
    manifest_bytes = canonical_bytes(manifest)
    destination = releases / release_id
    with TemporaryDirectory(prefix=".build-", dir=root) as temporary:
        stage = Path(temporary) / "release"
        stage.mkdir()
        for relpath, content in files.items():
            target = stage / relpath
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
        (stage / "manifest.json").write_bytes(manifest_bytes)
        try:
            stage.rename(destination)
        except OSError:
            if not destination.is_dir():
                raise
        for relpath, expected in {**files, "manifest.json": manifest_bytes}.items():
            require(
                (destination / relpath).read_bytes() == expected,
                f"Release existente divergente em {relpath}.",
            )
    atomic_pointer(root, release_id, manifest_bytes)
    ClusteringRepository(config.processed_data_dir, config)
    return release_id


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("build", "validate", "reproduce"))
    action = parser.parse_args().action
    if action == "build":
        print(f"Projeto 2 publicado: {publish()}")
        return
    repository = ClusteringRepository(settings.processed_data_dir, settings)
    if action == "reproduce":
        first = compute(settings)
        require(first == compute(settings), "Builds do Projeto 2 divergem.")
        require(first[1] == repository.manifest, "Build diverge da publicação do Projeto 2.")
    print(f"Projeto 2 validado: {repository.manifest['release_id']}")


if __name__ == "__main__":
    main()
