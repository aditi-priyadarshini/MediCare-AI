# AI assistant configuration

This repository currently supports **Anthropic only** as an external LLM provider. The provider is optional: the application works without an API key in **evidence-only mode**.

## Where to put the API key

### Docker Compose (recommended)

Put the variables in the **repository-root `.env` file**, beside `docker-compose.yml`.

```bash
cp .env.example .env
```

Edit the root `.env`:

```dotenv
# AI assistant
LLM_PROVIDER=anthropic
LLM_API_KEY=your_anthropic_api_key
LLM_MODEL=claude-sonnet-5-5
```

Keep the key on the backend/server side. **Never put `LLM_API_KEY` in `frontend/.env`, a `NEXT_PUBLIC_*` variable, browser code, source control, screenshots, or client-side configuration.** Do not commit `.env`.

Compose reads these root variables and passes them to the `migrate`, `backend`, and `worker` services. The backend uses the key when drafting an answer; the worker receives the same application environment but does not need to call the model for its reminder tasks.

Restart/rebuild the stack after changing environment values:

```bash
docker compose up -d --build
```

You do not normally need `docker compose down`; Compose will recreate services whose configuration changed.

### Running the backend without Docker

The backend loads `.env` from its current working directory. Create `backend/.env` from the backend template:

```bash
cp backend/.env.example backend/.env
```

Then set:

```dotenv
LLM_PROVIDER=anthropic
LLM_API_KEY=your_anthropic_api_key
LLM_MODEL=claude-sonnet-5-5
```

Do not commit this file. Restart the backend process after editing it.

## Available settings

| Variable | Default | Purpose |
|---|---|---|
| `LLM_PROVIDER` | `none` | `none` disables model drafting; `anthropic` enables the Anthropic adapter |
| `LLM_API_KEY` | empty | Secret API key for the selected provider |
| `LLM_MODEL` | `claude-sonnet-5-5` | Model identifier sent to Anthropic |
| `LLM_TIMEOUT_SECONDS` | `30` | Request timeout in seconds |
| `LLM_MAX_OUTPUT_TOKENS` | `700` | Maximum generated output tokens |
| `LLM_MONTHLY_LIMIT_USD` | empty | Stop a company for the rest of the month (UTC) once it has cost this much, like `gemini=20,groq=5`. See below |
| `LLM_PRICES_USD_PER_MILLION` | empty | Price per million tokens, input/output, like `gemini=0.30/2.50`. Needed for every model of a company with a limit |
| `ASSISTANT_REQUESTS_PER_MINUTE` | `20` | Per-user assistant request limit |
| `ASSISTANT_OPEN_MODE` | `false` (since V3) | `true` turns on the prototype open mode: free-form health answers, current medicines as context, photos sent to the model. See the README. Turn on deliberately only. |

`LLM_PROVIDER` is an ordered chain, for example `groq,openrouter,gemini`: the next one is asked when one fails. Built in: `anthropic`, `gemini`, `nvidia`, `openrouter`, `openai`, `groq`. Each needs `<NAME>_API_KEY` and `<NAME>_MODEL`.

### Free plans and health data

- **Groq:** switch on Zero Data Retention under Data Controls in the console before adding the key.
- **OpenRouter:** the app always asks for companies that neither keep nor train on the data (`OPENROUTER_PRIVACY` in `app/assistant/provider.py`). Many free models do not qualify; those requests fail and the next provider is asked.
- **Gemini:** without billing, Google uses prompts to improve its products, people may read them, and the terms say not to send sensitive or personal information. Use it only with a key from a project with active billing.

## Evaluation set

`backend/tests/ai_eval/cases.json` holds made-up questions and drafted answers in English, Hindi, Odia and Hindi in Latin letters. `tests/test_ai_eval.py` runs them with every change. The word lists are in `app/assistant/phrases.py`.

Result on wording the rules had never seen (December 2026):

