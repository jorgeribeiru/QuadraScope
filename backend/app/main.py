"""API readonly sobre um release validado, fixado durante o ciclo de vida do processo."""

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request
from fastapi import Path as PathParameter
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from backend.app import schemas
from backend.app.config import Settings, settings
from backend.app.queries import (
    AnomalyQuery,
    ComparisonQuery,
    DistributionQuery,
    Filters,
    InterpretationQuery,
    NoQuery,
)
from backend.app.services import AnalysisService
from backend.artifacts.clustering_models import (
    ClusteringQuery,
    ClusteringResponse,
    ProjectTwoComparisonQuery,
    ProjectTwoComparisonResponse,
    ProjectTwoManifest,
)
from backend.artifacts.selection_models import SelectionMeta, SelectionQuery, SelectionResponse
from backend.artifacts.serialization import ArtifactError, canonical_bytes, digest
from backend.repositories.artifacts import ArtifactRepository
from backend.repositories.clustering import ClusteringRepository
from backend.repositories.selection import SelectionRepository

logger = logging.getLogger(__name__)
ERRORS = {code: {"model": schemas.ErrorResponse} for code in (404, 422, 503)}


def error_response(status, code, message, details=None):
    return JSONResponse(
        status_code=status,
        content={"error": {"code": code, "message": message, "details": details or []}},
        headers={"Cache-Control": "no-store"},
    )


def service(request: Request) -> AnalysisService:
    current = getattr(request.app.state, "analysis", None)
    if current is None:
        raise HTTPException(
            503,
            "Artefatos indisponíveis ou incompatíveis. "
            "Gere/valide o pacote de dados e reinicie a API.",
        )
    return current


Service = Annotated[AnalysisService, Depends(service)]


def clustering_repository(request: Request) -> ClusteringRepository:
    repository = request.app.state.clustering
    if repository is None:
        raise HTTPException(503, "Resultados do Projeto 2 indisponíveis.")
    return repository


ClusteringData = Annotated[ClusteringRepository, Depends(clustering_repository)]


def ensure_team(team, analysis):
    if team not in analysis.team_ids:
        raise HTTPException(404, "Time inexistente neste dataset.")
    if team not in analysis.config.team_ids:
        raise HTTPException(
            422, "Time disponível somente como contexto; análise limitada a Atlanta/Houston."
        )


def respond(request, model, data):
    # A mesma validação estrita JSON admite datas ISO sem coerção de números/textos.
    payload = model.model_validate_json(canonical_bytes(data)).model_dump(
        mode="json", by_alias=True
    )
    etag = '"' + digest(canonical_bytes(payload)) + '"'
    headers = {"ETag": etag, "Cache-Control": "private, max-age=0, must-revalidate"}
    candidates = [
        value.strip().removeprefix("W/")
        for value in request.headers.get("if-none-match", "").split(",")
    ]
    if etag in candidates or "*" in candidates:
        return Response(status_code=304, headers=headers)
    return JSONResponse(payload, headers=headers)


