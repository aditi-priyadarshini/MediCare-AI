"""What official US medicine labels say about each other, as quoted passages.

The labels come from openFDA (public domain) through app/scripts/import_labels.py. A program can
find where one label names another medicine; it cannot judge what that means. So:

- the passage is quoted, never rewritten, and the label it came from is named with its date;
- severity stays "unknown", except where the label's own Contraindications section says
  "contraindicated" about that medicine or its class;
- a label may also say that there is no interaction: the quote shows that too;
- no passage found is "no matching record", never "safe".
"""

import re
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from functools import lru_cache

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.medications.models import Medicine
from app.safety.models import (
    ActiveIngredient,
    IngredientEffect,
    MedicineIngredient,
    ReferenceSource,
    SafetyRule,
)

SOURCE_PREFIX = "US FDA label: "
DEMO_LICENCE = "Synthetic demo data"
GUIDANCE = (
    "This is quoted from the US label and has not been judged for you. Show it to your pharmacist "
    "or prescriber before you change anything."
)
SECTIONS = {
    "contraindications": "Contraindications",
    "boxed_warning": "Boxed warning",
    "drug_interactions": "Drug interactions",
    "ask_doctor_or_pharmacist": "Ask a doctor or pharmacist before use",
}
# How a label may name a group. The key is the class word stored with the ingredient.
CLASS_WORDS = {
    "nsaid": r"NSAIDs?|non-?steroidal anti-?inflammatory",
    "statin": r"statins?|HMG-?CoA reductase inhibitors?",
    "macrolide": r"macrolides?(?! immunosuppress)",
    "penicillin": r"penicillins?",
    "cephalosporin": r"cephalosporins?",
    "fluoroquinolone": r"(?:fluoro)?quinolones?",
    "tetracycline": r"tetracyclines?",
    "sulfonamide": r"sulfonamides?",
    "azole antifungal": r"azole antifungals?|azole antimycotics?",
    "ace inhibitor": r"ACE inhibitors?|angiotensin[- ]converting enzyme inhibitors?",
    "angiotensin receptor blocker": (
        r"ARBs?|angiotensin (?:II |2 )?(?:receptor )?(?:blockers?|antagonists?)"
    ),
    "beta blocker": r"beta[- ]?(?:adrenergic )?(?:receptor )?block(?:ers?|ing agents?)",
    "calcium channel blocker": r"calcium channel blockers?",
    "thiazide": r"thiazides?(?: diuretics?)?|diuretics?",
    "loop diuretic": r"loop diuretics?|diuretics?",
    "potassium-sparing diuretic": r"potassium[- ]sparing diuretics?|diuretics?",
    "nitrate": r"(?:organic )?nitrates?",
    "pde5 inhibitor": r"PDE-?5 inhibitors?|phosphodiesterase(?:[- ]type)?[- ]?5 inhibitors?",
    "ssri": r"SSRIs?|selective serotonin reuptake inhibitors?|serotonergic drugs?",
    "snri": r"SNRIs?|serotonin (?:and )?norepinephrine reuptake inhibitors?|serotonergic drugs?",
    "tricyclic antidepressant": r"TCAs?|tricyclic antidepressants?|tricyclics",
    "benzodiazepine": r"benzodiazepines?|CNS depressants?",
    "opioid": r"opioids?|CNS depressants?",
    "anticoagulant": r"(?<!coumarin-type )(?<!coumarin )anticoagulants?|blood thinn(?:er|ing)s?",
    "antiplatelet": r"anti-?platelet (?:agents?|drugs?)",
    "corticosteroid": r"(?:gluco)?corticosteroids?|steroid drugs?",
    "sulfonylurea": r"sulfonylureas?",
    "proton pump inhibitor": r"PPIs?|proton pump inhibitors?",
    "antacid": r"antacids?",
    "antihistamine": r"antihistamines?",
    "anticonvulsant": r"anticonvulsants?|antiepileptic drugs?",
}  # fmt: skip
FOODS = {
    "grapefruit": r"grapefruit",
    "alcohol": r"(?<!benzyl )(?<!cetyl )(?<!stearyl )(?<!cetostearyl )alcohol|ethanol",
}
CONDITIONS = {
    "pregnancy": r"pregnan(?:cy|t)|fetal toxicity",
    "kidney": r"(?:renal|kidney) (?:impairment|disease|failure|insufficiency|dysfunction)|anuria",
    "liver": r"(?:hepatic|liver) (?:impairment|disease|failure|dysfunction)|cirrhosis",
    "asthma": r"asthma",
    "heart failure": r"heart failure",
    "ulcer": r"(?:peptic|gastric|stomach) ulcers?|ulceration",
    "glaucoma": r"glaucoma",
    "epilepsy": r"epilepsy|seizures?|convulsive disorders?",
    "bleeding": r"active (?:pathological )?bleeding|hemorrhag\w+|bleeding disorders?",
    "myasthenia gravis": r"myasthenia gravis",
}

