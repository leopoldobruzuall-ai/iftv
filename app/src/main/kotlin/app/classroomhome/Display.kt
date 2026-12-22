package app.classroomhome

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.media.AudioManager
import android.media.tv.TvInputInfo
import android.media.tv.TvInputManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import kotlin.math.roundToInt

// What Home shows and changes about the display itself: network, volume, HDMI and health.

/** The input menu built into Boxlight, Clevertouch and Seewo displays. It switches inputs for any app that asks. */
private const val INPUT_MENU = "com.seewo.settingmenu"
private val HDMI = Regex("Hdmi([1-5])InputService")

internal fun Context.systemJson(): JSONObject {
    val cm = getSystemService(ConnectivityManager::class.java)
    val caps = cm.getNetworkCapabilities(cm.activeNetwork)
    val memory = ActivityManager.MemoryInfo().also { getSystemService(ActivityManager::class.java).getMemoryInfo(it) }
    val audio = getSystemService(AudioManager::class.java)
    val inputs = JSONArray()
    for ((port, live) in hdmiPorts()) inputs.put(JSONObject().put("id", "hdmi$port").put("name", "HDMI $port").put("live", live))
    return JSONObject()
        .put("network", when {
            caps == null -> "none"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
            else -> "wifi"
        })
        .put("networkName", "") // Android only tells apps the Wi‑Fi's name if they may also track location
        .put("ip", lanAddress())
        .put("volume", if (audio.isVolumeFixed) -1 else audio.getStreamVolume(AudioManager.STREAM_MUSIC) / audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).toDouble())
        .put("inputs", inputs)
        .put("memoryFree", memory.availMem shr 20)
        .put("memoryTotal", memory.totalMem shr 20)
        .put("uptimeHours", SystemClock.elapsedRealtime() / 3_600_000)
}

/** This display's address on its own network, or "". */
internal fun Context.lanAddress(): String {
    val cm = getSystemService(ConnectivityManager::class.java)
    return cm.getLinkProperties(cm.activeNetwork)?.linkAddresses?.firstOrNull { it.address is Inet4Address && !it.address.isLoopbackAddress }?.address?.hostAddress.orEmpty()
}

internal fun Context.setMusicVolume(level: Double) {
    val audio = getSystemService(AudioManager::class.java)
    try {
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, (level.coerceIn(0.0, 1.0) * audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)).roundToInt(), 0)
    } catch (e: SecurityException) {
        // Do Not Disturb is on; leave the volume alone
    }
}

/** HDMI ports by number, and whether something is plugged in. Empty on displays that can't be asked to switch. */
private fun Context.hdmiPorts(): Map<Int, Boolean> {
    val menu = try { packageManager.getApplicationInfo(INPUT_MENU, 0) } catch (e: PackageManager.NameNotFoundException) { return emptyMap() }
    if (menu.flags and ApplicationInfo.FLAG_SYSTEM == 0) return emptyMap()
    val tv = getSystemService(TvInputManager::class.java) ?: return emptyMap()
    return tv.tvInputList.filter { it.type == TvInputInfo.TYPE_HDMI }.mapNotNull { input ->
        HDMI.find(input.serviceInfo.name)?.let { it.groupValues[1].toInt() to (tv.getInputState(input.id) == TvInputManager.INPUT_STATE_CONNECTED) }
    }.sortedBy { it.first }.toMap()
}

/** [id] is "hdmi1" and so on. Only ports that exist are asked for: the menu stops working on a name it doesn't know. */
internal fun Context.switchInput(id: String): Boolean {
    val port = hdmiPorts().keys.firstOrNull { "hdmi$it" == id } ?: return false
    sendBroadcast(Intent("$INPUT_MENU.action.change.source").setPackage(INPUT_MENU).putExtra("key_source_change_to", "HDMI$port"))
    return true
}

internal val inputMenuIntent = Intent("com.cvte.settingmenu.SettingMenuActivity")
