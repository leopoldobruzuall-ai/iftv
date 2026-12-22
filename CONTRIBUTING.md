# Contributing

Bug reports, fixes and small features are welcome. For anything large, open an issue first.

**Reporting a bug:** say which display you have, its Android and Android System WebView versions, the Classroom Home version, and what you did. Leave out school names, network addresses and calendar links.

**Changing the code**

1. Set up the tools in [Build it yourself](README.md#9-build-it-yourself).
2. The page has to run on Chromium 83, so read [Worth knowing](engine/README.md#worth-knowing) before touching the CSS.
3. Before opening a pull request, run what CI runs:

```bash
cd engine && npm ci && npm run check && npm run bundle && cd ..
```

```bash
./gradlew testDebugUnitTest lintRelease assembleRelease
```

Say in the pull request what you tested on: a real display, the emulator, or neither.

**Security problems:** don't open a public issue. Use **Security → Report a vulnerability** on GitHub.
