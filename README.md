# Rescue-Site-Build

The website for TheTerr0rTw!ns (tae): rescue features, shelter goals, dog day outs and education around Hampton Roads, Virginia.

## How it fits together

- **`site/`** is the website. `node site/build.mjs` turns it into `_site/` (git-ignored). No packages to install.
  - `site/pages/` has one file per page. The first line is a small JSON header (title, description, menu key, URL path).
  - `site/layout.html` is the shared header, menu and footer.
  - `site/assets/site.css` holds the styles; `site/assets/site.js` runs the menu, forms, the hanging photo wall and the live content.
- **Live content** (Twin Squawk news posts, shelter goals, the proof wall of animals and their stories (Happy Tales), the Animal Story Spotlight on the Stories page, rescues with their events, collaborations and extra links, Sniffari programs, day outs, day-out videos and dog-friendly places, foster programs, the local help list, the help for people on Caring for Yourself, Patreon supporters, and approved fan art) comes from the Supabase project **rescue-site**. The page reads it with the public key, which can only see published, approved rows. The tables and their rules are in `supabase/migrations/`.
- **Forms** send to a private inbox (the `messages` table) through one checked, rate-limited function. The public can't read it.
- **The edit page** (`site/edit.html`, `site/assets/edit.js`) signs in with Supabase Auth. Only emails in the `admins` table can change anything; the database enforces it with row-level security. Photos upload to the public `photos` storage bucket after being shrunk and stripped of hidden data in the browser.
- **Fonts** (Fredoka and Nunito, SIL Open Font License) are served from `site/assets/fonts/`, so no outside font service sees a visit. The only outside services a page uses are Supabase (content, photos and the forms) and, on tap, YouTube.
- **Link previews and icons:** each page gets a title, description and share image for Facebook, texts and TikTok links (`site/assets/share/<page>.jpg`, else `default.jpg`). The paw icon is `site/assets/icon.svg`, with PNG sizes beside it. A sitemap is written for search engines, and listed in `robots.txt` once the site launches.
- **Publishing:** every push to `main`, and a nightly run, builds the site and publishes it to GitHub Pages (`.github/workflows/deploy-site.yml`).
- **Editable wording:** the build gives every piece of text a key (`site/wording.mjs`) and builds in wording saved from the edit page; `site.js` applies anything saved since. See `docs/updating-content.md`.
- **Safety nets:** the database keeps 90 days of copies of anything edited or deleted (the edit page's "Recently deleted"), and `.github/workflows/backup.yml` saves the public content and uploaded photos every week. After every deploy, `.github/workflows/check-site.yml` checks the live site from the outside.
- **Monthly link check:** once a month the database tries every link in the editor's lists and puts any that are gone on the edit page's Needs attention list (`supabase/migrations/20261216_link_checks.sql`). See `docs/updating-content.md`.
- **Message notifications:** editors can turn on phone notifications for new messages from the edit page. A database trigger calls the Edge Function in `supabase/functions/notify-message/`, which sends an encrypted Web Push to each signed-up device. New fan art, game photos and reaction videos send one too.
- **Fan art:** the Fan Art page's form goes to the Edge Function in `supabase/functions/submit-fanart/`, which keeps the art privately until an editor approves or declines it on the edit page. See `docs/updating-content.md`.
- **Photos for the games:** the Send a Photo page's form goes to the Edge Function in `supabase/functions/submit-game-photo/`, which keeps the photo privately. Nothing sent is ever shown on the site: an editor can only look at it, download it or delete it. See `docs/updating-content.md`.
- **Videos for reactions:** the Send a Video page's form sends a link to a video (never the file) to the database function `submit_video` (`supabase/migrations/20261217_video_submissions.sql`). Only editors see them, on the edit page's Reaction videos screen, and nothing sent ever shows on the site. See `docs/updating-content.md`.
- **The dogs on the cards:** resting on a dog's card brings out a little dog, different every time, shelter goal bars fill up with one running along, and a click on an empty spot throws a ball for one to fetch (`site/assets/dogs.js`). On Willow Woods a horse gallops across and rears up when the page sits still (`site/assets/horse.js`). A cat naps on the footer and swats at the birds if they get too close, and December brings Santa hats, snow and snowy pines, a Christmas tree by the footer cat, lights along the menu bar, dressed-up dogs, presents to fetch, a gift box for the cat, candy cane goal bars and a reindeer on Willow Woods (`site/assets/critters.js`). None of it on Caring for Yourself. See `docs/updating-content.md`.
- **The birds:** two cockatiels colored like the twins fly around every page (`site/assets/birds.js`): after the pointer on a computer, and to a tap on a phone. Clicking or tapping a bird sends them off until a refresh, and **Hide the animals** in the footer turns them (and the dogs) off on that device. See `docs/updating-content.md`.
- **The Alliance games:** Go on Green, Baby Steps, What Would You Do? (scenarios), the level quizzes, and Matching (on the shelf until 2 pairs are on), on the Animal Guardian Alliance page, with "Checked by" credits for whoever checked them (`site/assets/games.js`). Their content is edited on the edit page; players' progress stays in their own browser. See `docs/updating-content.md`.
- **Tests:** `node tests/run-all.mjs` runs them all (about 4 minutes; needs Node and Playwright's Chromium). They open the built site in Chromium against a stand-in for Supabase (`tests/fake-supabase.mjs`, with made-up data and the same "who can see what" rules), so nothing touches the real database:
  - `build.test.mjs`: what the build bakes in (saved wording, photos and sections added to pages, each Twin Squawk post's own page and link preview, the sitemap, preview mode). Run it first: it leaves `_site` built the way the others need.
  - `pages.test.mjs`: every page loads on a phone, with no errors, and fits the screen.
  - `site.test.mjs`: the live parts of each page (who's shown and who must not be, the numbers, links), the forms, the fan art and video forms, wording, sections added to pages, visitor counts.
  - `edit.test.mjs`: the edit page: signing in and out, the start screen, lists and forms, photos (shrunk, location removed, framed), adding sections to pages, messages, reaction videos, wording, scheduling, fan art, recently deleted, visitors.
  - `games.test.mjs`: plays the Alliance games.
- **Twin Squawk posts** each get a page of their own when the site is built, so a shared link previews that post. `.github/workflows/new-posts.yml` rebuilds the site within about 15 minutes of a post going live or changing. See `docs/updating-content.md`.
- **Scheduling:** anything with "Show on the site" can be given a time to go live (`publish_at`). The database keeps it from visitors until that minute, and a job every 5 minutes asks `notify-message` to tell the editors' phones once it's live. See `docs/updating-content.md`.
- **Visitor counts:** the site counts page views and where visits come from in its own database, with no cookies. Editors see them on the edit page.
- **Keeping the database awake:** `.github/workflows/keep-awake.yml` reads a little public data twice a day so the free Supabase project doesn't pause. See `docs/updating-content.md`.
- **Launched** at https://terrortwinsflock.com. Preview mode (hidden from search engines, with a preview banner) is off: the repository variable `SITE_PREVIEW` is `0`. How the launch went, step by step: `docs/launch-checklist.md`.
- **Database address and public key** are in `site/supabase.json`, read by the build, the weekly backup and the keep-awake job.

**Editing:** the private edit page at `/edit/` (sign-in required) writes Twin Squawk posts, schedules anything to go live at a set time, updates animals, goals, events, rescues, Sniffari programs, the local help list, any wording on the site, and photos, restores recent deletes, shows visitor counts, adds photos anywhere on any page (or changes or hides the ones that came with the site), adds whole new sections to any page, frames any photo by dragging and pinching, and turns on notifications for new messages and things going live. On the site itself, signed-in editors get one Edit button: a pencil on each thing on the page (opening it in the editor and coming back), the page's photos, sections and its wording. Plain-language guide: `docs/editing-guide.md`. What each setting does underneath: `docs/updating-content.md`.

## Rules the site is built around

- Donations always go to the shelter's own page, and the site never handles money. The Buy Me a Coffee link on Shelter Goals and her Patreon are the things that aren't for a shelter: they're labeled as going to her, and they're paid on those sites.
- The help page's credit cards and loans are labeled as credit, with a "we don't endorse these" note, and stay hidden until Taea switches on the ones that have helped her.
- The Help page and Caring for Yourself each have a "Leave this page quickly" button (on Help, it stays in the corner) that swaps the page for Google without leaving it in Back, for anyone reading where it isn't safe to be seen looking for help.
- The Animal Guardian Alliance page shares only what's decided. Its draft mission statement and anything still being worked out stay off the site until Taea approves them. Children's names and details never appear on the site.
- No private addresses or locations: not her home, not wildlife rehab or release sites, nothing that could lead to a private residence or person. The region (Hampton Roads) is fine; her city is not. Public buildings (like a city shelter) can show their address.
- A rescue or shelter appears once it has OK'd being featured (`feature_ok`). Animals are only filmed with their owner's or caretaker's consent, so an organization whose animals she has filmed counts as OK'd. A plain link to an organization's public website never needs permission.
- Rescues on Sniffari lists publicly advertised day-out programs; no shelter OK is needed.
- Her published name is a pen name, set once in `site/build.mjs` (`OWNER`). Her Patreon address is set there too (`LINKS.patreon`); every Patreon link stays hidden while it's empty.
- Photos have their hidden data (like GPS location) stripped before they're added, and nothing in the background can point to a private home. See `docs/updating-content.md`.
- The Privacy page (`site/pages/privacy.html`) says exactly what the site keeps. If the forms, the visit counts or the services behind the site change, update it to match.
- Numbers are never invented. The adoption stat appears only once there are enough real records, and goals show "coming soon" until the shelter reports figures.

## Planning material

- The planning questionnaire and its tools were removed once the site launched; they're in the git history. Her answers were deleted from the `questionnaire_responses` table on 2026-10-24, once the site was built; the empty table stays.
- `responses/` (git-ignored, never committed) holds working copies of her answers, the brief, the mockup and the review. This repo is public.
