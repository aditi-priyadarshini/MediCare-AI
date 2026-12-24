import { Phone } from "@/components/landing/PhoneScreens";

const STEPS = [
  ["8:00 am", "A nudge when it is time", "Tap Taken or Skip. Nothing is marked as taken until you say so."],
  ["2:00 pm", "Check them together", "Your medicines against each other, your allergies and your conditions. Every note names its source, and \"no match\" never means safe."],
  ["4:00 pm", "See where your results are heading", "Add a lab report and its values line up with the earlier ones, next to the range printed on your own report."],
  ["6:00 pm", "A private link for your doctor", "Only the sections you pick. It expires by itself, and you can end it sooner."],
  ["9:00 pm", "The day, done", "One look tells you what was taken and what was not. And a warning comes before a pack runs out."],
] as const;

/** One day in five steps. A plain list until landing-motion.ts turns it into the scroll story. */
export function DayStory() {
  return (
    <section className="story" id="day" aria-label="A day with MediCare AI">
      <div className="stage">
        <div className="skies" aria-hidden="true"><i /><i /><i /><i /><i /><b className="stars" /><b className="sun" /><b className="moon" /><u /></div>
        <ol className="steps">
          {STEPS.map(([time, title, text]) => <li key={time}><time>{time}</time><h2>{title}</h2><p>{text}</p></li>)}
        </ol>
        <Phone />
      </div>
    </section>
  );
}
