# Market research and what to build next

Written on 25 December 2026 from public pages and a read of our own code. Prices, features and rules change: check them again before relying on them or using them in marketing. Release tasks are in [`LAUNCH.md`](LAUNCH.md).

**In short:** we have enough features. What is missing is one loop that works every time: reminder → "Taken" → family is told when there is no answer.

## Build next, in this order

These are proposals. Nothing here is built unless the "Today" column says so.

| # | What | Today | Done when |
| --- | --- | --- | --- |
| 1 | **Missed-dose alerts to family** | An adult caregiver can see reminder times, but not whether a dose was taken (`backend/app/family/router.py`, `list_reminders`). No alert is sent to them | A patient can switch on, per person, "tell them when a dose is not recorded". The caregiver gets one alert after a delay the patient chooses. Turning it off stops it at once. Every alert is in the access log |
| 2 | **Reminders people can trust** | The phone notification has no buttons. The app never checks whether Android allows exact alarms (`frontend/lib/native.ts`). It has never run on a phone | "Taken" and "Snooze" work from the notification, a second reminder follows when there is no answer, the app says when exact alarms are off, and all of it is tested on Xiaomi, Oppo, Vivo and Samsung phones |
| 3 | **Prescription photo → medicines → schedule, as the first step** | Reading medicines from a document is built, with a review step, but off (`FEATURE_DOCUMENTS`). Family sharing is built but off (`FEATURE_FAMILY`) | Both are tested and on. A new user can go from a photo to a confirmed schedule during onboarding |
| 4 | **WhatsApp reminders** | Nothing | Opt-in messages with a "Taken" reply, for people who will not install an app. No medicine name by default |
| 5 | **Savings with real prices** | Prices shown by the AI are estimates. Sourced prices are entered by an administrator | "Your brand and the generic" with source and date. Needs data from Jan Aushadhi or the price regulator (NPPA): we found no public API |
| 6 | **Dose list without internet** | The app shows nothing offline, on purpose | Today's doses can be read and recorded offline. Needs a security decision first, because health data would be stored on the phone |
| 7 | **ABHA health ID** | Nothing | See `LAUNCH.md`. Needs approval by the National Health Authority |

Rules that stay, whatever is built:

- Say "not recorded", never "missed": the app does not know whether a dose was taken.
- Only a person's own action marks a dose as taken. A "Taken" button or a WhatsApp reply is such an action; silence is not.
- Lock screens and messages carry no medicine name by default.

**Before building past step 3, talk to 10 families** where a grown-up child looks after a parent's medicines from another city. No users have been interviewed yet.

### Not now

Ambulance requests, clinic bookings, live pharmacy stock, more work on the diet planner, and more AI chat. They need partners or take time away from the loop above.

## Who else is doing this

Copy ideas, not text, branding or code. Most of this is what the companies say about themselves.

| Product | What they do | Idea worth taking | Source |
| --- | --- | --- | --- |
| **TextMyPill** (closest rival) | Works inside WhatsApp in English, Hindi and Marathi. Reads prescription photos, up to 5 family members, report for the doctor. USD 1 to 4 a month; its blog gives other prices (free, ₹99, ₹199) | Reminder at 9:00, follow-up at 9:15, family alert at 9:31 | [Site](https://textmypill.pages.dev/), [blog](https://textmypill.pages.dev/blog/medication-reminders-india-whatsapp) |
| **Aumi Care** | Family care app in English and Hindi, early access. Prescription photo fills in medicines | A helper role that can only log doses and readings | [YourStory](https://yourstory.com/companies/aumi-care) |
| **Medisafe** | Paid outside the US since January 2026. Missed-dose alerts to a "Medfriend" | The alert itself, and its unhappy users | [Help centre](https://help-center.medisafe.com/en/articles/13052285-medisafe-is-now-a-fully-paid-app-for-users-outside-the-u-s), [Trustpilot](https://uk.trustpilot.com/review/medisafe.com) (13 reviews only) |
| **Samsung Health (India)** | Medicine list, dose and refill alerts, information from Tata 1mg | Alert strength from gentle to strong | [Samsung](https://news.samsung.com/in/samsung-announces-new-medications-tracking-feature-for-samsung-health-in-india) |
| **Jan Aushadhi Sugam** | Free government app: generic prices, savings, nearest store | The savings view | [Policybazaar](https://www.policybazaar.com/pblearn/jan-aushadhi-sugam/) |

Eka Care, MyTherapy and Tata 1mg are compared in `LAUNCH.md`.

## Does it work

- **The need is real.** A review of 40 Indian studies (18,808 people with high blood pressure) puts not taking medicines as prescribed at about 48%, and 76% in the east of the country. Results differed a lot between studies. Read in search results, not in the full paper. [Current Hypertension Reviews](https://www.eurekaselect.com/article/150468)
- **Family alerts look promising, not proven.** Medisafe reports that users with a Medfriend were 59% more likely to still use the app after 90 days. Its own data, with no control group. [Medisafe](https://medisafe.com/?p=97)
- **Do not promise better health.** In a randomised trial Medisafe slightly improved self-reported adherence and did not lower blood pressure. [JAMA Internal Medicine](https://jamanetwork.com/journals/jamainternalmedicine/article-abstract/2678454)

## Money

A guess to test, based on TextMyPill's prices and not on proven demand: reminders stay free for the patient, and the son or daughter living away pays ₹99 to ₹199 a month for WhatsApp reminders, family alerts and a report for the doctor.

WhatsApp costs about ₹0.136 a message with GST (Meta's India rate for utility messages, checked December 2026), so three a day is about ₹12 a month per person before follow-ups, alerts and any provider's markup. [Business Standard](https://www.business-standard.com/world-news/whatsapp-business-pricing-changes-from-today-what-indian-firms-should-know-126100100165_1.html)

## Biggest risk: medical device rules

India's drug regulator (CDSCO) published [final guidance on medical device software](https://www.cdsco.gov.in/opencms/export/sites/CDSCO_WEB/Pdf-documents/Guidance-document-on-Medical-Device-Software-under-MDR-2017.pdf) in July 2026 (CDSCO/MD/GD/MDSW/01/2026).

- Section 5.2 leaves out software that only stores, transfers or displays data, and general wellness software.
- Software meant for monitoring, alerting on or managing a disease does not count as general wellness.
- A keyword search of the document found no mention of medicine reminders or interaction checkers, so their position is not settled.

Our AI safety review and interaction checks look most exposed. A lawyer should look at them before we promote them. This is our reading, not legal advice.

## What was not checked

- Google Play ratings, installs and reviews: the pages did not load.
- Aumi Care's own pages in full, and three smaller apps (Medkin, Aarog, AyuSync).
- Whether Google Play treats a medicine reminder app as an alarm app, which decides if full-screen alerts are allowed.
- What elder care services such as Emoha and Samarth charge.
