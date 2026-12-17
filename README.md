<p align="center"><img src="assets/icon.png" width="120" alt="Dataverse ER Diagram"></p>

﻿# Dataverse ER Diagram

Visual entity-relationship diagrams for Microsoft Dataverse. Search tables or load a whole solution, follow lookups, and get a clean, zoomable diagram you can save, share and export as Markdown, Mermaid or PNG.

It is a modern web alternative to the table-picking experience of the XrmToolBox ERD tools: autocomplete everywhere, a dark and a light theme, and files you can re-open and re-sync whenever the model changes.

> **Status:** early version. It currently runs locally with a small Node backend. A browser-only version (sign in with your Microsoft account, nothing stored on a server), a browser extension and an XrmToolBox plugin are planned. See the [roadmap](#roadmap).

## Features

- **Autocomplete** for tables and solutions across multiple environments (dev, qa, ...). Environments are managed from the UI.
- **Lookups** drawn as arrows from the column row to the target table. **Polymorphic lookups** (Customer, Owner, Regarding...) are highlighted and point to every possible target.
- **Choices** with their options, flagged as **global** (with the option set name) or **local**.
- **Relationships**: N:1 (via lookups), 1:N (listed per table) and N:N.
- **Column filters**: all columns, custom only or system only. Optionally hide audit columns (`createdon`, `ownerid`, ...), or show only keys, lookups and choices.
- **Abstract a table** into a simple box when you do not care about its columns (for example `account`).
- **Expand related tables on demand**: pick exactly which referenced tables to bring in, one level or two.
- **Save and open** diagrams anywhere on your machine (`.dverd` files, plain JSON inside). Opens offline thanks to an embedded metadata snapshot.
- **Re-sync** with Dataverse and see which columns were added, removed or changed since you saved.
- **Export** to Markdown (human and AI friendly, with an embedded Mermaid diagram), Mermaid and PNG.
- Collapsible sidebar, dark and light themes.

## Getting started

Requirements: Node.js 20+ and a Microsoft Entra **App Registration** with an application user in each Dataverse environment you want to read (client credentials flow, read access to metadata).

```bash
npm install
cp config.example.json config.json   # add your environments, or create them from the UI
npm run dev                           # API on :3001, web on http://localhost:5173
```

`config.json` is ignored by Git. You can also leave it out and add environments from **Manage environments** in the UI.

## Security

- Client secrets are stored only in `config.json` on the machine running the backend and are **never** sent to the browser.
- The app only **reads metadata**. It never writes to Dataverse.
- Do not expose the local backend to the internet: it has no authentication. The planned browser-only version will not need a backend at all.

## Roadmap

- [ ] Browser-only version: sign in with your own Microsoft account (MSAL, authorization code + PKCE), no server and nothing stored remotely.
- [ ] Browser extension for Chrome and Edge.
- [ ] XrmToolBox plugin.
- [ ] More export options.

## Tech stack

React, TypeScript, Vite, Tailwind CSS, [React Flow](https://reactflow.dev), dagre, Fastify.

## License

[MIT](LICENSE)

## Author

Made by **Fabio Andrade**.

- GitHub: [github.com/fatechbr](https://github.com/fatechbr)
- LinkedIn: [linkedin.com/in/fatechbr](https://www.linkedin.com/in/fatechbr/)

*This is an independent community project. It is not affiliated with or endorsed by Microsoft. "Microsoft", "Dataverse" and "Dynamics 365" are trademarks of Microsoft Corporation.*
