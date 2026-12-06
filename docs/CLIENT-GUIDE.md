# Creator Ops — Phase 1 guide (for the client)

A simple walk-through. No installations on your side.

---

## 1. Open the dashboard

**Link:** `<your-link-here>`
**Email:** `<ADMIN_EMAIL>`
**Password:** `<ADMIN_PASSWORD>`

Sign in. That login is only for this dashboard — it is separate from Amazon.

---

## 2. Connect your Amazon account (one time)

**Best way — sign in once in the bot window:**

1. Settings → Amazon account → **Open browser**
2. A Chrome window opens. Sign in there with the Amazon Ads account (your normal Chrome is untouched)
3. Press **Save session**

The bot keeps its own Chrome profile on this PC. As long as you leave that window open, it stays
signed in like a normal browser — you do not have to sign in for every sync.

**Alternative — paste cookies:** export from your own Chrome with **Cookie-Editor → Export → JSON**
and paste it under **Option 2**. The bot applies them automatically; outdated ones are ignored, so a
working login is never overwritten.

The two badges tell you the truth at a glance: **Session saved** (cookies stored) and **Browser ready**
(the window really is signed in). Nothing is shared with anyone.

---

## 3. Sync

**Automatic (recommended):** Settings → tick **Sync automatically** and set **Every … minutes** (for
example 2). The first sync reads the newest 3 conversations; every later sync opens **only unread
threads**, so messages that are already in the dashboard are never read again.

**Manual:** Settings → **Sync inbox now**. A sync can take 1–2 minutes — wait for the green message.
It never scrolls your whole inbox.

---

## 4. Review drafts

Every new creator message appears in **Messages** with a draft already written.

- Top bar shows **"N drafts ready"** — click it
- Open a message, read the draft, edit if you want
- Press **Approve** → the reply is sent from your Amazon account
- Nothing is ever sent without that click

---

## 5. Templates

**Reply Templates** in the sidebar. Every wording the bot uses lives here — change any template and future drafts follow it.

| Stage | Used when |
| --- | --- |
| Initial Response | first message from a creator |
| Address Follow-up | they asked for a sample, no address yet |
| ASIN Request | address given, ASIN missing |
| Sample Confirmation | both ASIN and address received |
| Out of Stock Notice | product unavailable |
| Shipping Update | they ask about tracking |
| Manual Review | agencies / promotional pitches |

---

## What the bot does NOT do

- It never posts, follows or messages anyone outside Creator Connections
- It never changes listings, prices, ads or payment settings
- It never places a sample order without your approval
- It never deletes anything unless you press **Delete** on a creator

---

## If something looks stuck

| Symptom | What to do |
| --- | --- |
| "Session expired" on Sync | Settings → **Copy my Chrome login** again (10 seconds) |
| Drafts look too generic | Edit the template in **Reply Templates**, or send me the wording you want |
| Draft wrong for a message | Press **Reject**, then write the reply yourself in that thread |
| No new messages | Press **Sync now**; the bot only reads the newest 3 conversations |

---

## Notes

- Free Amazon Ads sessions expire quickly. Re-copying the Chrome login is normal and takes seconds.
- Old conversations stay in the dashboard. Nothing is removed automatically.
- Coming in Phase 2: sales per day / month / creator, deployment on your server, handover guide.
