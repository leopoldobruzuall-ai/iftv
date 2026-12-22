# IFTV

An Apple TV–style home screen for the **Boxlight MimioPro 4** interactive display (and other Android 8+ classroom panels). Real Liquid Glass, a Dock, widgets, Standby, your iCloud calendars, and your iPhone, iPad or Mac as its remote. It's an ordinary Android app: no root, no firmware changes, no accounts, no tracking, and open source.

![Home](docs/home.png)

| | |
|---|---|
| **APK** | [`IFTV-2.1.0.apk`](https://github.com/leopoldobruzuall-ai/iftv/releases/tag/v2.1.0), 4.6 MB, one file for every processor. Installs over earlier versions and keeps your settings |
| **SHA-256** | `2c0dc1bb5905bdf6695addc727bd91f8d3524507ba2d55f53a56242e80195da8` |
| **Signed by** | `CN=Classroom Home`, certificate SHA-256 `37687eef740bb43f43ef8d95e68dc0683a444420e2ec901ab7435fa33a664223`, the same key as every earlier version. The name in it is the app's old one and can't change |
| **Runs on** | Android 8.0+ (minSdk 26, targetSdk 35). The home screen needs Android System WebView 83 or newer; the CE65SG has 89 |

Not made by or connected with Apple. The icons, wallpapers and glass were made for this app.

## New in 2.1

- **New name: IFTV**, formerly Classroom Home. It installs over earlier versions and keeps your settings and the Home button. Android's internal ID for it stays `app.classroomhome`.

## New in 2.0.2

- **Widgets sit right under the Dock**, with the first row on the first screen. Settings → Home Screen can put the apps first again.
- **Sharp on 4K displays.** Text and icons use every pixel of the panel when Home is still, and 1080p only while it moves.
- **No more stutter when a scroll starts on an app.** The tile under the finger no longer zooms unless you tap it, and the Dock takes one drawing pass instead of two.
- After a slow start, Home replaces the plain backup screen as soon as it's ready, and pressing Home twice while it starts no longer opens that screen.

## New in 2.0.1

- **Smoother scrolling on 4K displays:** twice the pictures a second on the test emulator. The system now stretches the page once, instead of the app drawing it at full size and the system combining it again.
- Cities for clocks open in a list that belongs to the app, instead of Android's own drop-down.

## New in 2.0

- **Real Liquid Glass.** The rim of every panel bends what's behind it, the middle frosts it, and light runs around the edge. Choose Clear, Frosted or Tinted, or turn on Increase Contrast.
- **A new Home.** The app in focus gets a large title and gives the wallpaper its color. A glass Dock, then every app, website and widget, scrolling like an iPhone.
- **Standby like the iPhone's.** Digits cast in glass, and six screens to swipe between: Clock, Clock & Widgets, Today, Photos, Message and Wallpaper.
- **New wallpapers.** 15 of them: five live auroras, six ribbons and four horizons, plus any photo you send from your phone. They replace the 24 scenes from 1.x.
- **iCloud and Apple Calendar.** Paste a public calendar link, or sign in with an app-specific password. Google and Outlook calendar links work too.
- **iPhone, iPad and Mac.** Scan a code and the device becomes a remote that can also send websites, photos, messages, calendars and class timers.
- **Control Center.** Network, inputs, screen sharing, volume, class timer and Standby in one place.
- **iPad-style Settings**, with drawing quality, free memory and a reminder when the display needs a restart.
- **Far lighter.** Nothing is drawn while nothing moves. See [Speed](#6-speed).

## 1. Install it

**From a USB drive**

1. Download `IFTV-2.1.0.apk` from [Releases](https://github.com/leopoldobruzuall-ai/iftv/releases) and copy it to a USB drive (FAT32 or exFAT) and plug it into the display.
2. Open the display's file manager and tap the APK.
3. If Android asks, tap **Settings**, turn on **Allow from this source**, and go back.
4. Tap **Install**.

If the install is blocked or that switch is missing, your school's device management restricts installs. Ask IT; don't try to work around it.

**With ADB**, if developer options are on:

```bash
adb install -r IFTV-2.1.0.apk
```

## 2. Make it Home, and go back

Installing never takes over the Home button by itself. If you already use IFTV as Home, updating keeps it that way.

- **Use as Home:** **Settings → System → Use as Home**, then pick IFTV in Android's own dialog. If nothing asks, the display's management keeps its own launcher, and IFTV still works as a normal app.
- **Go back:** **Settings → System → Stop Using as Home** returns the Home button to the original launcher. Uninstalling does too.
- **Just look at the original:** it's listed in **Settings → System**, and on Home as its own tile.

If the new screen hasn't started after 12 seconds, or its page crashes three times, a simple built-in screen (Classic Home) opens instead, so the display is never stuck.

## 3. Use it

**Home.** Tap to open. Press and hold a tile or widget for its menu: add it to or remove it from the Dock, give it a name and color, hide it, or **Edit Home Screen**. While editing, drag to reorder, tap **−** to remove, and tap a widget to change it.

**Search.** Tap the magnifier, or just type on a keyboard. It finds apps and websites and can search the web.

**Widgets.** Clock, Calendar, Up Next, Reminders, World Clock, Countdown & Timer, Photos, Digital Clock, Notes, Announcement, and Infly designs from their `INFLY1:` codes.

**Standby** starts after 3 quiet minutes (adjustable, or off), and only while Home is showing. Swipe for the next screen, press and hold to customize it, tap to leave.

![Standby](docs/standby.png)

**Remote and keyboard.** Arrows move, Enter opens, Menu shows a tile's options, Back closes what's open and then returns to Home.

**Inputs.** On displays with Boxlight's, Clevertouch's or Seewo's own input menu, HDMI 1 to 5 can be picked from Home. Elsewhere the button opens the display's own menu when there is one.

**App Catalog** (Settings → System) lists classroom apps and says honestly what this display can do with each: open it, get it from a store, visit its download page, or use its web version. Nothing installs from there.

![Settings](docs/settings.png)

## 4. iPhone, iPad and Mac

1. On the display, open **Settings → Apple Devices** and turn on linking.
2. Scan the code with the Camera app. On a Mac, open the same link in a browser.
3. Check that both screens show the same four digits, then tap **Allow** on the display.

The device can then move around Home, search, open websites, send photos (kept as wallpapers), show a message, add a calendar, start the class timer, and start Standby. On iPhone, **Share → Add to Home Screen** makes it open like an app.

Good to know:

- Both need the same Wi‑Fi, and it must let devices reach each other. Many school guest networks don't.
- What you send isn't encrypted, so others on that Wi‑Fi could read it. Keep private things out. Every command is signed with a key that never travels over the network, so listening in isn't enough to control the display.
- If the display's address changes, scan again.
- Android doesn't let an app come back over another one unless you allow it. **Work Over Other Apps** asks for that on Android's own page.
- **AirPlay** is handled by the display's own receiver (EShare or CleverShare on the CE65SG). IFTV opens it for you.
- AirDrop, Handoff, the shared clipboard and Reminders aren't open to Android, so no app can offer them.

## 5. Calendars

**Settings → Calendars.** Events show on Home, in the Calendar and Up Next widgets, and in Standby. They're refreshed every 15 minutes while Home is showing and stay readable offline.

- **Calendar link** (best for a shared room): on iPhone open Calendar, tap **Calendars**, then ⓘ beside one, turn on **Public Calendar** and copy its link.
- **Sign in to iCloud** for private calendars: make an **app-specific password** at [account.apple.com](https://account.apple.com) and type it on the display. Your normal Apple password is refused. The app-specific one is stored encrypted, sent only to iCloud over a secure connection, and can be cancelled at account.apple.com at any time.

IFTV only reads calendars. It never changes them.

## 6. Speed

The old home screen redrew itself all the time, on a 4K panel, even with nobody there. On the CE65SG that took a whole processor core and slowed every other app down.

| Home open, nobody touching it | Pictures drawn | Processor (app, page and compositor) |
|---|---|---|
| 1.3.0 on a real CE65SG | not counted | about 129% of one core |
| **2.0.0 on the same CE65SG**, 25 seconds | **0** | **1.0% of one core** |
| 2.0.1 on the emulator (3840 × 2160), 20 seconds | 0 | 2.0% of one core |

| Scrolling Home | Pictures a second |
|---|---|
| 2.0.0 on a real CE65SG | 33 to 40 |
| 2.0.0 on the emulator (3840 × 2160) | 14 |
| **2.0.1 on the emulator** | **27** |
| 2.0.1 on a real CE65SG | 40 to 45, with stutters of up to a second when a scroll started on an app |
| **2.0.2 on the same CE65SG** | **40 to 44**, drawn from a sharp 4K page; worst gap 0.2 seconds |

- On a 4K panel Home is drawn at 1920 × 1080 while it moves and at 3840 × 2160 once it rests. **Settings → Display & Speed** has Fast, Balanced (2560 while moving) and Sharp (always full). Before Android 11 it is always drawn small and stretched, unless you choose Sharp.
- The first scrolls after a restart can still stutter, while the display prepares its graphics.
- While you scroll, the glass is drawn with less detail. It sharpens as soon as you stop.
- A moving aurora or a clock with seconds keeps the display drawing. Leave them off if it feels slow.
- Restart the display about once a week. Apps leave memory behind, and Settings reminds you after 7 days.

## 7. Permissions and privacy

| Permission | What it's for |
|---|---|
| `ACCESS_NETWORK_STATE` | Shows whether the display is online, and its address for linking |
| `INTERNET` | Only the calendars you add, and answering linked devices on your own network. The home screen's own page can't load anything from the internet |
| `SYSTEM_ALERT_WINDOW` | Off until you turn on Work Over Other Apps and allow it on Android's own page. Nothing is ever drawn over other apps |

No accounts, ads, analytics or tracking, and no Google Play services. Linking is off until you turn it on. Everything you set is kept on the display.

## 8. What was tested, and what wasn't

**Tested 2026-12-21** on an Android 11 emulator set to the CE65SG's size (3840 × 2160 at 480 dpi) with Chromium 83, older than the display's 89.

2.1.0 only changes the name. Updating from 2.0.2 to it was checked on the emulator, not on a real display.

With 2.0.2: Home with the widgets first, press and hold, opening apps, arrow keys, scrolling, Settings, editing Home, Standby and swiping between its screens, recovery after the page crashes, and pressing Home repeatedly at startup. 17 page tests and 20 Android tests; lint without errors.

With 2.0.1, in parts that 2.0.2 changed little or not at all:

- touch, press and hold, dragging, quick flicks, arrow keys, search and selecting text
- the widget gallery, Edit Widget, alerts, and Android's own windows, menus and keyboard, which all open above the page
- Standby and swiping between its screens, the wallpaper app, and switching between Fast, Balanced and Sharp
- recovery after the page crashes, falling back to the slower drawing when a display refuses the new one, and coming back to Home from other apps

With 2.0.0, in parts that 2.0.1 didn't change:

- updating from 1.3.0: websites, widgets, notes, Dock and Standby texts carry over
- linking: the same four digits on both sides, Allow, a changed code afterwards, and the link surviving a restart; swiping, timer, message, photo, website, calendar, Home and Standby from the phone page
- one of Apple's own public iCloud calendars; repeating, all-day and time-zone events are also unit-tested
- iCloud sign-in: refuses a normal password, refuses a server with the wrong certificate, and can't be captured in a screenshot
- the look without WebGL, and Classic Home

On a real CE65SG: installing 2.0.2 over 2.0.0 with settings kept, how Home looks and scrolls, and the speeds above. With 2.0.0: updating from 1.3.0 with the tiles, Dock and Home button kept, switching to HDMI 2 and back, and the speeds above.

**Not verified yet:**

- on a real CE65SG: touch by hand and its remote's keys
- a real iCloud sign-in, which only the account's owner can do
- the phone page in Safari on a real iPhone (it was checked in a desktop browser at iPhone and iPad sizes)
- a slow cold start on a real CE65SG (on the emulator, Home takes over from the backup screen)

## 9. Build it yourself

| Tool | Version |
|---|---|
| JDK | 25 (17 or newer should work) |
| Gradle | 9.8.2 through `gradlew` |
| Android Gradle Plugin | 9.5.0 with built-in Kotlin |
| Android SDK | Platform 36, Build-Tools 36.0.0 |
| Node.js | 22.18 or newer |
| Dependencies | React for the page, and only Kotlin's standard library on the Android side (JUnit for its tests). No AndroidX, no Play services |

Point `local.properties` at your SDK, once:

```bash
echo "sdk.dir=$HOME/Library/Android/sdk" > local.properties
```

Check and bundle the page:

```bash
cd engine && npm install && npm run check && npm run bundle && cd ..
```

Build, test and lint the app:

```bash
./gradlew assembleRelease testDebugUnitTest lintRelease
```

The APK lands in `app/build/outputs/apk/release/app-release.apk`.

### Signing key: back it up

Release builds are signed with `release.jks` and `keystore.properties`, which are git-ignored and not in this repository. Without them you get an unsigned APK. **Android only installs an update that's signed with the same key**, so keep a copy somewhere safe, and never publish them with the source.

To build without that key, make your own:

```bash
keytool -genkeypair -keystore release.jks -storetype PKCS12 -alias iftv -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=IFTV"
```

Then create `keystore.properties` with `storeFile=release.jks`, `storePassword=…`, `keyAlias=iftv` and `keyPassword=…` (the same password).

## 10. Where things live

| File | What's in it |
|---|---|
| `engine/` | Everything you see: Home, Standby, Settings and the glass. See [`engine/README.md`](engine/README.md) |
| `app/src/main/assets/remote/` | The page a linked iPhone, iPad or Mac opens |
| `…/TvHomeActivity.kt` | Hosts the page and connects it to Android: apps, links, Home button, fallbacks |
| `…/ScaledFrame.kt` | Draws the page smaller and stretches it to the panel |
| `…/Link.kt` | Linking and answering devices on the local network |
| `…/Calendars.kt`, `ICloud.kt`, `Ics.kt` | Calendar links, iCloud (CalDAV), and reading calendar files |
| `…/Display.kt` | Network, volume, memory and HDMI inputs |
| `…/TileArt.kt`, `Apps.kt` | App pictures for the wide tiles, and finding apps |
| `…/HomeActivity.kt` | Classic Home, the simple backup screen |
| `…/Catalog.kt` | The App Catalog; edit it to add or remove apps |

`…` is `app/src/main/kotlin/app/classroomhome`.

## 11. Limits

- An app can only change itself. The display's floating toolbar, its Android settings and other apps keep their own look.
- Before Android 11, a screen reader's highlight lands in the wrong place on a 4K panel. Choose Sharp when using one.
- Web tiles show a letter, because the page has no internet access to fetch site icons.
- Android 16 and newer may ignore the landscape lock; the layout adapts.

## License

[MIT](LICENSE). The Inter typeface is under the SIL Open Font License, React is under MIT, and the Lucide icons in Gradient are under ISC and MIT. The notices are in [`licenses.txt`](engine/public/licenses.txt).

`app/src/main/assets/gradient` is the built version of Gradient, a separate demo app by the same author. Its source isn't in this repository yet.

Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md).
