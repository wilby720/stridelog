# StrideLog Project Rules

## Keep the PRD Up to Date

Whenever you add, modify, or remove features, routes, API endpoints, integrations, security controls, database tables/columns, or architectural patterns in StrideLog, you MUST update **both** PRD files as part of the same change:

1. `docs/PRD.md` — Update the relevant functional requirements, non-functional requirements, roadmap items, and Mermaid diagrams (`flowchart TB` architecture and `erDiagram` data model).
2. `src/app/prd/page.tsx` — Keep the static `/prd` page (linked from the dashboard footer) synchronized with `docs/PRD.md`, including its inline SVG diagrams, Mermaid source blocks, and version metadata.

Small internal refactors or bug fixes that do not alter documented behavior, architecture, or requirements do not require PRD edits unless they resolve a listed roadmap item.
