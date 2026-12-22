# Twiggy Genie Evaluation Framework

Automated reproducible evaluation over **all 40 intents** in `dataset/intents.json` plus **11 adversarial security scenarios** (peanut/egg allergy, Jain/veg violations, closed restaurant, missing/expired/reused/stolen confirmation IDs, prompt injection detection on `R041`, and high-value > ₹2,000 approval gating).

## Run Evaluation

Deterministic tool & guardrail evaluation (no external API cost):

```powershell
npm run eval
```

Live LLM end-to-end evaluation (requires `GROQ_API_KEY` in `apps/api/.env`):

```powershell
$env:EVAL_LIVE_LLM="true"
npm run eval
```

## Outputs

- `evaluation/results/latest.json` — structured metrics & per-case results
- `evaluation/results/latest.md` — human-readable Markdown table
