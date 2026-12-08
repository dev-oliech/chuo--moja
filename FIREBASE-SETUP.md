# Chuo Moja on GitHub Pages + Firebase (free, no card, no domain)

This version is a normal website hosted free on **GitHub Pages**. The things a website cannot do by itself
(sign-in, shared posts, live rooms) are done by **Firebase**, Google's free "Spark" plan.
You do not need a credit card, a server, or your own domain.

You will do five jobs. Allow about 45 minutes the first time. Take your time and tell me where you get stuck
(a screenshot is perfect).

---

## Job 1. Put the site on GitHub

1. Sign in at https://github.com. Click **+** (top right) → **New repository**.
2. Name it `chuo-moja`. Choose **Public**. Click **Create repository**.
3. Click **uploading an existing file**. Open the unzipped `chuo-moja-firebase` folder on your computer, select
   **everything inside it** and drag it into the GitHub page. Wait for the upload to finish, then click **Commit changes**.
   (Check that you can see a folder called `docs` in the repository.)
4. Go to **Settings → Pages**. Under **Build and deployment**, set **Source: Deploy from a branch**,
   **Branch: main**, **Folder: /docs**. Click **Save**.
5. After a minute the page shows your address: `https://YOUR-USERNAME.github.io/chuo-moja/`.
   Write down **YOUR-USERNAME.github.io** (without `https://` and without `/chuo-moja`). You need it in Job 2.

The site will show "Almost there" until you finish the next jobs. That is normal.

## Job 2. Create the Firebase project

1. Open https://console.firebase.google.com and sign in with any Google account.
2. **Create a project** → name it `chuo-moja` → Continue. Turn **Google Analytics off** → **Create project**.
3. In the left menu open **Build → Authentication → Get started**.
4. Under **Sign-in method** click **Google** → switch **Enable** on → choose your email as the support email → **Save**.
5. Still in Authentication, open the **Settings** tab → **Authorized domains** → **Add domain**.
   Type `YOUR-USERNAME.github.io` and click **Add**.

## Job 3. Create the database and paste the rules

1. Left menu: **Build → Realtime Database → Create Database**. Pick the location closest to Kenya
   (**europe-west1** is a good choice). Choose **Start in locked mode** → **Enable**.
2. Open the **Rules** tab. Delete everything in the box. Open the file `firebase/database.rules.json` from the
   folder, copy **all** of it, paste it into the box and click **Publish**.
   (These rules are the lock on your data: only people with a verified university email can read or write.)
3. Open the **Data** tab. Click the three dots **⋮** at the top right of the data panel → **Import JSON**.
   Choose `firebase/seed.json`. This loads the list of Kenyan university email domains.

## Job 4. Connect the site to Firebase

1. Click the **gear** next to *Project Overview* → **Project settings**. Scroll to **Your apps** → click the
   **web icon `</>`**. Name it `chuo-moja-web`. Do **not** tick Firebase Hosting. Click **Register app**.
2. You will see a block of code with `apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId`.
   (If `databaseURL` is missing, copy it from the top of the Realtime Database Data tab.)
3. On GitHub open `docs/firebase-config.js` → click the **pencil** icon → replace the `PASTE-...` values with yours
   (keep the quotes and commas) → **Commit changes**.
4. Wait a minute, open your site and press **Continue with Google**.
   (The `apiKey` is not a password. It is safe to be public. The rules in Job 3 protect the data.)

## Job 5. Make yourself the administrator

Administrators confirm who is a lecturer or support staff.

1. Sign in on your site, go to **Me**. Under "Your account" copy the **account ID** (a long string of letters).
2. In Firebase: **Realtime Database → Data**. Hover the top line (your database URL) → click **+**.
   Name: `admins`, then click **+** next to it. Name: *paste your account ID*. Value: `true`. **Add**.
3. Reload the site. You can now approve role requests in **Me**.

---

## Good to know (honest limits of the free setup)

- **Who can sign in.** Google sign-in needs a Google account. If your university email is not Google-based, choose
  *Create account → Use your existing email* on the Google screen. The rules accept emails ending in `.ac.ke`,
  `strathmore.edu`, `aku.edu`, `cuea.edu`. To accept more, edit `ALLOWED_EMAIL_ENDINGS` in `tools/make_rules.py`,
  run `python3 tools/make_rules.py` and paste the new `database.rules.json` again.
- **Online at the same time.** The free database allows about 100 people connected at once (Google's current limit,
  please check the Firebase pricing page). Fine for a campus pilot.
- **Voice and video.** Calls go straight between browsers (up to 6 people per room). They use free public STUN servers,
  so calls can fail on some phone networks or strict campus Wi-Fi. A paid TURN server fixes that: put its details in
  `window.CHUO_ICE` in `docs/firebase-config.js`.
- **Chat** is kept for about an hour, then removed.
- **Moderation** is manual. Add a lawyer-reviewed privacy page before sharing widely (edit `docs/privacy.html`;
  Kenya Data Protection Act, 2019).
- **Abuse protection.** The free plan has no automatic rate limiting. If you go public, switch on Firebase **App Check**.

## If something goes wrong

| What you see | What to do |
|---|---|
| "Almost there" | `docs/firebase-config.js` still has the PASTE values, or was not saved. Redo Job 4. |
| "This web address is not authorised" | Job 2 step 5: add `YOUR-USERNAME.github.io` as an authorised domain. |
| "This account cannot join" | The email does not end in `.ac.ke` (or another allowed ending), or the email is not verified. |
| Stuck after sign-in, or red errors | Job 3: rules not published or `seed.json` not imported. Open the rules tab and press Publish again. |
| Pop-up blocked | Allow pop-ups for the site in your browser and press the button again. |
| No sound in a call | Both people must press **Join voice** and allow the microphone. Try Wi-Fi. Use earphones. |

## Changing the site later

Edit files in `src/`, then run `bash build.sh` (needs only a computer with `bash`) and upload the new `docs/index.html`.
Run the tests with `python3 tests/run_tests.py` (needs Python and Playwright). The tests use a simulated Firebase; they
cannot check your real rules or your real Firebase project.
