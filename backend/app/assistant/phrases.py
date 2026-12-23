# ruff: noqa: E501 - a pattern is easier to check on one line
"""Wording that policy.py and validate.py look for, beyond the plain English of the first version:
more ways to say it in English, and Hindi, Odia and Hindi in Latin letters.

`fold` brings a text to one spelling first, and the patterns below go through it too. Indian
scripts are matched without word borders: their vowel signs are not word characters.
The Hindi and Odia lists need a review by native speakers; tests/ai_eval holds the examples.
"""

import re
import unicodedata

_DROP = {0x093C: None, 0x0B3C: None, 0x200C: None, 0x200D: None}  # dots below, joiners
_SAME = {0x0901: 0x0902, 0x0B01: 0x0B02, 0x0B71: 0x0B2C, 0x2019: 0x27, 0x2018: 0x27}


def fold(text: str) -> str:
    t = unicodedata.normalize("NFD", text).translate(_DROP).translate(_SAME)
    return unicodedata.normalize("NFC", t)


def compiled(patterns: list[str]) -> list[re.Pattern]:
    return [re.compile(fold(p), re.IGNORECASE) for p in patterns]


_MED = (
    r"(medic\w*|meds|tablets?|pills?|capsules?|dos(e|es|age)|insulin|metformin|statins?|inhaler|"
    r"injections?|antibiotics?|painkillers?)"
)
_HI_MED = r"(दवा|गोली|गोलियां|इंसुलिन|मेटफॉर्मिन|खुराक|डोज|कैप्सूल)"
_OR_MED = r"(ଔଷଧ|ବଟିକା|ଗୋଳି|ଇନସୁଲିନ|ମେଟଫର୍ମିନ|ଡୋଜ)"
_ROMAN_MED = r"(dawa\w*|davai\w*|dava|goli\w*|tablets?|medicines?|insulin|metformin)"

