package io.github.m0ti0n.detel

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** What the app's own pages are made of: one card in the middle, big buttons for gloves, few words. */
class Pages(private val c: Context) {
    fun dp(v: Int) = (v * c.resources.displayMetrics.density + 0.5f).toInt()
    private fun color(id: Int) = c.getColor(id)

    private fun shape(fill: Int, line: Int? = null) = GradientDrawable().apply { setColor(fill); cornerRadius = dp(12).toFloat(); line?.let { setStroke(dp(2), it) } }

    /** A page over everything below it: no touch goes through. */
    fun page(vararg views: View): View {
        val card = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            background = shape(color(R.color.plate))
            setPadding(dp(28), dp(24), dp(28), dp(28))
            for (v in views) addView(v, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(if (v is TextView && v !is Button) 8 else 14) })
        }
        val width = minOf(dp(560), c.resources.displayMetrics.widthPixels - dp(24))
        val middle = FrameLayout(c).apply { addView(card, FrameLayout.LayoutParams(width, WRAP_CONTENT, Gravity.CENTER).apply { topMargin = dp(12); bottomMargin = dp(12) }) }
        return ScrollView(c).apply {
            isFillViewport = true
            isClickable = true
            setBackgroundColor(color(R.color.floor))
            addView(middle, FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        }
    }

    fun title(s: String) = TextView(c).apply { text = s; textSize = 28f; typeface = Typeface.DEFAULT_BOLD; setTextColor(color(R.color.wine)); isAccessibilityHeading = true }
    fun text(s: String = "", size: Float = 19f, tint: Int = R.color.ink) = TextView(c).apply { text = s; textSize = size; setTextColor(color(tint)); setLineSpacing(0f, 1.15f) }
    fun small(s: String) = text(s, 16f, R.color.ink2)

    fun button(s: String, main: Boolean = false, press: (Button) -> Unit) = Button(c).apply {
        text = s
        isAllCaps = false
        textSize = 20f
        typeface = Typeface.DEFAULT_BOLD
        minHeight = dp(68)
        minimumHeight = dp(68)
        stateListAnimator = null
        look(this, main)
        setOnClickListener { press(this) }
    }

    /** Filled: the main button of a page, or the one that is chosen. */
    fun look(b: Button, filled: Boolean) {
        b.setTextColor(color(if (filled) R.color.plate else R.color.ink))
        b.background = RippleDrawable(ColorStateList.valueOf(color(if (filled) R.color.wine_light else R.color.line)), if (filled) shape(color(R.color.wine)) else shape(color(R.color.plate), color(R.color.line)), null)
        b.setPadding(dp(10), dp(8), dp(10), dp(8))
    }

    fun row(vararg views: View) = LinearLayout(c).apply {
        isBaselineAligned = false
        views.forEachIndexed { i, v -> addView(v, LinearLayout.LayoutParams(0, MATCH_PARENT, 1f).apply { if (i > 0) marginStart = dp(10) }) }
    }

    fun field(s: String, name: String) = EditText(c).apply {
        setText(s)
        setSelection(text.length)
        contentDescription = name
        textSize = 22f
        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        // the keyboard must not cover the page with one of its own when the tablet lies flat
        imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_FULLSCREEN
        minHeight = dp(68)
        setTextColor(color(R.color.ink))
        background = shape(color(R.color.plate), color(R.color.ink2))
        setPadding(dp(16), 0, dp(16), 0)
        importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
    }

    /** Own keys for the PIN: larger than those of the tablet's keyboard. done gets what was typed; what it returns stands below, and the digits are gone. */
    fun keys(done: (String) -> String?): View {
        var typed = ""
        val dots = text("", 34f).apply { gravity = Gravity.CENTER; minHeight = dp(56) }
        val note = text("", 18f, R.color.bad).apply { gravity = Gravity.CENTER; minHeight = dp(30); accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        fun show() { dots.text = "●".repeat(typed.length); dots.contentDescription = c.getString(R.string.pin_digits, typed.length) }
        fun digit(n: String) = button(n) { if (typed.length < Pin.LONGEST) typed += n; note.text = ""; show() }
        val all = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL }
        val between = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(10) }
        all.addView(dots)
        all.addView(note)
        for (r in listOf("123", "456", "789")) all.addView(row(*r.map { digit(it.toString()) }.toTypedArray()), between)
        val erase = button(c.getString(R.string.erase)) { typed = typed.dropLast(1); show() }
        val ok = button(c.getString(R.string.ok), main = true) { val s = typed; typed = ""; show(); note.text = done(s) ?: "" }
        all.addView(row(erase, digit("0"), ok), between)
        show()
        return all
    }
}