# Other words that mean exactly this medicine.
ALSO = {"Warfarin": r"|coumarin(?:-type)? (?:anticoagulants?|derivatives?)"}

# name in India | name on US labels (blank: the same) | class word
_TABLE = """
Paracetamol|acetaminophen|
Ibuprofen||nsaid
Diclofenac||nsaid
Naproxen||nsaid
Meloxicam||nsaid
Etodolac||nsaid
Ketorolac||nsaid
Indomethacin||nsaid
Celecoxib||nsaid
Aspirin||nsaid
Tramadol||opioid
Codeine||opioid
Morphine||opioid
Tapentadol||opioid
Pregabalin||anticonvulsant
Gabapentin||anticonvulsant
Amoxicillin||penicillin
Ampicillin||penicillin
Cefixime||cephalosporin
Cefuroxime||cephalosporin
Cefpodoxime||cephalosporin
Cephalexin||cephalosporin
Azithromycin||macrolide
Clarithromycin||macrolide
Erythromycin||macrolide
Ciprofloxacin||fluoroquinolone
Levofloxacin||fluoroquinolone
Ofloxacin||fluoroquinolone
Moxifloxacin||fluoroquinolone
Doxycycline||tetracycline
Minocycline||tetracycline
Metronidazole||
Tinidazole||
Nitrofurantoin||
Linezolid||
Clindamycin||
Rifampicin|rifampin|
Isoniazid||
Pyrazinamide||
Ethambutol||
Fluconazole||azole antifungal
Itraconazole||azole antifungal
Ketoconazole||azole antifungal
Terbinafine||
Aciclovir|acyclovir|
Valaciclovir|valacyclovir|
Hydroxychloroquine||
Ivermectin||
Albendazole||
Amlodipine||calcium channel blocker
Nifedipine||calcium channel blocker
Diltiazem||calcium channel blocker
Verapamil||calcium channel blocker
Telmisartan||angiotensin receptor blocker
Losartan||angiotensin receptor blocker
Olmesartan||angiotensin receptor blocker
Valsartan||angiotensin receptor blocker
Candesartan||angiotensin receptor blocker
Ramipril||ace inhibitor
Enalapril||ace inhibitor
Lisinopril||ace inhibitor
Perindopril||ace inhibitor
Metoprolol||beta blocker
Atenolol||beta blocker
Bisoprolol||beta blocker
Carvedilol||beta blocker
Nebivolol||beta blocker
Propranolol||beta blocker
Hydrochlorothiazide||thiazide
Chlorthalidone||thiazide
Furosemide||loop diuretic
Torsemide||loop diuretic
Spironolactone||potassium-sparing diuretic
Digoxin||
Amiodarone||
Ivabradine||
Ranolazine||
Isosorbide mononitrate||nitrate
Isosorbide dinitrate||nitrate
Nitroglycerin||nitrate
Atorvastatin||statin
Rosuvastatin||statin
Simvastatin||statin
Pravastatin||statin
Fenofibrate||
Ezetimibe||
Warfarin||anticoagulant
Apixaban||anticoagulant
Rivaroxaban||anticoagulant
Dabigatran||anticoagulant
Clopidogrel||antiplatelet
Prasugrel||antiplatelet
Ticagrelor||antiplatelet
Metformin||
Glimepiride||sulfonylurea
Glipizide||sulfonylurea
Pioglitazone||
Sitagliptin||
Linagliptin||
Dapagliflozin||
Empagliflozin||
Levothyroxine||
Methimazole||
Prednisolone||corticosteroid
Prednisone||corticosteroid
Methylprednisolone||corticosteroid
Dexamethasone||corticosteroid
Omeprazole||proton pump inhibitor
Pantoprazole||proton pump inhibitor
Esomeprazole||proton pump inhibitor
Rabeprazole||proton pump inhibitor
Lansoprazole||proton pump inhibitor
Famotidine||
Ondansetron||
Metoclopramide||
Loperamide||
Salbutamol|albuterol|
Montelukast||
Theophylline||
Cetirizine||antihistamine
Levocetirizine||antihistamine
Fexofenadine||antihistamine
Loratadine||antihistamine
Hydroxyzine||antihistamine
Diphenhydramine||antihistamine
Fluoxetine||ssri
Sertraline||ssri
Escitalopram||ssri
Citalopram||ssri
Paroxetine||ssri
Venlafaxine||snri
Duloxetine||snri
Amitriptyline||tricyclic antidepressant
Nortriptyline||tricyclic antidepressant
Mirtazapine||
Bupropion||
Alprazolam||benzodiazepine
Clonazepam||benzodiazepine
Lorazepam||benzodiazepine
Diazepam||benzodiazepine
Zolpidem||
Quetiapine||
Olanzapine||
Risperidone||
Aripiprazole||
Haloperidol||
Lithium||
Carbamazepine||anticonvulsant
Phenytoin||anticonvulsant
Levetiracetam||anticonvulsant
Lamotrigine||anticonvulsant
Topiramate||anticonvulsant
Sumatriptan||
Donepezil||
Sildenafil||pde5 inhibitor
Tadalafil||pde5 inhibitor
Tamsulosin||
Finasteride||
Methotrexate||
Azathioprine||
Allopurinol||
Febuxostat||
Colchicine||
Baclofen||
Tizanidine||
Tamoxifen||
Letrozole||
"""