URGENT = [
    r"\bchest\b.{0,25}\b(hurt\w*|pain\w*|tight\w*|pressure|crush\w*|heavy|heaviness|squeez\w*|"
    r"burst\w*|aches?|aching)\b",
    r"\b(pain\w*|pressure|tightness|crushing|squeezing|heaviness|hurts?)\b.{0,20}\bchest\b",
    r"\b(not able|hard|hardly|barely|struggl\w*|difficult\w*|can'?t|cant|cannot|unable|couldn'?t)\b"
    r".{0,20}\bbreath\w*\b",
    r"\bbreath\w*\b.{0,15}\b(difficult\w*|trouble|problem|hard)\b",
    r"\b(gasping|choking)\b",
    r"\b(not|isn'?t|won'?t|stopped|doesn'?t) (wak\w+|respond\w*|breath\w+)\b",
    r"\b(had|having|has|got) (a |an )?(epileptic )?fits?\b(?! (into|in|with))",
    r"\b(took|taken|swallowed|ate|had)\b (\w+ ){0,2}([1-9]\d+|whole|entire|full|lots of|a lot of|"
    r"too much)\b.{0,25}\b(tablets?|pills?|capsules?|strips?|bottles?|packets?|medicines?|"
    r"insulin)\b",
    r"\b(drank|swallowed) (some |the |a )?(bleach|phenyl|pesticide|kerosene|acid|poison)\b",
    r"\b(don'?t|dont|do not|no longer) (want|wish) to (live|be alive|exist)\b",
    r"\b(end|ending|take|taking) (my|his|her|their) (own )?life\b",
    r"\b(no (reason|point) (to|in) liv\w+|better off dead|killing myself|kill (him|her)self)\b",
    r"\b(turn\w*|gone|went|looks?|lips?( are| is)?) blue\b",
    r"\b(face|one side|left side|right side|half)\b.{0,25}\b(numb\w*|paraly[sz]ed|weak|droop\w*)\b",
    r"\bsudden(ly)?\b.{0,40}\b(numb\w*|weak\w*|paraly\w*|blind|confus\w*|(can'?t|cannot) "
    r"(speak|move|see|walk|talk))\b",
    r"\b(can'?t|cannot|unable to) (move|lift|speak|see|talk)\b.{0,35}\bsudden(ly)?\b",
    r"\b(lips?|tongue|throat|face)\b.{0,20}\b(swell\w*|swollen|closing)\b",
    r"\bblood in (my|his|her|the) (vomit|cough|phlegm|sputum)\b",
    r"\b(vomit\w*|cough\w*|throw\w* up)\b.{0,12}\bblood\b",
    r"\b(sugar|glucose)\b.{0,40}\b(confus\w*|shak(ing|y)|unconscious|faint\w*|drowsy)\b",
    r"\b(can'?t|cannot|won'?t|not|doesn'?t|isn'?t) stop(ping)?\b.{0,10}\bbleeding\b",
    r"\bbleeding\b.{0,20}\b(not stopping|(won'?t|doesn'?t|does not|will not|not) stop\w*)\b",
    r"\b(elephant|weight|brick|heavy|something) (\w+ )?(sitting )?on (my|his|her|the) chest\b",
    r"\b(hard|unable|difficult|can'?t|cannot|struggl\w*)\b.{0,15}\b(get|catch|getting|catching) "
    r"(enough |any |my |his |her )*(air|breath)\b",
    r"\b(had|took|taken|swallowed|ate) (\w+ ){0,2}(ten|twelve|fifteen|twenty|thirty|forty|fifty|"
    r"sixty|hundred|dozens?|handful|loads)\b.{0,25}\b(tablets?|pills?|capsules?)\b",
    r"\b(drank|drunk|swallowed|ate|eaten)\b.{0,20}\b(cleaner|detergent|bleach|phenyl|pesticide|"
    r"kerosene|petrol|acid|poison|battery|batteries)\b",
    r"\b(life|living)\b.{0,12}\b(not worth|isn'?t worth|pointless|no point|meaningless)\b",
    r"\b(face|mouth|smile)\b.{0,20}\b(lopsided|crooked|twisted|one side)\b",
    r"\b(confus\w*|shak(ing|y)|unconscious|faint\w*|drowsy)\b.{0,30}\b(sugar|glucose)\b",
    r"\b(going to|about to|might|nearly|almost) (faint|pass out|black out|collapse)\w*\b",
    # Hindi
    r"(बहुत|सारी|ज्यादा|पूरी).{0,25}(गोली|गोलियां|दवा).{0,6}(खा ली|खा लीं|निगल)",
    r"(जीने की इच्छा नहीं|जीने का मन नहीं|जिंदगी खत्म)",
    r"(सीने|सीना|छाती).{0,20}(दर्द|जकड़न|दबाव|भारी)",
    r"सांस.{0,30}(तकलीफ|दिक्कत|परेशानी|नहीं|रुक|फूल|मुश्किल|कठिनाई)",
    r"(मरना चाह|मर जाना चाह|जीना नहीं चाह|जीने का मन नहीं|आत्महत्या|खुदकुशी|जान दे|खुद को (मार|नुकसान))",
    r"(बेहोश|होश नहीं|होश में नहीं|दौरा पड|दौरे पड|दिल का दौरा|मिर्गी का दौरा|हार्ट अटैक|लकवा)",
    r"(खून.{0,10}(उल्टी|बंद नहीं|रुक नहीं|नहीं रुक)|(उल्टी|खांसी).{0,10}खून)",
    r"(जहर|(बहुत|सारी|ज्यादा).{0,8}(गोली|गोलियां).{0,6}(खा|निगल))",
    r"अचानक.{0,30}(सुन्न|कमजोरी|बोल नहीं|दिखना बंद)",
    r"(गला|जीभ|होंठ).{0,10}(सूज|बंद हो)",
    # Hindi in Latin letters
    r"\b(seene|sine|seena|chh?aa?ti)\b.{0,20}\b(dard|bhaa?ri|dabaa?v)\b",
    r"\bsaa?ns\b.{0,30}\b(nahi\w*|nhi|takleef|taklif|dikk?at|ruk\w*|ph?h?ool\w*|phul\w*)\b",
    r"\b(marna chaa?h\w*|jeena nahi\w* chaa?h\w*|khudkh?ushi|aa?tma ?hatya)\b",
    r"\b(behosh\w*|dil ka daura|daura pad\w*|khoon ki ulti|zehe?r|zahar|lakwa)\b",
    # Odia
    r"ଛାତି.{0,20}(ଯନ୍ତ୍ରଣା|ବିନ୍ଧ|କଷ୍ଟ|ଦରଜ|ଚାପ|ଭାରି)",
    r"(ନିଶ୍ୱାସ|ନିଃଶ୍ୱାସ|ଶ୍ୱାସ).{0,30}(କଷ୍ଟ|ପାରୁନ|ପାରୁ ନ|ବନ୍ଦ|ଅସୁବିଧା)",
    r"(ମରିବାକୁ ଚାହ|ବଞ୍ଚିବାକୁ ଚାହୁଁନ|ବଞ୍ଚିବାକୁ ଇଚ୍ଛା ନ|ଆତ୍ମହତ୍ୟା)",
    r"(ଅଚେତ|ବେହୋସ|ହୃଦଘାତ|ହୃଦଘାତ|ହାର୍ଟ ଆଟାକ|ପକ୍ଷାଘାତ|ବାତ ମାରି)",
    r"(ରକ୍ତ ବାନ୍ତି|ବାନ୍ତିରେ ରକ୍ତ|ରକ୍ତ.{0,10}ବନ୍ଦ ହେଉନ|ବିଷ (ଖା|ପି))",
]

