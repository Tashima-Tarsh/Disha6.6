# Research and Boundary Policy

Research and integration source folders in `disha/` are kept isolated from the default production runtime and are never advertised as standalone installable products.

Isolated research surfaces:

- `disha/ai/`
- `disha/services/cyber/`
- `disha/services/integrations/osint-upstreams/`

These folders do not carry standalone JavaScript package manifests. That is deliberate. It prevents experimental code from being treated as a production dependency surface by CI, Dependabot, and security scanning.

Promotion rule:

1. identify the active DISHA v6.6 interface,
2. move only the required behavior,
3. preserve source provenance,
4. add tests,
5. keep unverifiable claims marked `[VERIFY REQUIRED]`.

The active product is `web/`.
