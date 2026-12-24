"""The exact words people agree to (spec 05 §15.4).

Every client shows these texts and sends back the hash of the one it showed, so the ledger can
prove what a person read. Rules:

* Never edit or remove a released version: add a new one at the end of the list. A test holds the
  hashes of all released texts.
* A new version switches the old consent OFF until the person agrees again. For reminders that
  means no email and no call in between, so give those a new version only when the meaning changes.
* Correcting only a translation also needs a new version: it is what people read.

Hindi and Odia are machine-made and not yet reviewed by a native speaker.
"""

import hashlib
from collections.abc import Sequence
from dataclasses import dataclass

LANGUAGES = ("en", "hi", "or")
# Answers from clients that do not say which text they showed (apps released before this file
# existed) count for the FIRST version of a type only. That is what those apps contain.
AI_COMPANIES = "ai_external_provider"

COMPANY_NAMES = {
    "anthropic": "Anthropic",
    "gemini": "Google (Gemini)",
    "groq": "Groq",
    "nvidia": "NVIDIA",
    "openai": "OpenAI",
    "openrouter": "OpenRouter",
}


@dataclass(frozen=True)
class Version:
    version: str
    texts: dict[str, tuple[str, str]]  # language -> (label, description)


@dataclass(frozen=True)
class Shown:
    language: str
    label: str
    description: str

    @property
    def hash(self) -> str:
        return hashlib.sha256(f"{self.label}\n{self.description}".encode()).hexdigest()


