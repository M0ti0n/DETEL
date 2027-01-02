# Changes

## Next build

- **The codes of a machine are in a file, not in DETEL.** *Stroji in mape → Uredi → Krmilnik*: import GNEZDO's machine file (`.gnezdo-machine.zip`), the same one that carries the postprocessor. It says how
  the programs of that machine are written and whether DETEL may turn them or take one part out. The usual laser and plasma stay built in: nothing has to be imported, and their programs are the same as
  before. With *Drug krmilnik* DETEL only shows programs, and has no *Zavrti* and *Samo ta kos*
- **Every new program is checked before it is saved.** DETEL reads it again and compares each cut with the original. If one is not the same, nothing is saved

## DETEL 1.1.0 · 2027-01-02

- **One part of a laser program as a program of its own.** In *Program NC* tap a part and press *Samo ta kos*: DETEL saves a new program with only that part, at 0,0, with its marking, holes
  and leads as they were (`21_1_K3.CNC`). It can be turned by 90°, 180° or 270° to fit a remnant. The original is not changed. The new program is a sheet of its own in the list. When it is
  cut and that part was reported as bad, the report is closed and the piece counts once. Tracing and pre-piercing stay as on the sheet; a part that shared its pierce with a neighbor pierces for itself. A bad part under *Slabi* has the same button. AI agents see it as `one_part_of`
- **A sheet of two programs (`21_1A`, `21_1B`) is one sheet.** GNEZDO writes a pre-pierced sheet so when some parts are cut first by hand. Before, DETEL showed them as two jobs, without the order and
  the layout, and a part with cuts in both programs counted twice. Now both are under their job, every part counts once, and after A DETEL opens B. They can no longer be turned:
  each would turn around its own parts, and they would not fit together any more
- **Under *Slabi*, *Pokaži tablo* opens the sheet.** Before, it only said *Ni tabel*. A sheet that is open stays open when *Slabi* is chosen
- On an upright tablet the message with *Razveljavi* is on the top bar, where it covers no button. On a phone in full screen *Odpri risbo* no longer lies over the slider
- After saving a program DETEL opens it also when the list was being read again at that moment

## DETEL 1.0.0 · 2027-01-02

- **An order that began as an offer in KOS.** What was nested, cut and bent under the number of the offer now belongs to the order: in the lists, at the press brake, in the folder with the
  drawings and for AI agents. Before, the order showed nothing cut. The search finds it by both numbers, and the number of the
  offer is shown beside that of the order. Other apps and AI agents get it as `offer_no`. A name behind the number of GNEZDO's project (*N26-0901 STROJ*) no longer matters, for orders too. Needs KOS 2.25 or newer
- **The chosen material stays.** When the last sheet of it is cut, DETEL says that there are none left. Before, it went back to all materials and opened a sheet of another one
- On the laser and the plasma S355JR is now among S355, as at the press brake; beside the sheet it says exactly what it is
- **Another tool can be chosen while a note or the scale is asked for.** Before, it looked chosen but did nothing until *Prekliči*. A note that was already typed is kept
- On a phone the message with *Razveljavi* is on the top bar, where it covers no button. On larger screens it is there while a small window (note, scale, *Lovljenje*) is open over the drawing
- SOVA can read what is bent (`GET /api/v1/bending`, the same key)

## DETEL 0.3.8 · 2027-01-02

- **Measuring: more views with a piece left out are recognized.** An Inventor view drawn with a break is now known by its break marks too, not only by a dimension that says
  more than is drawn. Before, a view without such a dimension could be measured too short with no warning
- A tablet that confirms only on its own machine says so (*Ta tablica potrjuje samo na stroju …*) instead of *Samo ogled*, which looked as if the person had no rights. The two choices in
  *Ta naprava → Potrjevanje dela* are clearer too
- The list shows beside a sheet when it also has a turned program (*↻ 90°*); yellow when that one was made from an older program
- **The sheets of a machine by material.** Beside *Naloga*, *Del* and *Naročilo* there is now *Material*: the list is grouped by material and thickness, and two menus show only one
  material, only one thickness, or both. The press brake has the same two menus instead of one long list of all combinations. A search for 1,5 no longer finds 15 mm

