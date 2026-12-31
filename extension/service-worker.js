// The toolbar click grants activeTab for this document, including when the panel is already open.
chrome.action.onClicked.addListener(tab => {
  chrome.sidePanel.open({ windowId: tab.windowId });
});
