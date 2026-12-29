# Contributing

Thanks for helping improve RiskLens AI. Keep changes focused and explain the user or engineering problem they address.

## Before opening a pull request

1. Check existing issues and documentation to avoid duplicate work.
2. Use fictional data only. Do not add credentials, personal information, client records, proprietary policies, or confidential company material.
3. Keep deterministic risk decisions separate from generated AI explanations. Document changes to rules, weights, thresholds, evidence, or human-review semantics.
4. Add or update automated coverage for behavior changes.
5. Run the relevant checks from the README: backend pytest/Ruff and frontend lint/typecheck/build.
6. Describe behavior, test commands and results, and any known limitation in the pull request.

## Code and documentation style

- Preserve existing API schemas and error conventions unless a change explicitly updates the contract.
- Keep monetary values currency-aware and avoid combining different currencies.
- Make AI sources inspectable and fail closed to evidence-only output when generation or validation fails.
- Use Mermaid diagrams and Markdown documentation where they clarify architecture or operation.
- Do not add a test claim, deployment URL, or benchmark result without a reproducible source.

## Reporting a vulnerability

Please do not post an exploitable vulnerability or secret in a public issue. Follow the private reporting process described in [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contribution is provided under the repository's [MIT License](LICENSE), unless you and the maintainer agree otherwise in writing.
