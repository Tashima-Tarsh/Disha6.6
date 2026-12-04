# DISHA 6.6

**Constitutional Evidence Operating System**

DISHA 6.6 is a research and software project for organizing evidence, documenting sources, applying governance rules and supporting human-reviewed decisions. It separates observations, analysis and verified findings so that conclusions remain traceable to their source material.

[![Fast CI](https://github.com/Tashima-Tarsh/Disha6.6/actions/workflows/ci.yml/badge.svg)](https://github.com/Tashima-Tarsh/Disha6.6/actions/workflows/ci.yml)
[![Constitutional spine](https://github.com/Tashima-Tarsh/Disha6.6/actions/workflows/e2e-spine.yml/badge.svg)](https://github.com/Tashima-Tarsh/Disha6.6/actions/workflows/e2e-spine.yml)
[![License: BSL 1.1](https://img.shields.io/badge/License-BSL%201.1-0ea5e9.svg)](LICENSE)

## Project documents

- [Constitution](CONSTITUTION.md) — governing principles and accountability.
- [Architecture](ARCHITECTURE.md) — system design and component boundaries.
- [Documentation](docs/README.md) — current references, research and historical material.
- [Security](SECURITY.md) — responsible vulnerability reporting.
- [Changelog](CHANGELOG.md) — recorded project changes.

## Repository

| Directory | Purpose |
| --- | --- |
| `web/` | Web application and API |
| `disha/` | Core services and integrations |
| `backend/` | Evidence-spine service and offline checks |
| `packages/` | Shared contracts and libraries |
| `docs/` | Documentation and research |
| `scripts/`, `tests/` | Maintenance and verification |
| `infra/`, `docker/`, `k8s/` | Infrastructure definitions |
| `legacy/` | Historical implementations |

The [architecture document](ARCHITECTURE.md) and [canonical runtime notes](docs/production/CANONICAL_RUNTIME.md) define the current boundaries. Historical reports and advertised capabilities are not proof of a live deployment or verified operation.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for review and validation requirements.

## License

DISHA 6.6 is distributed under the [Business Source License 1.1](LICENSE), subject to its stated terms and scope. **Project designation: NOT FOR SALE.** See [licensing and intellectual-property policy](LICENSE_POLICY.md), including the supplied Indian patent application reference and limitations.
