#!/bin/bash
# Builds docs/index.html for GitHub Pages (or Firebase Hosting). Run:  bash build.sh
D=$(cd "$(dirname "$0")" && pwd); SRC=$D/src; FB=10.12.2
mkdir -p $D/docs
{
echo '<!doctype html><html lang="en"><head>'
echo '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
cat $SRC/shell_head.html
echo "<style>"; cat $SRC/style.css; echo "</style></head><body>"
cat $SRC/shell_body.html
echo "<script src=\"https://www.gstatic.com/firebasejs/$FB/firebase-app-compat.js\"></script>"
echo "<script src=\"https://www.gstatic.com/firebasejs/$FB/firebase-auth-compat.js\"></script>"
echo "<script src=\"https://www.gstatic.com/firebasejs/$FB/firebase-database-compat.js\"></script>"
echo '<script src="firebase-config.js"></script>'
echo "<script>"; cat $D/shim-firebase.js $SRC/data.js $SRC/app.js $SRC/phase2.js $SRC/phase3.js $SRC/phase5.js $SRC/tail.js; echo "</script>"
echo "</body></html>"
} > $D/docs/index.html
touch $D/docs/.nojekyll
if [ ! -f $D/docs/firebase-config.js ]; then cat > $D/docs/firebase-config.js <<'CFG'
/* Paste the settings from your Firebase project here (see FIREBASE-SETUP.md, step 5). */
window.CHUO_FIREBASE = {
  apiKey: "PASTE-YOUR-API-KEY",
  authDomain: "PASTE-YOUR-PROJECT-ID.firebaseapp.com",
  databaseURL: "https://PASTE-YOUR-PROJECT-ID-default-rtdb.firebaseio.com",
  projectId: "PASTE-YOUR-PROJECT-ID",
  appId: "PASTE-YOUR-APP-ID"
};
/* Optional: a TURN server makes calls work on strict networks. Leave as is to use free public STUN only.
window.CHUO_ICE = [{urls:"stun:stun.l.google.com:19302"},{urls:"turn:YOUR-TURN-HOST:3478",username:"...",credential:"..."}]; */
CFG
fi
wc -c $D/docs/index.html
