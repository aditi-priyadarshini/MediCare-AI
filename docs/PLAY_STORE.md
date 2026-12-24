# Google Play: what to fill in

Prepared on 24 December 2026 from what the code does. The owner of the Play account submits it and is responsible for it. Read each answer again if the app has changed. Google changes these forms: the linked pages win over this one.

App id: `com.aditi.medicare`. It can never change after the first upload.

## Store listing (English)

**Name:** MediCare AI

**Short description (80 characters at most):**

> Medicine reminders, health records and safety notes in one private place.

**Full description:**

> MediCare AI helps you remember your medicines and keep your health papers together.
>
> • Reminders for each dose, also without internet for the next 7 days
> • Warnings when a medicine runs low or is about to expire
> • Prescriptions, reports and scans in one place, with lab results over time
> • Notes on your medicines, quoted from official US labels, with source and date
> • Read the expiry date and batch from the code on a medicine pack
> • Pharmacies and hospitals near you, from OpenStreetMap
> • Let a family member help, only with what you choose, and stop it at any time
> • An emergency page with first steps and the number 112
> • English, Hindi and Odia, larger text, high contrast and dark mode
>
> No advertising. You can download or delete your data at any time.
>
> MediCare AI is not a medical device and does not diagnose, treat, cure, or prevent any medical condition. Ask a doctor or pharmacist for medical advice, diagnosis or treatment, and before you start, stop or change a medicine. Safety notes are not complete, and no clinician has reviewed how they are matched. A scanned code does not prove that a medicine is genuine. In an emergency call 112.

The sentence "not a medical device…" and the reminder to ask a professional are [required by Google](https://support.google.com/googleplay/android-developer/answer/16679511?hl=en). Do not claim more than this in screenshots or adverts.

**Links:** privacy policy `/privacy`, account deletion `/delete-account`, both on the public site.

## Health apps declaration

[Google's form](https://support.google.com/googleplay/android-developer/answer/14738291?hl=en), under *App content*. It is also needed for closed tests.

- Category: **Medication and Treatment Management**. Look through [the list](https://support.google.com/googleplay/android-developer/answer/13996367?hl=en) for others that fit, such as records or emergency help.
- Regulated medical device: **No**. Ask the lawyer to confirm this for India first.
- Health Connect: not used.

## Data safety

[Google's definitions](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en). "Shared" does not include companies that process data for us on our instructions. Whether the AI and email companies count as that depends on their contracts: check before answering "No".

| Data | Collected | Required | Why |
| --- | --- | --- | --- |
| Name, email address | Yes | Yes | Account |
| User ID | Yes | Yes | Account |
| Health info: medicines, doses, conditions, allergies, readings, results, records | Yes | No | App features |
| Photos and files the person uploads as records | Yes | No | App features |
| Phone number and name of an emergency contact | Yes | No | App features |
| Messages: questions to the assistant, feedback | Yes | No | App features |
| Approximate and precise location | Yes, processed ephemerally | No | "Near me" search. Used for one request, not stored |
| Network address and device name of sign-ins | Yes | Yes | Security |
| Device token for messages | Yes, if notifications are allowed | No | Notifications, through Google |
| Sound | Not by us | | Dictation is done by the phone's own service |
| Advertising ID, contacts, payment data | No | | |

- Encrypted in transit: **Yes**.
- People can ask for deletion: **Yes**, in the app and at `/delete-account`.
- Kept after deletion: security, consent and access entries without name or email address. Security entries can hold a network address. Say so where the form asks.

## Other forms

- **Permissions:** camera (photograph a record, scan a pack), location (near me), notifications. No background location, no contacts, no storage access.
- **Target age:** 18 and over.
- **Ads:** none.
- **App access:** reviewers need a test account. Make one with made-up data on the live site and give its details only in the Play Console.
- **Content rating:** answer Google's questionnaire. The app has no public content and no chat between strangers.

## Still needed from a person

- A Play developer account. Google has extra testing rules for new accounts; read what the console asks for early.
- Screenshots from a real phone, with made-up data only.
- The signing key, kept in two safe places ([`ANDROID_RELEASE.md`](ANDROID_RELEASE.md)).
