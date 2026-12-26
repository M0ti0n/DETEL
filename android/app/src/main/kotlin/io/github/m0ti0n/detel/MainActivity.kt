package io.github.m0ti0n.detel

import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.app.KeyguardManager
import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.Window
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.JsResult
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.window.OnBackInvokedDispatcher
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.io.ByteArrayInputStream
import java.util.concurrent.Executors

/**
 * A window to DETEL, and nothing of DETEL in it. From the bottom up: the web view, the page shown while DETEL cannot be reached, the pages with the
 * settings; over all of it, as a window of its own, the dimmed screen.
 */
class MainActivity : Activity() {
    private lateinit var store: Store
    private lateinit var pin: Pin
    private lateinit var pages: Pages
    private lateinit var root: FrameLayout
    private lateinit var below: FrameLayout
    private lateinit var waiting: FrameLayout
    private lateinit var above: FrameLayout
    private lateinit var corner: Corner
    private var web: WebView? = null
    private val main = Handler(Looper.getMainLooper())
    private val work = Executors.newSingleThreadExecutor()

    /** The server; read by the web view's threads too. */
    @Volatile private var base = ""
    /** What DETEL said it is when the page was loaded; null: not loaded. */
    private var version: String? = null
    /** Goes up with each new start of loading: an answer that comes too late has an older number and is dropped. */
    private var round = 0
    private var failed = false
    /** From opening the page until it is all there. */
    private var loading = false
    /** A new DETEL is being loaded while nobody is there; the version it had. What somebody drew and did not save stops it. */
    private var quiet: String? = null
    private var lastTouch = 0L
    private var cornerDone = false
    private var dim: Dialog? = null
    /** On the way out to Android: the window can get the focus once more before the other app is there, and must not lock again. */
    private var leaving = false

    private val ready get() = store.address != null && pin.isSet

    // ---- start, and what Android does with the window ---------------------------------------------------------------

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        // opened by its icon and as the Home app Android makes two of them; only the last one stays
        open?.takeIf { it !== this }?.finishAndRemoveTask()
        open = this
        store = Store(this)
        pin = Pin(store)
        pages = Pages(this)
        corner = Corner(72 * resources.displayMetrics.density)

