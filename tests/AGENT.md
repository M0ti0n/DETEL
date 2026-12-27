# For the agent that tests DETEL

You are testing an app for a metal workshop. An operator stands at a laser or plasma cutter with a tablet, often in gloves. He sees which sheets wait, looks at the
NC program, and confirms what is cut. At the press brake another one opens drawings, measures and confirms what is bent. A sheet that is counted twice, a program
turned wrongly or a wrong measure costs steel, time, or a crash of the machine. Read [NAVODILA.md](../NAVODILA.md) (the manual, Slovenian; a glossary is at the end
here) and [docs/PLAN.md](../docs/PLAN.md) (what was decided, and why) before you begin.

## Rules

1. **Do not change the app.** Report only. The owner decides what is fixed. You may correct mistakes in `tests/`; list these apart from the bugs of the app. Never
   weaken a check only to make it pass.
2. **Never test on a server people use**, and never with a real key. Everything here starts its own.
3. **The repository is public.** Nothing real goes into it or into the report: no company or person, no real program, order or drawing, no address, no key.
4. Do not make a build, a release or a tag, and do not push without being asked.
5. **A failed check is a suspicion, not yet a bug.** See for yourself before you call it one. Say how sure you are.

## The order of work

**1. Run everything once.**

```
python3 tests/all.py --build
```

Then run each failed suite again alone. Say which failures come back every time and which do not.

**2. Judge each failure.** Read the check in the suite, the picture, and the source it is about. Repeat it by hand:

```
python3 tests/all.py --app /tmp/detel-under-test --play
```

It prints the address, the people and the folders, and stays on until Ctrl+C. Drive it with your own browser tool, or with Playwright and `lib.py`:

```python
import os, sys; sys.path.insert(0, "tests")
os.environ |= {"DETEL_URL": "http://127.0.0.1:PORT", "SHOTS": "/tmp/shots"}     # as --play printed it
from lib import *; from playwright.sync_api import sync_playwright
import screens
with sync_playwright() as p:
    d = Tablet(browser(p), "tablet", "Operater 1", "abc")          # also: tablet-upright, tablet-app, screen24, pc, laptop, phone
    d.press(d.row("21_1")); d.press(d.btn("begin")); d.shot("begun")  # names of buttons: frontend/src/i18n.ts
    print(d.toast(), screens.look(d))                             # what a person would find wrong on this screen
```

**3. Look at the pictures** in the report, all of `layout` at least for `tablet`, `tablet-upright` and `screen24`. The checks do not see an ugly, crowded or confusing screen. You do.

**4. Do the tests by hand** below.

**5. Other random work:** `SEED=1`, `2`, `3` for `work`, `nc`, `turn`, `tools`, `robot`; then `--long` once.

**6. With the real apps:** the suite `apps` (see [README.md](README.md)).

**7. Look for what the suites do not cover**, and add it to the report, or as a new check.

**8. Write the report.**

## Tests by hand

For each one be the person described. Do not use what you know from the source. Take a picture of every place where you hesitate: a place where you do not know what to
press is a finding, also when nothing is broken.

### A. As it is meant to be used

| | Who | What | It is right when |
|---|---|---|---|
| 1 | A laser operator with 10 years at the machine, tablet, gloves (large buttons) | A whole job: begin, cut, next sheet, one sheet cut three times, a stop in the middle, a bad part, the end of the shift | he never needs more than two presses for what he does fifty times a day, and always sees which sheet lies on the machine |
| 2 | The same, after a breakdown | Finds where the program stopped: *Program NC → Po rezih*, slider, *Koda*, writes it down; a colleague goes on on another tablet | the place to go on is the same on both, and is what the machine's control needs (`#530`, `#529`, or the block) |
| 3 | An operator with a remnant on the table | Turns a program by 90, 180, 270, looks, saves, loads it "at the machine", confirms | he can tell from the picture how the parts will lie, which file to load, and that the original is untouched |
| 4 | A press brake operator, 24" touch screen, drawing on the whole screen | Leafs through ten drawings, measures on five, turns snapping off and on, saves two sizes, deletes one, opens the 3D model, back. Flicks the drawing away quickly and at once presses a button | he never loses his place; the tools stay where his hand expects them; the first press always counts |
| 5 | The same, by thickness | Bends 5 mm from three orders in one go, one piece fewer than cut, takes one confirmation back an hour later | the numbers on the list, on the drawing and in the window agree |
| 6 | A foreman with the viewer's account on the wall screen | Watches an hour of work | he sees who cuts what and for how long without touching anything |
| 7 | An admin on a PC | Sets up DETEL from nothing with only the manual: folders, KOS, GNEZDO, users, a key for SOVA | every wrong step says what to do instead |

