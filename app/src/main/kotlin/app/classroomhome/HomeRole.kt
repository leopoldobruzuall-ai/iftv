package app.classroomhome

import android.app.Activity
import android.app.AlertDialog
import android.app.role.RoleManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings

// Becoming (and stopping being) the Home app, shared by the home screen and the classic screen.

internal const val HOME_ALIAS = "app.classroomhome.HomeAlias"
internal const val REQUEST_HOME = 2

/** The Home intent filter lives on a disabled alias, so installing never takes over the Home button. */
internal fun Activity.setHomeAlias(on: Boolean) = packageManager.setComponentEnabledSetting(
    ComponentName(packageName, HOME_ALIAS),
    if (on) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DEFAULT,
    PackageManager.DONT_KILL_APP,
)

internal fun Activity.isHomeAliasEnabled() =
    packageManager.getComponentEnabledSetting(ComponentName(packageName, HOME_ALIAS)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED

internal fun Activity.isDefaultHome() = packageManager.resolveActivity(
    Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY,
)?.activityInfo?.packageName == packageName

@Suppress("DEPRECATION") // startActivityForResult: no AndroidX here
internal fun Activity.requestDefaultHome() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val roles = getSystemService(RoleManager::class.java)
        if (roles != null && roles.isRoleAvailable(RoleManager.ROLE_HOME) && !roles.isRoleHeld(RoleManager.ROLE_HOME)) {
            try {
                return startActivityForResult(roles.createRequestRoleIntent(RoleManager.ROLE_HOME), REQUEST_HOME)
            } catch (e: ActivityNotFoundException) {
                // fall through to the Settings screens
            }
        }
    }
    for (action in listOf(Settings.ACTION_HOME_SETTINGS, Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)) {
        try {
            return startActivity(Intent(action))
        } catch (e: ActivityNotFoundException) {
            // this firmware hides that screen; try the next one
        }
    }
    AlertDialog.Builder(this).setMessage(R.string.home_manual).setPositiveButton(android.R.string.ok, null).show()
}