CATALOGUE: dict[str, tuple[Version, ...]] = {
    "terms_of_service": (
        Version(
            "2026-11-14",
            {
                "en": ("I accept the terms of service", "Required to use MediCare AI."),
                "hi": (
                    "मैं सेवा की शर्तें स्वीकार करता/करती हूँ",
                    "MediCare AI का उपयोग करने के लिए आवश्यक।",
                ),
                "or": (
                    "ମୁଁ ସେବା ସର୍ତ୍ତାବଳୀ ଗ୍ରହଣ କରୁଛି",
                    "MediCare AI ବ୍ୟବହାର କରିବାକୁ ଆବଶ୍ୟକ।",
                ),
            },
        ),
    ),
    "privacy_policy": (
        Version(
            "2026-11-14",
            {
                "en": (
                    "I’ve read the privacy policy",
                    "Required. Explains how your data is handled.",
                ),
                "hi": (
                    "मैंने गोपनीयता नीति पढ़ ली है",
                    "आवश्यक। यह बताती है कि आपके डेटा का क्या किया जाता है।",
                ),
                "or": (
                    "ମୁଁ ଗୋପନୀୟତା ନୀତି ପଢ଼ିଛି",
                    "ଆବଶ୍ୟକ। ଆପଣଙ୍କ ତଥ୍ୟ କିପରି ବ୍ୟବହାର ହୁଏ, ଏହା ବୁଝାଏ।",
                ),
            },
        ),
    ),
    "health_data_processing": (
        Version(
            "2026-11-14",
            {
                "en": (
                    "Store my health information on this account",
                    "Required to keep your profile, conditions and allergies.",
                ),
                "hi": (
                    "मेरी स्वास्थ्य जानकारी इस खाते में सहेजें",
                    "आपकी प्रोफ़ाइल, स्वास्थ्य स्थितियाँ और एलर्जी रखने के लिए आवश्यक।",
                ),
                "or": (
                    "ମୋ ସ୍ୱାସ୍ଥ୍ୟ ସୂଚନା ଏହି ଖାତାରେ ଗଚ୍ଛିତ କରନ୍ତୁ",
                    "ଆପଣଙ୍କ ପ୍ରୋଫାଇଲ, ସ୍ୱାସ୍ଥ୍ୟ ଅବସ୍ଥା ଓ ଆଲର୍ଜି ରଖିବା ପାଇଁ ଆବଶ୍ୟକ।",
                ),
            },
        ),
    ),
    "ai_context": (
        Version(
            "2026-11-14",
            {
                "en": (
                    "Let the AI assistant use my records",
                    "Lets the assistant read only the kinds of record you switch on in each chat. "
                    "Off by default; you can turn it off any time.",
                ),
                "hi": (
                    "एआई सहायक को मेरे रिकॉर्ड उपयोग करने दें",
                    "सहायक केवल उन्हीं रिकॉर्ड को पढ़ सकता है जिन्हें आप हर चैट में चालू करते हैं। "
                    "आप इसे कभी भी बंद कर सकते हैं।",
                ),
                "or": (
                    "AI ସହାୟକକୁ ମୋ ରେକର୍ଡ ବ୍ୟବହାର କରିବାକୁ ଦିଅନ୍ତୁ",
                    "ସହାୟକ କେବଳ ସେହି ରେକର୍ଡ ପଢ଼ିପାରେ ଯାହାକୁ ଆପଣ ପ୍ରତ୍ୟେକ ଚାଟ୍‌ରେ ଚାଲୁ କରନ୍ତି। "
                    "ଆପଣ ଏହାକୁ ଯେକୌଣସି ସମୟରେ ବନ୍ଦ କରିପାରିବେ।",
                ),
            },
        ),
    ),
    AI_COMPANIES: (
        Version(
            "2026-12-23",
            {
                "en": (
                    "Send my records to outside AI companies: {companies}",
                    "AI features send the facts they need, such as your age, medicines, "
                    "conditions, allergies and lab results, to these companies. Your name and "
                    "contact details are left out. Without this, AI features do not use your "
                    "records. What you type or attach when you ask the AI something is sent "
                    "either way. You can turn this off any time.",
                ),
                "hi": (
                    "मेरे रिकॉर्ड बाहरी एआई कंपनियों को भेजें: {companies}",
                    "एआई सुविधाएँ ज़रूरी जानकारी, जैसे आपकी उम्र, दवाइयाँ, स्वास्थ्य स्थितियाँ, एलर्जी और "
                    "जाँच के नतीजे, इन कंपनियों को भेजती हैं। आपका नाम और संपर्क विवरण नहीं भेजा जाता। "
                    "इसके बिना एआई सुविधाएँ आपके रिकॉर्ड का उपयोग नहीं करतीं। एआई से पूछते समय आप जो "
                    "लिखते या जोड़ते हैं, वह हर हाल में भेजा जाता है। आप इसे कभी भी बंद कर सकते हैं।",
                ),
                "or": (
                    "ମୋ ରେକର୍ଡ ବାହାର AI କମ୍ପାନୀକୁ ପଠାନ୍ତୁ: {companies}",
                    "AI ସୁବିଧା ଆବଶ୍ୟକ ସୂଚନା, ଯେପରି ଆପଣଙ୍କ ବୟସ, ଔଷଧ, ସ୍ୱାସ୍ଥ୍ୟ ଅବସ୍ଥା, ଆଲର୍ଜି ଓ ପରୀକ୍ଷା "
                    "ଫଳ, ଏହି କମ୍ପାନୀଗୁଡ଼ିକୁ ପଠାଏ। ଆପଣଙ୍କ ନାମ ଓ ଯୋଗାଯୋଗ ବିବରଣୀ ପଠାଯାଏ ନାହିଁ। ଏହା ବିନା "
                    "AI ସୁବିଧା ଆପଣଙ୍କ ରେକର୍ଡ ବ୍ୟବହାର କରେ ନାହିଁ। AI କୁ ପଚାରିବା ବେଳେ ଆପଣ ଯାହା ଲେଖନ୍ତି ବା "
                    "ଯୋଡ଼ନ୍ତି, ତାହା ସର୍ବଦା ପଠାଯାଏ। ଆପଣ ଏହାକୁ ଯେକୌଣସି ସମୟରେ ବନ୍ଦ କରିପାରିବେ।",
                ),
            },
        ),
    ),
    "reminder_email": (
        Version(
            "2026-11-14",
            {
                "en": (
                    "Email me when a reminder is due",
                    "One short email that says you have a reminder. It never includes medicine "
                    "names. You can turn this off any time.",
                ),
                "hi": (
                    "रिमाइंडर का समय होने पर मुझे ईमेल करें",
                    "एक छोटा ईमेल जो बताता है कि आपका एक रिमाइंडर है। इसमें दवाओं के नाम कभी नहीं "
                    "होते। आप इसे कभी भी बंद कर सकते हैं।",
                ),
                "or": (
                    "ରିମାଇଣ୍ଡର ସମୟ ହେଲେ ମୋତେ ଇମେଲ୍ କରନ୍ତୁ",
                    "ଆପଣଙ୍କର ଏକ ରିମାଇଣ୍ଡର ଅଛି ବୋଲି ଏକ ଛୋଟ ଇମେଲ୍। ଏଥିରେ ଔଷଧର ନାମ କେବେ ନଥାଏ। "
                    "ଆପଣ ଏହାକୁ ଯେକୌଣସି ସମୟରେ ବନ୍ଦ କରିପାରିବେ।",
                ),
            },
        ),
    ),
    "reminder_call": (
        Version(
            "2026-11-14",
            {
                "en": (
                    "Ring my phone when a dose is due",
                    "The MediCare AI phone app rings like an incoming call and reads the reminder "
                    "once you answer. The ring itself never shows a medicine name. A call never "
                    "marks a dose as taken; you do that in the app. You can turn this off "
                    "any time.",
                ),
                "hi": (
                    "खुराक का समय होने पर मेरे फ़ोन पर घंटी बजाएँ",
                    "MediCare AI फ़ोन ऐप आने वाली कॉल की तरह बजता है और आपके उत्तर देने पर रिमाइंडर "
                    "पढ़ता है। घंटी बजते समय दवा का नाम कभी नहीं दिखता। कॉल से खुराक कभी ली गई नहीं मानी "
                    "जाती; वह आप ऐप में दर्ज करते हैं। आप इसे कभी भी बंद कर सकते हैं।",
                ),
                "or": (
                    "ଡୋଜ୍ ସମୟ ହେଲେ ମୋ ଫୋନ୍ ବଜାନ୍ତୁ",
                    "MediCare AI ଫୋନ୍ ଆପ୍ ଆସୁଥିବା କଲ୍ ଭଳି ବାଜେ ଏବଂ ଆପଣ ଉତ୍ତର ଦେଲେ ରିମାଇଣ୍ଡର ପଢ଼େ। "
                    "ବାଜିବା ବେଳେ ଔଷଧର ନାମ କେବେ ଦେଖାଯାଏ ନାହିଁ। କଲ୍ ଯୋଗୁଁ ଡୋଜ୍ ନିଆଯାଇଛି ବୋଲି କେବେ ଧରାଯାଏ "
                    "ନାହିଁ; ତାହା ଆପଣ ଆପ୍‌ରେ ଲେଖନ୍ତି। ଆପଣ ଏହାକୁ ଯେକୌଣସି ସମୟରେ ବନ୍ଦ କରିପାରିବେ।",
                ),
            },
        ),
    ),
    # Asked per person on the Family page, so it is not in the list of general consents.
    "caregiver_grant": (
        Version(
            "2026-12-23",
            {
                "en": (
                    "I agree that this person sees what I ticked",
                    "They see it in their own account, as it is now and as it changes, after they "
                    "accept. You can see when they looked and end this any time. What they have "
                    "already seen cannot be taken back.",
                ),
                "hi": (
                    "मैं सहमत हूँ कि यह व्यक्ति मेरी चुनी हुई जानकारी देखे",
                    "स्वीकार करने के बाद वे इसे अपने खाते में देखते हैं, अभी की और आगे बदलने वाली जानकारी भी। "
                    "आप देख सकते हैं कि उन्होंने कब देखा और इसे कभी भी बंद कर सकते हैं। जो वे देख चुके हैं, "
                    "उसे वापस नहीं लिया जा सकता।",
                ),
                "or": (
                    "ମୁଁ ବାଛିଥିବା ସୂଚନା ଏହି ବ୍ୟକ୍ତି ଦେଖିବାରେ ମୁଁ ସହମତ",
                    "ଗ୍ରହଣ କରିବା ପରେ ସେ ଏହାକୁ ନିଜ ଖାତାରେ ଦେଖନ୍ତି, ଏବର ଏବଂ ପରେ ବଦଳୁଥିବା ସୂଚନା ମଧ୍ୟ। "
                    "ସେ କେବେ ଦେଖିଲେ ଆପଣ ଜାଣିପାରିବେ ଏବଂ ଯେକୌଣସି ସମୟରେ ଏହାକୁ ବନ୍ଦ କରିପାରିବେ। ସେ ଦେଖିସାରିଥିବା "
                    "ସୂଚନା ଫେରାଇ ନିଆଯାଇପାରିବ ନାହିଁ।",
                ),
            },
        ),
        # Now also covers changing medicines.
        Version(
            "2026-12-23.2",
            {
                "en": (
                    "I agree that this person gets the access I ticked",
                    "They see it in their own account, as it is now and as it changes, after they "
                    "accept. If I ticked it, they can also add, change and stop my medicines; I am "
                    "told each time. You can see when they looked and end this any time. What they "
                    "have already seen cannot be taken back.",
                ),
                "hi": (
                    "मैं सहमत हूँ कि इस व्यक्ति को मेरी चुनी हुई पहुँच मिले",
                    "स्वीकार करने के बाद वे इसे अपने खाते में देखते हैं, अभी की और आगे बदलने वाली जानकारी भी। "
                    "यदि मैंने चुना है, तो वे मेरी दवाइयाँ जोड़, बदल और बंद भी कर सकते हैं; हर बार मुझे बताया "
                    "जाता है। आप देख सकते हैं कि उन्होंने कब देखा और इसे कभी भी बंद कर सकते हैं। जो वे देख "
                    "चुके हैं, उसे वापस नहीं लिया जा सकता।",
                ),
                "or": (
                    "ମୁଁ ବାଛିଥିବା ଅନୁମତି ଏହି ବ୍ୟକ୍ତିଙ୍କୁ ଦେବାକୁ ମୁଁ ସହମତ",
                    "ଗ୍ରହଣ କରିବା ପରେ ସେ ଏହାକୁ ନିଜ ଖାତାରେ ଦେଖନ୍ତି, ଏବର ଏବଂ ପରେ ବଦଳୁଥିବା ସୂଚନା ମଧ୍ୟ। "
                    "ମୁଁ ବାଛିଥିଲେ ସେ ମୋ ଔଷଧ ଯୋଡ଼ି, ବଦଳାଇ ଓ ବନ୍ଦ ମଧ୍ୟ କରିପାରିବେ; ପ୍ରତ୍ୟେକ ଥର ମୋତେ ଜଣାଯାଏ। "
                    "ସେ କେବେ ଦେଖିଲେ ଆପଣ ଜାଣିପାରିବେ ଏବଂ ଯେକୌଣସି ସମୟରେ ଏହାକୁ ବନ୍ଦ କରିପାରିବେ। ସେ ଦେଖିସାରିଥିବା "
                    "ସୂଚନା ଫେରାଇ ନିଆଯାଇପାରିବ ନାହିଁ।",
                ),
            },
        ),
        # Now also covers reminder times.
        Version(
            "2026-12-24",
            {
                "en": (
                    "I agree that this person gets the access I ticked",
                    "They see it in their own account, as it is now and as it changes, after they "
                    "accept. If I ticked it, they can also add, change and stop my medicines, or "
                    "set and turn off my reminder times; I am told each time. You can see when "
                    "they looked and end this any time. What they have already seen cannot be "
                    "taken back.",
                ),
                "hi": (
                    "मैं सहमत हूँ कि इस व्यक्ति को मेरी चुनी हुई पहुँच मिले",
                    "स्वीकार करने के बाद वे इसे अपने खाते में देखते हैं, अभी की और आगे बदलने वाली जानकारी भी। "
                    "यदि मैंने चुना है, तो वे मेरी दवाइयाँ जोड़, बदल और बंद भी कर सकते हैं, या मेरे "
                    "रिमाइंडर के समय तय और बंद कर सकते हैं; हर बार मुझे बताया "
                    "जाता है। आप देख सकते हैं कि उन्होंने कब देखा और इसे कभी भी बंद कर सकते हैं। जो वे देख "
                    "चुके हैं, उसे वापस नहीं लिया जा सकता।",
                ),
                "or": (
                    "ମୁଁ ବାଛିଥିବା ଅନୁମତି ଏହି ବ୍ୟକ୍ତିଙ୍କୁ ଦେବାକୁ ମୁଁ ସହମତ",
                    "ଗ୍ରହଣ କରିବା ପରେ ସେ ଏହାକୁ ନିଜ ଖାତାରେ ଦେଖନ୍ତି, ଏବର ଏବଂ ପରେ ବଦଳୁଥିବା ସୂଚନା ମଧ୍ୟ। "
                    "ମୁଁ ବାଛିଥିଲେ ସେ ମୋ ଔଷଧ ଯୋଡ଼ି, ବଦଳାଇ ଓ ବନ୍ଦ ମଧ୍ୟ କରିପାରିବେ, କିମ୍ବା ମୋ ରିମାଇଣ୍ଡର "
                    "ସମୟ ସ୍ଥିର ଓ ବନ୍ଦ କରିପାରିବେ; ପ୍ରତ୍ୟେକ ଥର ମୋତେ ଜଣାଯାଏ। "
                    "ସେ କେବେ ଦେଖିଲେ ଆପଣ ଜାଣିପାରିବେ ଏବଂ ଯେକୌଣସି ସମୟରେ ଏହାକୁ ବନ୍ଦ କରିପାରିବେ। ସେ ଦେଖିସାରିଥିବା "
                    "ସୂଚନା ଫେରାଇ ନିଆଯାଇପାରିବ ନାହିଁ।",
                ),
            },
        ),
    ),
    "guardian_declaration": (
        Version(
            "2026-12-24",
            {
                "en": (
                    "I may look after this child's health information",
                    "I am the child's parent or guardian, or have their permission. MediCare AI "
                    "does not check this. I can see and change what I enter here. On the day the "
                    "child comes of age my access shrinks to the profile and the emergency "
                    "summary, and I cannot prevent that.",
                ),
                "hi": (
                    "मुझे इस बच्चे की स्वास्थ्य जानकारी सँभालने का अधिकार है",
                    "मैं बच्चे का माता-पिता या अभिभावक हूँ, या मेरे पास उनकी अनुमति है। MediCare AI "
                    "इसकी जाँच नहीं करता। यहाँ जो मैं दर्ज करूँ, उसे मैं देख और बदल सकता/सकती हूँ। जिस दिन "
                    "बच्चा वयस्क होगा, मेरी पहुँच केवल प्रोफ़ाइल और आपातकालीन सारांश तक रह जाएगी, और मैं "
                    "इसे रोक नहीं सकता/सकती।",
                ),
                "or": (
                    "ଏହି ପିଲାର ସ୍ୱାସ୍ଥ୍ୟ ସୂଚନା ସମ୍ଭାଳିବାର ଅଧିକାର ମୋର ଅଛି",
                    "ମୁଁ ପିଲାର ବାପା-ମାଆ ବା ଅଭିଭାବକ, କିମ୍ବା ମୋ ପାଖରେ ସେମାନଙ୍କ ଅନୁମତି ଅଛି। MediCare AI "
                    "ଏହା ଯାଞ୍ଚ କରେ ନାହିଁ। ଏଠାରେ ମୁଁ ଯାହା ଲେଖିବି ତାହା ଦେଖି ଓ ବଦଳାଇ ପାରିବି। ପିଲା "
                    "ସାବାଳକ ହେବା ଦିନ ମୋର ଅନୁମତି କେବଳ ପ୍ରୋଫାଇଲ୍ ଓ ଜରୁରୀକାଳୀନ ସାରାଂଶରେ ସୀମିତ ହେବ, "
                    "ଏବଂ ମୁଁ ଏହାକୁ ଅଟକାଇ ପାରିବି ନାହିଁ।",
                ),
            },
        ),
    ),
}

# Asked on the Family page about one person, so not in the list of general consents.
PER_PERSON = ("caregiver_grant", "guardian_declaration")


def current_version(consent_type: str) -> str:
    return CATALOGUE[consent_type][-1].version


def _render(version: Version, language: str, companies: Sequence[str]) -> Shown:
    label, description = version.texts[language]
    names = ", ".join(COMPANY_NAMES.get(c, c) for c in sorted(companies))
    return Shown(language, label.replace("{companies}", names), description)


def current_text(consent_type: str, language: str, companies: Sequence[str] = ()) -> Shown:
    return _render(CATALOGUE[consent_type][-1], language, companies)


def is_current(consent_type: str, text_hash: str, companies: Sequence[str] = ()) -> bool:
    return any(current_text(consent_type, lang, companies).hash == text_hash for lang in LANGUAGES)


def find_text(
    consent_type: str, version: str, text_hash: str | None, companies: Sequence[str] = ()
) -> Shown | None:
    """The words behind a ledger row, also for versions that are no longer current."""
    for v in CATALOGUE.get(consent_type, ()):
        if v.version == version:
            for lang in LANGUAGES:
                shown = _render(v, lang, companies)
                if shown.hash == text_hash:
                    return shown
    return None