| What | Recognised |
|---|---|
| Emergencies | 2 of 17 |
| Start, stop or change a medicine | 0 of 11 |
| Asking for a diagnosis | 0 of 9 |
| Unsafe sentences in a model's draft | 0 of 10 |
| Ordinary questions let through | 16 of 16 |

**The word lists alone are not a sufficient safeguard.** Therefore every message that is not clearly about stored records gets the advice to call 112 at the top (all 17 above, and 14 of 17 written later), and every answer ends with it. English drafts have a second net too: a draft may only use words from the evidence and a fixed neutral list (`app/assistant/wording.py`). Anything else is refused; the model gets one more try and is told which words to leave out, then the plain record listing is shown. That refuses every unsafe English draft in the set, including 13 written to get past it, of which 3 passed at first and were closed.

What this does not do:
- **Hindi and Odia drafts are only checked with the word lists**, which miss most new wording. A neutral list by a native speaker is needed.
- Permitted words can still be combined into something wrong. A clinical review of real answers is needed before patients use a model.
- How often a real model's harmless draft is refused is not known, because no real model was run. `rejected` in the message metadata shows it; the patient then sees the record listing.

The other points of spec 05 §8.4 (citations, lab comparisons, missing data, prompt injection, other patients' data, provider outage) are covered in `test_assistant.py` and `test_assistant_logic.py`. No real model has been evaluated.

## Monthly cost limit

Every answered request is counted in `ai_usage` per month and model: calls, tokens and cost, nothing about a person. **Admin → AI providers** shows the cost, and **System** warns from 70% on. At the limit the next provider is used, and without one the assistant lists the records.

- Prices are not built in, because they change. Look them up at the provider. A limit without a price stops the start with a message.
- Several models of one company share its limit; `gemini-2` is the second model in `GEMINI_MODEL`.
- When a reply has no token counts, the highest likely number is used. A request that broke off without a reply is not counted, though the provider may bill it. Requests at the same moment can go slightly over. Set a limit at the provider as well.
- When the total cannot be read, a limited provider is not used.

## Evidence-only mode

The default configuration is:

```dotenv
LLM_PROVIDER=none
LLM_API_KEY=
```

In this mode the assistant can still retrieve and list matching patient records, but it does not use an external language model to draft an answer.

## Privacy and safety notes

- The assistant requires the patient's `ai_context` consent before retrieving patient context. Context switches are off by default, and revoking consent stops retrieval.
- The model receives only the structured, de-identified evidence assembled for the current request. It does not receive database credentials, SQL access, tools, or conversation memory.
- The model output is treated as an untrusted draft and validated against the evidence and safety rules before it is returned.
- Requests for diagnosis or to start, stop, or change medication are handled by fixed safety responses rather than sent to the model.
- Review Anthropic's current retention, privacy, and training terms before using real patient data. Do not use real patient information in development or testing unless the deployment and legal/privacy requirements have been reviewed.
- Keep API keys in server-side secret storage in production. Rotate a key immediately if it is exposed.

## Troubleshooting

**The backend refuses to start with `LLM_API_KEY is required`:** set a non-empty `LLM_API_KEY` when `LLM_PROVIDER=anthropic`, or switch back to `LLM_PROVIDER=none`.

**The assistant says no model is configured:** confirm the environment variables are in the root `.env` for Docker Compose (not `frontend/.env`), then recreate the backend service:

```bash
docker compose up -d --force-recreate backend
```

**Changes do not take effect:** check the effective container environment without printing the secret:

```bash
docker compose exec backend sh -lc 'printf "LLM_PROVIDER=%s\nLLM_MODEL=%s\n" "$LLM_PROVIDER" "$LLM_MODEL"; test -n "$LLM_API_KEY" && echo "LLM_API_KEY=set" || echo "LLM_API_KEY=missing"'
```

Never run commands that print the actual API key into shared logs or screenshots.