### B. As it is not meant to be used

Somebody new, without a word of explanation, in a hurry. He may be wrong as often as he likes; DETEL has to stay right.

| | He | Watch for |
|---|---|---|
| 1 | presses every button on a screen once, without reading, then tries to get back to where he was | screens without a way back; things that were confirmed by it |
| 2 | presses twice, three times, or holds the finger down for two seconds, on every button that confirms something | anything that counts more than once |
| 3 | presses *Izrezano* on the wrong sheet, notices it a minute later, five sheets later, the next day | can he find the way to take it back without the manual? |
| 4 | takes *Naloga*, *Del* and *Naročilo* for menus, types a drawing number into the search for jobs, finds nothing | does DETEL help, or does he think the sheet is missing? |
| 5 | begins measuring, goes to another drawing in the middle, comes back, does not know what is still being measured | leftover points, a tool that is still on, a size that belongs to nothing |
| 6 | measures on a scan, on a view without a scale, across two views, on a drawing with a break | a wrong number without a warning is the worst bug there is here |
| 7 | types `850 mm`, `850,0`, `1:5`, nothing, a letter, into every field for a number | what is taken, what is refused, and whether he is told why |
| 8 | zooms, pushes, turns until nothing is left on the screen; turns the tablet in the middle of it | the way back in one press |
| 9 | opens DETEL in three tabs, on two tablets, with two names; confirms the same sheet everywhere | which one wins, and whether the others notice |
| 10 | walks out of the Wi-Fi with the tablet, goes on pressing, comes back | what was lost without a word, and what was sent late by surprise |
| 11 | has the tablet asleep over the weekend and presses *Izrezano* on Monday | what does the screen show in the first second, and is it true? |
| 12 | is a child, or a cleaning cloth: many fingers at once, all over the screen, for a minute | anything confirmed |
| 13 | makes everything as large, then as small as the settings allow | can he still get back into the settings? |
| 14 | gives his account the name of somebody else, 60 letters, a smiley, HTML | the top row, the history, the reports |
| 15 | copies into the machine's folder a program that is half finished, has the name of a cut one, or is a photograph | the list, and what the operator is told |

### C. The look, on each device

Go through the pictures, or the app itself, on `tablet`, `tablet-upright`, `tablet-app`, `screen24`, `phone`; light and dark; normal and large buttons; menu and tabs; normal and whole screen.

- Is every text inside its button, with some air around it? Are two buttons in a row equally high, and lined up?
- Does anything lie over anything: buttons over the sheet, a message over a button, a window half over a button?
- Is anything cut off, or shortened so that the important part is missing (the end of a drawing number)?
- Do things stay where they are: from sheet to sheet, from drawing to drawing, before and after a press? What lies under the finger after a press: could a second press do something else?
- Is what matters most also what is seen first? From 2 meters?
- Is the same thing called the same everywhere, and in correct Slovenian? DETEL speaks to the user with "ti".

### D. Only the owner can do these

Put them into the report as open, with what exactly to look at: a real tablet with gloves and a pen; the first press after a quick flick over a drawing (Chrome with artificial
fingers swallows it for about two seconds); sizes on the real 24" screen; real drawings from Inventor with *Kotirne črte* off; real programs in the NC view beside the machine's own
picture; **a turned program cut on scrap first**; the Android app; a real shift.

## How to report

For each bug:

