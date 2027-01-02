# DETEL: rules for working on this repository

- Read `docs/PLAN.md` first. When a decision is made, move it out of "Open questions" and write it down there.
- DETEL only reads from the machines' folders, KOS, the orders folder and the folders connected for SOKOL's search (`Sokol.cs`). One exception: a laser program turned by 90° (`Turn.cs`), or with one part
  only (`OnePart.cs`), is saved as a new file beside the original, calculated on the server from the file there. Never overwrite, change or delete a program, and never add anything else that writes. GNEZDO is told one thing: which
  sheets are being cut or are cut (`Gnezdo.cs`), with a key made for that. Other apps and AI agents only read from DETEL (`Share.cs`).
- **No machine's codes in the code.** What a program is written with (codes, variables, names of comments) is data: `Formats/*.json`, read and checked by `NcFormat.cs`, and the page reads by the same
  data. Another machine comes in GNEZDO's machine file (`nc-format.json`, described in GNEZDO's `POST PROCESSOR/README.md`). A change in the built-in ones goes into GNEZDO's file too.
  Before any program is written, `Turn.Verify` reads it again and compares every cut with the original: never go around it.
- `Turn.cs` and `draw/faces.ts` follow GNEZDO's NC View (`tools/ncview`: `ncrotate.c`, `ncfaces.c`). A fix in one goes into the other; the result must be the same
  to the byte.
- Keep the look of the family: Barlow fonts, the left rail, the settings and the icon style. DETEL's top bar is wine red (`#7a1c40`).
- It is used standing, with gloves, on a tablet: big targets, few words, nothing that needs hover, right click, double click or a key.
  A sheet must never be confirmed twice by one press.

- How far a plate is (cut, bent) is counted in one place, `Bend.cs`. The rules for part names are there and in `frontend/src/logic.ts`: change both.

## Commits and builds

- Commit finished work and push it. **Never make a build (packages, a release, a version tag) until the owner gives the go.**
- A build: the version in `Detel.Api.csproj`, `frontend/package.json` and `README.md`, the heading in `CHANGES.md`, then GitHub → Actions →
  *Build* → *Run workflow* on `main`. GitHub installs and tests the package and publishes the release only when everything passes.
  A push alone only tests.
- Before a push, run the tests in [tests/README.md](tests/README.md), each on an empty database.
- **DETEL is in Slovenian**, as KOS and SOVA: the app (all texts in `frontend/src/i18n.ts`), `NAVODILA.md`, the installation guide and the
  installer's messages. The user is addressed with "ti". DETEL is declined: DETLA, DETLU. Code, comments, `README.md` and `CHANGES.md` are in English.
- When something the user sees changes, change `NAVODILA.md` too.
- Every change gets a line in `CHANGES.md` under `## Next build`. A build moves those lines under its own heading, `## DETEL x.y.z · <date>`.
- `risbe/risba.py`, `frontend/src/draw` and `frontend/src/Viewer.tsx` come from SOVA, `frontend/src/step` from GNEZDO: a fix there belongs in both.
  `step/measure3d.ts` has to give the same numbers as the 3D Extractor.

## The Android app (`android/`)

- A window to DETEL and nothing more. It holds no logic of DETEL and has to go on working when the server is updated. Read [android/README.md](android/README.md).
- Its own version, `CHANGES.md` and release (`android-v…`), also only when the owner gives the go. It must never become GitHub's "latest" release: `install.sh` and
  `update.sh` take that one for the server.
- The web app knows it by `inApp` (`frontend/src/device.ts`) and hides what cannot work there. A new print, download or file button has to do the same.
- The bottom left corner of DETEL stays free: seven taps there open the tablet's settings.

## What stays out of the repository

The repository is public. Leave out company names, real people's names, other software's and machine makers' product names, server addresses, API
keys, real programs and real orders. Sample data uses neutral names such as "Operater 1".

## Wording

English text uses American spelling ("color") and plain words.
