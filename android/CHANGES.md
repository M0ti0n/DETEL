# Changes of the Android app

The app has its own version, independent of DETEL on the server.

## 0.1.0

The first version, for a tablet that stands at a machine.

- Shows DETEL full screen, and starts by itself when the tablet is turned on
- Locks the tablet to DETEL, when it was made device owner once with ADB; without that it is the tablet's Home app
- When the server cannot be reached, a page says why, and DETEL opens by itself as soon as the server is there
- The screen goes dark when nobody uses it. The first touch only wakes it
- A new DETEL on the server is loaded while the screen is dark, never while somebody is using it
- Settings behind a PIN: seven taps in the bottom left corner
