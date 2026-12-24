# Launch: how we compare, and what is left

Written on 24 December 2026 from public pages. Prices and features of other apps change: check them again before using this in marketing.

## Other apps

| App | What it is good at | Where people are let down | Source |
| --- | --- | --- | --- |
| Medisafe | Medicine reminders, caregivers ("Medfriends"), health trackers | Paid outside the US since 1 January 2026 (listed at USD 4.99 a month or 39.99 a year). Many angry reviews about it | [Help centre](https://help-center.medisafe.com/en/articles/13052285-medisafe-is-now-a-fully-paid-app-for-users-outside-the-u-s), [Trustpilot](https://uk.trustpilot.com/review/medisafe.com) |
| MyTherapy | Free reminders and tracking | We found nothing reliable about its weaknesses | [Its comparison with Medisafe](https://edit.mytherapyapp.com/blog/medisafe-alternatives-free) (its own marketing) |
| Eka Care | ABHA health ID, sharing records with hospitals, records and vitals over time | Reminders are not its focus in what we read. Paid tier for some features | [App Store](https://apps.apple.com/in/app/eka-%20care/id1561621558), [Capterra](https://www.capterra.com/p/10006107/Eka-Care/) |
| Tata 1mg | Ordering medicines and lab tests, family health records | Reviews are mostly about late or missing orders | [App Store](https://apps.apple.com/in/app/1mg/id554578419), [Trustpilot](https://ca.trustpilot.com/review/1mg.com) |

Practo and DRiefcase were not compared: the searches returned nothing usable about them.

## What this means for us

- **Our opening is free reminders for people in India**, with family sharing and Hindi and Odia, now that Medisafe is paid here.
- **What we do that we did not find in the others:** the expiry date and batch read from the pack's code on the phone, and safety notes quoted from official labels with their source and date.
- **Our largest gap is ABHA.** Eka Care connects to hospitals through it. It needs a registration with the National Health Authority and an approval process. It is the first thing to build after launch.
- **We do not sell medicines.** That is a different business. The app must not look as if it did.

## Needed before the store release

| Item | State |
| --- | --- |
| Delete the account in the app and on the web ([Google Play rule](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)) | Done: Settings, and `/delete-account` |
| Privacy policy, public and linked in the app ([Google Play rule](https://support.google.com/googleplay/android-developer/answer/16679511?hl=en)) | Written from what the code does, with a contact address. Needs a legal check |
| Health apps declaration and Data safety form in the Play Console | Answers prepared in [`PLAY_STORE.md`](PLAY_STORE.md). The owner of the account submits them |
| Real safety data | `refresh-data.yml` runs it every month, or by hand |
| Real pharmacies and hospitals | The same workflow |
| A domain name | To do. The app is tied to an IP address, and a change needs a new app build |
| Backups every night, copied to another machine, and one restored as a test | To do. The scripts exist |
| Somebody is told when the server fails | `uptime.yml` checks the site and its certificate every 15 minutes; GitHub emails when it fails. Not covered: reminders that stop while the site still works. `watch.sh` does that and needs an address to report to |
| Push notifications | Built, Firebase is set up. Needs a try on a phone |
| AI features | Built. Need a provider key |
| Try it on real phones, including the scanner and the reminders | To do |
| Hindi and Odia read by native speakers | To do |
| [DPDP Rules](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html): notice, consent, children | Law firms give May 2027 for most duties. Needs a lawyer. Child profiles stay off until then |
