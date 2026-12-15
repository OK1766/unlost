# Unlost

Static marketing site for [Unlost](https://recover.beeseenbyai.com/) — failed-payment recovery for Stripe merchants. Published to GitHub Pages at **recover.beeseenbyai.com** (push to `main` deploys; no custom deploy workflow in this repo).

## Contributing

**All changes to `main` must go through a pull request.** Do not push directly to `main`.

Every pull request and every push to `main` runs the [Build gate](.github/workflows/build-gate.yml) workflow, which checks:

- HTML validity and SEO basics (`title`, `meta description`)
- Internal links resolve to files in the repo
- JSON and JSON-LD parse cleanly
- `CNAME` is `recover.beeseenbyai.com`
- Repository secret scanning (Gitleaks)

Merge only after the build gate is green and review is complete (Chief / C12).