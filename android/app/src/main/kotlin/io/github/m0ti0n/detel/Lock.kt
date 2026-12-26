package io.github.m0ti0n.detel

import android.app.Activity
import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.app.admin.SystemUpdatePolicy
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.SystemClock
import android.util.Log

/**
 * Locks the tablet to DETEL. Only as device owner, which is set once with ADB; without it the app is just the Home app. Tablets differ in
 * what they allow, so each step is tried by itself and a refused one stops nothing.
 */
object Lock {
    private const val TAG = "DETEL"
    // Android may install its updates and restart between 1:00 and 5:00
    private const val NIGHT_FROM = 60
    private const val NIGHT_TO = 300

    private fun dpm(c: Context) = c.getSystemService(DevicePolicyManager::class.java)
    private fun admin(c: Context) = ComponentName(c, Admin::class.java)

    private fun step(what: String, f: () -> Unit): Boolean =
        runCatching(f).onFailure { Log.w(TAG, "$what: $it") }.isSuccess

    fun isOwner(c: Context): Boolean = runCatching { dpm(c).isDeviceOwnerApp(c.packageName) }.getOrDefault(false)

    fun setUp(c: Context) {
        if (!isOwner(c)) return
        val d = dpm(c)
        val a = admin(c)
        step("lock task") {
            d.setLockTaskPackages(a, arrayOf(c.packageName))
            d.setLockTaskFeatures(a, DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS)   // so that the tablet can still be turned off
        }
        step("Home app") {
            val home = IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_HOME); addCategory(Intent.CATEGORY_DEFAULT) }
            d.clearPackagePersistentPreferredActivities(a, c.packageName)
            d.addPersistentPreferredActivity(a, home, ComponentName(c, MainActivity::class.java))
        }
        step("no lock screen") { if (!d.setKeyguardDisabled(a, true)) Log.w(TAG, "The lock screen stays: a PIN or a pattern is set on the tablet") }
        step("updates at night") { d.setSystemUpdatePolicy(a, SystemUpdatePolicy.createWindowedInstallPolicy(NIGHT_FROM, NIGHT_TO)) }
    }

    fun isOn(c: Context) = c.getSystemService(ActivityManager::class.java).lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE

    fun enter(a: Activity) {
        // without the permission Android would ask the operator about pinning the screen
        if (dpm(a).isLockTaskPermitted(a.packageName) && !isOn(a)) step("enter") { a.startLockTask() }
    }

    fun leave(a: Activity) {
        if (!isOn(a)) return
        step("leave") { a.stopLockTask() }
        // Android does it a moment later. Until then it refuses to open another app, and taking the permission away would close this one
        val until = SystemClock.uptimeMillis() + 2000
        while (isOn(a) && SystemClock.uptimeMillis() < until) SystemClock.sleep(20)
    }

    /** Gives everything back, so that the app can be removed like any other. */
    fun remove(act: Activity): Boolean {
        val d = dpm(act)
        val a = admin(act)
        leave(act)
        step("lock task") { d.setLockTaskPackages(a, emptyArray()) }
        step("Home app") { d.clearPackagePersistentPreferredActivities(a, act.packageName) }
        step("lock screen") { d.setKeyguardDisabled(a, false) }
        step("updates") { d.setSystemUpdatePolicy(a, null) }
        @Suppress("DEPRECATION")   // the only way for an app to give the role back itself
        step("device owner") { d.clearDeviceOwnerApp(act.packageName) }
        return !isOwner(act)
    }
}
