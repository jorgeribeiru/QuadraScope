"""Pacote mínimo e navegação SPA sem mascarar erros da API ou de assets."""

import json
import re
import runpy
import shutil
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from backend.app.config import Settings, settings
from backend.artifacts.build import build_dataset
from backend.artifacts.serialization import ArtifactError, digest
from backend.repositories.artifacts import ArtifactRepository
from backend.scripts.build_project2 import publish
from backend.scripts.build_project3 import build as build_selection
from backend.scripts.prepare_deployment import prepare_deployment

pytestmark = pytest.mark.api


@pytest.fixture(scope="module")
def deployment_source(tmp_path_factory):
    root = tmp_path_factory.mktemp("deploy-source")
    config = Settings(project_root=root)
    config.raw_data_dir.mkdir(parents=True)
    config.dataset_path.write_bytes(settings.dataset_path.read_bytes())
    for name in ["requirements-runtime.txt", ".python-version"]:
        shutil.copyfile(settings.project_root / name, root / name)
    shutil.copytree(
        settings.project_root / "backend",
        root / "backend",
        ignore=shutil.ignore_patterns("__pycache__", "tests"),
    )
    shutil.copytree(settings.project_root / "deployment", root / "deployment")
    frontend = root / "frontend/dist"
    frontend.mkdir(parents=True)
    (frontend / "index.html").write_text('<html lang="pt-BR"><body>QuadraScope SPA</body></html>')
    (frontend / "assets").mkdir()
    (frontend / "assets/app.js").write_text("console.log('app')")
    build_dataset(config)
    publish(config)
    build_selection(config)
    return config


@pytest.fixture
def source(deployment_source, tmp_path):
    shutil.copytree(deployment_source.project_root, tmp_path, dirs_exist_ok=True)
    return replace(deployment_source, project_root=tmp_path)


def test_minimal_package_keeps_hashes_and_excludes_offline_sources(source):
    result = prepare_deployment(source)
    root = source.project_root / ".deployment"
    repository = ArtifactRepository(config=replace(source, project_root=root))
    assert result["release_id"] == repository.manifest["release_id"]
    assert result["cloud_verified"] is False
    assert not list(root.rglob("*.parquet")) and not list(root.rglob("*.csv"))
    assert not (root / "backend/analytics/multivariate_anomalies.py").exists()
    assert not (root / "backend/scripts").exists()
    assert not (root / "backend/tests").exists()
    for name, checksum in result["files"].items():
        assert digest((root / name).read_bytes()) == checksum
    assert "scikit-learn" not in (root / "pyproject.toml").read_text()
    assert "pyarrow" not in (root / "requirements.txt").read_text()


def test_invalid_input_does_not_destroy_previous_package(source):
    prepare_deployment(source)
    manifest = source.project_root / ".deployment/package-manifest.json"
    before = manifest.read_bytes()
    (source.project_root / "frontend/dist/index.html").unlink()
    with pytest.raises(ArtifactError, match="web-build"):
        prepare_deployment(source)
    assert manifest.read_bytes() == before


def test_reserved_output_without_generation_marker_is_not_removed(source):
    output = source.project_root / ".deployment"
    output.mkdir()
    (output / "user.txt").write_text("preserve")
    with pytest.raises(ArtifactError, match="não foi gerada"):
        prepare_deployment(source)
    assert (output / "user.txt").read_text() == "preserve"