```
### <number>. <what goes wrong, in one sentence>
Severity: danger (steel, machine, wrong measure) | data is lost or counted wrong | does not work | looks wrong | small
Who meets it: <intended use, or somebody new>, how often
Where: <screen, device>, <file and line in the source, when known>
Steps: <so that somebody else can repeat it>
Expected / what happens:
Proof: <the check and its output, a picture, or the server's log>
Sure: seen by hand | only by the test
Also in: <SOVA or GNEZDO, when the code is shared: see CLAUDE.md>
```

The worst first. After the bugs:

1. **Hard to use, but not broken:** where the new person hesitated, with the picture and one idea.
2. **Mistakes in the tests** that you corrected.
3. **What was run:** which suites to their end, which not and why, the seeds, the version and commit, how long.
4. **What was not tested**, and why.

## What it found when it was written

On DETEL 0.3.3 (e03e692). Nothing of this was corrected then. Look first whether it still is so.

Seen while the suites were tried out; none of it was followed to its end by hand, so judge it yourself.

| | What | Suite |
|---|---|---|
| **danger** | **3D:** an edge seen straight on (from above, from the front) lies exactly over the edge behind it, and the tap can take the one behind: hole to edge says 31.05 instead of 30, a width of 254 says 255.27. `step/`, `View3d.tsx`; SOVA has the same code | `model` |
| **danger, rare** | **Turning:** a placement written with a variable (`G980 S102 X#5+250 Y250`) is not refused. The new file has X twice in that line. `Turn.cs`, `Words`; look at GNEZDO's NC View too | `turn` |
| wrong | **GNEZDO:** any answer 200 counts as "told", also a web page or nothing (a proxy or another program at that address). The sheet is then never marked there. `Gnezdo.cs` | `away` |
| looks wrong | NC view: *Koda* covers the four zoom buttons, on every device | `layout` |
| looks wrong | NC view: the row of buttons wraps and lies over the first parts (tablet with *Povečava* 125 %, phone; *Na stroju naloži …* on the tablet too) | `layout` |
| looks wrong | "Ni povezave s strežnikom" covers the title and half of the list's button | `layout` |
| looks wrong | Upright tablet: the window for the scale covers the buttons below it by half | `layout` |
| looks wrong | 1280 x 720: *Briši* is below the edge, the tools have to be scrolled. The tools move by 5 px when the line below them grows | `layout` |
| looks wrong | Machine names over 20 letters stick out of their button by 5 px | `layout` |
| looks wrong | *Povečava* 160 % on a 10" tablet: buttons lie on each other, *Po kosih* cannot be pressed | `layout` |
| looks wrong | *Povečava* 60 % on 24": *Mera X/Y* and *Pomožna črta* are wider than their buttons | `layout` |
| small | Phone: the zoom buttons lie over the 3D model and over the sheet; the names of the two buttons in the top row are missing for screen readers | `model`, `layout` |
| small | Scale: `1e999` is taken and gives 1:Infinity | `tools` |
| small | Dark: *Začni rez* has a contrast of 4.4 instead of 4.5; the check mark in *Lovljenje* 1.9 | `layout` |

Everything else passed, `apps` with the real KOS 2.23, GNEZDO's test build of 2026-12-25 and SOVA too. To see that the suites find something, bugs were planted in a copy: parts
0.2 mm off after turning, a wrong place to go on, a second press that counts, pieces confirmed over somebody else's, a text wider than its button, tools that jump. All six were found.

## Glossary

| | |
|---|---|
| naloga, tabla | a job, a sheet of it (`21_1` = job 21, sheet 1) |
| razpored | the nest: how the parts lie on the sheet |
| začni rez, izrezano, odloži | begin cutting, is cut, put aside |
| slab kos, ponovni razrez | an unusable part, cutting it again |
| ostanek, odpadek | the remnant that is kept, the waste |
| krivljenje, upognjeno | bending, is bent |
| naročilo, sklop, risba, pozicija | order, section of a machine, drawing, position |
| mera, kot, lok, merilo | a dimension, an angle, an arc, the scale |
| lovljenje | snapping |
| plošča, pločevina, debelina | plate, sheet metal, thickness |
