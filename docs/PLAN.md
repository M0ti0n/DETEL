# DETEL: plan and decisions

## Decided

- **For whom:** laser and plasma operators, and the press brake operator, on tablets at the machines.
- **Rail:** each machine has its own button and its own folder. An admin sets the folders.
- **The list** is text only: jobs with their sheets (21_1, 21_2), or drawing numbers. It folds away. Search by job, by part, by order.
- **What a sheet looks like comes from the NC program.** GNEZDO's job file (Settings → Machines → Folders → *Also write a job file*) adds part names,
  orders, repeats and the layout. Without it a plasma program has no part names.
- **Confirmations are kept in DETEL's own database.** Nothing of them is written to KOS or the machines' folders. GNEZDO is told which sheets are being cut and
  which are cut, by the program's name and the job's id from the job file. The operator never waits for GNEZDO.
- **Start and end of cutting are two things.** A sheet can take hours. From the start it must not be changed in GNEZDO; its parts are there only at the end, so
  only then does it count as cut (press brake, SOVA later). A sheet that was begun stays locked while it is on hold.
- **A sheet counts as cut by itself** when its calculated time plus a tenth is over, so that a forgotten press does not hold anything up. The time comes from GNEZDO
  (Simulation), when it is told about the start. Without it only the operator confirms.
- **The press brake confirms what is bent**, by pieces of each position. It can do so by thickness or material over all orders, because parts of one
  thickness from several orders are bent together so that the tool stays. Which positions are bent at all nobody writes down in KOS, so all plates are
  listed until somebody marks a position as never bent; that counts for the drawing in every order.
