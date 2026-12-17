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

Requirements: Node.js 20+.

```bash
npm install
```

There are three ways to connect. The first two sign you in with your own Microsoft work account, so your Dataverse permissions apply and no secret is involved.

### Browser extension (Chrome and Edge)

```bash
npm run build:extension   # output: dist/extension
```

Open `chrome://extensions` or `edge://extensions`, turn on **Developer mode**, click **Load unpacked** and select `dist/extension`. Click the toolbar button, enter your environment URL and choose **Connect and get token**.

The extension signs in like Dataverse REST Builder, in the same tab, with the OAuth implicit flow, the public client `51f81489-12ee-4a9e-aaae-a2591f45987d` that Microsoft provides for Dataverse tools and the redirect URI `https://callbackurl`. The extension reads the token from Microsoft's final redirect, and a network rule scoped to the sign-in tab sends it back to the app before it reaches `https://callbackurl`. Both extensions can be installed side by side without taking over each other's sign-in. Most organizations already allow this client, so no admin approval is needed.

### Website

```bash
npm run dev   # http://localhost:5173
```

The website signs in with MSAL (authorization code + PKCE) using the multi-tenant app registration of this project. If your organization blocks user consent for unverified apps you will see **Need admin approval**. Ask an admin to consent once, or paste the client ID of an app registration your organization already approved under **Advanced** on the start page. That app needs a single-page application redirect URI for the site origin and the delegated **Dynamics CRM / user_impersonation** permission.

### Local server (advanced)

For app-only access with client credentials. Each environment needs an application user.

```bash
cp config.example.json config.json   # add your environments, or create them from the UI
npm run dev                           # API on :3001, web on http://localhost:5173
```

On the start page open **Advanced** and choose **Use the local server and its config.json instead**. `config.json` is ignored by Git.

## Security

- Sign-in tokens stay in the browser tab (session storage) and are never sent anywhere except Dataverse. Closing the tab ends the session.
- Client secrets for the local server are stored only in `config.json` on that machine and are **never** sent to the browser.
- The app only **reads metadata**. It never writes to Dataverse.
- Do not expose the local backend to the internet: it has no authentication.

Read the [privacy policy](PRIVACY.md).

## Roadmap

- [x] Browser-only sign-in with your own Microsoft account, no server and nothing stored remotely.
- [x] Browser extension for Chrome and Edge.
- [ ] Publish the extension in the Chrome Web Store and Edge Add-ons.
- [ ] XrmToolBox plugin.
- [ ] More export options.

## Tech stack

React, TypeScript, Vite, Tailwind CSS, [React Flow](https://reactflow.dev), dagre, MSAL, Fastify.

## License

[MIT](LICENSE)

## Author

Made by **Fabio Andrade**.

- GitHub: [github.com/fatechbr](https://github.com/fatechbr)
- LinkedIn: [linkedin.com/in/fatechbr](https://www.linkedin.com/in/fatechbr/)

*This is an independent community project. It is not affiliated with or endorsed by Microsoft. "Microsoft", "Dataverse" and "Dynamics 365" are trademarks of Microsoft Corporation.*
