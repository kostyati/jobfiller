// Keeps the form scripts in step with the sites the user has allowed.
importScripts('/src/lib/loader.js');

// One at a time, so two changes in a row do not register the same script twice.
let queue = Promise.resolve();
const schedule = () => {
  queue = queue.then(updateScripts).catch(console.error);
  return queue;
};

chrome.runtime.onInstalled.addListener(schedule); // also runs after an update
chrome.runtime.onStartup.addListener(schedule);
chrome.permissions.onAdded.addListener(schedule);
chrome.permissions.onRemoved.addListener(schedule);