def test_spa_fallback_keeps_api_404_and_static_asset_semantics(source, monkeypatch):
    from backend.app import main

    prepare_deployment(source)
    root = source.project_root / ".deployment"
    factory = main.create_app
    monkeypatch.setattr(main, "create_app", lambda: factory(replace(source, project_root=root)))
    application = runpy.run_path(str(root / "app.py"))["app"]
    with TestClient(application) as client:
        health = client.get("/api/v1/health")
        assert health.json()["status"] == "ready"
        assert health.headers["x-quadrascope-first-request"] == "1"
        worker = health.headers["x-quadrascope-worker"]
        assert re.fullmatch(r"[a-f0-9]{32}", worker)
        assert set(re.findall(r"(qs_\w+);dur=", health.headers["server-timing"])) == {
            "qs_import",
            "qs_startup",
            "qs_app",
        }
        cached = client.get("/api/v1/health", headers={"If-None-Match": health.headers["etag"]})
        assert cached.status_code == 304 and cached.content == b""
        assert cached.headers["x-quadrascope-first-request"] == "0"
        assert cached.headers["x-quadrascope-worker"] == worker
        response = client.get("/times/1610612745?venue=home", headers={"Accept": "text/html"})
        assert response.status_code == 200 and "QuadraScope SPA" in response.text
        assert "server-timing" not in response.headers
        assert client.get("/assets/app.js").status_code == 200
        assert client.get("/assets/missing.js", headers={"Accept": "text/html"}).status_code == 404
        response = client.get("/api/v1/missing", headers={"Accept": "text/html"})
        assert response.status_code == 404 and response.json()["error"]["code"] == "not_found"
        paths = json.loads(client.get("/openapi.json").text)["paths"]
        assert sum(path.startswith("/api/v1/") for path in paths) == 10
        assert (
            client.get("/api/projeto-2/v1/clustering?scope=focus&algorithm=kmeans").json()[
                "configuration"
            ]["k"]
            == 2
        )
        assert (
            len(
                client.get(
                    "/api/projeto-2/v1/clustering?scope=league&algorithm=hierarchical"
                ).json()["observations"]
            )
            == 30
        )
        assert (
            len(
                client.get("/api/projeto-2/v1/comparison?scope=league").json()["summary"][
                    "algorithms"
                ]
            )
            == 5
        )
        for route in (
            "/projeto-2",
            "/projeto-2/liga",
            "/projeto-2/comparacao",
            "/projeto-2/teoria",
        ):
            spa = client.get(route, headers={"Accept": "text/html"})
            assert spa.status_code == 200 and "QuadraScope SPA" in spa.text


def test_telemetry_preserves_unavailable_artifacts_and_validation_errors(source, monkeypatch):
    from backend.app import main

    prepare_deployment(source)
    root = source.project_root / ".deployment"
    factory = main.create_app
    monkeypatch.setattr(main, "create_app", lambda: factory(artifact_root=root / "missing"))
    application = runpy.run_path(str(root / "app.py"))["app"]
    with TestClient(application) as client:
        unavailable = client.get("/api/v1/health")
        assert unavailable.status_code == 503
        assert unavailable.json()["error"]["code"] == "artifacts_unavailable"
        assert unavailable.headers["x-quadrascope-first-request"] == "1"
        assert "qs_startup;dur=" in unavailable.headers["server-timing"]
        assert client.get("/api/projeto-2/v1/meta").status_code == 503
        assert client.get("/api/projeto-2/v1/clustering").status_code == 503
        assert client.get("/api/projeto-2/v1/comparison").status_code == 503
        invalid = client.get("/api/v1/health?a=1&a=2")
        assert invalid.status_code == 422
        assert invalid.headers["x-quadrascope-first-request"] == "0"
        assert (
            invalid.headers["x-quadrascope-worker"] == unavailable.headers["x-quadrascope-worker"]
        )


def test_project_three_selection_and_isolation(source):
    from backend.app.main import create_app

    with TestClient(create_app(source)) as client:
        prefix = "/api/projeto-3/v1"
        meta = client.get(prefix + "/meta").json()
        assert len(meta["teams"]) == 30 and len(meta["targets"]) == 7
        url = prefix + "/selection?team_id=1610612737&target=PTS"
        response = client.get(url)
        assert response.json()["release_id"] == meta["release_id"]
        assert len(response.json()["rankings"]) == 7
        assert (
            client.get(url, headers={"If-None-Match": response.headers["etag"]}).status_code == 304
        )
        assert client.get(url.replace("PTS", "WL")).status_code == 422
        assert client.get(url.replace("1610612737", "0")).status_code == 422
        assert client.get(url + "&extra=x").status_code == 422
        file = (
            source.processed_data_dir
            / "projeto-3"
            / "releases"
            / meta["release_id"]
            / "1610612737-PTS.json"
        )
        file.unlink()
        assert client.get(url).status_code == 503
        assert client.get("/api/v1/health").status_code == 200
        assert client.get("/api/projeto-2/v1/meta").status_code == 200