        setShowWhenLocked(true)   // here too: behind a lock screen it would never get to onResume
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        root = FrameLayout(this)
        below = FrameLayout(this)
        waiting = FrameLayout(this)
        above = FrameLayout(this)
        for (l in listOf(below, waiting, above)) root.addView(l, MATCH_PARENT, MATCH_PARENT)
        setContentView(root)
        // the keyboard makes the page smaller instead of covering the field
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, i ->
            v.setPadding(0, 0, 0, i.getInsets(WindowInsetsCompat.Type.ime()).bottom)
            if (i.isVisible(WindowInsetsCompat.Type.systemBars())) fullScreen(window)
            WindowInsetsCompat.CONSUMED
        }
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { }
        CookieManager.getInstance().setAcceptCookie(true)

        times(intent)
        Lock.setUp(this)
        base = store.address ?: ""
        if (ready) connect()
        setUpWhatIsMissing()
        if (ready && store.justUnlocked) unlockedPage()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        times(intent)
    }

    override fun onStart() {
        super.onStart()
        touched()
        lookAgain()
    }

    override fun onResume() {
        super.onResume()
        // DETEL shows above a lock screen, and one that only wants a swipe goes away. Not on the way out: it would come back over the other app
        setShowWhenLocked(true)
        getSystemService(KeyguardManager::class.java).let { if (it.isKeyguardLocked && !it.isKeyguardSecure) it.requestDismissKeyguard(this, null) }
        lock()
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onStop() {
        leaving = false
        wake()
        main.removeCallbacks(idle)
        main.removeCallbacks(look)
        super.onStop()
    }

    override fun onDestroy() {
        if (open === this) open = null
        round++
        main.removeCallbacksAndMessages(null)
        work.shutdown()
        wake()
        web?.let { below.removeView(it); it.destroy() }
        web = null
        super.onDestroy()
    }

    override fun onWindowFocusChanged(has: Boolean) {
        super.onWindowFocusChanged(has)
        if (has) { fullScreen(window); lock() }
    }

    /** Not before the first settings are made: until then somebody may still need the tablet's own, for the Wi-Fi. */
    private fun lock() { if (ready && !leaving) Lock.enter(this) }

    /** The app was just made device owner. */
    fun locked() = main.post { if (hasWindowFocus()) lock() }

    private fun fullScreen(w: Window) = WindowCompat.getInsetsController(w, w.decorView).run {
        systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        hide(WindowInsetsCompat.Type.systemBars())
    }

    @Deprecated("Android 12 and older") @SuppressLint("MissingSuperCall", "GestureBackNavigation")
    override fun onBackPressed() = Unit   // DETEL has no history to go back in

    // ---- DETEL ------------------------------------------------------------------------------------------------------

    /** Asks for DETEL until it answers, and only then opens it. */
    private fun connect() {
        version = null
        loading = false
        quiet = null
        round++
        main.removeCallbacks(slow)
        if (waiting.childCount == 0) wait(null)
        ask(round)
    }

    private fun ask(r: Int) = work.execute {
        val a = Health.ask(base)
        main.post {
            if (r != round) return@post
            when (a) {
                is Health.Ok -> open(a.version)
                is Health.Bad -> { wait(getString(a.reason, a.code)); again(r) }
            }
        }
    }

    private fun again(r: Int) { main.postDelayed({ if (r == round) ask(r) }, ASK) }

    private fun open(v: String) {
        version = v
        failed = false
        loading = true
        main.removeCallbacks(slow)
        val w = web ?: newWeb().also { web = it; below.addView(it, MATCH_PARENT, MATCH_PARENT) }
        w.loadUrl("$base/")
        main.postDelayed(slow, SLOW)
    }

    private val slow = Runnable { fail(getString(R.string.bad_time)) }

    /** The page itself could not be loaded. */
    private fun fail(reason: String) {
        if (failed) return
        failed = true
        loading = false
        quiet = null
        main.removeCallbacks(slow)
        version = null
        wait(reason)
        again(++round)
    }

    private fun loaded() {
        if (failed || version == null) return
        loading = false
        quiet = null
        main.removeCallbacks(slow)
        waiting.removeAllViews()
        CookieManager.getInstance().flush()
    }

    /** null: still opening, nothing is wrong yet. */
    private fun wait(reason: String?) {
        waiting.removeAllViews()
        waiting.addView(
            if (reason == null) pages.page(pages.title(getString(R.string.opening)), pages.small(base))
            else pages.page(pages.title(getString(R.string.wait_title)), pages.text(getString(R.string.wait_text)), pages.small("$base · $reason"), pages.button(getString(R.string.retry), main = true) { round++; ask(round) }),
        )
    }

    @SuppressLint("SetJavaScriptEnabled")   // DETEL is a web app, and no other page is ever opened
    private fun newWeb() = WebView(ContextThemeWrapper(this, R.style.Web)).apply {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            textZoom = 100
            setSupportZoom(false)
            builtInZoomControls = false
            useWideViewPort = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
            setGeolocationEnabled(false)
            userAgentString = "$userAgentString DETEL-Android/${BuildConfig.VERSION_NAME}"
        }
        overScrollMode = View.OVER_SCROLL_NEVER
        importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        // no text selection with its menu; DETEL still gets the finger that is held, it does something of its own with it. In a field Android's menu stays, for pasting
        isLongClickable = true
        isHapticFeedbackEnabled = false
        setOnLongClickListener { hitTestResult.type != WebView.HitTestResult.EDIT_TEXT_TYPE }
        webViewClient = Client()
        webChromeClient = Asks()
    }

    /** The page asks before it is left, because something on it is not saved. */
    private inner class Asks : WebChromeClient() {
        override fun onJsBeforeUnload(v: WebView, url: String, message: String, r: JsResult): Boolean {
            val had = quiet
            when {
                had != null -> {   // nobody is there to be asked: everything stays, and it is tried again later
                    r.cancel()
                    main.removeCallbacks(slow)
                    version = had
                    loading = false
                    quiet = null
                }
                loading -> r.confirm()   // somebody chose to load it again
                else -> return false   // the page's own doing: Android asks
            }
            return true
        }
    }

    /** Without its scripts the page would stay empty. A picture does not matter, nor what is fetched later. */
    private fun needed(r: WebResourceRequest) = r.isForMainFrame || loading && Address.same(base, r.url.toString()) && r.url.path.orEmpty().let { it.endsWith(".js") || it.endsWith(".css") }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
            val u = r.url.toString()
            return !(if (r.isForMainFrame) Address.page(base, u) else Address.same(base, u))
        }

        override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? {
            val foreign = r.url.scheme.let { it == "http" || it == "https" } && !Address.same(base, r.url.toString())
            return if (foreign) WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0))) else null
        }

        override fun onPageStarted(v: WebView, url: String, icon: Bitmap?) = Unit
        override fun onPageFinished(v: WebView, url: String) { if (v === web && Address.page(base, url)) loaded() }

        override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) {
            if (v === web && needed(r)) fail(getString(when (e.errorCode) { ERROR_HOST_LOOKUP -> R.string.bad_host; ERROR_TIMEOUT -> R.string.bad_time; ERROR_FAILED_SSL_HANDSHAKE -> R.string.bad_tls; else -> R.string.bad_none }))
        }

        override fun onReceivedHttpError(v: WebView, r: WebResourceRequest, a: WebResourceResponse) {
            if (v === web && needed(r) && a.statusCode >= 400) fail(getString(R.string.bad_code, a.statusCode))
        }

        // a certificate error is never skipped
        override fun onReceivedSslError(v: WebView, h: SslErrorHandler, e: SslError) {
            h.cancel()
            if (v === web && waiting.childCount > 0) fail(getString(R.string.bad_cert))
        }

        // out of memory after weeks, or a crash: without this Android closes the whole app
        override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean {
            Log.w("DETEL", "The web view is gone (${if (d.didCrash()) "crashed" else "no memory"}), a new one is made")
            below.removeView(v)
            v.destroy()
            if (v === web) { web = null; connect() }
            return true
        }
    }

    // ---- touches, and the dimmed screen -----------------------------------------------------------------------------

    private var dimMs = -1L   // debug builds only: tests do not wait for 5 minutes
    private var lookMs = LOOK
    private var awayMs = AWAY

    private fun times(i: Intent?) {
        if (!BuildConfig.DEBUG || i == null) return
        if (i.hasExtra("dimMs")) dimMs = i.getIntExtra("dimMs", -1).toLong()
        if (i.hasExtra("lookMs")) lookMs = i.getIntExtra("lookMs", LOOK.toInt()).toLong()
        if (i.hasExtra("awayMs")) awayMs = i.getIntExtra("awayMs", AWAY.toInt()).toLong()
        touched()
        lookAgain()
    }

    private fun dimAfter() = if (dimMs >= 0) dimMs else store.dimAfter * 60_000L

    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        lastTouch = SystemClock.uptimeMillis()
        // watched only, DETEL gets every one of them
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> cornerDone = ready && above.childCount == 0 && corner.tap(e.x, e.y, root.height.toFloat(), e.eventTime)
            MotionEvent.ACTION_POINTER_DOWN -> { corner.reset(); cornerDone = false }
            MotionEvent.ACTION_UP -> if (cornerDone) { cornerDone = false; main.post { askPin() } }
        }
        return super.dispatchTouchEvent(e)
    }

    private fun touched() {
        lastTouch = SystemClock.uptimeMillis()
        main.removeCallbacks(idle)
        dimAfter().let { if (it > 0) main.postDelayed(idle, it) }
    }

    private val idle: Runnable = object : Runnable {
        override fun run() {
            val left = lastTouch + dimAfter() - SystemClock.uptimeMillis()
            if (left > 0) main.postDelayed(this, left) else goDim()
        }
    }

    /** Black, and as dark as it gets, but never off: a touch may not turn it on again. A window of its own, so that it lies over an open list of the web view too. */
    private fun goDim() {
        if (dim != null || isFinishing) return
        CookieManager.getInstance().flush()
        if (ready) closePages()   // settings left open
        dim = Night().apply { show() }
        main.removeCallbacks(look)
        main.post(look)
    }

    private fun wake() {
        val d = dim ?: return
        dim = null
        d.dismiss()
        if (!isFinishing && !isDestroyed) touched()
    }

    private inner class Night : Dialog(this@MainActivity, R.style.Dim) {
        override fun onCreate(state: Bundle?) {
            super.onCreate(state)
            setCancelable(false)
            setContentView(View(context).apply { setBackgroundColor(context.getColor(android.R.color.black)) })
            window?.let { w ->
                w.setLayout(MATCH_PARENT, MATCH_PARENT)
                w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                w.attributes = w.attributes.apply { screenBrightness = DARK }
                WindowCompat.setDecorFitsSystemWindows(w, false)
                fullScreen(w)
            }
        }

        // the whole first touch ends here, to the last finger: it could confirm a sheet in DETEL
        override fun dispatchTouchEvent(e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> window?.let { w -> w.attributes = w.attributes.apply { screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE } }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> main.post { wake() }
            }
            return true
        }

        override fun dispatchKeyEvent(e: KeyEvent): Boolean { if (e.action == KeyEvent.ACTION_UP) main.post { wake() }; return true }
        override fun dispatchGenericMotionEvent(e: MotionEvent) = true
    }

    /** Nobody is there: the screen is dimmed, or, when it never is, nobody touched it for half an hour. */
    private fun away() = dim != null || dimAfter() == 0L && SystemClock.uptimeMillis() - lastTouch >= awayMs

    private fun lookAgain() { main.removeCallbacks(look); main.postDelayed(look, lookMs) }

    /** While nobody is there: has the server got a new version? DETEL stays open for weeks and would keep the old one. */
    private val look: Runnable = object : Runnable {
        override fun run() {
            lookAgain()
            if (!away()) return
            if (ready && above.childCount > 0) closePages()   // settings left open, when the screen is never dimmed
            val r = round
            val had = version ?: return   // not open: it is being asked for anyway
            work.execute {
                val a = Health.ask(base)
                // looked at again when the answer is here: never while somebody is using it
                main.post {
                    if (!away() || r != round || loading || version != had || a !is Health.Ok || a.version == had) return@post
                    Log.i("DETEL", "DETEL ${a.version} instead of $had")
                    quiet = had
                    open(a.version)
                }
            }
        }
    }

    // ---- the app's own pages ----------------------------------------------------------------------------------------

    private fun show(page: View) {
        above.removeAllViews()
        above.addView(page)
    }

    private fun closePages() {
        getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(root.windowToken, 0)
        above.removeAllViews()
    }

    /** The first start: the address, a PIN, and becoming the Home app. */
    private fun setUpWhatIsMissing() {
        when {
            store.address == null -> addressPage(first = true)
            !pin.isSet -> newPin(first = true)
            else -> { closePages(); lock(); becomeHome() }
        }
    }

    /** The PIN was forgotten and taken away with ADB. */
    fun pinGone() = main.post { wake(); setUpWhatIsMissing() }

    /** Can Android still be told to open DETEL when the tablet is turned on? */
    private fun couldBeHome() = !Lock.isOwner(this) && getSystemService(RoleManager::class.java).let { it.isRoleAvailable(RoleManager.ROLE_HOME) && !it.isRoleHeld(RoleManager.ROLE_HOME) }

    private fun becomeHome(again: Boolean = false) {
        if (store.askedForHome && !again || !couldBeHome()) return
        val r = getSystemService(RoleManager::class.java)
        store.askedForHome = true
        @Suppress("DEPRECATION")   // the new way needs another library
        runCatching { startActivityForResult(r.createRequestRoleIntent(RoleManager.ROLE_HOME), 1) }
    }

    private fun addressPage(first: Boolean) {
        val field = pages.field(store.address ?: "", getString(R.string.address))
        val note = pages.text().apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        field.setOnFocusChangeListener { _, _ -> note.text = "" }
        fun whole(): String? {
            val a = Address.of(field.text.toString())
            if (a == null) note.setText(R.string.address_bad) else if (a != field.text.toString()) { field.setText(a); field.setSelection(a.length) }
            return a
        }
        val test = pages.button(getString(R.string.test)) { b ->
            val a = whole() ?: return@button
            b.isEnabled = false
            note.setText(R.string.testing)
            work.execute {
                val r = Health.ask(a)
                main.post { b.isEnabled = true; note.text = when (r) { is Health.Ok -> getString(R.string.test_ok, r.version); is Health.Bad -> getString(r.reason, r.code) } }
            }
        }
        val save = pages.button(getString(if (first) R.string.next else R.string.save), main = true) {
            val a = whole() ?: return@button
            if (a != store.address) { store.address = a; base = a; if (!first) connect() }
            if (first) { setUpWhatIsMissing(); if (ready) connect() } else settings()
        }
        val wifi = pages.button(getString(R.string.wifi)) { runCatching { startActivity(Intent(Settings.ACTION_WIFI_SETTINGS)) } }
        val back = pages.button(getString(R.string.back)) { settings() }
        show(pages.page(pages.title(getString(R.string.address)), pages.text(getString(R.string.address_text)), field, test, note, save, if (first) wifi else back))
        field.requestFocus()
    }

    private fun newPin(first: Boolean, note: Int? = null) {
        val keys = pages.keys { a ->
            if (a.length < Pin.SHORTEST) return@keys getString(R.string.pin_short)
            val again = pages.keys { b ->
                if (a != b) newPin(first, R.string.pin_differs)
                else {
                    pin.set(a)
                    if (first) { setUpWhatIsMissing(); if (version == null) connect() } else settings()
                }
                null
            }
            show(pages.page(pages.title(getString(R.string.pin_again)), again))
            null
        }
        val views = listOfNotNull(pages.title(getString(R.string.pin_new)), pages.text(getString(note ?: R.string.pin_new_text)), keys, if (first) null else pages.button(getString(R.string.back)) { settings() })
        show(pages.page(*views.toTypedArray()))
    }

    private fun askPin() {
        if (!ready || above.childCount > 0) return
        fun waitText() = getString(R.string.pin_wait, pin.wait())
        val keys = pages.keys { p ->
            when (pin.check(p)) {
                Pin.Answer.RIGHT -> { settings(); null }
                Pin.Answer.WRONG -> getString(R.string.pin_wrong)
                Pin.Answer.WAIT -> waitText()
            }
        }
        show(pages.page(pages.title(getString(R.string.pin)), keys, pages.button(getString(R.string.close)) { closePages() }))
    }

    private fun settings() {
        val dims = mutableListOf<Button>()
        for (m in Store.DIM) dims += pages.button(if (m == 0) getString(R.string.never) else getString(R.string.minutes, m)) { b ->
            store.dimAfter = m
            touched()
            for (x in dims) mark(x, x === b)
        }
        Store.DIM.forEachIndexed { i, m -> mark(dims[i], m == store.dimAfter) }
        var sure = false
        val unlock = pages.button(getString(R.string.unlock)) { b ->
            if (!sure) { sure = true; b.setText(R.string.unlock_sure); pages.look(b, true) }
            else {
                // Android can open the window anew when the lock goes, so what is to be read is kept until it was read
                store.justUnlocked = true
                if (Lock.remove(this)) unlockedPage()
                else { store.justUnlocked = false; b.setText(R.string.unlock_failed); pages.look(b, false); b.isEnabled = false }
            }
        }
        val shown = getString(R.string.versions, BuildConfig.VERSION_NAME, version ?: getString(R.string.unknown), Build.VERSION.RELEASE, WebView.getCurrentWebViewPackage()?.versionName ?: getString(R.string.unknown))
        val views = listOfNotNull(
            pages.title(getString(R.string.settings)),
            pages.small(getString(R.string.address)),
            pages.row(pages.text(base).apply { gravity = Gravity.CENTER_VERTICAL }, pages.button(getString(R.string.change)) { addressPage(first = false) }),
            pages.small(getString(R.string.dim_after)),
            pages.row(*dims.toTypedArray()),
            pages.row(pages.button(getString(R.string.change_pin)) { newPin(first = false) }, pages.button(getString(R.string.wifi)) { goOut(Intent(Settings.ACTION_WIFI_SETTINGS)) }),
            pages.row(pages.button(getString(R.string.reload)) { closePages(); connect() }, pages.button(getString(R.string.leave)) { goOut(otherHome()) }),
            if (couldBeHome()) pages.button(getString(R.string.home)) { closePages(); becomeHome(again = true) } else null,
            if (Lock.isOwner(this)) unlock else null,
            pages.small(shown),
            pages.button(getString(R.string.close), main = true) { closePages() },
        )
        show(pages.page(*views.toTypedArray()))
    }

    private fun unlockedPage() = show(pages.page(
        pages.title(getString(R.string.unlock_done)), pages.text(getString(R.string.unlock_text)),
        pages.button(getString(R.string.close), main = true) { store.justUnlocked = false; closePages() },
    ))

    private fun mark(b: Button, on: Boolean) { pages.look(b, on); b.isSelected = on }

    /** Out of DETEL. The Home button, or Back from the settings, comes here again, and onResume locks the tablet again. */
    private fun goOut(i: Intent) {
        closePages()
        leaving = true
        setShowWhenLocked(false)
        Lock.leave(this)
        runCatching { startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.onFailure { Log.w("DETEL", "$i: $it"); leaving = false; lock() }
        // nothing opened after all: locked again
        main.postDelayed({ if (leaving && hasWindowFocus()) { leaving = false; lock() } }, 5000)
    }

    /** The tablet's own Home app; without one, its settings. */
    private fun otherHome(): Intent {
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val other = packageManager.queryIntentActivities(home, 0).map { it.activityInfo }.filter { it.packageName != packageName && it.exported }
            .minByOrNull { if (it.packageName == "com.android.settings") 1 else 0 }   // the one of the settings only stands in while Android starts
        return if (other == null || other.packageName == "com.android.settings") Intent(Settings.ACTION_SETTINGS) else Intent(home).setClassName(other.packageName, other.name)
    }

    companion object {
        /** The one that is open, for Admin and ForgetPin. Not kept longer than the activity: onDestroy. */
        @SuppressLint("StaticFieldLeak") var open: MainActivity? = null
            private set

        /** How often the server is asked while it does not answer. */
        private const val ASK = 3000L
        /** So long a page may take to load before it is tried again. */
        private const val SLOW = 30_000L
        /** How often the dimmed tablet looks for a new version. */
        private const val LOOK = 5 * 60_000L
        /** Without a touch for so long nobody is there, also when the screen is never dimmed. */
        private const val AWAY = 30 * 60_000L
        /** 0 turns the light off completely on some screens. */
        private const val DARK = 0.01f
    }
}
