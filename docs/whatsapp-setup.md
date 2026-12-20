# WhatsApp order updates: setting up Meta

> **If you're an AI assistant helping with this:** the code is already built and deployed. Only the Meta and Render
> setup below is left. Work through steps 1 to 6 in order with the person, in their own browser sessions.
> - **Never ask for, repeat or write down** the access token, app secret or verify token in chat or in any file. The
>   person pastes each one straight from Meta into Render's environment settings.
> - **Don't change** the template name (`qyka_order_update`), its language (`en`) or its body text. The server sends
>   exactly those, and a mismatch means Meta rejects every message.
> - Step 1's business verification and step 2's template approval can take hours or days. Carry on with steps 3 to 5
>   while you wait.
> - **When done, report:** whether the template shows "Approved", whether the webhook verified and "messages" is
>   subscribed, which four Render settings were added (names only, never the values), and whether the step 6 test
>   message arrived.

Qyka sends customers' order updates on WhatsApp through Meta's **WhatsApp Cloud API**. Until the settings below are
filled in on Render, nothing is sent on WhatsApp and SMS works as before.

## What gets sent

Only to customers who tapped **"Yes, on WhatsApp"** (on their order page, or in Notifications). Meta requires that yes.

- An agent is free for your order
- An item isn't available (you need to choose)
- An item costs more than you expected (you need to approve)
- Payment is due
- Your order is out for delivery
- The rider says it's delivered
- Your order was cancelled, or a late payment was refunded

Chat messages, calls, and anything for agents, riders or hubs stay in the apps.

**Payment due** and **out for delivery** are the urgent ones. If WhatsApp can't deliver them (for example, the number
isn't on WhatsApp), the SMS goes out instead. A number that isn't on WhatsApp gets SMS from then on, until the person
turns WhatsApp updates on again.

## 1. Meta Business and the WhatsApp number

1. Go to business.facebook.com and create (or use) Qyka's **Meta Business account**. Start **business verification**
   (CAC documents). You can send to a small number of people before it's verified; verification lifts the limits.
2. Go to developers.facebook.com, **Create app**, choose **Business**, and add the **WhatsApp** product.
3. In **WhatsApp > API Setup**, add a phone number for sending.
   - Use a number that is **not** on the WhatsApp or WhatsApp Business app, or remove it from the app first.
   - Keep the support number (+234 907 929 2647) on the WhatsApp Business app for people to chat with you, and use a
     different number here. That's the simplest setup.
4. Set the display name to **Qyka Groceries**. Meta reviews it.

## 2. The message template

In **WhatsApp Manager > Message templates**, create:

- **Name:** `qyka_order_update`
- **Category:** Utility
- **Language:** English (`en`)
- **Body:**

  ```
  Hi {{1}}, an update on your Qyka order #{{2}}: {{3}} Open the Qyka app for details.
  ```

- **Sample values** (Meta asks for them):
  - {{1}}: `Ada`
  - {{2}}: `4359DEE9`
  - {{3}}: `Shopping done. Your total is N12,500. Open your order to pay.`

Wait for it to show **Approved** (usually minutes, sometimes a day).

## 3. A permanent access token

The token on the API Setup page expires after 24 hours. For the server you need a permanent one:

1. **Business settings > Users > System users**: add a system user (Admin).
2. **Add assets**: give it your WhatsApp app (full control) and your WhatsApp account.
3. **Generate new token** for the app, with `whatsapp_business_messaging` and `whatsapp_business_management`
   permissions, set to never expire.

## 4. Render settings

Add these to the backend service's environment on Render:

| Setting | Where it comes from |
|---|---|
| `WHATSAPP_ACCESS_TOKEN` | The permanent token from step 3 |
| `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp > API Setup: **Phone number ID** (not the phone number itself) |
| `WHATSAPP_APP_SECRET` | App settings > Basic: **App secret** |
| `WHATSAPP_VERIFY_TOKEN` | Any long random string you make up; you type the same one in step 5 |

Leave `WHATSAPP_TEMPLATE` (`qyka_order_update`) and `WHATSAPP_TEMPLATE_LANGUAGE` (`en`) as they are unless you change
the template.

## 5. The webhook (delivery reports)

In the Meta app: **WhatsApp > Configuration > Webhook > Edit**:

- **Callback URL:** `https://<your backend's Render address>/webhooks/whatsapp`
- **Verify token:** the same `WHATSAPP_VERIFY_TOKEN` as on Render

Click **Verify and save**, then under **Webhook fields** subscribe to **messages**.

Without the webhook, updates still send, but a failed WhatsApp message won't fall back to SMS.

## 6. Check it

1. In the Qyka app, as a customer with your own number, place an order and tap **"Yes, on WhatsApp"**.
2. When the agent asks you to pay, a WhatsApp message should arrive from Qyka Groceries.

## Cost

Meta charges per **utility** message delivered (Nigerian rates are on Meta's WhatsApp pricing page). It's usually well
below an SMS. Each customer gets a few messages per order, and only the ones listed above.