def create_app(config: Settings = settings, artifact_root: Path | None = None) -> FastAPI:
    configured_root = artifact_root
    if configured_root is None:
        configured_root = Path(
            os.environ.get("QUADRASCOPE_ARTIFACT_ROOT", config.processed_data_dir)
        )

    @asynccontextmanager
    async def lifespan(application):
        application.state.analysis = None
        application.state.clustering = None
        try:
            repository = ArtifactRepository(configured_root, config)
            application.state.analysis = AnalysisService(repository, config)
        except (ArtifactError, OSError) as error:
            logger.error("Não foi possível carregar os artefatos: %s", error)
        try:
            application.state.clustering = ClusteringRepository(configured_root, config)
        except (ArtifactError, OSError) as error:
            logger.warning("Não foi possível carregar o agrupamento: %s", error)
        try:
            application.state.selection = SelectionRepository(configured_root)
        except (ArtifactError, OSError) as error:
            application.state.selection = None
            logger.warning("Projeto 3 indisponível: %s", error)
        yield
        application.state.selection = None
        application.state.analysis = None
        application.state.clustering = None

    application = FastAPI(
        title="QuadraScope API",
        version="1.0.0",
        description="Relatório descritivo Atlanta Hawks × Houston Rockets. "
        "Artefatos readonly; datas inclusivas.",
        lifespan=lifespan,
    )

    @application.exception_handler(RequestValidationError)
    async def validation_error(request, error):
        details = [
            {"location": list(item["loc"]), "message": item["msg"], "type": item["type"]}
            for item in error.errors()
        ]
        return error_response(422, "invalid_query", "Consulta inválida.", details)

    @application.exception_handler(StarletteHTTPException)
    async def http_error(request, error):
        codes = {404: "not_found", 422: "out_of_scope", 503: "artifacts_unavailable"}
        return error_response(
            error.status_code, codes.get(error.status_code, "http_error"), str(error.detail)
        )

    @application.exception_handler(ArtifactError)
    async def artifact_error(request, error):
        logger.error("Falha no pacote de dados: %s", error)
        return error_response(
            503, "artifacts_unavailable", "Pacote de dados indisponível ou incompatível."
        )

    # Rejeitar parâmetros repetidos evita seleção ambígua e identidades de cache inconsistentes.
    @application.middleware("http")
    async def unique_query(request, call_next):
        keys = list(request.query_params.keys())
        if any(len(request.query_params.getlist(key)) != 1 for key in keys):
            return error_response(
                422, "invalid_query", "Parâmetros de consulta não podem ser repetidos."
            )
        return await call_next(request)

    router = APIRouter(
        prefix="/api/v1", responses={**ERRORS, 304: {"description": "Conteúdo não modificado"}}
    )

    @router.get("/health", response_model=schemas.HealthResponse)
    def health(request: Request, analysis: Service, query: Annotated[NoQuery, Query()]):
        manifest = analysis.manifest
        return respond(
            request,
            schemas.HealthResponse,
            {
                "status": "ready",
                "api_version": "1.0.0",
                "schema_version": manifest["schema_version"],
                "analysis_version": manifest["analysis_version"],
                "release_id": manifest["release_id"],
                "dataset_sha256": manifest["source"]["sha256"],
            },
        )

    @router.get("/meta", response_model=schemas.MetaResponse)
    def meta(request: Request, analysis: Service, query: Annotated[NoQuery, Query()]):
        repository = analysis.repository
        return respond(
            request,
            schemas.MetaResponse,
            {
                "context": analysis.context("meta", Filters(), scope="full_dataset"),
                "source": analysis.manifest["source"],
                "metrics": [
                    c
                    for c in repository.get("dictionary.json")["columns"]
                    if c["analysis_eligible"]
                ],
                "coverage": repository.get("quality.json")["report"]["coverage"],
                "runtime_policy": analysis.manifest["runtime_policy"],
            },
        )

    @router.get("/dictionary", response_model=schemas.DictionaryResponse)
    def dictionary(request: Request, analysis: Service, query: Annotated[NoQuery, Query()]):
        return respond(
            request,
            schemas.DictionaryResponse,
            {
                "context": analysis.context("dictionary", Filters(), scope="full_dataset"),
                "columns": analysis.repository.get("dictionary.json")["columns"],
            },
        )

    @router.get("/teams", response_model=schemas.TeamsResponse)
    def teams(request: Request, analysis: Service, query: Annotated[NoQuery, Query()]):
        return respond(
            request,
            schemas.TeamsResponse,
            {
                "context": analysis.context("teams", Filters(), scope="full_dataset"),
                "teams": analysis.teams(),
            },
        )

    @router.get("/teams/{team_id}/summary", response_model=schemas.SummaryResponse)
    def summary(
        team_id: Annotated[str, PathParameter(pattern=r"^[0-9]+$")],
        request: Request,
        analysis: Service,
        query: Annotated[Filters, Query()],
    ):
        ensure_team(team_id, analysis)
        return respond(
            request,
            schemas.SummaryResponse,
            {
                "context": analysis.context("summary", query, [team_id]),
                **analysis.summary(team_id, query),
            },
        )

    @router.get("/distributions", response_model=schemas.DistributionResponse)
    def distributions(
        request: Request, analysis: Service, query: Annotated[DistributionQuery, Query()]
    ):
        ensure_team(query.team_id, analysis)
        return respond(
            request,
            schemas.DistributionResponse,
            {
                "context": analysis.context(
                    "distributions", query, [query.team_id], [query.metric]
                ),
                **analysis.distributions(query),
            },
        )

    @router.get("/comparisons", response_model=schemas.ComparisonResponse)
    def comparisons(
        request: Request, analysis: Service, query: Annotated[ComparisonQuery, Query()]
    ):
        return respond(
            request,
            schemas.ComparisonResponse,
            {
                "context": analysis.context("comparisons", query),
                **analysis.comparisons(query),
            },
        )

    @router.get("/anomalies", response_model=schemas.AnomalyResponse)
    def anomalies(request: Request, analysis: Service, query: Annotated[AnomalyQuery, Query()]):
        ensure_team(query.team_id, analysis)
        metrics = [query.metric] if query.metric else list(config.metrics)
        return respond(
            request,
            schemas.AnomalyResponse,
            {
                "context": analysis.context(
                    "anomalies",
                    query,
                    [query.team_id],
                    metrics,
                    scope="full_team_history_in_dataset",
                ),
                **analysis.anomalies(query),
            },
        )

    @router.get("/quality", response_model=schemas.QualityResponse)
    def quality(request: Request, analysis: Service, query: Annotated[NoQuery, Query()]):
        return respond(
            request,
            schemas.QualityResponse,
            {
                "context": analysis.context("quality", Filters(), scope="full_dataset"),
                "report": analysis.repository.get("quality.json")["report"],
                "anomaly_summary": analysis.repository.get("anomalies.json")["summary"],
            },
        )

    @router.get("/interpretations", response_model=schemas.InterpretationResponse)
    def interpretations(
        request: Request, analysis: Service, query: Annotated[InterpretationQuery, Query()]
    ):
        if query.team_id:
            ensure_team(query.team_id, analysis)
        content = analysis.repository.get("content.json")
        return respond(
            request,
            schemas.InterpretationResponse,
            {
                "context": analysis.context(
                    "interpretations",
                    query,
                    [query.team_id] if query.team_id else None,
                    [query.metric] if query.metric else None,
                ),
                "requested_context": query.context,
                "interpretation_status": "descriptive_available",
                "reason": "Leituras descritivas acompanham a seleção atual; "
                "proveniência e metodologia descrevem a base completa.",
                "interpretations": analysis.interpretations(query),
                "provenance": content["provenance"],
                "methodology": content["methodology"],
                "missingness": content["missingness"],
            },
        )

    application.include_router(router)

    project_two = APIRouter(
        prefix="/api/projeto-2/v1",
        tags=["Projeto 2"],
        responses={**ERRORS, 304: {"description": "Conteúdo não modificado"}},
    )

    @project_two.get("/meta", response_model=ProjectTwoManifest)
    def project_two_meta(
        request: Request, repository: ClusteringData, query: Annotated[NoQuery, Query()]
    ):
        return respond(request, ProjectTwoManifest, repository.manifest)

    @project_two.get("/clustering", response_model=ClusteringResponse)
    def project_two_clustering(
        request: Request, repository: ClusteringData, query: Annotated[ClusteringQuery, Query()]
    ):
        try:
            payload = repository.clustering(query.scope, query.algorithm, query.config)
        except KeyError as error:
            raise HTTPException(422, str(error).strip("'\"")) from error
        return respond(request, ClusteringResponse, payload)

    @project_two.get("/comparison", response_model=ProjectTwoComparisonResponse)
    def project_two_comparison(
        request: Request,
        repository: ClusteringData,
        query: Annotated[ProjectTwoComparisonQuery, Query()],
    ):
        return respond(request, ProjectTwoComparisonResponse, repository.comparison(query.scope))

    application.include_router(project_two)
    selection = APIRouter(
        prefix="/api/projeto-3/v1",
        tags=["Projeto 3"],
        responses={**ERRORS, 304: {"description": "Conteúdo não modificado"}},
    )

    def selection_repo(request: Request):
        repo = request.app.state.selection
        if repo is None:
            raise HTTPException(503, "Resultados do Projeto 3 indisponíveis.")
        return repo

    @selection.get("/meta", response_model=SelectionMeta)
    def selection_meta(request: Request, query: Annotated[NoQuery, Query()]):
        return respond(request, SelectionMeta, selection_repo(request).meta)

    @selection.get("/selection", response_model=SelectionResponse)
    def selection_result(request: Request, query: Annotated[SelectionQuery, Query()]):
        repo = selection_repo(request)
        if query.team_id not in repo.meta["teams"]:
            raise HTTPException(422, "Time fora do catálogo.")
        result = repo.selection(query.team_id, query.target)
        return respond(
            request, SelectionResponse, {**result, "release_id": repo.meta["release_id"]}
        )

    application.include_router(selection)
    return application


app = create_app()