- The thickness is that of the cut sheet; before cutting, that of the plate in KOS.
- **A laser program can be turned by 90°, 180° or 270°** (the owner's decision). Only the placements of the parts change (`G980`), the remnant cut is left out, and
  it is refused when the result does not fit the turned sheet or the table. It is a new file beside the original (`19_1_R90.CNC`). DETEL shows it as the same
  sheet, so confirming it marks the original in GNEZDO, which does not know the turned file. Operators and admins may do it, viewers not. Not once the cut has begun.
- **One part of a laser program can be a program of its own**, at 0,0 (the owner's request), for example to cut a bad part again. A new file beside the original: `21_1_K3.CNC`, the part
  with number 3 on the sheet; `-2` and so on once the first was begun or cut, for that is another piece. Only the part's own placements and subprograms are kept; cuts, leads and technology
  stay as they were. Its box with the leads starts at 0,0, and the sheet in the program is that box, rounded up to whole mm. A first fast move that went round other parts goes
  straight there. Refused: a border or holes cut together with other parts, a cut outside of the placements. It is the same program as GNEZDO would write for that part alone:
  piercing first stays as on the sheet, and a part that began in the hole of another one (common pierce) pierces for itself. When the sheet is two programs (`21_1A`, `21_1B`), a part with
  cuts in both is refused.
- Such a program is a sheet of its own in the list, and only in DETEL: GNEZDO is told nothing. When it is cut, one open bad part of the original sheet with that drawing counts as cut again;
  taking it back opens it again. It never raises how many pieces are needed.
- **The codes of a machine come with its postprocessor** (the owner's idea): GNEZDO's machine file carries `nc-format.json`, and the same file is imported in GNEZDO and in DETEL. It is data, not a
  script: this file decides what is written to a laser, so it can only name codes, and each of them is checked when it is imported. The usual laser and plasma are built in, so nothing has to be
  imported for them. *Drug krmilnik* only shows programs. Every new program is read again before it is saved, and is refused when one cut is not that of the original.
- **A sheet of two programs** (`21_1A`, then `21_1B`: GNEZDO writes a pre-pierced sheet with parts cut first by hand so, and says it under the program's name) is one sheet of its job, with a
  row for each program. A part counts with the program that finishes it. GNEZDO is told of the sheet, by the name of the second program: being cut once one is begun, cut when both are.
  How long GNEZDO says it takes is for both, so no time is shown and nothing confirms itself. Neither can be turned: each would turn around its own parts.
- **Unusable parts** are seen by SOVA and by an AI agent that makes reports. Both only read, with a key.
- When the program does not say the order and several orders have the drawing, the order of an unusable part is not guessed.
- **Another program under the same name starts again as waiting.** The program's content decides, not its date.
- A cut sheet stays in the list for 90 days, also when its program is taken out of the folder.
- **Press brake:** the same order as KOS: order, sklop, drawing; below a drawing those of its sub-assemblies.
- **3D models** are STEP files in the order's RISBE folder with the number of the drawing. Those that fit no drawing (often the whole assembly) can be opened
  from every drawing of the order.
- **Positions on a drawing** are found by their texts: a number alone in a circle (balloon), or a title such as "Poz. 2". The end of the balloon's line is where the part is.
- **The views** to look at alone are the windows of the sheet, its blocks, or otherwise lines that lie together.
- **Measuring** never guesses a scale: a view that does not say it asks for one known dimension.
- **SOKOL** (search over the whole file server) has a button of its own below the machines, only once it is connected (the owner's decision). It shows DWG, DXF and PDF, nothing else. A file is
  opened from the window of a long press or a right click; a tap brings the same window, because nothing may need a right click. It opens in the same canvas as at the press brake, and the
  list stays beside it. It is no drawing of a job: no *Upognjeno*, no *Slab kos*, no saved measures.
- **SOKOL only tells names. DETEL opens the file from its own read-only connection**, as SOKOL runs on another server (Windows). Which part of its list is the orders folder DETEL finds by the
  names of the newest order folders; when two places fit equally well (a copy) it does not guess. Other folders an admin writes beside SOKOL's.
- The nest report has no cutting times: neither the program nor the job file has them.

### The Android app (`android/`)

- **A window to DETEL, not a second DETEL.** Android's web view shows the server's page. No drawings, programs or rules are in the app, so updating the server is enough.
- **For one tablet at one machine:** full screen, opens when the tablet is turned on, locked. Two levels: the Home app; or device owner, set once with ADB, which also
  locks it, turns the lock screen off and moves Android's own updates to the night (1:00 to 5:00). Turning the tablet off with its button stays possible.
- **Only the server's address opens**, and of it only DETEL's page. A certificate error is never skipped.
- **HTTP on port 8097 is what the guide recommends for the app.** HTTPS works too, once the server's CA is installed on the tablet.
- **The screen is dimmed, never off:** a touch may not turn it on again, and the button can be behind the bracket. The first touch only wakes it, so it cannot confirm a sheet.
- **A new DETEL is loaded only while the screen is dimmed**, so nothing half entered is lost.
- **Settings:** seven taps in the bottom left corner, then the PIN. DETEL has nothing there: the rail with the machines ends above it, lying and upright, with normal and
  large buttons. Only on a screen narrower than 620 dp (a phone) is the rail at the bottom; the taps reach DETEL all the same and only choose a machine.
- **A forgotten PIN** is taken away with ADB, from a PC the tablet already trusts. Otherwise only a factory reset helps.
- **Not in it:** printing (never), opening STEP files from the tablet, downloads, camera, notifications, remote control, the Play Store. DETEL hides the buttons for them there.
- **An old web view has to do.** A tablet with Android 14 can come with one from 2023 (Chrome 113) and never get a newer one. DETEL has a fallback for its colors
  (`vite.config.ts`) and for the PDF reader (`draw/old.ts`). When something newer is used in the web app, it needs one too.
- **Sizes:** `styles.css` is written for a 10" tablet. `frontend/real-size.ts` turns its sizes into ones that follow the screen: buttons and gaps (`--u`) shrink more than text (`--t`).
  Write plain pixels there; widths that hold text are recognized by being 74 or more.
- **It does not target Android 17 yet** (`targetSdk` 36): from there Android would ask the user whether the app may reach the local network.

## Open questions

- Should SOVA also take from DETEL what is cut and what is bent, and move the drawings by it?
- How do unusable parts get back into nesting: does a person put them into a job, or does an AI agent prepare the job in GNEZDO?
- What happens with a program after its sheet is cut: does it stay in the folder?