@dataclass(frozen=True)
class Known:
    name: str
    us: str
    drug_class: str | None

    @property
    def words(self) -> str:
        """Pattern for this medicine by name (either one), without its class."""
        # The first word is enough to recognise "isosorbide mononitrate", not to tell it from the
        # dinitrate: both words are needed there.
        names = "|".join(re.escape(w) for w in dict.fromkeys((self.us, self.name.lower())))
        return names + ALSO.get(self.name, "")


KNOWN = tuple(
    Known(name, us or name.lower(), cls or None)
    for name, us, cls in (line.split("|") for line in _TABLE.strip().splitlines())
)


@dataclass(frozen=True)
class Label:
    set_id: str
    dated: date
    sections: dict[str, str]


@dataclass(frozen=True)
class Passage:
    section: str
    quote: str
    contraindicated: bool = False


def pick(results: list[dict], us_name: str) -> Label | None:
    """The newest label for this medicine alone (a combination speaks for its other parts too)."""
    fits = []
    for r in results:
        names = r.get("openfda", {}).get("substance_name", [])
        if len(names) != 1 or not names[0].lower().startswith(us_name):
            continue
        sections = {
            k: " ".join(" ".join(r[k]).split()) for k in SECTIONS if isinstance(r.get(k), list)
        }
        if sections:
            dated = datetime.strptime(r["effective_time"], "%Y%m%d").date()
            fits.append(Label(r["set_id"], dated, sections))
    # A label with an interactions section says more than one without.
    return max(fits, key=lambda x: ("drug_interactions" in x.sections, x.dated), default=None)


# A sentence ends at a full stop, a bullet, or the number of the next section ("7.2 Lithium").
_SENTENCE = re.compile(r"(?<=[a-z0-9)\]][.;])\s+(?=[A-Z•])|\s*•\s*|\s+\d{1,2}\.\d{1,2}\s+(?=[A-Z])")
_ACTION = re.compile(
    r"\b(avoid|monitor|contraindicated|increas\w+|decreas\w+|reduc\w+|risk|caution|adjust\w*|"
    r"toxicity|bleeding|hypotension|not recommended|no clinically|did not|failed to)\b",
    re.I,
)
# Cross-references: "( 7.4 , 7.5 )" first, then "[see Warnings and Precautions ]" around them.
_NUMBERS = re.compile(r"\s*\(\s*\d[\d.,\s]*\)")
_SEE = re.compile(r"\s*[\[(]\s*see\b[^\])]*[\])]", re.I)
_TITLE = re.compile(r"^\d+ [A-Z][A-Z ]+[A-Z]\s+(?=[A-Z])")  # "7 DRUG INTERACTIONS Warfarin ..."
# Words that say both medicines are taken, and words that show the sentence is about something else.
_TOGETHER = re.compile(
    r"concomitant|co-?administ|combination|receiving|taking|treated with|patients using|"
    r"\buse (?:of|with)\b|contraindicated with",
    re.I,
)
_NOT_ABOUT_BOTH = re.compile(
    r"for whom|discontinu|for information about|hypersensitiv|allerg|anaphyla", re.I
)
_ONLY_SOME = re.compile(r"^\W*(?:\([^)]*\)\s*)?(?:\(|such as|that are|e\.g|including)", re.I)
_ALLERGY = re.compile(r"hypersensitiv|allerg|anaphyla|asthma|urticaria", re.I)
MAX_QUOTE = 420


