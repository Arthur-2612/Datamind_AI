"""Outgoing e-mail (ADR-0008).

``SmtpMailer`` is used when ``SMTP_HOST`` is configured. Outside production,
``LogMailer`` writes the message to the server log so password recovery can be
exercised locally; it never claims the e-mail was delivered. In production
without SMTP there is no mailer and recovery reports itself as unavailable.
"""

from __future__ import annotations

import asyncio
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage
from typing import Protocol

from app.core.config import Settings
from app.core.logging import get_logger

logger = get_logger("app.mailer")


@dataclass(frozen=True, slots=True)
class OutgoingEmail:
    to: str
    subject: str
    body: str


class Mailer(Protocol):
    async def send(self, message: OutgoingEmail) -> None: ...


class LogMailer:
    """Development-only mailer: logs the message instead of sending it."""

    async def send(self, message: OutgoingEmail) -> None:
        logger.warning(
            "email_not_sent_development_log",
            note="No SMTP server configured; message written to the log instead.",
            to=message.to,
            subject=message.subject,
            body=message.body,
        )


class SmtpMailer:
    def __init__(self, settings: Settings) -> None:
        if settings.smtp_host is None:
            raise ValueError("SMTP_HOST is required for SmtpMailer")
        self._host = settings.smtp_host
        self._port = settings.smtp_port
        self._username = settings.smtp_username
        self._password = settings.smtp_password
        self._sender = settings.smtp_from
        self._starttls = settings.smtp_starttls

    async def send(self, message: OutgoingEmail) -> None:
        await asyncio.to_thread(self._send_sync, message)

    def _send_sync(self, message: OutgoingEmail) -> None:
        email = EmailMessage()
        email["From"] = self._sender
        email["To"] = message.to
        email["Subject"] = message.subject
        email.set_content(message.body)
        with smtplib.SMTP(self._host, self._port, timeout=15) as client:
            if self._starttls:
                client.starttls()
            if self._username and self._password:
                client.login(self._username, self._password.get_secret_value())
            client.send_message(email)
        logger.info("email_sent", subject=message.subject)


def create_mailer(settings: Settings) -> Mailer | None:
    if settings.smtp_host:
        return SmtpMailer(settings)
    if settings.is_production:
        return None
    return LogMailer()
