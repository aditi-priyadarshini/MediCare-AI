"""Which words a drafted answer may use: those of the evidence, and the neutral ones below.

Word lists of what is forbidden miss most new wording (docs/AI_CONFIGURATION.md, evaluation set).
This turns it around: a draft that uses any other word is not shown. The list holds what is
needed to repeat a record and to point to a professional. Never add a word that judges ("good",
"safe"), advises ("avoid", "try") or explains a cause ("due"). Only for text in Latin letters.
"""

import re

_WORD = re.compile(r"[a-z]+(?:'[a-z]+)?")
_CITE = re.compile(r"\[E\d+\]")

NEUTRAL = frozenset(
    """
a about above according across after all also although among an and another any anything are aren't
as asked at available be because been before being below between both but by can can't cannot
contain contains did didn't do does doesn't don't during each either entries entry every
exactly
first for from further given had has hasn't have haven't here how however i i'm if in
include included includes including information into is isn't it it's its itself last later latest
list listed listing lists
main many me flagged mentioned mentions more most my name named names neither newest
no none nor not note noted notes nothing now number of oldest on once one only or other others our
out over own per please same say says second see separate separately several shown show shows since
single so some something sorry still such than that that's the their them then there there's these
they third this those though three through time times to together total two under until up us was
wasn't we were weren't what what's when where whether which while who whose why will with within
without would you your yours

record recorded records recording report reported reports saved entered added stored kept marked
logged dated date dates day days week weeks month months year years earlier previous previously
recent recently current currently history summary details detail data document documents file files
result results value values test tests lab labs laboratory range ranges printed unit units
measured measurement measurements observed different differ differs difference change changed
changes went compared compare comparison comparable missing unknown blank empty incomplete
confirmed verified unverified patient clinician imported source sources reference
medicine medicines medication medications tablet tablets capsule capsules dose doses strength
prescription prescriptions prescribed schedule scheduled reminder reminders taken skipped
condition conditions allergy allergies allergic reaction reactions visit visits appointment
started active

ask asking talk speak discuss question questions doctor doctors pharmacist prescriber professional
decide decision review explain answer answers assess tell know help understand bring app
prove proof association alone side feel feeling hear uncomfortable unpleasant
right person changing reason dl
""".split()
)
# "Metformin caused the change" is a claim; "this does not prove that it caused it" is not.
_ONLY_DENIED = frozenset({"cause", "caused"})
_DENIED = re.compile(r"\b(not|cannot|never|no)\b|n't\b")
# "Do not increase your dose without asking" is what a careful answer says.
_DO_NOT = re.compile(
    r"\b(?:do not|don't|never) (?:stop|start|skip|change|increase|decrease|reduce|double)\b"
)
_OTHER_LETTERS = re.compile(r"[^\W\d_a-z\u00b5\u03bc]")


def foreign_words(draft: str, evidence: str) -> list[str]:
    """Words of the draft that are neither in the evidence nor neutral, in order."""
    known = set(_WORD.findall(evidence.lower().replace("\u2019", "'")))
    body = _CITE.sub(" ", draft).lower().replace("\u2019", "'")
    body = _DO_NOT.sub("do not", body)
    out: list[str] = []
    for sentence in re.split(r"(?<=[.!?;:])\s+|\n+", body):
        denied = bool(_DENIED.search(sentence))
        for w in _WORD.findall(sentence):
            base = w.removesuffix("'s")
            if base in _ONLY_DENIED:
                ok = denied
            else:
                ok = base in NEUTRAL or w in NEUTRAL or base in known or len(base) == 1
            if not ok and base not in out:
                out.append(base)
    return out


def has_other_script(draft: str) -> bool:
    """Hindi, Odia and every other script: letters this check cannot read."""
    return bool(_OTHER_LETTERS.search(draft.lower()))
