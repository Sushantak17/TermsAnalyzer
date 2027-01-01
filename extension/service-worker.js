// The toolbar click grants activeTab for this document, including when the panel is already open.
chrome.action.onClicked.addListener(tab => {
  chrome.sidePanel.open({ windowId: tab.windowId });
  // A panel already open on another tab now has permission for this page.
  chrome.runtime.sendMessage({ type: 'TOOLBAR_OPEN', tabId: tab.id }).catch(() => {});
});