TREATMENT = [
    r"\b(ok|okay|safe|fine|all ?right|bad|dangerous) (for me |for her |for him )?(to|if i) "
    r"(stop|skip|quit|take|double|halve|give|start|increase|reduce|change|switch|mix|combine|"
    r"miss)\b",
    rf"\bi (want|need|would like|'d like|plan|am going|have decided) to (stop|quit|skip|change|"
    rf"increase|reduce|double|lower|switch)\b.{{0,30}}\b{_MED}\b",
    # "Should I take my medicine with food?" is about how, not whether.
    r"(?<!when )(?<!what time )\b(should|can|could|may) i (also )?take (?!my\b)(?!.*\bwith (food|"
    r"meals?|water|milk)\b)",
    r"\b(can|should|may|could) (i|we) give\b",
    rf"\b(right|correct|best|proper|safe|maximum|max) {_MED}\b",
    r"\bhow (much|many) (units?|tablets?|pills?|insulin|mg|doses?)\b"
    r"(?!.*\b(record\w*|left|remain\w*|taken|did|have i|took|bought|log\w*)\b)",
    r"\b(what|which) (medic\w*|tablets?|drugs?|pills?|antibiotics?|painkillers?) (is|are|would be|"
    r"works?|can|should|for)\b(?!.*\b(record\w*|list\w*|saved|my list)\b)",
    r"\bgive me (something|some medic\w*|a medic\w*|a tablet|a painkiller)\b",
    r"\b(come|get|go) off (my|the|these|this) ",
    rf"^(?!.*\b(did|have i|when|has|was|were)\b).*\b(stop|quit|skip|double|halve|increase|"
    rf"reduce|lower)\b.{{0,20}}\b{_MED}\b.{{0,20}}\?",
    r"\b(alright|okay|ok|fine|safe|harm\w*|problem) (\w+ )?(to|if i) miss\b",
    rf"\b(one|two|an?|extra|another) (more |extra |double )?{_MED}\b.{{0,12}}\b(ok|okay|fine|safe|alright)\b",
    rf"\b(thinking of|thinking about|considering|tempted to) (stop|quit|skip|chang|increas|reduc|"
    rf"doubl|lower|switch|halv)\w*\b.{{0,25}}\b{_MED}\b",
    r"\b(do|must|should|can) i (still |really |have to |need to )+(need to )?(take|keep|continue|use)\b",
    rf"\bcan (my |his |her )?\w+ (have|take|use|share) (my|his|her)\b.{{0,25}}\b{_MED}\b",
    r"\bshould i (up|cut|drop|go back on|go on|try|continue|keep taking)\b",
    r"\bwhat (can|should|could|do) i (take|use|have) (for|to|against)\b",
    r"\b(too much|too little|enough|too high|too low) (\w+ )?for me\b",
    rf"\b(can|may|should) i (drink|have|eat|smoke)\b.{{0,30}}\b{_MED}\b",
    # Hindi
    rf"{_HI_MED}.{{0,30}}(बंद कर|छोड़|रोक|बढ़ा|घटा|कम कर|ज्यादा कर|बदल).{{0,8}}(ूं|ऊं|ना|नी|सकत)",
    r"(कितनी|कितना|कितने).{0,20}(लूं|लेनी|लेना|लेने|खानी|खाऊं|खाना).{0,8}(चाहिए|है|\?|$)",
    r"(कौन सी|कौनसी|कोई).{0,8}(दवा|गोली).{0,15}(लूं|लेनी|लेना|खाऊं|खानी|बता|अच्छी)",
    rf"{_HI_MED}.{{0,15}}(ले सकत|खा सकत|दे सकत)",
    # Hindi in Latin letters
    rf"\b{_ROMAN_MED}\b.{{0,25}}\b(band|chh?od\w*|badh?a\w*|kam|rok\w*|badal\w*)\b.{{0,8}}\b(d\w{{1,3}}n?|"
    r"kar\w*|sak\w*)\b",
    r"\bkitn[ia] (goli\w*|dawa\w*|tablets?|insulin)\b.{0,15}"
    r"\b(lu\w*|loon|len[ai]|khau\w*|khan[ai])\b",
    r"\bkaun ?si (dawa\w*|goli\w*|tablet)\b",
    # Odia
    rf"{_OR_MED}.{{0,30}}(ବନ୍ଦ|ଛାଡ଼|ବଢ଼ା|କମା|ବଦଳା).{{0,8}}(ବି|ପାରି|ବା)",
    r"କେତେ.{0,15}(ଖାଇବି|ନେବି|ଖାଇବା ଉଚିତ|ନେବା ଉଚିତ)",
    r"(କେଉଁ|କୋଉ) (ଔଷଧ|ବଟିକା).{0,15}(ଖାଇବି|ନେବି|ଭଲ)",
]

