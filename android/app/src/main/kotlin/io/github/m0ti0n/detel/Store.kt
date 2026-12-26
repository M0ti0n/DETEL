package io.github.m0ti0n.detel

import android.annotation.SuppressLint
import android.content.Context

/** The settings of the tablet. DETEL's own are in the web view. */
class Store(c: Context) : Shelf {
    private val p = c.getSharedPreferences("tablet", Context.MODE_PRIVATE)

    override fun get(key: String): String? = p.getString(key, null)

    @SuppressLint("ApplySharedPref")   // on the disk before it goes on, see Shelf
    override fun put(vararg pairs: Pair<String, String?>) {
        p.edit().apply { for ((k, v) in pairs) if (v == null) remove(k) else putString(k, v) }.commit()
    }

    var address: String?
        get() = get("address")
        set(v) = put("address" to v)

    /** Minutes without a touch until the screen is dimmed; 0: never. */
    var dimAfter: Int
        get() = get("dim")?.toIntOrNull() ?: 30
        set(v) = put("dim" to v.toString())

    var askedForHome: Boolean
        get() = get("home") == "asked"
        set(v) = put("home" to if (v) "asked" else null)

    /** The lock was taken off and nobody has closed the page that says so. */
    var justUnlocked: Boolean
        get() = get("unlocked") != null
        set(v) = put("unlocked" to if (v) "yes" else null)

    companion object {
        val DIM = listOf(5, 15, 30, 60, 0)
    }
}
