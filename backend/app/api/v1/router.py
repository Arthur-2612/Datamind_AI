from fastapi import APIRouter

from app.api.v1 import (
    agents,
    analyses,
    auth,
    conversations,
    datasets,
    ml_models,
    projects,
    reports,
    system,
    users,
)

api_router = APIRouter()
api_router.include_router(system.router)
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(projects.router)
api_router.include_router(datasets.router)
api_router.include_router(analyses.router)
api_router.include_router(conversations.router)
api_router.include_router(agents.router)
api_router.include_router(reports.router)
api_router.include_router(ml_models.router)
