package io.github.m0ti0n.detel

import android.app.admin.DeviceAdminReceiver
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** What makes the app a device owner: adb shell dpm set-device-owner io.github.m0ti0n.detel/.Admin */
class Admin : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        Lock.setUp(context)
        MainActivity.open?.locked()
    }
}

/** A forgotten PIN: adb shell am broadcast -n io.github.m0ti0n.detel/.ForgetPin. The tablet then asks for a new one. */
class ForgetPin : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Pin(Store(context)).forget()
        MainActivity.open?.pinGone()
    }
}
