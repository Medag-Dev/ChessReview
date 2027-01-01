const input = document.getElementById('app-url');
const status = document.getElementById('status');
const DEFAULT_URL = 'https://chessanalyx.com/';

chrome.storage.sync.get({ appUrl: DEFAULT_URL }, items => {
  input.value = items.appUrl || DEFAULT_URL;
});

document.getElementById('save-url').addEventListener('click', () => {
  const val = input.value.trim() || DEFAULT_URL;
  chrome.storage.sync.set({ appUrl: val }, () => {
    status.textContent = 'URL enregistrée !';
    setTimeout(() => { status.textContent = ''; }, 2000);
  });
});

document.getElementById('open-app').addEventListener('click', () => {
  const val = input.value.trim() || DEFAULT_URL;
  chrome.tabs.create({ url: val });
});
