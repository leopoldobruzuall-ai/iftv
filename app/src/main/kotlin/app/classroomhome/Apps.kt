package app.classroomhome

import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.provider.Settings
import java.text.Collator

class AppEntry internal constructor(val component: ComponentName, val label: String, val icon: Bitmap, internal val art: TileArt?) {
    val pkg: String get() = component.packageName
    val key: String get() = component.flattenToShortString()
}

/** One consistent look at what is installed, taken off the main thread. */
class Snapshot(
    val apps: List<AppEntry>,      // launchable apps, sorted by name
    val browsers: Set<String>,     // packages that open https links
    val markets: Set<String>,      // packages that open market:// links (app stores)
    val homes: List<AppEntry>,     // other Home apps, e.g. the display's original launcher
    val settings: AppEntry?,       // Android settings, when the firmware exposes it
    val hasPlayServices: Boolean,
) {
    val signature: String = buildString {
        for (a in apps + homes + listOfNotNull(settings)) {
            append(a.key).append(a.label).append(System.identityHashCode(a.icon)).append('|')
        }
        append(browsers).append(markets)
    }
}

/** Finds installed apps through the standard launcher queries; no root or vendor APIs. [tiles] also makes the wide pictures the web home screen shows. */
class AppLoader(private val context: Context, private val iconPx: Int, private val tiles: Boolean = false) {
    private val pm = context.packageManager
    private val density = (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).launcherLargeIconDensity
    private val icons = HashMap<String, Pair<Bitmap, TileArt?>>() // only touched from the loader thread

    fun load(): Snapshot {
        val seen = HashSet<String>()
        fun query(intent: Intent, flags: Int) = pm.queryIntentActivities(intent, flags)
            .filter { it.activityInfo.packageName != context.packageName }
            .map { entry(it, seen) }

        val collator = Collator.getInstance()
        val apps = query(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            .sortedWith(compareBy(collator) { it.label })
        val homes = query(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)
            .filterNot { it.component.className.endsWith("FallbackHome") } // Settings' boot placeholder, not a launcher
        val settings = query(Intent(Settings.ACTION_SETTINGS), PackageManager.MATCH_DEFAULT_ONLY).firstOrNull()
        icons.keys.retainAll(seen)
        return Snapshot(
            apps = apps,
            browsers = packages(Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")).addCategory(Intent.CATEGORY_BROWSABLE)),
            markets = packages(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=org.videolan.vlc"))),
            homes = homes,
            settings = settings,
            hasPlayServices = isInstalled("com.google.android.gms"),
        )
    }

    private fun packages(intent: Intent) =
        pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY).map { it.activityInfo.packageName }.toSet()

    private fun isInstalled(pkg: String) =
        try { pm.getPackageInfo(pkg, 0); true } catch (e: PackageManager.NameNotFoundException) { false }

    private fun entry(ri: ResolveInfo, seen: MutableSet<String>): AppEntry {
        val ai = ri.activityInfo
        // sourceDir changes when an app updates, so an updated icon replaces the cached one
        val key = "${ai.packageName}/${ai.name}@${ai.applicationInfo.sourceDir}"
        seen += key
        val (icon, art) = icons.getOrPut(key) {
            // The launcher-density icon stays sharp on a 4K panel; fall back to the normal one.
            val drawable = try {
                pm.getResourcesForApplication(ai.applicationInfo).getDrawableForDensity(ai.iconResource, density, null)
            } catch (e: Exception) {
                null
            } ?: ri.loadIcon(pm)
            val art = if (tiles) tileArt(pm, ai, drawable, iconPx) else null
            Bitmap.createBitmap(iconPx, iconPx, Bitmap.Config.ARGB_8888).also {
                drawable.setBounds(0, 0, iconPx, iconPx)
                drawable.draw(Canvas(it))
            } to art
        }
        return AppEntry(ComponentName(ai.packageName, ai.name), ri.loadLabel(pm).toString().trim(), icon, art)
    }
}
