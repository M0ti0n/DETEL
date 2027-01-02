<img src="assets/detel-icon.svg" width="96" alt="DETEL icon: a woodpecker on a trunk">

# DETEL

The workshop's tablet app for the people at the machines: the laser and plasma operators see what is waiting to be cut and
confirm it, the press brake operator looks into drawings and 3D models and measures them.

DETEL (*woodpecker*, and **DE**lavniški **TE**rmina**L**, a workshop terminal) is the fourth app of a family:

| App | What it does |
|---|---|
| [KOS](https://github.com/M0ti0n/KOSOVNICE) (was KOSOVNICE) | bills of materials and orders |
| [GNEZDO](https://github.com/M0ti0n/GNEZDO) | nesting and cutting |
| [SOVA](https://github.com/M0ti0n/SOVA) | where every order is, and what is stuck |
| **DETEL** | at the machine: sheets to cut, drawings to bend |

**Newest build: 1.1.0.** Every change is in [CHANGES.md](CHANGES.md).

The user interface is in **Slovenian**. The user manual (Slovenian) is in [NAVODILA.md](NAVODILA.md).

## What it does

- **Each machine has a button** on the left and its own folder of NC programs. New programs show by themselves.
- **The sheet is drawn from the NC program**, so the operator sees what will really be cut, cut by cut, and where to go on after a stop.
- **Izrezano** confirms a sheet; **Slab kos** reports a part that has to be cut again. Every step can be undone, and the history says who did it.
- **The press brake** follows the orders of KOS: order, sklop, drawing. Drawings are measured in the scale of each view, STEP models are turned, taken apart and measured.
- **A laser program can be turned by 90°**, to fit a part or a small nest to a remnant. It is saved as a new file beside the original, when that folder allows it.
- **Another control** comes with GNEZDO's machine file, the same one that carries the postprocessor. It says which codes the programs have and whether DETEL may turn them or take a part out.
- **One part of a laser program can be saved as a program of its own**, at 0,0, for example to cut a bad part again.
- With SOKOL connected, finds drawings on the whole file server and opens them with the same measuring tools.
- Otherwise DETEL writes nothing into the machines' folders, and never into KOS or the orders folder. GNEZDO is told which sheets are being cut and which are cut, when an admin connects it.

## Install

A tablet at a machine can use a browser or [DETEL for Android](android/README.md), which opens DETEL by itself when the tablet is turned on.

DETEL runs on a Linux server with PostgreSQL, for example the one GNEZDO, KOS or SOVA is on. See the
[INSTALLATION GUIDE](INSTALLATION%20GUIDE/README.md).

## For developers

| | |
|---|---|
| `backend/src/Detel.Api` | the server: ASP.NET Core (.NET 10) with PostgreSQL. It serves the web app too |
| `backend/src/Detel.Api/Data` | the database, as numbered SQL files; each runs once, by itself, when DETEL starts |
| `frontend` | the web app: React and TypeScript. `npm run build` puts it into the server's `wwwroot` |
| `frontend/src/step` | the STEP reader of GNEZDO's 3D Extractor, by the same author |
| `android` | the app for tablets, a window to DETEL, with its own version: see [android/README.md](android/README.md) |
| `risbe` | prepares DXF and DWG drawings for the browser: Python with ezdxf; DWG through the free ODA File Converter |
| `tests` | what is tested before every build: see [tests/README.md](tests/README.md) |
| `prototype` | the sketch the app was made from, with made-up data: open `index.html` in a browser |

The plan and the decisions are in [docs/PLAN.md](docs/PLAN.md).
