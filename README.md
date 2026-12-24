[Deutsche Version](README.de.md)

[![CI](https://github.com/rogchris/vermietungsverwaltung/actions/workflows/verify.yml/badge.svg)](https://github.com/rogchris/vermietungsverwaltung/actions/workflows/verify.yml)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)](.node-version)
[![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-3178C6?logo=typescript&logoColor=white)](package.json)

# Vermietungsverwaltung

Der Bestandsimport ist in [docs/PORTFOLIO_IMPORT.md](docs/PORTFOLIO_IMPORT.md) beschrieben.

Der lokale Datenaustausch mit ImmoRadar und die Versionierung beider JSON-Formate sind in [docs/IMMORADAR_TRANSFER.md](docs/IMMORADAR_TRANSFER.md) beschrieben.

Vermietungsverwaltung is a web app for managing rental contracts, monthly charges, payments and related documents. **The application interface is in German.** The [synthetic demo](docs/DEMO.md) follows a €900 monthly charge, a €600 payment and the €300 balance through to a PDF report.

**[Run the demo locally with synthetic data](docs/DEMO.md)**

The guide walks through the first charge, partial payment and PDF report. To run it locally, you need Node.js, npm and PostgreSQL.

## What it does

- Shows completed repairs and maintenance expenses with linked receipts in each unit’s repair archive.
- Shows key figures and open tasks on the dashboard. A getting-started checklist guides new users through the setup.
- Reconciles EUR bank credits against open receivables using a CSV preview and manual confirmation. [Bank reconciliation](docs/FINANCE.md#bankabgleich-per-csv)
- Records properties, units and tenants, and keeps a history of lease terms.
- Generates monthly charges from the active lease terms and records partial payments and expenses. [Finance rules](docs/FINANCE.md)
- Prepares the annual service charge statement per lease: cost types under the German BetrKV, allocation keys per property, heating costs taken from the metering service, a locked final version that books the balance due or credit, and a PDF. The review shows prior-year costs, missing linked receipts and differences against metering service figures. Consumption billing from meter readings is not included. [Finance rules](docs/FINANCE.md#nebenkostenabrechnung)
- Stores uploads in private storage and runs PDF report jobs in a separate worker.
- Calculates acquisition scenarios and assembles a package for a lender. [Acquisition](docs/ACQUISITION.md) · [Lender package](docs/BANK_PACKAGE.md)

Next.js and TypeScript handle the UI and server-side actions. Prisma and PostgreSQL store business records and report jobs. [Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md)

## Run locally

Use the Node.js version in `.node-version`, npm 11 and PostgreSQL 17. Docker Compose can start the local database.

1. Copy `.env.example` to `.env`. Set your own database password, the matching `DATABASE_URL` and a separate random `BETTER_AUTH_SECRET` of at least 32 characters. URL-encode special characters in the database password.
2. Run `docker compose up -d --wait postgres` or use a separate local PostgreSQL database.
3. Run `npm ci`, `npm run db:generate` and `npm run db:deploy`.
4. Run `npm run admin:create` and enter local test credentials.
5. Run `npm run dev -- --hostname 127.0.0.1`. Sign in at [localhost:3000](http://localhost:3000) and set up two-factor authentication.
6. Run `npm run worker` in a second terminal to process reports. See the [test guide](docs/TESTING.md) and [deployment guide](docs/DEPLOYMENT.md) for Chromium and PDF export requirements.

## Tests and deployment

After generating the Prisma client, run `npm run lint`, `npm run typecheck` and `npm test`. Integration and browser tests use a separate test database and synthetic data. [Test guide](docs/TESTING.md)

Use synthetic records and documents for demos. The app requires a session with two-factor authentication. Before handling real tenant data, review access controls, HTTPS, credentials and upload scanning, and verify that backups can be restored in the intended environment. [Security](docs/SECURITY.md) · [Deployment](docs/DEPLOYMENT.md) · [Backup and restore](docs/BACKUP_RESTORE.md) · [Release checklist (German)](docs/RELEASE_CHECKLIST.md) · [Release notes (German)](CHANGELOG.md)

This repository does not include a project license.

## Property valuation

The property and dashboard views now show versioned estimates, investment allocations, rental yields, coverage and data quality. Valuation PDFs and bank packages for linked properties use frozen inputs. AI is optional and disabled by default. See [market coverage, calculation rules, configuration and limitations](docs/VALUATION.md).
