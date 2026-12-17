// Clicking the toolbar button opens the app in a new tab.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("index.html") });
});

// Sign-in capture. While the app runs a sign-in in a tab it stores "flow:<tabId>" in session storage
// (memory only) and a rule scoped to that tab sends https://callbackurl to auth.html, so the tab never
// opens that address. Here the token is read from the address Microsoft sends the tab to, the same
// thing Dataverse REST Builder reads, but before the browser leaves for it.
const REDIRECT = "https://callbackurl";

function paramsOf(url) {
  const hash = url.indexOf("#");
  const query = url.indexOf("?");
  return hash >= 0 ? url.slice(hash + 1) : query >= 0 ? url.slice(query + 1) : "";
}

async function note(tabId, step) {
  const key = "diag:" + tabId;
  const { [key]: list = [] } = await chrome.storage.session.get(key);
  await chrome.storage.session.set({ [key]: [...list, step] });
}

async function capture(tabId, url, source) {
  const flowKey = "flow:" + tabId;
  const { [flowKey]: flow } = await chrome.storage.session.get(flowKey);
  if (!flow) return; // not a sign-in started by this app
  const params = paramsOf(url);
  const p = new URLSearchParams(params);
  await note(tabId, `${source}: ${p.has("access_token") ? "token" : p.has("error") ? "error " + p.get("error") : "no token"}`);
  if (p.has("access_token") || p.has("error")) await chrome.storage.session.set({ ["authResult:" + tabId]: params });
}

// Navigation to https://callbackurl#access_token=... started by Microsoft's page (the usual case).
chrome.webNavigation.onBeforeNavigate.addListener(
  (d) => {
    if (d.frameId === 0) capture(d.tabId, d.url, "navigation");
  },
  { url: [{ urlPrefix: REDIRECT }] },
);

// Same, when Microsoft answers with an HTTP redirect (the token is in the Location header).
chrome.webRequest.onHeadersReceived.addListener(
  (d) => {
    if (d.statusCode < 300 || d.statusCode >= 400) return;
    const loc = d.responseHeaders?.find((h) => h.name.toLowerCase() === "location")?.value;
    if (loc && loc.toLowerCase().startsWith(REDIRECT)) capture(d.tabId, loc, "redirect");
  },
  { urls: ["https://login.microsoftonline.com/*"], types: ["main_frame"] },
  ["responseHeaders"],
);
