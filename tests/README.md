# Testing DETEL

| | |
|---|---|
| `static_test.py` | reads the source: texts, icons, error codes, what must not be in a public repository. Starts nothing |
| `api_test.py` | the server, step by step: rights, folders, an operator's work, KOS, drawings, a backup |
| `ui_test.py` | a day of work clicked through in Chrome: a tablet, a tablet held upright with fingers, a phone |
| `folder_test.sh`, `https_test.sh`, `update_test.sh` | the scripts of the installation guide; **only on a throwaway server** |

The Android app has its own: [android/README.md](../android/README.md).

`api_test.py` and `ui_test.py` need a running DETEL with an **empty** database, the made-up KOS and GNEZDO, and an empty folder that DETEL can read:

```
python3 tests/fake_kos.py 8099
```

```
python3 tests/fake_gnezdo.py 8098
```

```
DETEL_URL=http://127.0.0.1:8097 DATA=/tmp/detel-test python3 tests/api_test.py
```

```
DETEL_URL=http://127.0.0.1:8097 DATA=/tmp/detel-test CHROME=/usr/bin/google-chrome python3 tests/ui_test.py
```

They need Python 3.12 or newer with `ezdxf` and `playwright`. `python3 tests/sample.py FOLDER` makes the sample programs, job files, drawings and STEP
models, also for trying DETEL out. GitHub runs everything against the installed package on every push (`.github/workflows/build.yml`).
