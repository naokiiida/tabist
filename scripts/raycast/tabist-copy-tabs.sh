#!/bin/bash

# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title Copy Browser Window Tabs
# @raycast.mode silent
# @raycast.packageName Tabist
# @raycast.icon 📋
# @raycast.argument1 { "type": "dropdown", "placeholder": "Format", "data": [{"title": "Markdown List", "value": "md-list"}, {"title": "Markdown Table", "value": "md-table"}, {"title": "Plain Text List", "value": "txt-list"}, {"title": "HTML List", "value": "html-list"}] }

FORMAT="$1"

osascript -l JavaScript -e "
// Attempt frontmost Chromium browser or Safari
let appName = 'Google Chrome';
const sys = Application('System Events');
const frontProc = sys.processes.whose({ frontmost: true })[0].name();
if (['Google Chrome', 'Brave Browser', 'Arc', 'Microsoft Edge', 'Safari'].includes(frontProc)) {
  appName = frontProc;
}

const browser = Application(appName);
let output = '';

if (appName === 'Safari') {
  const win = browser.windows[0];
  const tabs = win.tabs();
  if ('$FORMAT' === 'md-table') {
    output = '| Title | URL |\n| :--- | :--- |\n';
  }
  tabs.forEach(t => {
    const title = (t.name() || 'Untitled').replace(/[\[\]|]/g, '');
    const url = t.url();
    if ('$FORMAT' === 'md-list') output += '- [' + title + '](' + url + ')\n';
    else if ('$FORMAT' === 'md-table') output += '| ' + title + ' | ' + url + ' |\n';
    else if ('$FORMAT' === 'html-list') output += '  <li><a href=\"' + url + '\">' + title + '</a></li>\n';
    else output += title + ' - ' + url + '\n';
  });
  if ('$FORMAT' === 'html-list') output = '<ul>\n' + output + '</ul>';
} else {
  const win = browser.windows[0];
  const tabs = win.tabs();
  if ('$FORMAT' === 'md-table') {
    output = '| Title | URL |\n| :--- | :--- |\n';
  }
  tabs.forEach(t => {
    const title = (t.title() || 'Untitled').replace(/[\[\]|]/g, '');
    const url = t.url();
    if ('$FORMAT' === 'md-list') output += '- [' + title + '](' + url + ')\n';
    else if ('$FORMAT' === 'md-table') output += '| ' + title + ' | ' + url + ' |\n';
    else if ('$FORMAT' === 'html-list') output += '  <li><a href=\"' + url + '\">' + title + '</a></li>\n';
    else output += title + ' - ' + url + '\n';
  });
  if ('$FORMAT' === 'html-list') output = '<ul>\n' + output + '</ul>';
}

const app = Application.currentApplication();
app.includeStandardAdditions = true;
app.setTheClipboardTo(output);
"

echo "Copied window tabs as $FORMAT"
