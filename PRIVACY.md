# Privacy Policy

_Last updated: December 17, 2026_

This policy covers the **Dataverse ER Diagram** browser extension for Chrome and Edge, the website and the source code in this repository. The project is open source (MIT) and maintained by [fatechbr](https://github.com/fatechbr).

## Summary

Dataverse ER Diagram does not collect, store, sell or share any personal data. It has no backend server, no analytics and no tracking.

## What the extension accesses

- **Sign-in token.** When you choose **Connect and get token**, you sign in with your Microsoft account on the Microsoft sign-in page. The extension receives an access token for the Dataverse environment you entered. The token is kept only in the session storage of the extension tab. It is deleted when you click **Disconnect** or close the tab. The token is sent only to Microsoft Dataverse (`*.dynamics.com`) to authorize metadata requests.
- **Dataverse metadata.** The extension reads table, column, relationship, choice and solution metadata from your environment through the Dataverse Web API. It only reads data. It never writes to Dataverse and it does not read business records.
- **Local preferences.** The extension saves the last environment URL, the theme, an optional custom client ID and the sidebar layout in the browser's local storage. These values stay on your device.
- **Diagram files.** Diagrams are saved only where you choose, as `.dverd`, Markdown, Mermaid or PNG files on your device.

## Permissions

- `https://*.dynamics.com/*`: to call the Dataverse Web API of the environment you sign in to.
- `https://login.microsoftonline.com/*`, `webRequest` and `webNavigation`: to read the address Microsoft sends the sign-in tab to at the end of the sign-in, which carries the access token. Only tabs where the extension itself started a sign-in are considered. Nothing else is read or changed.
- `https://callbackurl/*` and `declarativeNetRequestWithHostAccess`: the OAuth redirect address. A rule that applies only to the sign-in tab sends it to a page of the extension instead, so the address is never loaded.
- `storage`: to pass the token from the extension's service worker to its page and to remember which tab started the sign-in. It uses session storage, which lives in memory and is cleared when the browser closes.

## Third parties

The only services involved are Microsoft Entra ID (sign-in) and Microsoft Dataverse (your environment). Their use is governed by your organization's agreements with Microsoft and the [Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement).

## Not affiliated with Microsoft

Dataverse ER Diagram is an independent project. It is not affiliated with, sponsored by or endorsed by Microsoft. Microsoft and Dataverse are trademarks of the Microsoft group of companies.

## Changes and contact

Changes to this policy are published in this file, and the Git history shows every revision. For questions, open an issue at <https://github.com/fatechbr/dataverse-erdiagram/issues> or contact me on [LinkedIn](https://www.linkedin.com/in/fatechbr/).
