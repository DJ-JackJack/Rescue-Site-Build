# Updating the site's content

Goals, animals, rescues, events, Sniffari programs, the local help list and some page wording live in the Supabase project **rescue-site**. Changes show on the site straight away; no rebuild is needed.

**The easy way is the edit page at `/edit/`.** See `docs/editing-guide.md`. This document explains what each setting does underneath, for anyone working in the Supabase dashboard (**Table Editor**) instead.

## Shelter goals

- **New figures from a shelter:** in `goal_bars`, set `current` on each bar. Then in `goals`, set `figures_updated_at` to today's date. The site shows "Updated N days ago". After 14 days without an update, it says "An update is coming" in place of the old numbers.
- **Donation link:** set `donate_url` on the goal to the shelter's own donation page. Until then the card says "Donation link coming soon".
- **Goal met:** set `status` to `met` and `met_on` to the date. It moves to "Goals met".
- **Homepage goal:** the homepage shows the active goal with `featured` ticked.

## Animals (the proof wall)

Add a row to `animals`:

- `name`, `species` (dog, cat, horse, bird, other) and `status` (adopted, foster, sanctuary, looking, placed, unknown, passed). "unknown" is for an animal she has lost touch with: the site says their status is unknown. "passed" is for an animal who has passed away: the site says "In memory", their journey ends with the month from `passed_on` (optional), and they stay on Happy Tales and in the numbers, but not in the home page's newest animals or on the rescue cards. They still count in the adoption stat, as not known to be home.
- `how_many`: how many animals the listing is, 1 unless it's a bonded pair or a litter sharing one card, like "Babe & Buster" (2). The counts on Happy Tales and the home page, the "Showing N animals" line under the filters, and the adoption stat and "dogs featured so far" on the Partner page all add this up (`howMany` in `site/assets/site.js`), so they count animals, not cards. The editor keeps it between 1 and 20, and so does the database.
- Horses: `herd` (for example "Herd One") groups them on the Willow Woods page, and `sort` sets their order.
- `featured_on`: the date of the video. `adopted_on`: the adoption date. These two dates drive the adoption numbers.
- `transport`: tick it for transport runs like the puppy relay, so they don't count in the adoption stat.
- For a dog still looking: `listing_url` (the rescue's live listing) and `checked_on` (the date you last confirmed it's still available). If `checked_on` is more than 4 weeks old, the dog hides itself until it's re-checked.
- `people_ok`: untick it if a person shown or named hasn't agreed yet. The animal stays hidden until it's ticked.
- `published`: tick it to show the animal.
- `section`: `helped` (the default) shows them on Happy Tales (the animals page): the wall, the counts and the adoption stat. `spotlight` shows them in the Animal Story Spotlight at the bottom of the Stories page instead, grouped by where they live and then by herd. It's for animals in a forever home or a sanctuary, like the Willow Woods horses, which aren't up for adoption unless they're marked "looking".
- `story`: her story of the animal (up to 6,000 characters), shown first when someone taps them. A blank line starts a new paragraph.
- `journey`: the steps shown when someone taps the animal, in order, as a list like `[{"date": "2026-08-25", "label": "Featured", "detail": "Video posted"}]` (`date` and `detail` can be left out). Leave it `[]` and the site builds the steps from `featured_on` and `adopted_on`.
- `updates`: dated updates and notes, shown under the journey, newest first, as a list like `[{"date": "2026-10-19", "text": "Settling in at home"}]`.
- **Each animal's own link:** opening an animal's story puts its link in the address bar, `animals/#<name>-<first 8 of id>` (like `#buddy-38c40815`), and **Share their story** shares that link to Happy Tails (`navigator.share`, else it's copied). Only the end of the link is used to find them, so a link already shared keeps working if their name is changed. Arriving on one, or following one on a page with an animal wall, opens their story; closing it takes the link back off.

The homepage stat ("X of Y dogs I featured were home within 3 months") appears by itself once at least 5 dogs were featured 3 or more months ago. Until then the site uses her own words.

## Rescues and shelters

In `partners`, an organization appears when both `feature_ok` and `published` are ticked. Filming an organization's animals (always done with consent) counts as OK to feature. Use the organization's proper full name. Add `website_url`, `adopt_url` and `donate_url` when you have them; `mission` only in their own words with their permission. `links` is a list of extra links (`[{"url": "https://…", "label": "Wish list"}]`) shown on their card under "More from them".

Each rescue's card on the Rescues page also shows its upcoming `events` and its `collabs` (collaborations): `partner_id`, `title`, `kind` (like "Portraits"), `starts_on`, and either `ends_on` or `ongoing`, plus optional `description`, `link_url` and `photo_url`. Whether one is coming up, happening now or done comes from its dates. Collaborations show while their rescue is shown. The Willow Woods page shows its own collaborations and links too. Isle of Wight County Animal Services and Portsmouth Humane Society are in the table, hidden for now. Frankie's Friends Animal Rescue is in the table too, hidden for good: they're no longer a partner.

## Rescues on Sniffari

Add a row to `sniffari_programs` with the shelter, program, city, the shelter's public address, sign-up link, extra `links` (same shape as a rescue's), facts (like "Free", "Full day") and tags (`free`, `half`, `kids`, `first`, `sleepover`). A program tagged `sleepover` also shows in the page's Sleepovers part, which is hidden while no program has the tag. It shows once `published` is ticked; no shelter OK is needed for publicly advertised programs. Set `checked_on` whenever you confirm the details. Filter buttons only appear for tags at least one program has.

The same page has three more parts, each hidden until it has a published row:

- `adventures` ("Our day outs"): `title`, `went_on`, `dogs`, `partner_id`, `story`, `videos` (`[{"url", "title"}]`), `photos` (a list of photo links, the first is the cover, up to 40) and `businesses` (`[{"url", "name"}]`, the places they went). YouTube videos play in the pop-up from youtube-nocookie.com, and only after play is tapped; other videos are links. `#day-out-<id>` on the page's address opens one.
- `videos`: videos of the dogs' day outs. `title`, `url` (an `https://` link to the post on TikTok, Instagram, YouTube or Facebook), and optionally `posted_on`, `note` and a cover `photo_url`. They're links, not embeds, so no outside scripts or cookies load on the page. They show by `sort`, then newest first.
- `places`: her dog-friendly places. `name`, `area` (a city or the public place, never a private address), `why`, and optionally `link_url` and `photo_url`.