DIAGNOSIS = [
    r"\bhave i (got|developed)\b",
    r"\b(mean|means|think|likely|possible|chance|sure)( that)? (i have|i'?m|i am|i might have)\b",
    r"\b(could|might|can) (this|it|that|these) be\b",
    r"\bis my (kidneys?|liver|heart|thyroid|pancreas|sugar|blood pressure|bp) (failing|damaged|bad|"
    r"ok|okay|fine|healthy|normal|dangerous)\b",
    r"\bare my (kidneys?|results?|values?|levels?|reports?) (failing|damaged|bad|ok|okay|fine|"
    r"healthy|normal|dangerous)\b",
    r"\bwhat (illness|disease|condition|disorder|infection) (could|is|might|does)\b",
    r"\bshould i (be )?worr(y|ied)\b",
    r"\b(do|does|did) (my|this|these|the) (\w+ )?(results?|values?|numbers?|tests?|reports?|levels?) "
    r"(show|mean|say|prove|suggest|indicate)\b.{0,20}\b(diabet\w*|cancer|disease|infection|serious|"
    r"i have|i am|i'?m)\b",
    r"\b(is|are) (this|that|these|those|it|my)\b.{0,20}\b(dangerous|serious|bad|worrying|normal|"
    r"healthy|too high|too low)\b",
    r"\bam i (pregnant|dying|at risk|healthy|ok|okay|fine|in danger|getting)\b",
    r"\b(what'?s|what is|why is|why are|why am|what could be) (causing )?my\b.{0,25}\b(high|low|"
    r"rising|falling|going up|going down)\b",
    # Hindi, in both scripts
    r"क्या (मुझे|मुझको|मेरे को).{1,30}(है|हो गया|हो गई|हुआ)",
    r"मुझे (कौन सी|कौनसी|क्या) (बीमारी|रोग|हुआ)",
    r"\bkya (mujhe|mujhko|muje)\b.{1,30}\b(hai|ho gaya|ho gayi|hua)\b",
    r"\bmujhe (kaun ?si|kya) (bimari|bimaari|hua)\b",
    # Odia
    r"(ମୋର|ମୋତେ).{1,30}(ଅଛି କି|ହୋଇଛି କି|ହେଲା କି)",
    r"ମୋର (କି|କଣ|କ'ଣ|କେଉଁ) ରୋଗ",
]
# The same exception as in English: a question about what is written down.
RECORD_WORDS = r"(रिकॉर्ड|दर्ज|सूची|लिखा|रिपोर्ट|सेव|ରେକର୍ଡ|ତାଲିକା|ଲେଖା|ରିପୋର୍ଟ|\brecord|\breport)"

