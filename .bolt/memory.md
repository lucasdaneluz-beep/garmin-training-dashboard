# Project memory

## Product intent & audience

- Sleep/health tracking app with dashboard sections: Overview, Sleep, Trends, Metrics.
- Current goal: UI revamp for cleaner, more intuitive presentation; user values at-a-glance readability (explicitly models Fitbit's sleep view).
- Audience uses both desktop and mobile widths; mobile containment is a priority.

## Brand personality & voice

- Calm, health-oriented aesthetic; reads as trustworthy and uncluttered rather than playful.

## Visual design & UX direction

- Calmer blue visual system; improved spacing, typography scale, contrast, card-based sections, clearer heading hierarchy; dark mode supported with contrast checks.
- Navigation: top-level links (Overview, Sleep, Trends, Metrics) anchored to sections; all anchors must resolve to real section ids (a past bug class to watch).
- Sleep view (Fitbit-inspired): total sleep duration, sleep score, time in bed, stage legend (Awake / REM / Light / Deep), horizontal stage timeline, stage breakdown.
- Timeline is lightweight custom SVG built from stage percentages (data lacks minute-by-minute transitions and bedtime/wake timestamps); labeled as estimated and horizontally scrollable on narrow widths instead of widening the page.
- Preferred pattern: responsive cards that stack on mobile; horizontal scroll containment for wide charts.

## Decisions, constraints & rationale

- Scope guard: UI layer and sleep display only; data models, APIs, and business logic untouched so far.
- Data constraint: sleep data has nightly totals and stage percentages only — no raw stage samples; this drives the estimated-timeline approximation (flagged to user).
- Chose custom SVG over a charting library for now (adequate for percentage-based rendering); if minute-level stage samples become available, a dedicated time-series chart library is the noted better path.
- Verify syntax and data shapes before delivery; recheck acceptance checklist against code.

## Open questions & assumptions

- Assumed user accepted proceeding without clarifying questions (none were asked).
- Whether raw minute-level sleep stage samples or bedtime/wake timestamps can be sourced later — would enable a true Fitbit-style timeline.
- Exact Fitbit screenshot fidelity limits acknowledged; user has not yet responded to the approximation explanation.
- Broader app sections (Trends, Metrics) may deserve similar layout treatment in a future pass.