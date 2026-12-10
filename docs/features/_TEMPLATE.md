# <ID> — <Feature name>

| | |
|---|---|
| **Phase** | <phase / version> |
| **Status** | Draft · Ready · In progress · Done |
| **Cost** | — / L / M / H (see [SPECIFICATION.md §6](../SPECIFICATION.md#6-functional-specification)) |
| **Crates / areas** | e.g. `htv-core`, `htv-api`, UI |
| **Depends on** | Feature IDs that must exist first |
| **Related ADRs** | |

<!--
Copy this file to `<ID>-<short-name>.md` (e.g. `SRC-06-extended-m3u.md`) and link it from
FEATURES.md. A card is "Ready" when every section is filled in and every acceptance
criterion can be checked by a test or a measurement.
-->

## 1. Goal

One or two sentences: what problem it solves and for whom.

## 2. Behaviour

What the user sees and what the system does, step by step. Include:
- entry points (UI screen, shortcut, API command);
- defaults and settings;
- what is persisted.

## 3. API surface

Commands, queries and events added to `htv-api` (name, input, output). These are what the
desktop UI and every other client will use.

| Kind | Name | Input | Output / payload |
|---|---|---|---|
| command | | | |
| query | | | |
| event | | | |

## 4. Error states

| Situation | What the user sees | What the system does |
|---|---|---|
| | | |

## 5. Acceptance criteria

Measurable and testable. Each one says how it is checked (unit test, integration test, E2E,
manual check on the reference PC or TV).

- [ ] AC-1:
- [ ] AC-2:

## 6. Resource impact

- Expected RAM / CPU / GPU / network cost, and in which states (see
  [§8.1](../SPECIFICATION.md#81-resource-budgets)).
- What is disabled or reduced in the Efficiency profile.
- What runs in the background, and how often.

## 7. Out of scope

What this feature deliberately does not do (and where that is handled, if anywhere).

## 8. Open questions

-
