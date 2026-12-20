# Study Helper: user guide

Everything the app can do, view by view. For installing and running it, see [README.md](README.md). For making
study sets with Claude, see [HOW-TO-ASK.md](HOW-TO-ASK.md).

**Contents:** [Home](#home) · [Top bar](#top-bar) · [Learn](#learn) · [Peek drawer](#peek-drawer) · [Map](#map) ·
[Quiz](#quiz) · [Flashcards](#flashcards) · [Duel](#duel) · [Glossary](#glossary) ·
[Download theory](#download-theory-read-on-a-phone) · [Languages](#languages) ·
[University and self-study sets](#university-and-self-study-sets) · [Progress and streaks](#progress-and-streaks) ·
[Keyboard](#keyboard)

---

## Home
The list of your study sets. Each card shows:
- the set type (*university* or *self-study*) and the subject
- for university sets with an exam date: a countdown ("exam in 12 days")
- **Read**: concepts you marked as understood, out of all concepts
- **Mastered**: questions in the flashcard box *Familiar* or higher, out of all questions
- chapters, concepts and questions in the set, and 🔥 how many days in a row you studied this set

Click a card to open the set in **Learn**.

## Top bar
- **Study Helper** goes back to the list of sets; next to it is the open set's title.
- **Tabs**: Learn, Map, Quiz, Flashcards, Duel, Glossary.
- **🔥 days**: your overall streak, days in a row you studied any set.
- **Language switch** and **ⓘ**: only for sets with two languages, see [Languages](#languages).
- **◐**: light / dark mode (remembered in this browser).

## Learn
The theory, one concept per page.

**Sidebar**
- Concepts grouped by chapter (and by section, if the set has sections: click a section to fold it; the count shows
  read / total). Concepts are ordered so that prerequisites come first.
- A green dot marks concepts you marked as understood.
- **Search concepts…** finds a concept by its name in either language or by another name it's known by. Accents
  don't matter (*tacka* finds *tačka*).
- **⬇ Download theory**: see [Download theory](#download-theory-read-on-a-phone).

**A concept page**
- chapter, the term (and its translation), the **definition** in the blue box, then the explanation
- **Formula** and **Steps**, if the concept has them; figures from the slides; tables (e.g. comparisons) where the set has them
- coloured boxes: **Remember for the test** / *Key points* (green), **Example** (grey), **Don't confuse with** (purple,
  with the exact difference), **Exam trap** / *Common mistake* (red), **Source is unclear here** / *Note* (yellow)
- **Builds on** (what to know first) and **Needed for** (what builds on this): click one to open it in the
  [peek drawer](#peek-drawer)
- **Source**: where in the material this comes from
- **Test yourself on this concept**: the set's questions about this concept, answered right there
- **Mark as understood** marks it read and moves to the next concept; ← and → go to the previous / next concept

## Peek drawer
Clicking a concept link (Builds on, Needed for, Don't confuse with, the Glossary, a flashcard box list, …) opens the
concept in a drawer over the page, so you don't lose your place.
- **Esc** or a click outside closes it; following links inside it keeps a trail you can go back through.
- **Open full page** opens the concept in Learn.
- **Show its prerequisites** opens it in the Map with everything it builds on.
- **Mark as understood** works here too.

**Back / Forward** in the browser return you to where you were: the same scroll position, open quiz, flashcard or
map selection.

## Map
The concepts as a graph: arrows point from a concept to what builds on it.
- Pick **All chapters** or one chapter at the top. Understood concepts are green; dashed boxes come from another
  chapter.
- Hover a concept to highlight its connections; click it to keep them highlighted.
- Below the map, **To understand … you need** shows everything the concept builds on, across all chapters.
  - **hide understood** hides what you already know (dashed arrows bridge the gaps)
  - **Learning path** steps through the prerequisites you haven't understood yet, in learning order, ending with the
    concept itself
  - **Open concept** opens it in the peek drawer
- The Map tab reopens the last concept you selected.

## Quiz
**Setup**
- **Chapters** (all / none, or *only &lt;section&gt;*), **question types**, how many (10 / 20 / 40 / all)
- **weakest first**: questions you got wrong or haven't seen come first

**Two ways to play**
- **Start practice**: feedback after every answer, with the explanation.
- **⏱ Exam sprint** (university sets): timed like the real test, using the exam's number of questions and minutes;
  feedback only at the end. Self-study sets have a **⏱ Timed challenge** instead, with minutes you choose.
- **End** stops early and shows the results.

**Question types**: multiple choice, select all that apply, true / false, short answer (typed), put in order.
Short answers are checked leniently: case, accents, punctuation and a small typo don't matter, and the answer may sit
inside a longer sentence. Answers in either language count. Numbers are compared by value: `0.25`, `0,25`, `0.2500`,
`1/4` and `25%` are the same answer, a sensible rounding counts (`0.13` for 0.125), but the sign and every digit matter
(no typo tolerance). In a sentence, the number after the last `=` is taken (`z = 2.1`). If the checker is wrong, press **I was right**.

**Results**: score, time used, **Retry the N I missed**, and a review of each missed question.
**↩ Last results** on the setup page shows them again. Every answer also moves the question's flashcard (see below).

## Flashcards
Spaced repetition with six boxes. Choose **concepts** ("explain in your own words", the back shows the definition and
key points), **questions**, or **both**.

| Box | Meaning | Comes back |
|---|---|---|
| New | not studied yet | — |
| Again soon | new to you, or you missed it last time | after 5 min |
| Learning | known 2 times in a row | after 30 min |
| Familiar | known 3 times in a row | after 12 h |
| Solid | known 4 times in a row | after 2 days |
| Mastered | known 5 times or more in a row | after 5 days |

- Click the card or press **Space** to flip, then grade: **Didn't know** (1) sends it back to *Again soon*,
  **Partly** (2) keeps it where it is, **Knew it** (3) moves it one box up.
- Due cards come first, lowest box first, then new cards. When nothing is due you're "studying ahead".
- Click a box to see its cards (with ✓ / ✗ counts and when each is due) or **Study only these**.
- The **ⓘ** next to the title explains the boxes.

## Duel
A game for concepts that are easy to mix up (the set's "Don't confuse with" pairs). You see a statement about one of
two concepts, with their names hidden, and pick which one it describes (keys **1** / **2**). The answer shows the exact
difference. 12 rounds; right answers in a row build a combo.

## Glossary
All terms of the set, alphabetically: concept terms (click to open them in the peek drawer) and everyday or domain
words from the material that aren't concepts. For two-language sets it has a column per language, so it works as a
small dictionary. Search finds a word in either language.

## Download theory (read on a phone)
**⬇ Download theory** in the Learn sidebar saves the theory as **one HTML file** that works without the app and
without internet.
- Choose the **chapters**, whether to include **figures** (size shown) and the **glossary**, and the **language**
  (two-language sets only; this doesn't change the top-bar setting).
- The file has a contents list, every concept as on the Learn page, and links between concepts. Links to chapters you
  left out are plain text. It follows the phone's dark mode and prints cleanly.
- Copy it to your phone (cable, cloud drive, a message to yourself) and open it in any browser.
- Read-only: no questions, quiz or progress.

## Languages
Each set has a **material** language (the course's: terms, definitions, questions, as on the test) and an
**explanation** language (the one the explanations are written in). They can be any two languages; the app's own
buttons and labels are always English.

When the two differ, the top bar has a switch, e.g. for Serbian material with English explanations:

| Mode | What you see |
|---|---|
| **SR + EN** | Serbian, with the English translation in small purple text under concept names, chapter titles and questions |
| **SR only** | like the real test: no translation lines anywhere (the Glossary keeps both columns) |
| **English** | the set's English translations instead of the Serbian text; anything without a translation stays as written |

Explanations exist only in the explanation language, so they look the same in every mode. Which other parts have
translations depends on the set: the **ⓘ** next to the switch lists what the open set has translated and what it
hasn't. Each set remembers its own mode.

When both languages are the same (e.g. a German course explained in German), there's no switch.

## University and self-study sets
| | University | Self-study |
|---|---|---|
| Made for | a specific exam | learning on your own |
| Home card | exam countdown | no exam |
| Timed mode | **Exam sprint**: the exam's length and time | **Timed challenge**: minutes you choose |
| Box labels | Remember for the test · Exam trap · Source is unclear here | Key points · Common mistake · Note |

## Progress and streaks
- Saved automatically on your computer, one file per set in `progress/`: what you marked as understood, flashcard
  boxes, quiz history, language mode and other choices. Nothing leaves your computer.
- **Streaks** count days in a row you studied (answered a question, graded a card or marked a concept as
  understood): the overall one in the top bar, and one per set on the home cards.
- To start a set over, delete `progress/<set-id>.json`.

## Keyboard
| Where | Keys |
|---|---|
| Quiz | **1–6** or **A–F** pick an option, **Enter** = next |
| Flashcards | **Space** flips, **1 / 2 / 3** grade |
| Duel | **1 / 2** pick, **Enter** = next |
| Peek drawer, dialogs, ⓘ popups | **Esc** closes |
