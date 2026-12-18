from __future__ import annotations

import json
import logging
import os
import smtplib
import urllib.request
from email.message import EmailMessage
from typing import Any

logger = logging.getLogger("texrft.mailer")


def active_email_provider() -> str:
    explicit = os.environ.get("TEXRFT_EMAIL_PROVIDER", "").strip().lower()
    if explicit in ("zeptomail", "smtp", "console"):
        return explicit
    if os.environ.get("ZEPTO_API_KEY") and os.environ.get("ZEPTO_FROM_EMAIL"):
        return "zeptomail"
    if os.environ.get("SMTP_HOST") and os.environ.get("SMTP_FROM"):
        return "smtp"
    return "console"


def send_transactional_email(
    *,
    to_email: str,
    to_name: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> dict[str, Any]:
    """
    Pluggable transactional email sender for mill team invites & password resets.
    Supports ZeptoMail REST API, standard SMTP, or safe console fallback.
    """
    provider = active_email_provider()

    if provider == "zeptomail":
        api_key = os.environ.get("ZEPTO_API_KEY", "").strip()
        api_url = os.environ.get("ZEPTO_API_URL", "https://api.zeptomail.in/v1.1/email").strip()
        from_email = os.environ.get("ZEPTO_FROM_EMAIL", "").strip()
        from_name = os.environ.get("TEXRFT_EMAIL_FROM_NAME", "TexRFT AI Mill OS").strip()
        if api_key and from_email:
            payload = {
                "from": {"address": from_email, "name": from_name},
                "to": [{"email_address": {"address": to_email, "name": to_name or to_email}}],
                "subject": subject,
                "textbody": text_body,
                "htmlbody": html_body,
            }
            req = urllib.request.Request(
                api_url,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Authorization": f"Zoho-enczapikey {api_key}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    body = resp.read().decode("utf-8", errors="ignore")
                    return {"delivered": True, "provider": "zeptomail", "detail": body[:200]}
            except Exception as exc:
                logger.warning("ZeptoMail delivery failed (%s); falling back to console log", exc)
                return {"delivered": False, "provider": "zeptomail", "error": str(exc)}

    if provider == "smtp":
        host = os.environ.get("SMTP_HOST", "").strip()
        port = int(os.environ.get("SMTP_PORT", "587"))
        user = os.environ.get("SMTP_USER", "").strip()
        password = os.environ.get("SMTP_PASS", "").strip()
        from_addr = os.environ.get("SMTP_FROM", user or "noreply@texrft.local").strip()
        if host:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = from_addr
            msg["To"] = to_email
            msg.set_content(text_body)
            msg.add_alternative(html_body, subtype="html")
            try:
                with smtplib.SMTP(host, port, timeout=10) as server:
                    server.starttls()
                    if user and password:
                        server.login(user, password)
                    server.send_message(msg)
                return {"delivered": True, "provider": "smtp", "detail": f"Sent via {host}:{port}"}
            except Exception as exc:
                logger.warning("SMTP delivery failed (%s)", exc)
                return {"delivered": False, "provider": "smtp", "error": str(exc)}

    logger.info("[TexRFT Mailer Console] To=%s | Subject=%s | Body=%s", to_email, subject, text_body)
    return {
        "delivered": False,
        "provider": "console",
        "detail": "No external SMTP/ZeptoMail credentials configured; share the secure link directly.",
    }
