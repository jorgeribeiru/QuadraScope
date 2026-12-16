import json

from backend.artifacts.models import CurrentPointer
from backend.artifacts.selection_models import SelectionMeta, SelectionPayload
from backend.artifacts.serialization import (
    ArtifactError,
    canonical_bytes,
    digest,
    read_json,
    validate_model,
)
from backend.artifacts.validation import require


class SelectionRepository:
    def __init__(self, root):
        directory = root / "projeto-3"
        pointer = validate_model(CurrentPointer, read_json(directory / "current.json"))
        self.path = directory / "releases" / pointer["release_id"]
        manifest = self.path / "manifest.json"
        require(
            digest(manifest.read_bytes()) == pointer["manifest_sha256"],
            "Manifesto do Projeto 3 divergente.",
        )
        self.meta = validate_model(SelectionMeta, read_json(manifest))
        identity = {k: v for k, v in self.meta.items() if k != "release_id"}
        require(
            digest(canonical_bytes(identity)) == self.meta["release_id"] == pointer["release_id"],
            "Release do Projeto 3 divergente.",
        )
        expected = {
            f"{team}-{target}.json"
            for team in self.meta["teams"]
            for target in self.meta["targets"]
            if team.isdecimal()
        }
        require(
            len(expected) == len(self.meta["teams"]) * len(self.meta["targets"])
            and expected == set(self.meta["files"]),
            "Inventário de seleção incompleto.",
        )

    def selection(self, team, target):
        name = f"{team}-{target}.json"
        path = self.path / name
        require(name in self.meta["files"], "Resultado de seleção ausente do manifesto.")
        try:
            content = path.read_bytes()
        except OSError as error:
            raise ArtifactError("Resultado de seleção indisponível.") from error
        require(digest(content) == self.meta["files"][name], "Resultado de seleção divergente.")
        report = validate_model(SelectionPayload, json.loads(content))
        require(report["target"] == target and report["team_id"] == team, "Seleção incompatível.")
        return report

    def validate(self):
        for team in self.meta["teams"]:
            for target in self.meta["targets"]:
                self.selection(team, target)
