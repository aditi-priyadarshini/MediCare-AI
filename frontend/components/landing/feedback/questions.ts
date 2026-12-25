// Wording follows the printed MediCare AI Customer Feedback Form.
// The script behind the Google Sheet checks answers against the same list, so change both together.
type Section = { section: string; items: [question: string, options: string[]][] };

export const SECTIONS: Section[] = [
  { section: "About you", items: [
    ["What is your age group?", ["Below 18", "18–35", "36–55", "Above 55"]],
    ["Who do you mainly use the app for?", ["Myself", "A parent or elder", "A child", "A patient I care for"]],
    ["Which version do you use?", ["Android app", "Website", "Both", "I have only seen a demo"]],
    ["How often do you use it?", ["Daily", "Weekly", "Monthly", "This is my first time"]],
  ] },
  { section: "Ease of use", items: [
    ["How easy was it to sign up and get started?", ["Very easy", "Easy", "Slightly difficult", "Very difficult"]],
    ["How easy is it to find the feature you need?", ["Very easy", "Easy", "Slightly difficult", "Very difficult"]],
    ["How do you find the design and text size?", ["Excellent", "Good", "Average", "Poor"]],
    ["How fast does the app work?", ["Very fast", "Fast", "Sometimes slow", "Often slow"]],
  ] },
  { section: "Features", items: [
    ["Which feature is most useful to you?", ["Medicine reminders", "Drug information", "Health records", "Emergency help"]],
    ["How helpful are the medicine reminders?", ["Very helpful", "Somewhat helpful", "Not helpful", "Not used"]],
    ["How clear is the drug information (side effects, interactions)?", ["Very clear", "Mostly clear", "Confusing", "Not used"]],
    ["How useful are the AI assistant’s answers?", ["Very useful", "Somewhat useful", "Not useful", "Not used"]],
    ["How useful are the diet and fitness suggestions?", ["Very useful", "Somewhat useful", "Not useful", "Not used"]],
    ["How useful is finding nearby hospitals, pharmacies and labs?", ["Very useful", "Somewhat useful", "Not useful", "Not used"]],
    ["Which language would you prefer?", ["English", "Hindi", "Odia", "Other"]],
  ] },
  { section: "Overall experience", items: [
    ["How safe do you feel storing your health data in the app?", ["Very safe", "Fairly safe", "Unsure", "Not safe"]],
    ["Did you face any technical problem?", ["Never", "Rarely", "Sometimes", "Often"]],
    ["What should we improve first?", ["Ease of use", "Speed", "Accuracy of information", "More languages"]],
    ["How satisfied are you with MediCare AI?", ["Very satisfied", "Satisfied", "Neutral", "Dissatisfied"]],
    ["Would you recommend it to others?", ["Definitely", "Probably", "Not sure", "No"]],
  ] },
];

export const QUESTIONS = SECTIONS.flatMap(({ section, items }, s) =>
  items.map(([text, options]) => ({ text, options, section, s })));
