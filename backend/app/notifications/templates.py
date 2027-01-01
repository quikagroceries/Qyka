"""Email for critical notifications, in the same plain layout as the login-code email (auth/email_templates.py)."""

from datetime import datetime, timezone
from html import escape

from app.auth.email_templates import MUTED, layout

# kind -> (subject, heading)
_COPY = {
    "payment_due": ("Payment due on your Qyka order", "Your order is ready to pay for"),
    "out_for_delivery": ("Your Qyka order is on its way", "Your order is on its way"),
    "courier_needed": ("An order needs a courier", "An order is ready to go out"),
}
# Emails to admins: what to do, and why they got it.
_ADMIN_KINDS = {"courier_needed"}
_DEFAULT = ("An update on your Qyka order", "An update on your order")


def notification_email(kind: str, message: str) -> tuple[str, str, str]:
    """Returns (subject, plain_text, html)."""
    subject, heading = _COPY.get(kind, _DEFAULT)
    year = datetime.now(timezone.utc).year
    m = escape(message)
    if kind in _ADMIN_KINDS:
        action = "Book a courier, then open the order in the Qyka admin and choose Send with a courier."
        reason = "You get this because you&rsquo;re a Qyka admin."
    else:
        action = "Open the Qyka app to see your order."
        reason = "This is about an order you placed, so we send it even if you&rsquo;ve turned off other notifications."

    text = (
        f"{heading}\n\n{message}\n\n"
        f"{action}\n\n"
        f"Qyka Groceries · Abuja, Nigeria\n© {year} Qyka Groceries Limited"
    )
    body = f"""      <p style="margin:0 0 16px;font-size:20px;line-height:1.35;font-weight:700;">{escape(heading)}</p>
      <p style="margin:0 0 20px;">{m}</p>
      <p style="margin:0 0 20px;">{action}</p>
      <p style="margin:0;color:{MUTED};font-size:14px;">{reason}</p>"""
    return subject, text, layout(subject, message, body)
