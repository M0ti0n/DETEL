package io.github.m0ti0n.detel

import androidx.annotation.StringRes
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.security.cert.CertificateException
import javax.net.ssl.SSLException
import javax.net.ssl.SSLPeerUnverifiedException

/** GET /api/health: is DETEL there, and which version. It needs no sign-in. */
object Health {
    sealed interface Answer
    data class Ok(val version: String) : Answer
    data class Bad(@param:StringRes val reason: Int, val code: Int = 0) : Answer

    private const val TIMEOUT = 3000
    private const val MOST = 64 * 1024

    /** Not on the main thread. */
    fun ask(base: String): Answer {
        val c = try { URL("$base/api/health").openConnection() as HttpURLConnection } catch (_: IOException) { return Bad(R.string.bad_none) }
        return try {
            c.connectTimeout = TIMEOUT
            c.readTimeout = TIMEOUT
            c.useCaches = false
            c.instanceFollowRedirects = false
            c.setRequestProperty("Connection", "close")
            val code = c.responseCode
            if (code != 200) Bad(R.string.bad_code, code)
            else {
                val bytes = c.inputStream.use { s ->
                    val b = ByteArray(MOST)
                    var n = 0
                    while (n < MOST) { val r = s.read(b, n, MOST - n); if (r < 0) break; n += r }
                    b.copyOf(n)
                }
                val j = runCatching { JSONObject(String(bytes)) }.getOrNull()
                when {
                    j == null || !j.has("ok") -> Bad(R.string.bad_other)
                    !j.optBoolean("ok") -> Bad(R.string.bad_ready)
                    else -> Ok(j.optString("version"))
                }
            }
        } catch (_: SocketTimeoutException) {
            Bad(R.string.bad_time)
        } catch (_: UnknownHostException) {
            Bad(R.string.bad_host)
        } catch (e: SSLException) {
            Bad(if (e is SSLPeerUnverifiedException || generateSequence<Throwable>(e) { it.cause }.take(8).any { it is CertificateException }) R.string.bad_cert else R.string.bad_tls)
        } catch (_: IOException) {
            Bad(R.string.bad_none)
        } finally {
            c.disconnect()
        }
    }
}
