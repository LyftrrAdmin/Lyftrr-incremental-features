# Lyftrr Feed: Progress Report (Business View)

**Date:** 30 November 2026
**Feature:** Feed, Posts and Articles (spec section 3.2)
**Status:** In progress. Built and tested on a developer machine only. **Nothing is live.** Nothing has been released or shared with users.

---

## 1. What the Feed is

A career-learning feed inside Lyftrr. People read and write short **posts** and longer **articles**. Every post can carry skill tags, so content matches what a Riser is learning. Lifters get a place to show their knowledge, and public articles can bring new visitors from LinkedIn and Google.

---

## 2. Where we are

**About 75% complete.**

| Part | Progress | In simple words |
|---|---|---|
| Behind-the-scenes system (database, rules, safety) | About 95% | Built and tested automatically |
| Screens (look and feel, from the Figma design) | About 90% | All screens exist and match the design |
| Connecting screens to the real system | About 90% | Everything works with real data except photo upload |
| Testing | About 60% | Automatic tests pass; a person has not yet clicked through everything |
| Release (review, staging test, go-live) | Not started | Waiting for approval |

---

## 3. What is done

**For all users**
- Write a **post** with text. Hashtags (for example #ProductDesign) are picked up automatically and linked to skills.
- Add a **poll** to a post.
- **Save a draft**, or **schedule** a post to go out later.
- Browse the feed in three views: **For You**, **Posts**, **Articles**. For You shows content matching the person's skills and role.
- **Like**, **save (bookmark)**, **comment**, **reply** to comments, and like comments.
- **Share** to LinkedIn, X, WhatsApp and others. Each share link is trackable, so we can see which shares bring readers.
- **Report** a post or comment. After several reports, content is hidden automatically until an admin reviews it.
- A **"My Analytics"** panel: views, posts, articles, comments, likes and saves on the user's own content.
- A **"Trending this week"** list of the most engaging articles.
- **Suggested Risers and Lifters** with a match percentage and a Connect button (reuses the existing Connect feature).
- Deleting an account also removes the person's posts and comments.

**For verified Lifters**
- Write **articles** with a full text editor (headings, lists, links, colours, buttons), save drafts, preview, and publish.
- Every published article gets a **public web page** that anyone can open without logging in. It shows a proper preview card when pasted into LinkedIn, and ends with a **"Book a session"** button.

**Safety and quality**
- Limits on how often one person can post, comment or like, so the feed cannot be flooded.
- Duplicate posts are blocked.
- Article text is cleaned automatically so unsafe content cannot get in.
- Spam-style posts can be hidden automatically (switched off for now).

**Quality checks completed**
- 45 automatic checks on the system and 14 on the screens all pass.
- The full website builds successfully.
- The existing Lyftrr features were not changed. The only edits to existing code are small additions (for example, the new **Feeds** link in the menu).

---

## 4. What is still left

| # | Item | Why it is not done | Who needs to act |
|---|---|---|---|
| 1 | **Photo upload** (images in posts and article covers) | Needs a Google Cloud storage space set up for images, with security settings. This is shared company infrastructure. | **Your senior/infra owner** to approve and set up |
| 2 | **Admin screen for reports** | The system for reviewing reports exists, but there is **no screen** for admins yet. | Design and build (small) |
| 3 | **Hands-on testing by a person** | Automatic tests pass, but a person must click through every screen. | Product / QA |
| 4 | **Test on the staging environment** | Company rule: nothing reaches production without staging first. | After approval |
| 5 | **Review and approval of the code** | Nothing has been saved to the main code history yet, by instruction. | Your senior to approve |
| 6 | **15 to 20 starter articles** | An empty feed feels dead at launch. | **Business** to arrange (Lifters or in-house writers) |
| 7 | **Mobile app** | The system is ready for it, and the technical guide for the mobile team is written. The mobile team has not started. | Mobile team |

---

## 5. Decisions needed from the business

1. **Who can write articles?** Now: **verified Lifters only** (recommended, keeps quality high). It can be opened to everyone later with a single setting.
2. **Who can see the Feed?** An earlier release had Feeds only for the paid Accelerate plan. Now it is open to **all signed-in users**. Please confirm, or tell us to keep it Accelerate-only.
3. **Where images are stored.** Recommended: the existing Google Cloud storage (cheapest, no new vendor). Alternative: a paid image service (about ₹7,800 to ₹8,700 per month).

---

## 6. Not included by design

- **Video posts.** Planned for later (higher cost).
- **Following people.** Not built. "People you know" means accepted connections and past session partners.
- **Smart (AI) ranking.** The first version uses simple, clear rules. AI ranking is an optional later phase.
- **AI-based safety check.** Only a simple rule-based check exists, and it is off by default.

---

## 7. Cost

Estimated extra running cost when launched: about **₹100 to ₹1,500 per month** at around 500 users, mostly image storage and traffic. This stays inside the approved budget and grows only with real use (from the original plan). No new servers are needed.

---

## 8. Risks

| Risk | What we do |
|---|---|
| Empty feed at launch feels dead | Prepare 15 to 20 starter articles before going live |
| Spam or harmful posts | Posting limits, report button, automatic hiding, admin review (the admin screen is still to be built) |
| Image costs grow | Images are compressed, limited to 4 per post and 5 MB each, and cached |
| The feature is not seen by mobile users | The mobile team needs the written technical guide early |

---

## 9. Next steps, in order

1. Person-led test of every screen on a developer machine.
2. Set up the image storage space (needs approval), then switch on photo upload.
3. Build the small admin screen for reports.
4. Review and approval of the code by the senior.
5. Test on staging.
6. Prepare starter articles and brief the mobile team.
7. Release to production during business hours, with a health check afterwards.
