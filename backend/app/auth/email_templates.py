"""Qyka's emails: one plain white layout shared by every message we send to people.

Table layout with inline styles, which is what mail clients (Gmail, Outlook, Apple Mail) render reliably. The logo
is built into the email as base64, so it shows even when remote images are blocked. Some clients (Gmail, Outlook on
Windows) drop built-in images, so the same logo also sits behind it as a background loaded from
settings.email_logo_url: whichever one the client allows is the one people see.
"""

import base64
from datetime import datetime, timezone
from html import escape
from pathlib import Path

from app.core.config import settings

ORANGE = "#EE9A5A"
ORANGE_DARK = "#D9773A"
INK = "#1A1A1A"
MUTED = "#6B6558"
CREAM = "#F0ECE0"
PEACH = "#FBE7D5"
LINE = "#E8E2D2"
FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"

# The Q-basket mark, 96px square (shown at 40px, so it stays sharp on high-density screens).
_LOGO_DATA = "data:image/png;base64," + base64.b64encode((Path(__file__).parent / "email_logo.png").read_bytes()).decode()
_LOGO_SIZE = 40


def _footer_text(year: int) -> str:
    return f"Qyka Groceries · Ibadan, Nigeria\n© {year} Qyka Technologies Ltd"


def layout(title: str, preview: str, body: str) -> str:
    """The whole email around `body` (already-escaped HTML). `preview` is the line inboxes show under the subject."""
    year = datetime.now(timezone.utc).year
    logo_url = escape(settings.email_logo_url, quote=True)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>{escape(title)}</title>
</head>
<body style="margin:0;padding:0;background:#FFFFFF;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#FFFFFF;">{escape(preview)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFFFFF;">
<tr><td align="center" style="padding:40px 24px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
    <tr><td style="padding:0 0 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="{_LOGO_SIZE}" height="{_LOGO_SIZE}" style="width:{_LOGO_SIZE}px;height:{_LOGO_SIZE}px;background-image:url('{logo_url}');background-size:{_LOGO_SIZE}px {_LOGO_SIZE}px;background-repeat:no-repeat;">
          <img src="{_LOGO_DATA}" width="{_LOGO_SIZE}" height="{_LOGO_SIZE}" alt="Qyka" style="display:block;width:{_LOGO_SIZE}px;height:{_LOGO_SIZE}px;border:0;">
        </td>
        <td style="padding-left:10px;font-family:{FONT};font-size:20px;font-weight:700;color:{INK};">Qyka</td>
      </tr></table>
    </td></tr>
    <tr><td style="font-family:{FONT};font-size:16px;line-height:1.6;color:{INK};">
{body}
    </td></tr>
    <tr><td style="padding:40px 0 0;font-family:{FONT};font-size:12px;line-height:1.6;color:{MUTED};">
      Qyka Groceries &middot; Ibadan, Nigeria<br>&copy; {year} Qyka Technologies Ltd
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>"""


def otp_email(code: str, minutes: int) -> tuple[str, str, str]:
    """Returns (subject, plain_text, html) for a login code."""
    expiry = f"{minutes} minute{'s' if minutes != 1 else ''}"
    year = datetime.now(timezone.utc).year
    c = escape(code)

    subject = f"{code} is your Qyka verification code"
    text = (
        f"Your Qyka code is {code}\n\n"
        f"Enter it to sign in. It expires in {expiry}.\n\n"
        "Don't share it with anyone. Qyka will never ask you for it.\n"
        "If you didn't ask for this code, you can ignore this email.\n\n"
        + _footer_text(year)
    )
    body = f"""      <p style="margin:0 0 20px;">Here&rsquo;s your code to sign in to Qyka:</p>
      <p style="margin:0 0 20px;font-family:'SF Mono',Menlo,Consolas,'Courier New',monospace;font-size:34px;line-height:1;font-weight:700;letter-spacing:8px;color:{INK};">{c}</p>
      <p style="margin:0 0 20px;">It expires in {expiry}. Don&rsquo;t share it with anyone. Qyka will never ask you for it.</p>
      <p style="margin:0;color:{MUTED};font-size:14px;">If you didn&rsquo;t ask for this code, you can ignore this email.</p>"""
    return subject, text, layout(subject, f"Your Qyka code is {code}. It expires in {expiry}.", body)
