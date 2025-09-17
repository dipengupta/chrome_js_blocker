// Helpers
function urlToPattern(urlStr) {
    try {
      const u = new URL(urlStr);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        return `${u.protocol}//${u.host}/*`; // e.g. https://example.com/*
      }
      if (u.protocol === 'file:') return 'file:///*';
      return null; // chrome://, chrome-extension://, etc.
    } catch {
      return null;
    }
  }
  
  function getActiveTab() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => resolve(tabs[0]));
    });
  }
  
  // NOTE: get() expects a *URL*, not a pattern.
  function getJsSettingForUrl(primaryUrl, incognito = false) {
    return new Promise((resolve) => {
      chrome.contentSettings.javascript.get(
        { primaryUrl, incognito },
        (details) => resolve(details?.setting || 'allow') // 'allow' | 'block'
      );
    });
  }
  
  // NOTE: set() expects a *pattern*.
  function setJsSettingForPattern(primaryPattern, setting, scope = 'regular') {
    return new Promise((resolve) => {
      chrome.contentSettings.javascript.set(
        { primaryPattern, setting, scope }, // scope: 'regular' | 'incognito_session_only'
        () => resolve()
      );
    });
  }
  
  async function toggleForCurrentTab(tabIdFromEvent) {
    const tab = await getActiveTab();
    if (!tab || (tabIdFromEvent && tab.id !== tabIdFromEvent)) return;
  
    const { url, incognito } = tab;
    const pattern = urlToPattern(url);
    if (!pattern) return; // unsupported scheme
  
    // 1) Read current rule using the *URL*
    const current = await getJsSettingForUrl(url, incognito); // 'allow' | 'block'
    const next = current === 'block' ? 'allow' : 'block';
  
    // 2) Write new rule using the *pattern*
    const scope = incognito ? 'incognito_session_only' : 'regular';
    await setJsSettingForPattern(pattern, next, scope);
  
    // Optional: persist status for the popup
    await new Promise((r) =>
      chrome.storage.local.set({ ['js:' + pattern + (incognito ? ':incog' : '')]: next }, r)
    );
  
    // 3) Reload to apply
    chrome.tabs.reload(tab.id);
  }
  
  // Keyboard shortcut
  chrome.commands.onCommand.addListener(async (command) => {
    if (command === 'toggle-js') {
      const tab = await getActiveTab();
      if (tab?.id) toggleForCurrentTab(tab.id);
    }
  });
  
  // Popup -> background toggle
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'TOGGLE_JS_FOR_ACTIVE_TAB') {
      getActiveTab().then((tab) => {
        if (tab?.id) toggleForCurrentTab(tab.id);
        sendResponse({ ok: true });
      });
      return true; // async
    }
  });
  