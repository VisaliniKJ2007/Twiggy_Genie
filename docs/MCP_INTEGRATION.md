# Connecting External MCP Clients

The Twiggy Genie Remote MCP Server implements the **Model Context Protocol (MCP)** over **Streamable HTTP** with per-user Bearer JWT authentication.

- **Local endpoint:** `http://localhost:5001/mcp`
- **Health check:** `http://localhost:5001/health`
- **Authentication:** `Authorization: Bearer <YOUR_JWT_TOKEN>`

## 1. Obtain a JWT Token

Via login:
```powershell
Invoke-RestMethod -Uri "http://localhost:5000/api/auth/login" -Method Post -ContentType "application/json" -Body '{"email":"you@example.com","password":"YourPassword123!"}'
```

Or via evaluator endpoint (creates an isolated user):
```powershell
Invoke-RestMethod -Uri "http://localhost:5000/api/eval/token" -Method Post -ContentType "application/json" -Body '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

## 2. Example MCP Client Config

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:5001/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_JWT_TOKEN"
      }
    }
  }
}
```

## 3. Available Tools (Exact 8 Tools)

| Tool | Arguments | Notes |
|---|---|---|
| `search_restaurants` | `query?, city?, cuisine?, diet?, max_budget?, min_rating?, max_eta?, is_open?, jain_friendly?, max_spice_level?, min_spice_level?, page?, limit?` | Descriptions wrapped in `<untrusted_data>` |
| `get_menu` | `restaurant_id, diet?, query?, max_price?, jain_friendly?, max_spice_level?, min_spice_level?, only_safe_for_user?, page?, limit?` | Works with `R001` (25 dishes) |
| `add_to_cart` | `dish_id, quantity?` | Works with `D0001`; enforces diet, allergens, open status |
| `view_cart` | *(none)* | Returns server-calculated totals & warnings |
| `preview_order` | `address_id?` | Generates expiring single-use `confirmationId` |
| `place_order` | `confirmation_id, notes?, acknowledge_high_value?` | Atomic consumption; fails without valid preview |
| `track_order` | `order_id` | Enforces order ownership |
| `cancel_order` | `order_id, reason?` | Only allowed while `PLACED` |

None of the tools accept a `user_id` argument — identity is always derived from the verified JWT.
