# Connecting Gemini and other AI apps

The app includes an MCP (Model Context Protocol) server at `https://YOUR-APP-ADDRESS/api/mcp`, using Streamable HTTP. It must be deployed: AI apps can't reach `localhost`.

## Who can use which route

| Where | Works for |
| --- | --- |
| **Gemini app** (gemini.google.com) | Google currently requires a personal Google account, age 18 or over, **located in the US**, using English, with activity history on. Check Google's help page, as this may widen. |
| **Gemini CLI** | Needs a paid Gemini API key or a Gemini Code Assist Standard or Enterprise licence. |
| **Gemini Enterprise** | An administrator adds a custom MCP server. Google calls this a preview. |
| **Other MCP apps** | Any that support remote servers with OAuth or a bearer token. |

**From India today, use the assistant inside the app, or Gemini CLI.**

## Gemini app

1. On a computer, open gemini.google.com, then **Settings > Connected Apps**.
2. Under **Custom apps**, choose **Add a custom app** and paste the server address.
3. Sign in to Business OS when asked, decide whether it may suggest changes, and press **Allow**.
4. In a chat, type `@` and pick the app.

## Gemini CLI

1. In Business OS, open **Integrations** and press **Create access key**.
2. Run, with your key and address:

```bash
gemini mcp add --transport http --scope user \
  --header "Authorization: Bearer YOUR_KEY" vrences https://YOUR-APP-ADDRESS/api/mcp
```

## Gemini Enterprise

In **Integrations**, open *Gemini Enterprise and apps that ask for a client ID* and create one with the redirect address Google shows you.

| Setting | Value |
| --- | --- |
| Authorization URL | `https://YOUR-APP-ADDRESS/oauth/authorize` |
| Token URL | `https://YOUR-APP-ADDRESS/api/oauth/token` |
| Scopes | `read write` |

## Tools

**Read:** `search_companies`, `search_contacts`, `search_compliance_officers`, `search_vendors`, `search_investors`, `search_opportunities`, `get_company_details`, `get_vendor_details`, `get_contact_history`, `get_upcoming_followups`, `get_overdue_tasks`, `get_business_summary`

**Write:** `create_followup`, `add_interaction`

There is no tool to delete or overwrite anything.

## How access is controlled

- Sign-in uses OAuth 2.1 with PKCE, or an access key you create. Only a hash of each is stored.
- Access lasts 8 hours and renews for up to 60 days. Access keys last 90 days.
- Each connection sees exactly what its owner may see, enforced by the database.
- Connections are read-only unless you allow suggestions.
- Suggested changes wait under **AI assistant** until you press **Confirm**. An administrator can switch that off in **Integrations**.
- Disconnect anything in **Integrations** and it loses access at once.

Whatever an AI app reads is sent to that app's provider, under that provider's terms.