## DETEL 0.3.7 · 2026-12-29

- **Who sees a machine.** In *Stroji in mape*, at each machine: everyone, or only the chosen people. The others do not have its button on the left and cannot confirm anything on it.
  What is cut there still counts at the press brake, and a bad part can still be reported. Admins always see all machines. Until something is chosen, everyone sees everything, as before

## DETEL 0.3.6 · 2026-12-29

- **Search over the whole file server with SOKOL.** When an admin connects it (*Povezave → SOKOL*, only its address, no key), its icon is on the left below the machines. It finds DWG,
  DXF and PDF by number, name or folder. A long press or a right click on a file, then *Odpri*, opens it in the same canvas, with the same measuring tools, as the drawings at the press
  brake. It belongs to no job, so nothing can be confirmed there and its measures are not saved. SOKOL may be on another server, also a Windows one. Tested with SOKOL 0.3.0 on Linux
- What DETEL can open is what its own server can read. The orders folder is found in SOKOL's list by itself; for the rest an admin connects the folder read-only and writes its path beside it
- On the whole screen a finger only moves the drawing, also when it is dragged to the edge. Only the arrows beside its name change to the next or the previous one
- 3D: a long press (or a right click) on a part in the list below offers **Izoliraj**, which shows only that part, and *Odpri risbo*. The button for the chosen part has the same name
- A button pressed right after a quick drag of the drawing, the sheet or the model did nothing the first time
- **Tabs and menus with the files and sheets of a drawing** are beside its name when there is room (PC, 24" screen, the whole screen), otherwise beside the magnifying glass. Tabs no longer
  take a row of their own from the drawing, except on a phone and over the whole screen of an upright tablet
- The text on the buttons of a pop-up window is centered
- A swipe sideways over the picture could be taken by the browser as "back" and leave DETEL. Not any more
- A window that comes while a finger is still down no longer closes when the finger is lifted

## DETEL 0.3.5 · 2026-12-28

- **App icon in the top bar is 36 px** (was 42), the same size in all the apps of the family
- **The top bar is 54 px high** (was 58), so the drawing and the sheet get 4 px more. Its buttons are as big as before

## DETEL 0.3.4 · 2026-12-28

- A test harness for the whole app, and instructions for the agent that runs it: `python3 tests/all.py`, [tests/README.md](tests/README.md), [tests/AGENT.md](tests/AGENT.md). What it found is corrected here.
- New pictures for *Laser* (cutting head with a thin beam), *Plazma* (torch with its arc) and *Krivljenje* (the knife over the sheet in the die)
- **3D: right measures seen straight on.** Edges that lie exactly behind each other: the one in front is taken. Before, the one behind could be, and 30 mm between a hole and an edge became 31.05
- **Turning refuses a placement with a variable** (`X#5+250`), as GNEZDO does. Before, X was written twice in that line
- A program with tens of thousands of lines no longer freezes the page: it is read beside it, and faster
- GNEZDO counts as told only when GNEZDO itself has answered, not a web page or an empty answer at its address
- *Prava mera* also takes `850 mm`, and says why it does not take something
- *Koda* no longer lies over the zoom buttons; on an upright tablet it is below the sheet. The sheet lies free below the buttons, however many rows they take
- On a tablet with little height the tools are in two columns, so that *Briši* is always there and nothing moves
- *Ni povezave s strežnikom* is in the top bar, and messages lie above the buttons, not on them
- Long machine names and drawing numbers stay in their buttons; *Povečava* stops where there would be no room left for the drawing; better contrast in the dark; on a phone the zoom buttons lie below the sheet

## DETEL 0.3.3 · 2026-12-27

- **The whole screen for the drawing**, the 3D model or the sheet: a new button hides everything else. What an operator needs floats over it: the drawing before and after, confirming,
  zoom, and the tools, which fold into one button. It stays on from drawing to drawing and after a restart
- **Files and sheets of a drawing as tabs** instead of in a menu: *Nastavitve → Ta naprava → Datoteke in listi risbe*
- A drawing that was whole in sight stays whole when the list is hidden or the tablet is turned
- **Sizes follow the screen.** On a 24" screen buttons are now about two thirds of their size on a 10" tablet and text four fifths, so that much more of the drawing is seen.
  DETEL recognizes a big screen by its resolution; in *Nastavitve → Ta naprava* its inches can be chosen, and a zoom. A 10" tablet stays as it was
- With little room, titles get shorter and buttons go to a second line, instead of words broken in two
- Drawings: **Mera X/Y** measures along X or Y only, as DIMLINEAR in AutoCAD: two points, then the place of the dimension (above or below: X, beside: Y).
  **Mera** stays the shortest distance
- Drawings: **Lovljenje** chooses what a point snaps to: ends, middles, centers, crossings, onto a line, aid lines, dimension lines. Dimension lines are off at first.
  In drawings of other programs and in PDFs they are recognized by their arrowheads
- Drawings: **Briši** deletes a measurement, an aid line or a note with a tap; a saved one, which everybody sees, with two. *Razveljavi* brings the last unsaved one back
- Drawings: **Lok** measures the length along an arc, as *Arc L* in GNEZDO's Import 2D, in the scale of its view. For a full circle it says the circumference
- **3D models**, now with the same reader as SOVA:
  - Only sheet metal shows a thickness. Before, a pipe showed its length and a bolt its head
  - A model that was changed on the server is read again when it is opened. New files show up from one drawing to the next, and when the tablet wakes up
  - A tap into a hole selects the hole. Before, only a tap on its edge did
  - A slightly rolled plate (under 9°) can be measured
  - Assemblies of a second kind show all their pieces in their places
  - Cones, balls, pipe bends and freeform faces are round
  - Files in inches and feet have the right size, also when the parts of one file have different units. Names with č, š and ž are right
  - A face that cannot be read is left out and counted below the model. Before, the whole part was missing

## DETEL 0.3.2 · 2026-12-26

- A sheet opens with the view from its **NC program**. There the slider now goes **from part to part**, as in GNEZDO's NC View, and each part shows its number in the cutting
  order. *Po rezih* goes from cut to cut as before, to go on after a stop
- After an update of the server a page that is still open says so and offers to load the new version. Before, PDF drawings or 3D could stop opening there until
  somebody loaded the page again
- *Povezave*: **Pokaži** beside the keys for KOS and GNEZDO shows what was typed or pasted. A saved key stays on the server and cannot be shown

## DETEL 0.3.1 · 2026-12-26

- In the Android app for tablets (`android/`, with its own version and [changes](android/CHANGES.md)) DETEL hides what cannot work there: printing, opening a STEP
  file from the tablet, and downloads. In a browser nothing changes
- DETEL has its colors and opens PDF drawings in browsers from before 2024 too. A tablet with Android 14 can come with one that old

## DETEL 0.3.0 · 2026-12-25

- **Zavrti** for the laser: the program turned by 90°, 180° or 270°, to fit a part or a small nest to a remnant. It is shown first and then saved as a new file beside
  the original (`19_1_R90.CNC`); the original stays as it is. Confirm the sheet as always, GNEZDO is told too. DETEL needs to be allowed to write into that folder:
  run `folder.sh` again. **Cut one small turned part on scrap first**
- **The parts are found in every program**, also with common cuts, micro joints and break cuts. Before, some parts were missing or taken together there
- For a laser the size of its table is set under *Stroji in mape*

## DETEL 0.2.1 · 2026-12-25

- **Inventor drawings with several views are shown right.** Inventor puts all views of a sheet in the same place of the model; each window now shows only its own view,
  not all of them over each other. Also when something was drawn in the model with AutoCAD later. Such drawings open several times faster
- *En pogled* goes through the views of an Inventor sheet only, not through its dimensions and texts too
- The signs for a diameter (Ø), a square (□) and others from Inventor's symbol font are shown as signs, not as the letters n and o
- **A view drawn with a break** (a piece of a long part left out) is recognized: DETEL says so when it is measured and writes the size as ≥, because it is too short
- The sheets of a drawing are in the same order as in the CAD program

## DETEL 0.2.0 · 2026-12-25

- **Press brake: confirming what is bent.** Beside a drawing for each of its positions, with the number of pieces; or over all orders by thickness or by
  material, many at once, so that parts of the same thickness are bent without changing the tool. *Za krivljenje* shows what is cut and not bent yet
- A position that is never bent is marked once (*Brez krivljenja*) and leaves the list, in other orders too
- A part that came out unusable can be reported at the press brake too; when it was already bent, the new one waits to be bent again
- **Cutting has a start and an end.** *Začni rez* locks the sheet in GNEZDO at once, so that nobody changes it any more; its parts count as cut only when it is
  cut: when the operator presses *Izrezano*, when the next sheet is begun, or by itself when the time GNEZDO calculated is over (with a tenth added; each
  machine can have this switched off; *Ni izrezano* lets it go on when the machine still cuts). The clock stands while the sheet is on hold. The list shows how long it still takes
- DETEL tells GNEZDO (Povezave) which sheets are being cut and which are cut, also when it is taken back or undone. When GNEZDO does not answer, DETEL
  sends it later and the operator does not wait. Needs a GNEZDO whose keys can have *May mark sheets as cut*
- **Names on the sheet can be hidden** (*Imena*), in the layout and in the NC program, for each tablet
- **Finding a position on a drawing:** the magnifier lists the positions that have a balloon or a title of their own (*Poz. 2*), shows where one is and the part its
  line points to, and finds any other text. A plate opened from the list by thickness is shown at once
- **One view alone:** *En pogled*, or a double tap on a view (each view of an Inventor drawing is a block). The rest is dimmed; the arrows go to the next one
- A sheet that is on the machine stays on the tablets when its program is taken out of the folder or changed; before, it disappeared and no other sheet
  could be begun
- A bill of materials changed in KOS arrives within a few hours, not only when the order is opened; an order deleted in KOS is no longer listed. The files of an
  order that was still being read from KOS show without choosing it again
- The tools beside a drawing and a 3D model are on the right (on a phone below, as before)
- **Measuring in 3D is calculated as in GNEZDO's 3D Extractor:** corners too, between the axes of two holes, a hole or a corner straight to an edge or a face, the wall
  between holes, and how far apart they are along X, Y and Z
- **SOVA and AI agents can read** unusable parts, sheets and bending, with a key an admin makes (Povezave): `GET /api/v1/bad-parts`,
  `GET /api/v1/orders/{number}`, and an MCP connector at `/mcp`. Nothing can be changed with a key

## DETEL 0.1.0 · 2026-12-25

The first version, for trying out at the machines.

- **Cutting machines** (laser, plasma, others): the programs in the machine's folder as a list by job, by part or by order, with a search; what
  waits, what is cut, and the parts to cut again
- The sheet as a layout, as the NC program cuts it (cut by cut, with the code and the place to go on from), and as a nest report to print
- Confirming a sheet as cut, also one that is cut several times; put on the machine, on hold with a reason, stopped half way; jobs earlier or later
- Reporting an unusable part. Everything can be undone right after it is done, and stays in the history
- Names, orders and repeats from GNEZDO's job files, when GNEZDO writes them; without them what the program itself says
- **Press brake**: orders, sklopi and drawings from KOS; DWG, DXF, PDF and pictures from the order's RISBE folder with measuring, aid lines and notes;
  the scale is read for each view, also of blocks
- **3D** from STEP files in the same folder: turning, measuring, bends, assemblies taken apart
- Made for tablets: fingers, pen or mouse, large buttons, a list that folds away, a dark look, a home machine for each tablet
- Users with rights, machines and folders, KOS, backups and history in the settings, as in SOVA