## Twin Squawk

`articles`, shown on the Twin Squawk page (`/twin-squawk/`), newest first: `title`, `slug` (its address, `/twin-squawk/#slug`; lowercase letters, numbers and dashes), `summary`, `body` (a blank line starts a paragraph, a line starting with `## ` is a heading), a cover `photo_url` with `photo_frame` and `photo_alt`, `photos` (a gallery of up to 30, `[{"url", "alt", "w", "h", "x", "y", "z"}]`), `videos` (`[{"url", "title"}]`, YouTube ones play in the post after play is tapped) and `links` (`[{"url", "label"}]`). The date shown is `publish_at` if it has one, else `created_at`. Tick `published`.

**Each post's own page, for link previews:** link previews are read from a page's HTML, so every live post gets a page of its own when the site is built, `/twin-squawk/<slug>/` (`site/posts.mjs`, `site/build.mjs`): the Twin Squawk page with that post open, and the post's headline, summary (or the start of the post) and cover photo (or first gallery photo) in its link preview tags. They're in the sitemap too, and the Visitors screen lists them as "Twin Squawk: …". On a post's own page its headline is the page's main heading (`<h1>`), for search engines and screen readers; the Twin Squawk page's own big title is kept as a look-alike paragraph (`.ph1`). The build writes `twin-squawk/stamp.txt`, a fingerprint of the posts it was built from. Every 10 minutes `.github/workflows/new-posts.yml` runs `tools/posts-changed.mjs`, which compares that with the live posts and, if a post has gone live, changed or come down, starts **Deploy site**. So a post's page and preview are up within about 15 minutes of it going live (GitHub's schedule can run late at busy times), and a post that's taken down loses its page as quickly. Until a post's page is built, the site links and shares it as `/twin-squawk/#slug`, and the "Page not found" page sends anyone who tries `/twin-squawk/<slug>/` there. Most checks find nothing and stop in a few seconds; the repository is public, so they cost nothing. GitHub turns off scheduled workflows in a repository with no activity for 60 days; if that happens, turn it back on from the Actions tab.

## Going live at a set time

Every table with `published` (`articles`, `animals`, `goals`, `partners`, `events`, `collabs`, `sniffari_programs`, `foster_programs`, `adventures`, `videos`, `places`, `help_resources`, `page_photos`, `page_sections`, `supporters`, `fanart`) also has `publish_at`. Empty means it shows as soon as it's published. A time in the future keeps it from visitors until then: each table has two extra "restrictive" read rules (`<table>_on_time` and `<table>_on_time_signed_in`, `20261029_scheduler_twin_squawk.sql`, `20261113_supporters_fanart.sql` and `20261210_page_sections.sql`), so it appears at that exact minute with nothing to run, and editors always see it. Every other rule about who sees what stays as it was.

Every 5 minutes, the pg_cron job `announce-scheduled` checks `live_due()` for anything that went live in the last 2 days and hasn't been announced. If there's something, it calls `notify-message` with `{"action": "live"}`. The function trusts nothing in the call: `live_claim()` (server only) notes each one in `went_live` and returns what to announce, so each one is announced once (and again if it's rescheduled). Animals only count once `people_ok` is ticked, and rescues once `feature_ok` is. The edit page's **Scheduled** screen lists what's coming up and what went live in the past week.

## Foster programs

`foster_programs`, shown on the Foster page: `shelter_name`, `program_name`, `city`, `signup_url`, `facts`, `links`, `tags` (`free`, `dogs`, `cats`, `kittens`, `puppies`, `medical`, `short`, `sleepover`, `adopt`), `checked_on`, `sort`, `published`. `free` means the program says the animal's care is covered at no cost to the foster; the page counts them ("4 of the 9 programs listed here are free to foster"). Like day-out programs, publicly advertised programs need no shelter OK.

## Events

Add a row to `events` with the organization, `title`, `starts_on` (date), and optionally `time_text`, `place` and `link_url`. Tick `published`. Each event disappears by itself the day after it happens.

## Messages

Every form on the site lands in `messages`, tagged by topic (`partner`, `help`, `dog`, `sniffari`, `request`, `other`). `request` comes from the Requests and Questions page (/ask/): asking her to cover a topic, react to a video or answer a question, with what kind, a video link, how they would like an answer, and whether their name can be said in a video. Tick `handled` once it's dealt with. Only signed-in admins can read this table; the public site can't.

## The Alliance games

The games on the Animal Guardian Alliance page (`site/assets/games.js`): Go on Green, Baby Steps, What Would You Do? (the scenario game), the level quizzes, and Matching, which is on the shelf: its card only shows once 2 pairs are on (no "Coming soon"). They read their tables, published rows only, and keep nothing about the children who play on the server: each player is an animal picture, and scores, levels and badges stay in the browser (`localStorage`, key `tt-aga-games`). A move code (`AGA1-…`) carries one player's progress to another device. Migrations: `20261118_aga_games.sql` (tables) and `20261118_zz_aga_games_content.sql` (the starting content).

- `game_situations` (Go on Green): `level` 1 to 3, `species` (dog, cat, bunny), `situation`, `light` (green, yellow, red: the right one), `why`, and `green_line`, `yellow_line`, `red_line`: what the game says for each light. A round is 6, shuffled, from the child's level (others fill in if there aren't 6). 1 point for the right light, 2 on the first try; 3 tries, then the answer is explained and the situation comes back once later. 4 of 6 on the first try moves up a level, with a badge. Twice a round a bone appears: a question from the bank (2 tries), and a right answer adds a bone to the child's supply.
- `game_questions`: the question bank. `level`, `kind` (tf, mc, scenario), `question`, `choices` (a list), `answer` (the right one, counting from 1), `hint` (after a wrong answer), `why`, `reward`. The quizzes take a level's questions in `sort` order with 2 tries each (2 points, or 1 on the second try), and the games' bones take the next unasked one at the child's level.
- `match_pairs` (Matching): `level`, `title`, `species`, `photo_url` (with `photo_frame`), `tile` (what the photo shows, read out as its description), `cue` (what to notice), `question`, `choices`, `answer`, `reward`. A pair shows only with a photo. Rounds are 8 cards, then 10, then 12 and 12 after that, with unseen pairs first; once every pair of a level has been seen, a badge and the next level (after Level 3, back to Level 1). A match answered right is 2 points, plus 1 the first time; a wrong answer explains and the two cards turn back over.
- `game_scenarios` (What Would You Do?, for ages 8 to 12; migration `20261123_scenarios_checked_by.sql`): `level`, `topic` (pets, wildlife, firstaid, aware), `scenario` (what's happening), `question` (empty: "What would you do?"), `choices`, `answer`, `line_1` to `line_5` (what the game says when that answer is picked, for the wrong ones; migration `20261124_scenario_answer_lines.sql`), `hint` (for a wrong answer with no line of its own), `why` (shown with the answer, right or not), `reward`. New ones start switched off on the edit page. The game shows once 3 are on. Rounds of 5 from the child's level, unseen ones first in `sort` order; 2 points on the first try, 1 on the second. Once every scenario of a level has been seen, a badge and the next level (after Level 3, back to Level 1).
- `checked_by` (same migration): "Checked by" credits for the people or businesses who checked part of the Alliance. `place` (sc, gog, bs, quiz, match: under that game's card; aga: the top of the Alliance page, `data-checked-by="aga"`, rendered by `site.js`), `name`, `link_url` (https only), `note` (what they checked, shown for `aga`). Another page can show its own by adding a `data-checked-by` element and a place to the table's check and the edit page's list.
- `game_art`: `kind` (dog, cat, bunny, bone, bowl), `photo_url`, `photo_alt`. The edit page keeps these as PNGs, so a see-through background stays see-through. With none of a kind, the games show an emoji.
- Baby Steps has no table of its own: a 6 by 9 board, made fresh each time, with 3, 4 or 5 animals by level, 4 to 6 bones (a bank question each; a wrong answer and the bone is gone) and a food bowl (a treat to offer). Next to an animal, a tap rolls the dice: 50/50, but never more than 3 no's in a row from the same animal. A yes is 5 points; offering a bone or the bowl rolls again; trying to pet a no sends the child back to the start.

## The birds

`site/assets/birds.js`, on every page built from `site/layout.html` (not the edit page): two cockatiels drawn on a see-through canvas (`canvas.birds`, `pointer-events: none`) that chase the pointer, colored like the twins (a cinnamon and a pearl). Where the pointer is fine and can hover (`(hover: hover) and (pointer: fine)`) they chase it. On touch screens they're smaller (26 instead of 32), perch from the start, and fly to a tap on anything that isn't clickable (a touch that moves more than 12 pixels or lasts over half a second is a scroll or a long press, not a tap).

- The real pointer is never changed or hidden. A landed bird waits while the pointer moves slowly near it; right on a bird the pointer becomes a hand, and that click (or a tap on a bird on a touch screen) sends both off the top of the screen until the page is refreshed. A click or tap on something clickable under a bird always goes to it instead. Nothing is stored for that.
- While the pointer rests (6 seconds) they perch, and every 8 to 16 seconds fly to a new perch: anything on screen that reads as a ledge and is wide enough for both, below the sticky header. That's the top of a photo, a card or box (anything with a background, a border or a shadow, but not styled words like gradient text), or a heading's first line of letters, and only where the space they'd sit in, crest included, is clear of words, buttons and pictures. Nothing tilted (like the pinned photos on the home page), since its top isn't level. Now and then (about 1 in 8), or when there's nothing else, they go to the bottom of the screen (above a phone's home bar). The canvas's `data-perch` says which kind they last picked. Perched on a card, they ride along with it as the page scrolls.
- Off when the device asks for reduced motion. The footer's **Hide the animals** (`[data-birds-opt]`) turns them and the dogs off or on, kept in `localStorage` (`tt-birds`: `off` or `on`), as the Privacy page says.
- From page to page they carry on from the same spot on the screen: leaving a page saves where they are (as fractions of the window) in `sessionStorage` (`tt-birds-spot`), for that tab only. On a computer that puts them right beside the pointer, which hasn't moved; on a touch screen, unless they were at the bottom, they're soon off to a perch on the new page. After a shoo, the next page has them fly in from the top to a perch.
- They pause while a `dialog` is open (the games, an animal's journey) and while the tab is hidden, and only redraw when something moved.
- Wording: `js.animals.hide`, `js.animals.show`, `js.birds.gone` (the build reads `birds.js` for its phrases, like `site.js` and `games.js`).
- Tests start with them hidden (`newPage` sets `tt-birds` to `off` unless given `birds: true`), so a bird can't land on a test's click.

## The dogs on the cards

`site/assets/dogs.js`, on the same pages as the birds: when the mouse rests on a dog's card for about half a second (`.pet[data-species="dog"]` on Happy Tales and the home page, `.rescue` on Rescues, `.advcard` on Rescues on Sniffari), a little dog hops onto the top of the card, trots along it, sits and wags. Moving off the card, it trots off and hops down; coming back before it's gone, it sits again. Every dog is mixed at random: size, leg and body length, chunkiness, snout, ears, tail, coat and markings. A narrow card gets a smaller dog.

- On touch screens a dog hops onto a dog card as it scrolls into view (60% showing), one dog at a time and at most one every 8 seconds, sits about 5 seconds, then trots off.
- Drawn on its own see-through canvas (`canvas.dogs`), so the card stays fully clickable. Gone while a `dialog` is open.
- They share the birds' switch: the footer's **Hide the animals** (`tt-birds`), and they're off for reduced motion. `birds.js` sends `tt-animals` when it changes.
- A card with a dog on it gets `data-dog-on`; the birds don't perch there, and `dogs.js` sends `tt-dog` so birds perched on that card move.
- Walking, a dog leaves tiny paw prints along the top of the card, which fade in under 2 seconds.
- The shelter goal bars (`.goal .track .fill`): as one comes into view (60% showing) it fills up from empty over a second or two, with a little dog running along at the end of it, which then sits and wags before fading. With the animals hidden or less motion, `dogs.js` leaves the bars alone, so they're simply full to their number.
- December, by the visitor's own date: every dog wears a Santa hat, a plush reindeer-antler headband or a red scarf, picked at random (the goal-bar dogs always wear the hat), and fetch throws a small wrapped present that the dog carries off by its bow. `canvas.dogs` gets `data-dress` (the last card dog's outfit) and `data-toy` (`present` or `ball`).
- Fetch: a click or tap on an empty spot throws a red ball. It bounces down to the bottom of the screen, and a dog (a new mix each time) runs in from the nearer side, follows it if it's still rolling, picks it up, wags, and trots back off that way with it. It takes about 5 seconds. Only empty space counts: not links, buttons, form boxes, photos, anything else with a pointing-hand pointer, or words (people click those to select). Nothing is thrown while the menu, the Edit menu, a pop-up or the on-page photo or pencil editing is open, or with a modifier key held. One ball at a time: clicks while a dog is out do nothing. While checking, `canvas.dogs` has `data-fetch` set to `thrown`, `run`, `grab`, `proud` or `off`.
- Tests start with them hidden, like the birds.

## The Willow Woods horse

`site/assets/horse.js`, loaded only by the Willow Woods page (the script tag at the bottom of `site/pages/willow-woods.html`). When the page sits still for about 5 seconds (no mouse movement, scrolling, typing or touching), a horse gallops across the screen, slows to a stop in the middle, rears up on its hind legs pawing the air with a little whinny, comes back down with a puff of dust, and gallops off the other side. It takes about 7 seconds.

- A new horse each time: bay, chestnut, black, dappled gray, palomino, buckskin or paint, sometimes with a white blaze, a star or white socks.
- In December (by the visitor's own date) it's a reindeer instead: branching antlers, a pale shaggy neck, a white rump and short white tail, dark legs, and a red collar with jingle bells, kicking up snow instead of dust. `canvas.horse` gets `data-kind` (`horse` or `reindeer`).
- It runs at a random height on the screen, below the menu bar and with room above it to rear, with a soft shadow under it.
- Once one has been, someone has to move or scroll before another can come, and there are at least 30 seconds between horses.
- Not while a pop-up or the menu is open, or while the page's photos or pencils are being edited; a pop-up opening sends it away.
- Its own see-through canvas (`canvas.horse`, under the birds and dogs). It follows **Hide the animals** and reduced motion. While checking, `canvas.horse` has `data-horse` set to `in`, `settle`, `rear`, `pause` or `out`.

## The footer cat, December, and the calm page

- `site/assets/critters.js`: a cat (coat picked at random each page) sleeps curled on top of the footer, breathing, with the odd "z". When the footer's top comes into view it wakes for about 5 seconds: sits up, yawns, flicks its tail, blinks, then curls back up. It wakes again the next time you scroll back down to it. If the birds come within a few inches of it, it springs up (even from a nap), turns to the closest one and swats at them for a second or so. They chirp and fly off fast to a perch well away from it (at least 300 px), and stay away for about 8 seconds, even if the pointer is still beside the cat. Then they go back to following the pointer as usual. It then sits a moment and curls back up, and waits about 4 seconds before it will swat again. The birds share where they are through `window.ttBirds` (`where()` and `scare(x, y)`, in `birds.js`). While checking, `canvas.critters` has `data-cat` set to `asleep`, `awake` or `batting`. Its own canvas (`canvas.critters`), under the birds.
- December, by the visitor's own date (all of it is gone again in January without any change):
  - the twins wear Santa hats (`birds.js`), and gentle snow falls over the top section of the home page (`critters.js`), with a little grove of snowy pines at the bottom of it. The pines only stand in clear space, to the right of the last words, pictures and links there, so how many there are depends on the screen (`canvas.critters` gets `data-pines`);
  - a string of colored lights twinkles along the bottom of the menu bar on every page (`critters.js` adds `header .xlights`; the styles are in `site.css`). They come down with **Hide the animals**, and don't twinkle for reduced motion;
  - the footer cat naps curled up in an open gift box beside a decorated Christmas tree (a glowing star, ornaments, a gold garland with twinkling lights, and a present underneath), and wears a Santa hat when it sits up (`canvas.critters` gets `data-box` and `data-tree`);
  - the shelter goal bars get candy cane stripes (`critters.js` puts `tt-december` on the page; the stripes are in `site.css`). These stay even with the animals hidden, since they're not moving;
  - the dogs dress up and fetch a present, and the Willow Woods horse is a reindeer (see those sections);
  - Taea's holiday pet safety card shows near the top of the home page (`#holiday-safety` in `site/pages/index.html`), in its own holiday colors (`.xcard` in `site.css`). The full list of tips folds away behind a button, and the emergency line always shows. A tiny script right under it shows it in December only; it isn't tied to **Hide the animals**. Every line is in Wording like any other words, so Taea can change it on the edit page. To use it again next year, nothing needs changing.
- All of these follow **Hide the animals** and reduced motion, and pause while a pop-up is open.
- Caring for Yourself (crisis lines, pet loss) stays calm: `birds.js`, `dogs.js` and `critters.js` all do nothing on that page (`SITE.scope` is `care-for-yourself`).

## Photos sent for the games

The Send a Photo page (`site/pages/send-a-photo.html`) asks visitors for photos of their own pets for the Matching game. While Matching is on the shelf, no page links to it, but it keeps working at its address. Its `"noindex":true` page setting keeps it out of search engines and the sitemap; take that out when Matching comes back. While its list loads it says so, and if the list can't load it says to refresh, never that it has everything. Migrations: `20261121_game_photo_submissions.sql` (tables, bucket, functions) and `20261121_zz_game_photos_content.sql` (a draft pair and the starting list).

- `match_pairs.wanted`: ticked on the edit page as "Ask for photos of this". `game_photo_wishlist()` (callable by anyone) returns the wanted pairs that still have no photo, even hidden ones: the page lists them and offers them in the form.
- The form posts to the Edge Function in `supabase/functions/submit-game-photo/` (verify_jwt off), which checks the fields, the three boxes and that the image is a JPEG (the browser redraws it first, so no location data), keeps each email to 5 a day and everyone to 30 an hour (`game_photo_room`), stores the image in the private `game-photo-inbox` bucket and the details in `game_photo_submissions` (`game_photo_add`). Only editors can read either.
- **Nothing sent ever goes on the site by itself.** The edit page shows waiting photos at the top of Matching, with a screen to look at, download, email the sender about, or delete each one. There is no approve or publish button: a photo is only used if an editor draws arrows on it and adds it to a pair herself.
- A new photo sends the editors a phone alert: the `game_photo_notify` trigger calls `notify-message` with `{"action":"gamephoto"}`, and it announces each photo once (`game_photo_claim`), naming only the behavior.
- Deleting removes the image and the row for good (no history is kept), as the Privacy page says. Backups leave the table out.
- Credits: a sender can give a name to be credited as (`credit`). It's never copied anywhere on its own: an editor types it into the pair's `photo_credit` ("Photo by", migration `20261121_zzz_game_photo_credits.sql`). It shows under the photo when the pair is matched, and in the Send a Photo page's thank-you list, only while the pair is switched on and has a photo.

## Videos sent for reactions

The Send a Video page (`site/pages/send-a-video.html`, /send-a-video/) lets people send Taea a link to a video for her reaction episodes, without anyone's personal email or phone number going public. No menu or page links to it yet; it's in the sitemap. Its wording is editable in Wording like any page. Migration: `20261217_video_submissions.sql`.

- `video_submissions`: `video_url` (http or https only, up to 500 characters), `made_by`, `credit` (the name they'd like to be credited as), `note`, `email`, `own_or_ok` and `react_ok` (both must be true), `handled`, `handled_at`, `notified_at`. Only editors can read it, and editors can change only `handled` and `handled_at`.
- The form posts to `submit_video(...)` (anon only), which checks the link, the email, both yeses and the lengths, and allows 5 an hour per email and 40 an hour overall. The page's third box (13 or older, or a parent) is checked by the browser only. The video file itself is never sent or stored, only the link.
- **Nothing sent ever shows on the site.** The edit page's **Reaction videos** screen (`#/reactions`) lists them, new first, with Watch it, Ask them a question (email), Mark done, Move back to new and Delete (for good; no history is kept). Waiting ones are also under Needs attention.
- A new one sends the editors a phone alert: the `video_notify` trigger calls `notify-message` with `{"action":"video"}`, and it announces each once (`video_claim`), naming only the credit, or who made it if no credit was given.
- A nightly job (`clear-old-video-links`, 7:29 UTC) deletes ones marked done more than 90 days ago, as the Privacy page says. Backups leave the table out.

## A Place for the Lost

A memorial wall (`site/pages/a-place-for-the-lost.html`, /a-place-for-the-lost/). Taea's own animals sit at the top beside her words (`lost.intro` in Wording); memorials visitors send go on the wall below, but only once an editor approves them. Under that: grief support links, and books for children (shown once one is on). The page is `noindex`, isn't in the sitemap, and no menu or page links to it until Taea says it's ready. There are no counts, rankings or "likes" anywhere on it. Migrations: `20261224_place_for_the_lost.sql`, and `20261224_zz_place_for_the_lost_links.sql` (six vetted grief links, added hidden for her to pick from).

- `memorials`: the wall. `name`, `story` (blank lines make paragraphs; cards show the start, "Read more" opens the rest in a dialog with its own `#m-<id>` link), `photo_url` (photos bucket, `memorials/`), `photo_alt`, `w`, `h`, `ours` (true: at the top, beside her words), `published`, `publish_at`, `sort`. Keeps history.
- `memorial_submissions`: memorials sent through the page's form, waiting for a look. Only editors can read it; editors can change only `held`. The photo is in the private `memorial-inbox` bucket (`image_path`), with `w`, `h`, `name`, `story` and `email` (optional: anonymous is welcome). The only way in is the `submit-memorial` Edge Function (JWT checks off; it checks everything itself): it takes a JPEG the sender's browser has already redrawn (so no GPS or camera data), checks the two ticked boxes, allows 5 a day per email (if one is given) and 20 an hour overall (`memorial_room`, `memorial_add`), saves the image with the server's key, then the row. A new row makes the `memorial_notify` trigger ask `notify-message` to send the editors' phones "A memorial for <pet>" (`memorial_claim` announces each once), opening `#/memorials`. Approving on the edit page (`#/memorial-review/<id>`) redraws the photo into the photos bucket, adds a `memorials` row with the name, story and description the editor checked, then deletes the file and the submission (with the email). Hold sets `held`. Reject deletes both and sends nothing. Submissions keep no history.
- `memorial_comments`: words left for an animal, from the dialog. `memorial_id` (deleted with the memorial), `name` (optional first name), `body`, `approved`, `approved_at`, `held`. Visitors see only approved ones on visible memorials. The only way in is `submit_memorial_comment(p_memorial, p_body, p_name)` (anon only): it checks the memorial is showing, the lengths and the site's blocked words, and allows 30 an hour overall and 10 an hour per memorial. New ones send "Words for <pet>" (`memorial_comment_claim`), opening `#/lostwords`, where editors approve, hold, reject or take them off the page. Editors can change only `approved`, `approved_at`, `held`, `name` and `body`.
- `memorial_links`: `kind` (`grief` or `book`), `title`, `by` (who runs it, or the author), `url` (https), `phone` (grief; shown as a tap-to-call link), `note`, `photo_url` and `photo_alt` (a book's cover; only covers she's allowed to show), `published`, `publish_at`, `sort`. In the monthly link check. Keeps history.
- The form and the comments say only that what was sent is waiting for approval, never when. Nothing is ever sent to the person who sent it, whether it's approved, held or rejected.

## Supporters and fan art

- `supporters`: the Supporters page. `name` (as they'd like it shown), `tier` (optional, shown under the name), `published`, `sort`. Only people who asked to be listed; nothing comes from Patreon on its own. While none are shown, the build leaves out the links to the page (`data-supporters-link`: the menu, the footer and Behind the Scenes), and `twin-squawk/stamp.txt` ends in " no-supporters", so the 10-minute check (`tools/posts-changed.mjs`) rebuilds the site once the first one is added.
- `fanart`: the Fan Art page. `photo_url` (in the photos bucket, `fanart/`), `photo_alt`, `credit` (the artist, as they asked), `credit_url` (optional, `https://` only; the site links it with `rel="nofollow ugc"`), `title`, `w` and `h`, `published`, `sort`.
- `fanart_submissions`: art sent through the Fan Art page's form, waiting for a look. Only editors can read it. The image is in the private `fanart-inbox` bucket (`image_path`), with `w`, `h`, `title`, `credit`, `credit_url`, `note`, `email`. The only way in is the `submit-fanart` Edge Function (deployed with JWT checks off; it checks everything itself): it takes the art as a JPEG the sender's browser has already redrawn (so no GPS or camera data), checks the ticked boxes, allows 5 a day per email and 30 an hour overall (`fanart_room`, `fanart_add`), saves the image with the server's key, then the row. A new row makes the `fanart_notify` trigger ask `notify-message` to send the editors' phones "New fan art, from <credit>" (`fanart_claim` announces each once). Approving on the edit page redraws the art into the photos bucket, adds a `fanart` row, then deletes the file and the submission; declining deletes both. Submissions keep no history, so a declined piece and its sender's email are gone for good, as the Privacy page says. Migration: `20261113_supporters_fanart.sql`.

## Photos

Photos live in `site/assets/photos/` and go live with a push to `main`. Before adding one:

- **Strip the hidden data.** Phone photos can carry GPS location. Run it through `convert in.jpg -auto-orient -strip -resize 1000x1000 -quality 80 out.jpg` (ImageMagick), or any tool that removes location data.
- **Check the background.** No house, street, house number, license plate, mail or anything that points to a private home.
- **Crop out phone screens.** Screenshots often have player buttons or menus over them; crop those off, or ask for the original.
- Size: about 640×640 for animal cards, 480×600 (4:5) for the homepage wall, up to 1000 px for page photos.

Where they show up:

- **Framing:** `photo_frame` beside `photo_url` (animals, goals, collabs, videos, places), `frames` on `adventures` (by photo link), and `x`, `y`, `z` inside each photo of `page_photos`: `{"x": 0 to 100, "y": 0 to 100, "z": 1 to 4}`, the point of the photo that stays put (from its left and top, in percent) and how far it's zoomed in. Empty is centered. The site frames the photo with these numbers wherever it shows (`site/assets/pagephotos.js`), in any shape, and never cuts the photo itself. The edit page sets them by dragging and pinching.
- **An animal's photo:** set `photo_url` on the row in `animals` to the path, for example `assets/photos/dog-zazu.jpg`. It shows on Happy Tails, the rescue cards and the journey popup. A full `https://` link to a photo elsewhere works too.
- **A goal's photo:** set `photo_url` on the row in `goals` the same way.
- **Homepage wall:** set the photo's `data-img` in `site/pages/index.html`, for example `assets/photos/wall-willow-woods.jpg`, cropped to 4:5.
- **Other pages** (the book, Meet the Flock, the Spice litter, Sniffari) have their photos written into the page files in `site/pages/`.

If a photo can't load, the emoji placeholder shows instead.

The original files from the shared Drive folder are kept in `responses/drive-photos/` (private, never committed).

## Local help list

`help_resources`: `category` (food, vet, behavior, housing, rehoming, birds; financing for credit cards, loans and payment plans; abuse for where to report cruelty; wildlife for who to call about a wild animal; wildgroups for wildlife groups and sanctuaries; rescues for small local rescues; tnr for spay/neuter and community cat (TNR) help; breedhousing for apartments with no breed restrictions; and for people, on the Caring for Yourself page: crisis for crisis lines, dv for help when someone at home is hurting you, mental for mental health support, grief for pet loss support), `kind` and `best_for` (for financing: shown as a label like "Credit card", and as "Best for: …"), `name`, `description` (line breaks are kept), `link_url`, `phone` (extra words are fine; the call button dials the first number), `email`, `more_url` and `more_label` (a second link, like a free resource library), `caution` (shown in a yellow box, like "This is a credit card, not financial assistance"), `cities` (the city sections it's listed in, one or more: `virginia-beach`, `norfolk`, `chesapeake`, `portsmouth`, `suffolk`, `hampton`, `newport-news`, `hampton-roads` for all of Hampton Roads, `further` for Further Abroad: online, nationwide, statewide or outside the area; smaller places count with the closest city), `area` (the words shown with it, like "Smithfield", "Online" or a public building's address, hidden when it's just the city's name; never a private home or a wildlife rehab or release site), `checked_on`, `sort`, `published`.

The help pages list published rows city by city (`renderHelp` in `site/assets/site.js`): a section per place that has some, in the order above, with buttons at the top to jump to each (`[data-city-nav]`, and links like `help/#norfolk` work). Each page says which kinds of help it lists, with their headings and notes, in its hidden `[data-needs]` block, so that wording is editable like any other: Help Keeping Your Pet lists the pet categories and `wildlife`; Caring for Yourself lists `crisis`, `dv`, `mental` and `grief` (its 988 and domestic violence hotline lines stay in their sections too); Wildlife lists `wildlife` and `wildgroups`. A row with no `cities` doesn't show, and the edit page's start screen flags it. The financing, small rescues, spay/neuter and breed-friendly apartment sections further down the help page, and their links at the top, each stay hidden until one of their rows is published.

**Leave this page quickly:** for someone reading in a home where it isn't safe to be seen looking for help, both help-for-people pages have a way out. Caring for Yourself has a "Leave this page quickly" button in its domestic violence section. The Help page has one that stays in the bottom-right corner the whole way down the page (`a.qexit` at the top of `site/pages/help.html`, styled as `.qexit` in `site/assets/site.css`: dark with a white ring, so it shows on the light page and the dark footer, and the footer gets extra room at the bottom so the button never covers its last lines). The Help page's printed copy leaves it out. Both are `[data-quick-exit]` links to Google, and the click handler in `site/assets/site.js` uses `location.replace`, so the help page leaves the browser's history for that tab and Back doesn't bring it up again. A note under each says this, and that the browser's history list can still show the visit. Their words are in Wording.

## Photos on the pages

`page_photos`: photos added to any page from the edit page (Photos, or **✎ Edit → 📷 Photos on this page** on the site while signed in), and photos that came with the site that have been changed or hidden.

- `page`: the page, like `help` or `home`.
- `spot`: where it goes. The build marks every spot (`site/photospots.mjs`): `before:b.help.1a2b3c4d` is just above one part of the page, `after:…` just below the last part of a section or box. The key is a fingerprint of that part's own words, like a wording key, so a photo stays put when other parts move or the wording is changed from the edit page. If the words are rewritten in the code, the spot is gone: the photo stops showing and the edit page asks for a new spot. A photo that came with the site has a key like `i.stories.fa087f83`: every photo from `assets/photos` in a page (also inside a decorative frame, like the relay card on the home page), each photo on the home page photo wall, which site.js draws from `data-img` (keyed by file name, or by its label when it has none, like Wildlife), and each empty photo frame, like a card that shows an emoji until it has a photo (keyed by the card's heading, like Ebay's card on the home page; a photo saved for it goes inside the frame).
- `layout`: `full`, `banner`, `left` or `right` (two columns, the photo beside the part of the page just below its spot, with the text under it when that part is a heading), `small`, `row` (up to 12 photos; tapped ones open bigger), or `swap` for a photo that came with the site (its one photo takes the original's place, in the original's shape; no photo hides the original). That photo can be the original itself (`assets/photos/…`), reframed.
- `photos`: `[{"url": "https://…", "alt": "…", "w": 1600, "h": 1200}]`. Uploads go to `pages/<page>/` in the photos bucket.
- `shape`: for `full`, `small`, `left` and `right`, the shape it's cut to: `original` (the photo's own), `square`, `wide` (16:9) or `tall` (4:5). Each photo's framing (`x`, `y`, `z`) chooses what shows in it.
- `caption`, `sort` (photos in the same spot, lower first), `published`.

The build puts saved photos into the pages, the same way as saved wording, and site.js puts in anything saved since (both use `site/assets/pagephotos.js`). Deleted ones can be restored from Recently deleted.

## Sections added to the pages

`page_sections`: whole new sections added to any page from the edit page (Sections, or **✎ Edit → ＋ Sections on this page** on the site while signed in), like a new part of Behind the Scenes.

- `page`: the page, like `behind-the-scenes` or `home`.
- `spot`: the place it goes, always just below one of the page's own parts. The build marks them (`site/sectionspots.mjs`): the top of the page (`.phead` or `.hero`) and each top-level `<section>` gets `data-sec="s.behind-the-scenes.1a2b3c4d"`, a fingerprint of the section's `id`, or else its first heading, or else its words (a row of photos: its photo file names). So a section stays put when other parts of the page move or their wording is changed from the edit page. If that heading is rewritten in the code, the place is gone: the section stops showing, and the edit page's start screen asks for a new place. The edit page describes each place in words, like "Below the part starting “Where it started” (the end of the page)".
- `eyebrow` (the small label above the heading, up to 60 characters), `heading` (needed), `body` (a blank line starts a paragraph, a line starting with `## ` is a smaller heading, the same as a Twin Squawk post).
- `photo_url` with `photo_frame` and `photo_alt`: one optional photo beside the words, shown as taken. `photo_side` is `right` (under the words on phones) or `left` (above them). Uploads go to `sections/` in the photos bucket.
- `links`: up to 6 buttons under the words, `[{"url", "label"}]`. The first is filled in, the rest outlined. Links to the site itself open in the same tab; anything else in a new one.
- `sort` (sections in the same place, lower first, then oldest first), `published`, `publish_at`.

The build puts saved sections into the pages and site.js puts in anything saved since (both use `site/assets/pagesections.js`), the same as photos. Each added section is spaced like the page's own and has an **✎ Edit** pencil for signed-in editors. Deleted ones can be restored from Recently deleted.

## Page wording

Every piece of wording on the site can be changed from the edit page (Wording). Saved wording is in `site_text`, one row per `key`; an empty `body` means the original words.

- **Keys come from the build** (`site/wording.mjs`). Each text on a page gets one: `w.<page>.<fingerprint>` for text, `a.<page>.<fingerprint>` for photo descriptions and form hints, `p.<page>.title` / `.description` for the page title and description. The shared header, menu, footer and contact form use the page name `all`. The fingerprint comes from the words themselves, so a saved change follows the words even if the page around them moves. If the original words are changed in the page file, the old saved change stops applying, and the edit page lists it under "Saved wording that's no longer on the site".
- **Longer blocks** marked `data-text="key" data-label="..."` in a page file (like `home.intro`, `about.body`) are edited as one piece, with blank lines for paragraphs and `## ` for headings.
- **The site's own phrases** (labels, counts, empty lists, form replies) are the `t("js.key", "Default words {name}")` calls in `site/assets/site.js`. The build lists them; `{name}` parts are filled in by the script.
- **New text needs nothing extra:** anything added to a page is editable after the next build. Text the script writes live (counts, the journey pop-up, form replies) is skipped on the page and edited through its `t()` phrases.
- **Built in, then kept fresh:** the build reads `site_text` and builds saved wording into the pages (`SITE_TEXT_FILE` swaps in a JSON file for tests). The deploy workflow runs on every push and every night at about 4 AM, so link previews and search engines see the latest. In between, `site.js` puts in anything saved since the last build, and puts the original back if a change was undone (`data-t-orig`).

## Who can edit

The `admins` table lists the email addresses allowed to edit. It can't be read or changed from the site; add a row in the Table Editor or with SQL. Accounts are made in Authentication → Users ("Allow new users to sign up" stays off).

## Recently deleted and backups

- **In the database:** every change or delete to the site's content keeps a copy of the row as it was, for 90 days, in `content_history` (only editors can read it). Deleted messages are kept the same way. The edit page's **Recently deleted** screen restores deleted rows (`restore_deleted`), together with anything deleted at the same time, like a goal's lines. **Remove for good** deletes every saved copy of it. Earlier versions of an edited row aren't on the edit page; they can be put back with SQL from `content_history` (`op = 'update'`). A nightly database job (`clear-old-history`, pg_cron, `20261024_privacy.sql`) deletes copies older than 90 days, so the Privacy page's 90 days always holds.
- **Photo files:** a photo uploaded from the edit page stays at its address until its file is deleted. The edit page deletes files nothing uses any more (not on any row, shown or hidden, and not on anything in Recently deleted) once a day when an editor opens the start screen, and straight after a save that replaces or removes a photo. Files uploaded in the last 2 days are left alone, in case a form with them hasn't been saved yet.
- **Small copies of photos:** each JPEG uploaded from the edit page gets a small copy beside it, `….sm.jpg`, 480 pixels on its short side. The animal cards, the journey popup, place cards and the tiles of a row or montage of page photos show it (`small()` in `site/assets/pagephotos.js`); tapping a tile still opens the full photo. A small copy that isn't there yet falls back to the full photo. The daily check above makes any missing small copies (up to 60 a day), and deletes a small copy together with its photo.
- **Off-site, weekly:** `.github/workflows/backup.yml` runs `tools/backup-content.mjs` every Monday. It saves the public content (every table the site shows) and the photos uploaded from the edit page, and keeps each copy for 90 days: Actions tab → **Back up site content** → a run → the `site-content-...` file under Artifacts. It uses the public key, so hidden rows and messages aren't in it; that's what makes it safe in a public repo. It can also be run by hand (Run workflow).

## The monthly link check

On the 3rd of each month the database tries every web link in the editor's lists (`start_link_check()` at 9:17 UTC, then `finish_link_check()` at 9:52, pg_cron and pg_net, migration `20261216_link_checks.sql`), and keeps the answers in `link_checks` (editors only). A link counts as gone only for "page not found" (404 or 410) or a website name that no longer exists; sites that turn automated checks away (403, 429), time out or are busy aren't flagged, since they usually work for people. `broken_links()` returns the gone ones whose item still has that link, and the edit page lists them under Needs attention. **It opens fine** sets `opens_fine`, which is kept for that item's link from month to month. To run it by hand: `select public.start_link_check();`, then a few minutes later `select public.finish_link_check();`.

## Message notifications

Editors can get a phone notification for each new message, and when something scheduled goes live (Web Push, no app or extra account):

- **Signing up a device:** edit page → Settings → **Turn on notifications**. The browser signs up with its push service (Google, Apple, Mozilla or Microsoft) and the sign-up is saved in `push_subscriptions` (editors only). iPhones and iPads only allow this for web apps on the Home Screen. `site/edit-sw.js`, published as `/edit/sw.js`, shows the notifications and opens Messages (or Scheduled, for something that went live) when one is tapped. The two kinds use their own push `Topic` and notification tag, so one never replaces the other.
- **Sending:** after each new message, the trigger `messages_notify` asks the Edge Function `notify-message` (`supabase/functions/notify-message/`) to announce it, through `pg_net`, so the form never waits and a problem there can't lose a message. The function trusts nothing in the call: `push_claim` marks the messages not yet announced (`messages.notified_at`) and returns only their topic and name. Each notification is encrypted for the device it goes to, and says the topic and who it's from, never the message. Devices that turned notifications off are forgotten automatically.
- **Fan art, game photos and reaction videos:** see their sections above. Each kind has its own push `Topic` and notification tag, and opens its own screen when tapped.
- **Things going live:** see "Going live at a set time" above. The notification names what went live ("Twin Squawk: …"), or how many things did.
- **Keys:** the function makes its VAPID keys on first use and keeps them in `push_state`, which only the server can read. Nobody has to handle them.
- **If notifications stop:** open Settings on that device and tap **Send a test**. If the test doesn't arrive, turn them off and on again there. The function's logs are in the Supabase dashboard under Edge Functions → notify-message → Logs.
- **Updating the function:** it's deployed with `verify_jwt` off, because it checks callers itself. Redeploy it from `supabase/functions/notify-message/` with the same setting.

## Visitor counts

The site counts page views itself, with no cookies and nothing about the visitor: `count_view` adds 1 to today's row in `page_views` (page + day) and, when someone arrives from outside the site, to `visit_sources`. The source is, in order: `?from=` on the link (like `?from=tiktok`; it's taken off the address); the site the visitor came from, named from `SOURCE_OF` in `site/assets/site.js` (google, facebook, gmail, meta-ai and so on, else the site's own name); on Android, the app that opened the link (`android-app://…` mapped in `ANDROID_APP`); the app whose own browser the page opened in, from the name the app adds to the browser's description of itself (`APP_OF`: TikTok, Instagram, Facebook, Messenger, Snapchat, Pinterest, LinkedIn, the Google app); and otherwise `direct`. Only the source's name is sent, never the browser's description. On the "Page not found" page it also adds 1 to the address that was tried in `missed_pages` (just the path, like `/happy-tails`, never anything after a `?` or `#`), so a mistyped or old link that people keep using shows up. A day holds at most 60 pages, 40 sources and 30 addresses not found, so junk can't pile up. Bots, and devices signed in to the edit page (or set to skip), aren't counted. Only editors can read the numbers, through `visitor_summary` on the **Visitors** screen; **Start the counts fresh** (`clear_visitor_counts`) empties them, for launch day.

## Checking the live site

`.github/workflows/check-site.yml` runs `tools/check-site.mjs` after every deploy: every page in the sitemap loads, link previews point at the site's address and their images load, preview mode is the same on every page, the edit page is hidden from search engines, missing pages get the 404 page, and the database answers. With a custom domain it also checks the domain's DNS records, HTTPS, the `www.` address and the old github.io links. A failure shows red on the Actions tab, and GitHub sends its usual failure email. Run it by hand from the Actions tab any time.

## Keeping the database awake

Free Supabase projects pause after about a week with very little use, and a paused project stops the live content and the edit page. `.github/workflows/keep-awake.yml` reads a little public data twice a day so that doesn't happen. If it ever finds the project paused, the run fails and GitHub sends a failure email: open the Supabase dashboard and choose **Resume project**. It can also be run by hand from the Actions tab (Keep database awake → Run workflow).

GitHub turns off scheduled workflows in a public repo after 60 days without a commit. It emails a warning first; the **Enable workflow** button on the Actions tab (or any commit) turns it back on.
