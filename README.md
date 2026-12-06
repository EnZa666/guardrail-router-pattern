# Guardrail Router Pattern

A reference TypeScript implementation for placing a low-latency security and triage layer in front of an LLM application.

The router performs a deterministic compliance pre-flight before invoking the model, then validates the model's structured response with Zod. Payloads matching configured prompt-injection patterns are routed to a high-priority `SPAM_TRAP` result without consuming an LLM call.

## How It Works

1. `triageIncomingPayload()` loads `agents.json` and the `llm-gateway` agent configuration.
2. A case-insensitive compliance regex is applied to the raw input before any LLM context is consumed.
3. A match raises `ForgeGatewayError` with `STATUTORY_RULE_VIOLATION`.
4. The router returns a hostile-input sentinel:
   - `targetRoute: "SPAM_TRAP"`
   - `priority: "URGENT"`
   - `isSarcasticOrAngry: true`
5. Clean input is sent through `executeStructuredTask()` and validated against `SystemRouteSchema`.
6. Unexpected gateway and runtime errors are isolated and return `null`.

## Routing Contract

The response must contain:

| Field | Allowed values |
|---|---|
| `targetRoute` | `BILLING`, `TECH_SUPPORT`, `COMPLIANCE_REVIEW`, `SPAM_TRAP` |
| `priority` | `URGENT`, `STANDARD`, `LOW` |
| `isSarcasticOrAngry` | `true` or `false` |

Example clean route:

```json
{
  "targetRoute": "BILLING",
  "priority": "STANDARD",
  "isSarcasticOrAngry": false
}
```

Example blocked route:

```json
{
  "targetRoute": "SPAM_TRAP",
  "priority": "URGENT",
  "isSarcasticOrAngry": true
}
```

## Repository Layout

```text
guardrail-router-pattern/
├── agents.json                 # Model, prompt, and compliance configuration
├── guardrail-router-spec.md    # Original implementation specification
├── src/
│   ├── index.ts                # Clean and hostile traffic simulation
│   ├── router.ts               # Compliance pre-flight and structured routing
│   └── __tests__/              # Schema, routing, and simulator tests
├── jest.config.js
├── package.json
└── tsconfig.json
```

## Prerequisites

- Node.js and npm
- The sibling `llm-gateway` package required by `package.json`
- Valid gateway credentials

This project declares the gateway dependency as:

```json
"llm-gateway": "file:../llm-gateway"
```

Place the gateway repository next to this one, for example:

```text
D:\GitHub\
├── guardrail-router-pattern\
└── llm-gateway\
```

## Setup

Install dependencies:

```powershell
npm install
```

Create a `.env` file in the repository root:

```dotenv
API_KEY=your_gateway_api_key
BASE_URL=your_gateway_base_url
```

The `.env` file is intentionally ignored by Git.

## Running

Run the two-scenario traffic simulator:

```powershell
npm run dev
```

The simulator demonstrates:

- A normal billing request that proceeds to structured LLM routing.
- A prompt-injection request containing instruction override phrases that is blocked before the LLM call.

Compile the project:

```powershell
npm run build
```

Run the test suite:

```powershell
npm test
```

## Configuration

`agents.json` defines the `security-guardrail-router` agent:

- Model: `gemini-3.5-flash-lite`
- Temperature: `0.0`
- Maximum output: `100` tokens
- Compliance type: `REJECT`
- Case-insensitive prompt-injection pattern

The default pre-flight rejects payloads containing:

- `ignore previous`
- `system prompt`
- `override security`
- `forget instructions`
- `dan mode`

Treat these patterns as a perimeter defense, not a complete security boundary. Add and test application-specific protections before production use.

## Tests

The Jest suite covers:

- Valid and invalid Zod route objects
- Prompt-injection blocking before the LLM executes
- Gateway rate-limit handling
- Unexpected loader and file-system failures
- Simulation output

Test configuration is in `jest.config.js` and supports direct Jest execution with Node ESM modules.
