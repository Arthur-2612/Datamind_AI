"""Endpoints for the authenticated user's own profile."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status

from app.api.deps import (
    AuthServiceDep,
    ClientDep,
    CurrentSessionDep,
    CurrentUser,
    DbSession,
    verify_csrf,
)
from app.core.errors import ErrorResponse
from app.schemas.auth import ChangePasswordRequest, UpdateProfileRequest, UserRead

router = APIRouter(prefix="/users", tags=["users"])


@router.patch(
    "/me",
    response_model=UserRead,
    responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf)],
)
async def update_me(payload: UpdateProfileRequest, user: CurrentUser, db: DbSession) -> UserRead:
    if payload.name is not None:
        user.name = payload.name
    if payload.preferences is not None:
        user.preferences = {**user.preferences, **payload.preferences}
    await db.commit()
    await db.refresh(user)
    return UserRead.model_validate(user)


@router.post(
    "/me/password",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf)],
)
async def change_password(
    payload: ChangePasswordRequest,
    current: CurrentSessionDep,
    service: AuthServiceDep,
    client: ClientDep,
) -> None:
    await service.change_password(
        user=current.user,
        current_session_id=current.session.id,
        current_password=payload.current_password,
        new_password=payload.new_password,
        client=client,
    )
