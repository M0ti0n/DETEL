# Testing DETEL

One command tests the whole app and writes a report. It is meant for a person, or for an AI agent that tests DETEL.
**An agent reads [AGENT.md](AGENT.md) first:** its rules, the tests by hand, and how to report.

```
python3 tests/all.py --build
```

It builds DETEL from this folder. Each suite gets a DETEL of its own on a free port, with an empty database and empty folders that are removed
afterwards. It never touches the database `detel`, a machine's folder, KOS, GNEZDO or SOVA: those are made up inside the test, and so is all data.

The report is `tests/report/index.html`: every check, the reason when it failed, the server's log, and about 1,100 pictures of the screens. The same is printed.

## What it needs

- Linux with PostgreSQL running, and the right to use it as `postgres` (root, or `sudo` without a password)
- .NET 10 SDK and Node 22, for `--build`. The suite `nc` always needs `frontend/node_modules` (`npm ci` in `frontend`)
- Python 3.12 or newer with `ezdxf` and `playwright`, and Chrome or Chromium (`CHROME=/path` when it is not found)

A full run takes about 45 minutes with two processors. Do not run it on the computer people work on: it keeps the processor and PostgreSQL busy.

## Running less, or more

| | |
|---|---|
| `python3 tests/all.py --list` | the suites |
| `python3 tests/all.py --app DIR tools nc` | only these, on a DETEL that is already published to DIR (`--build` leaves one in `/tmp/detel-under-test`) |
| `python3 tests/all.py --app DIR --play` | starts a DETEL full of sample data to try by hand, until Ctrl+C |
| `python3 tests/all.py --long` | several times more random work |
| `SEED=12 python3 tests/all.py --app DIR work robot` | other random work; the same number repeats it |
| `ONLY=phone,tablet-long python3 tests/all.py --app DIR layout` | the layout on these devices only |
| `python3 tests/all.py --jobs 1` | one suite after another, on a slow computer |
| `--out DIR` | the report goes there; two runs at once need two folders |

## The suites

| Suite | What it does | Compared with |
|---|---|---|
| `static` | texts, icons and names that are used but do not exist; what must not be in a public repository | |
| `rights` | every call of the server as nobody, viewer, operator and admin; nonsense in every field; sign-in; keys; no file but the right ones | the list of calls in the source: a new one has to be added |
| `folder` | programs and job files with odd names, half written, broken, huge, thousands of them; the folder goes away and comes back | |
| `work` | random work of an operator, undo, twelve people at once, pieces at the press brake | a second bookkeeping, after every step |
| `nc` | NC view: cuts, parts, names, holes, steps, colors, slider, code, where to go on, report; laser and plasma | a second NC reader (`nctool.py`) |
| `turn` | turning by 90, 180, 270: every point of every cut, nothing else in the file changed, refusals, the window, the picture | the same reader, and geometry |
| `tools` | every measuring tool and every snap with mouse, finger and pen, on DXF and PDF; save, undo, delete, keys | the drawing it made itself |
| `model` | 3D: thickness, sizes, views, assemblies, inches and feet, broken files, fingers | models with known sizes (`models/`) |
| `intended` | a shift as it should go, by people who know DETEL | `NAVODILA.md` |
| `novice` | the same by people who do not: double presses, wrong buttons, two tablets, lost connection, typing nonsense | nothing counted twice, nothing lost, always a way back |
| `layout` | 75 screens on 7 devices, in 9 settings, and with very long names: texts inside their buttons, nothing over anything, nothing cut off, nothing moves | rules in `screens.py`, and `layout.json`: where every button was the last time |
| `who` | who sees which machine: the setting, the buttons on the left, what the others may not do and what still counts | |
| `one` | one part of a program as a program of its own: every cut, refusals, a bad part counted once, GNEZDO hears nothing, the window | the same reader |
| `half` | a sheet of two programs (21_1A, 21_1B): one sheet in the list, counted once, GNEZDO told of the sheet, first A then B | the job file, the stand-in for GNEZDO |
| `format` | the codes of a machine as data (nc-format.json): the import, a control with other codes giving the same cuts, refusals, the settings | the same programs in other codes |
| `offer` | an order that began as an offer in KOS: what was nested, cut and bent under the offer's number | |
| `sokol` | the search over the whole file server: finding, opening, what must not be given, long press, right click, tap | with `--sokol DIR` the real SOKOL answers instead of the made-up one |
| `robot` | presses at random, also as a viewer and an admin | the same rules |
| `away` | KOS, GNEZDO, drawings, the network, the database or DETEL itself go away in the middle | what was confirmed is there afterwards, once |
| `speed` | 500 sheets, 40 orders, a program with 60,000 lines | limits a person at a machine accepts |
| `apps` | with the real KOS, GNEZDO and SOVA | |
| `api`, `ui` | the older tests, step by step. They stop at their first failure. GitHub runs these on every push | |

`folder_test.sh`, `https_test.sh`, `update_test.sh` try the scripts of the installation guide, **only on a throwaway server**.
The Android app has its own: [android/README.md](../android/README.md).

### With the real apps

The other suites use a made-up KOS and GNEZDO (`Kos` and `Gnezdo` in `lib.py`). `apps` says whether these still answer as the real ones do. Give it the folders:

```
python3 tests/all.py --app DIR --kos ../kosovnice --gnezdo /tmp/gnezdo/program --sova /tmp/sova/program apps
```

GNEZDO has to be one that can give a key "May mark sheets as cut": its dev version (1.2.8 and older cannot, and 11 checks fail).

- **KOS:** its source folder, with its `requirements.txt` installed
- **GNEZDO:** the `program` folder out of `gnezdo-server-linux.tar.gz` from its releases. It has to be one that knows being cut and cut (the test build does)
- **SOVA:** the `program` folder out of `sova-server-linux.tar.gz`

They are started here with empty databases of their own. Never point the test at one that people use.

### Where everything is: `layout.json`

`layout` compares the place and size of every button with the last accepted ones. After a change that was wanted, look at the pictures, then write the new places down:

```
python3 tests/all.py --app DIR --accept layout
```

Other versions of Chrome set text a little differently; up to 4 pixels do not count.

## Writing a test

`lib.py` has all that is needed: `Shop()` (users, machines, sample programs, KOS, GNEZDO, drawings), `Tablet(browser, "phone", "Zaslon")` (a device with DETEL open; buttons
are found by their names in `i18n.ts`), `Fingers`, `Pen`, `Wire` (a cable that can be pulled out). `check`, `same` and `near` go on after a failure;
`with section("..."):` turns an error into one failed check with a picture. `note` writes into the report without judging. `python3 tests/sample.py FOLDER` makes the sample programs, drawings and models.
