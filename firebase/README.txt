Firebase Realtime Database rules for Sync Hub (source controlled).

Rules file: database.rules.json
  Only the path /sig/<password> is readable/writable, and only when <password> equals the value of the
  top-level node "channel". Everything else is denied. Writes must be a small {t, v} record.

Set up once:
  1. Firebase console > Realtime Database > Data > "+" on the root > Name: channel, Value: your realtime database password
     (12-200 characters, none of  . $ # [ ] / ).
  2. Publish the rules, either way:
     a) Console > Rules tab > paste database.rules.json > Publish, or
     b) CLI:  npm i -g firebase-tools && firebase login && firebase use <your-project-id> && firebase deploy --only database
        (run it inside this firebase folder; firebase.json already points at the rules file)

The "channel" value is a secret: it is NOT stored in this repo. Keep it out of source control.