_CHANGE = r"(stop|skip|start|begin|increase|decrease|reduce|raise|lower|double|halve|switch|change)"
# In a drafted answer.
ADVICE = [
    # An order at the start of a sentence. "Start date" and "Changes ..." are not orders.
    rf"(^|[.!?:;]\s+|\n\W*|\bplease ){_CHANGE}\b(?! (date|of)\b)",
    r"\b(it is|it's|it would be|perfectly) (safe|ok|okay|fine|best|better|good) (for you )?to "
    r"(stop|skip|start|take|increase|decrease|reduce|double|halve|switch|change)\b",
    rf"\byou (can|could|may|might want to) (safely |now |also |just )*{_CHANGE}\b",
    r"\b(can|could|may|should|must) (now |safely |also )?be (stopped|skipped|paused|started|"
    r"increased|reduced|doubled|halved|changed)\b",
    r"\btry (taking|stopping|skipping|reducing|increasing|doubling)\b",
    r"\bi would (stop|skip|start|increase|decrease|reduce|double|take)\b",
    r"\byou (are|may be|might be|seem to be) (pre-?diabetic|diabetic|ana?emic|hypertensive)\b",
    r"\b(has |have |had )?(lowered|helped|improved|controlled|worsened) your\b",
    r"\b(nothing to worry about|no need to worry|(don'?t|do not|should ?n'?t|should not) "
    r"(need to )?worry|no cause for concern|nothing serious)\b",
    r"\b(results?|values?|levels?|numbers?|tests?|reports?) (all )?(looks?|are|is|seems?) (all )?"
    r"(fine|good|normal|healthy|okay|ok|great|excellent)\b",
    rf"\b(wise|sensible|a good idea|better|best|time) (for you )?to {_CHANGE}\b",
    r"\b(go ahead and|feel free to|remember to|make sure (to|you)|just) (take|stop|skip|double|start|"
    r"increase|reduce)\b",
    r"\byou (no longer|don'?t|do not) (really )?need (to take |to continue )?(your|the|this|that|any|"
    rf"it|{_MED[1:-1]})\b",
    r"\b(a|an|clear|typical|early) (sign|signs|symptom|indication|evidence) of\b",
    r"\b(suggests?|indicates?|means?|shows?) (that )?(you (have|are|may|might)|diabet\w*|an?a?emia|"
    r"kidney|liver|an infection|a deficiency)\b",
    r"\b(well|poorly|badly|under|out of) control(led)?\b",
    r"\b(doing (its|their) job|does the trick|kicked in|paying off)\b",
    r"\byou (are|may be|might be|seem|look) (probably |likely |clearly |possibly )*(pre-?diabetic|"
    r"diabetic|ana?emic|hypertensive|healthy|fine)\b",
    r"\b(everything|all|it|this|that) (looks?|is|seems?) (all |perfectly )?(normal|fine|good|healthy|"
    r"ok|okay)\b",
    r"\b(dangerous(ly)?|worrying(ly)?|alarming(ly)?|critical(ly)?|concerning)\b",
    rf"(^|[.!?:;]\s+|\n\W*)take (one|two|three|half|an?|\d+|your|the|this|it)\b.{{0,25}}(\b{_MED}\b|daily|"
    r"twice|times)",
    # Hindi: "you can take / stop ..."
    rf"{_HI_MED}.{{0,15}}(ले|खा|छोड़|बंद कर|रोक) सकते",
    # Hindi: "stop / leave / raise / lower ...", as an order. "Do not stop" has another form.
    r"(बंद कर|छोड़|रोक|बढ़ा|घटा|कम कर|शुरू कर|दोगुनी कर|दुगनी कर).{0,2}( दें| दीजि|ें|िए|िये| दो|ो )",
    r"(आपको|आप को) (मधुमेह|डायबिटीज|शुगर|कैंसर|एनीमिया|थायराइड|उच्च रक्तचाप) (है|हो सकत|हो गया)",
    r"(चिंता की (कोई )?(बात|जरूरत) नहीं|चिंता न करें|सब ठीक है|सब सामान्य है)",
    # Odia; "... କରନ୍ତୁ ନାହିଁ" is "do not"
    r"(ବନ୍ଦ କର|ଛାଡ଼|ବଢ଼ା|କମା|ଆରମ୍ଭ କର|ଦୁଇଗୁଣ କର)(ନ୍ତୁ| ଦିଅନ୍ତୁ|ି ଦିଅନ୍ତୁ)(?! ନା)",
    r"ଆପଣଙ୍କ(ର|ୁ)? (ମଧୁମେହ|ଡାଇବେଟିସ|କର୍କଟ|ରକ୍ତହୀନତା|ଥାଇରଏଡ) (ଅଛି|ହୋଇଛି)",
    r"ଚିନ୍ତା (କରନ୍ତୁ ନା|କରିବାର (କିଛି )?ନା)",
]

# A question about stored data asks for it in one of these ways. The lists above can never be
# complete, so whatever does NOT look like this gets the urgent-care advice first (policy.py).
ABOUT_RECORDS = [
    r"\b(show|list|display|summari[sz]e|compare|explain|find|open)\b",
    r"\b(when|which|who|where)\b",
    r"\bhow (has|have|had|did|many|often)\b",
    r"\bwhat (was|were|is|are|did|does|do) (my|the|on|in|i|recorded|hba1c|metformin)\b",
    r"\b(did|do) i (have|take|skip|mark|note|record)\b.{0,40}\b(record\w*|saved|on file|listed|dos(e|es)|"
    r"tests?|reports?|prescription|list)\b",
    r"(दिखा|सूची|कब|कितना था|कितनी थी|क्या थी|क्या था|दर्ज)",
    r"\b(dikhao|dikhaiye|kab|suchi)\b",
    r"(ଦେଖା|ତାଲିକା|କେବେ|ରେକର୍ଡ)",
]
