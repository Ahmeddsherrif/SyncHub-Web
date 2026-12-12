Sync Hub source bundle

This folder contains the editable desktop app and Apps Script backend source.
It can be zipped and shared for code changes. Do not include generated app output
or installed dependencies; the repository root manager.bat recreates those.

To run the desktop source locally, first run ..\manager.bat and choose 1, then run start.bat.
The Apps Script backend is in apps-script\ and is deployed separately.

LARGE UPLOADS: files over 20 MB now stream to Drive in 16 MB resumable chunks (no size limit). Redeploy apps-script/Code.gs as a NEW web-app version after updating.

V9: pause/resume/cancel + offline queue for uploads, retry with backoff, big-file downloads, search (All hubs, date:7d, size:>10mb), list view, shortcuts (arrows, Enter, Space, X, Delete, /). Redeploy Code.gs as a NEW web-app version (new actions: upstatus, upcancel, filerange).

LOCKED DATABASE (rules are in development/firebase/database.rules.json, see development/firebase/README.txt): your realtime password IS the channel name. In Firebase Data add node channel = your password (12+ chars, no . $ # [ ] /), then publish these rules: {"rules":{".read":false,".write":false,"sig":{"$key":{".read":"$key === root.child('channel').val()",".write":"$key === root.child('channel').val()",".validate":"newData.hasChildren(['t'])","v":{".validate":"(newData.isString() && newData.val().length < 100) || newData.isNumber()"},"t":{".validate":"newData.isNumber()"},"$other":{".validate":false}}}}}
REALTIME PUSH (instant sync across devices): snippets and folder sync now update within about a second.
One-time setup (about 3 minutes, free Firebase plan is plenty):
 1. console.firebase.google.com > Add project > Build > Realtime Database > Create database.
 2. Rules tab, paste and Publish:
      { "rules": { ".read": false, ".write": false,
          "sig": { "$key": { ".read": true, ".write": true } } } }
    (Only a random 64-character path is readable, and it only ever holds a version number + timestamp, never your data.)
 3. Apps Script > Project Settings > Script properties: add RTDB_URL = your database URL (https://<project>-default-rtdb.firebaseio.com).
    Optional lock-down: add RTDB_SECRET (Firebase > Project settings > Service accounts > Database secrets) and set "$key" ".write": false.
 4. Redeploy Code.gs as a NEW web-app version. Reopen the apps. Nothing to configure in the apps: they discover the channel themselves.
REQUIRE THE SECRET TO CONNECT: set RTDB_SECRET, then use rules { "rules": { ".read": false, ".write": false } }. Only Apps Script and apps that know your passcode (they fetch the secret from it) can connect.
If RTDB_URL is not set the apps keep working exactly as before (polling). Desktop folder sync: local edits upload after 0.8 s (was 4 s).

FOLDER SYNC FIX (redeploy Code.gs as a NEW web-app version, then restart the desktop app):
 - Fixed "folder.getFiles is not a function" (Drive returned a folder ID as a file; item_() now always returns a real folder).
 - Remote listing now uses the Drive API (one request per folder), so big folders list in seconds.
 - Any file size: files over 10 MB stream in 16 MB resumable chunks, both ways (the 25 MB limit is gone).
 - Empty folders and folder deletions sync both ways. Edits made while a sync is running are picked up right after it.
 - Failed items retry automatically every 30 s, and the error text now shows the actual reason.

RIGHT-CLICK ENTRY: now also registered when running from source (start.bat), handles drive roots like D:\, and adds several selected folders one by one.
On Windows 11 the entry is under "Show more options" (Shift+F10 opens the classic menu directly). Toggle it off and on in Settings to re-register after moving the app.

REALTIME SETTINGS: Settings > Connection now has "Realtime push (optional)". Paste the Firebase Realtime Database URL (and the optional secret) there and press Save:
the app sends it to your Apps Script (passcode-protected), which tests a write and stores it, so you no longer need to edit Script properties by hand.
Redeploy Code.gs as a NEW web-app version once so the new "rtconfig" action exists. Clear the URL and Save to turn realtime off.
