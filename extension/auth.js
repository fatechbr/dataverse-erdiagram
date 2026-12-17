// Landing page of the sign-in: a rule scoped to the sign-in tab sends https://callbackurl here.
// The service worker normally captured the token already; if the browser kept the fragment, it is
// read here too. The main sign-in tab then returns to the app; renewal tabs are closed by the app.
(async () => {
  const tab = await chrome.tabs.getCurrent();
  const flowKey = "flow:" + tab.id;
  const diagKey = "diag:" + tab.id;
  const { [flowKey]: flow, [diagKey]: diag = [] } = await chrome.storage.session.get([flowKey, diagKey]);
  const params = location.hash.slice(1) || location.search.slice(1);
  history.replaceState(null, "", location.pathname); // drop the token from the address bar and history
  if (flow) {
    const p = new URLSearchParams(params);
    const found = p.has("access_token") || p.has("error");
    await chrome.storage.session.set({ [diagKey]: [...diag, `auth page: ${found ? "token in address" : "no token in address"}`] });
    if (found) await chrome.storage.session.set({ ["authResult:" + tab.id]: params });
  }
  if (!flow || flow.main) location.replace("index.html");
})();