def _window(sentence: str, start: int, end: int) -> str:
    """At most MAX_QUOTE characters around the mention, cut between words, with the cuts shown."""
    if len(sentence) <= MAX_QUOTE:
        return sentence
    a = max(0, start - MAX_QUOTE // 2)
    b = min(len(sentence), max(end, a + MAX_QUOTE))
    if a:
        a = sentence.find(" ", a, start) + 1 or start
    if b < len(sentence):
        b = max(sentence.rfind(" ", end, b), end)
    return ("… " if a else "") + sentence[a:b].strip() + (" …" if b < len(sentence) else "")


def _plain(text: str) -> str:
    text = _SEE.sub("", _NUMBERS.sub("", text))
    return _TITLE.sub("", re.sub(r"\s+([.,;])", r"\1", text))


# Each label is compared with every other medicine: read its text and build each pattern once.
@lru_cache(maxsize=1024)
def _sentences(text: str) -> tuple[str, ...]:
    return tuple(x.strip() for x in _SENTENCE.split(_plain(text)))


@lru_cache(maxsize=1024)
def _mention(pattern: str) -> re.Pattern[str]:
    return re.compile(rf"(?<![\w-])(?:{pattern})(?![\w-])", re.I)


def _is_table(text: str) -> bool:
    cells = len(re.findall(r"\d+%|\bNA\b", text))
    return cells >= 6


def find_passage(
    label: Label,
    pattern: str,
    sections: Iterable[str] = SECTIONS,
    *,
    by_class: bool = False,
    drug: bool = False,
) -> Passage | None:
    """`drug`: the pattern is a medicine (or, `by_class`, its class), not a food or a condition.
    The most telling sentence that names `pattern`, looking at the strongest section first."""
    mention = _mention(pattern)
    best: tuple[float, Passage] | None = None
    for rank, key in enumerate(sections):
        for sentence in _sentences(label.sections.get(key, "")):
            hit = mention.search(sentence)
            if not hit:
                continue
            near = sentence[max(0, hit.start() - 160) : hit.end() + 160]
            if _is_table(near):
                quote = "(named in a table of measured interactions)"
                score = 0.0
            else:
                if key != "drug_interactions" and drug and _ALLERGY.search(near):
                    # "Allergic reactions after aspirin" is about allergy, not about taking both.
                    # Long lists hold both kinds: then the words next to the medicine decide.
                    close = sentence[max(0, hit.start() - 60) : hit.end() + 60]
                    if _ALLERGY.search(close) or not _TOGETHER.search(near):
                        continue
                quote = _window(sentence, *hit.span())
                score = 2.0 if _ACTION.search(near) else 1.0
                score += 0.5 if len(sentence) >= 45 else 0.0
            # "statins that are ... (lovastatin or simvastatin)" does not ban every statin, and
            # "strong inhibitors (macrolide antibiotics)" names a class only as an example.
            before = sentence[: hit.start()]
            example = before.count("(") > before.count(")")
            banned = (
                key == "contraindications"
                and bool(re.search(r"\bcontraindicated\b", sentence, re.I))
                and bool(_TOGETHER.search(near))
                and not _NOT_ABOUT_BOTH.search(near)
                and not _ONLY_SOME.match(sentence[hit.end() :])
                and not (example and by_class)
            )
            score += 3.0 if banned else 0.0
            score -= (
                1.0
                if re.search(r"see full prescribing|for information about", sentence, re.I)
                else 0.0
            )
            score -= rank / 100
            if best is None or score > best[0]:
                best = (score, Passage(key, quote, banned))
    return best[1] if best else None


def statement(subject: str, passage: Passage, other: str) -> str:
    where = SECTIONS[passage.section]
    if passage.quote.startswith("("):
        return f"The US label of {subject} lists {other} in a table of measured interactions."
    return f"The US label of {subject} says under “{where}”: “{passage.quote}”"


def pair_passage(label: Label, me: Known, other: Known) -> Passage | None:
    """By name first; by class only when the name is not there. Two medicines of one class are
    not compared by class: every label speaks of its own class."""
    found = find_passage(label, other.words, drug=True)
    if other.drug_class and other.drug_class != me.drug_class:
        by_class = find_passage(label, CLASS_WORDS[other.drug_class], drug=True, by_class=True)
        if by_class and (found is None or (by_class.contraindicated and not found.contraindicated)):
            return by_class
    return found


# --------------------------------------------------------------------------------- storing
def _ingredients(db: Session, sources: dict[str, ReferenceSource]) -> dict[str, ActiveIngredient]:
    out = {}
    for k in KNOWN:
        source = sources.get(k.name)
        row = db.scalar(
            select(ActiveIngredient).where(ActiveIngredient.normalized_name == k.name.lower())
        )
        if row is None and source is None:
            continue
        if row is None:
            row = ActiveIngredient(
                name=k.name, normalized_name=k.name.lower(), source_id=source.id, allergy_terms=[]
            )
            db.add(row)
        elif source is not None:
            row.source_id = source.id
        row.drug_class = k.drug_class or row.drug_class
        out[k.name] = row
    db.flush()
    return out


def _catalogue(db: Session, rows: dict[str, ActiveIngredient]) -> None:
    """Every known ingredient can be picked as a medicine, and is mapped to itself."""
    for name, ingredient in rows.items():
        medicines = db.scalars(select(Medicine).where(Medicine.name == name)).all()
        if not medicines:
            medicines = [Medicine(id=uuid.uuid4(), name=name, source="seed")]
            db.add_all(medicines)
            db.flush()
        for m in medicines:
            mapped = select(MedicineIngredient).where(MedicineIngredient.medicine_id == m.id)
            if db.scalar(mapped.limit(1)) is None:
                db.add(MedicineIngredient(medicine_id=m.id, ingredient_id=ingredient.id))


def _source(db: Session, k: Known, label: Label) -> ReferenceSource:
    name, version = SOURCE_PREFIX + k.name, label.dated.isoformat()
    found = db.scalar(
        select(ReferenceSource).where(
            ReferenceSource.name == name, ReferenceSource.version == version
        )
    )
    if found:
        return found
    found = ReferenceSource(
        name=name,
        version=version,
        publisher="US Food and Drug Administration (openFDA)",
        url=f"https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid={label.set_id}",
        licence="Public domain (CC0 1.0)",
        jurisdiction="US",
        reviewed_at=label.dated,
    )
    db.add(found)
    db.flush()
    return found


def store(db: Session, labels: dict[str, Label], now: datetime | None = None) -> dict[str, int]:
    """Replaces every passage taken from labels, and retires the made-up demonstration rules.
    Rules that a person entered are never touched. The caller commits."""
    now = now or datetime.now(UTC)
    known = {k.name: k for k in KNOWN}
    sources = {n: _source(db, known[n], label) for n, label in labels.items()}
    rows = _ingredients(db, sources)
    _catalogue(db, rows)

    replaced = select(ReferenceSource.id).where(
        ReferenceSource.name.startswith(SOURCE_PREFIX, autoescape=True)
        | (ReferenceSource.licence == DEMO_LICENCE)
    )
    for model in (SafetyRule, IngredientEffect):
        db.execute(
            update(model)
            .where(model.source_id.in_(replaced), model.status == "active")
            .values(status="retired", retired_at=now)
        )

    count = {"drug_drug": 0, "drug_food": 0, "drug_condition": 0}
    for name, label in labels.items():
        me, source = known[name], sources[name]

        def add(kind, passage, other, *, me=me, source=source, label=label, **counterpart):
            fields = {"ingredient_id": rows[me.name].id} | counterpart
            db.add(
                SafetyRule(
                    kind=kind,
                    severity="contraindicated"
                    if passage.contraindicated and kind == "drug_drug"
                    else "unknown",
                    description=statement(me.name, passage, other),
                    guidance=GUIDANCE,
                    source_id=source.id,
                    source_version=source.version,
                    reviewed_at=label.dated,
                    jurisdiction="US",
                    status="active",
                    **fields,
                )
            )
            count[kind] += 1

        for other in KNOWN:
            if other.name == name or other.name not in rows:
                continue
            if passage := pair_passage(label, me, other):
                a, b = sorted((rows[name].id, rows[other.name].id))
                add("drug_drug", passage, other.name, ingredient_id=a, counterpart_ingredient_id=b)
        for term, pattern in FOODS.items():
            if passage := find_passage(label, pattern):
                add("drug_food", passage, term, counterpart_term=term)
        for term, pattern in CONDITIONS.items():
            if passage := find_passage(label, pattern, ("contraindications", "boxed_warning")):
                add("drug_condition", passage, term, counterpart_term=term)
    db.flush()
    return count
