package app.classroomhome

class CatalogApp(
    val name: String,
    val pkg: String,
    val about: String,
    val note: String? = null,
    val downloadPage: String? = null, // the developer's own APK page; null = app stores only
    val web: String? = null,          // a web version that works in any browser
)

// shortcut: hand-curated; package names were checked against their Google Play listings (F-Droid against
// f-droid.org) and every link returned HTTP 200 on 2026-11-05. Links move, so re-check before each release.
val CATALOG = listOf(
    CatalogApp(
        "VLC", "org.videolan.vlc", "Plays video and music files from USB drives and network shares.",
        note = "Official APK from VideoLAN. Choose the build that matches this display's processor, shown in About & help.",
        downloadPage = "https://www.videolan.org/vlc/download-android.html",
    ),
    CatalogApp(
        "F-Droid", "org.fdroid.fdroid", "App store for free and open-source apps.",
        note = "Android asks you to allow F-Droid to install apps the first time you use it.",
        downloadPage = "https://f-droid.org/",
    ),
    CatalogApp(
        "Zoom Workplace", "us.zoom.videomeetings", "Video meetings and webinars.",
        note = "You can join a meeting by ID without signing in.", web = "https://app.zoom.us/wc",
    ),
    CatalogApp(
        "Microsoft Teams", "com.microsoft.teams", "Chat, meetings and class teams.",
        note = "Needs a Microsoft work or school account.", web = "https://teams.microsoft.com",
    ),
    CatalogApp(
        "Google Classroom", "com.google.android.apps.classroom", "Assignments and class announcements.",
        note = "The app needs Google Play services and a Google account.", web = "https://classroom.google.com",
    ),
    CatalogApp("Kahoot!", "no.mobitroll.kahoot.android", "Game-based quizzes.", web = "https://kahoot.it"),
    CatalogApp("Khan Academy", "org.khanacademy.android", "Free lessons and practice in every subject.", web = "https://www.khanacademy.org"),
    CatalogApp("Desmos Graphing Calculator", "com.desmos.calculator", "Graphing calculator.", web = "https://www.desmos.com/calculator"),
    CatalogApp("GeoGebra Calculator Suite", "org.geogebra.android.calculator.suite", "Graphing, geometry and 3D math.", web = "https://www.geogebra.org/calculator"),
    CatalogApp("ScratchJr", "org.scratchjr.android", "Beginner coding with picture blocks."),
    CatalogApp(
        "YouTube", "com.google.android.youtube", "Google's YouTube app.",
        note = "The app normally needs Google Play services. Without it, the YouTube tile opens the website instead.",
        web = "https://www.youtube.com",
    ),
)
