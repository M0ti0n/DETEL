package io.github.m0ti0n.detel

import java.net.URI
import java.net.URL

/** The server's address: scheme, host and port, nothing after it. */
object Address {
    /** What somebody typed, made whole: 192.168.1.10 becomes http://192.168.1.10:8097. Null: that is no address. */
    fun of(typed: String): String? {
        val t = typed.filterNot { it.isWhitespace() }
        if (t.isEmpty()) return null
        val u = runCatching { URI(if ("://" in t) t else "http://$t") }.getOrNull() ?: return null
        val scheme = u.scheme?.lowercase() ?: return null
        val host = u.host?.lowercase()
        if (scheme != "http" && scheme != "https" || host.isNullOrEmpty() || u.userInfo != null) return null
        // DETEL's own ports: 8097, and 8445 where https.sh set up HTTPS
        val port = if (u.port == -1) (if (scheme == "https") 8445 else 8097) else u.port
        return if (port in 1..65535) "$scheme://$host:$port" else null
    }

    /** Does this belong to the server? Same scheme, host and port. */
    fun same(base: String, url: String): Boolean {
        val a = runCatching { URL(base) }.getOrNull() ?: return false
        val b = runCatching { URL(url) }.getOrNull() ?: return false
        fun port(u: URL) = if (u.port == -1) u.defaultPort else u.port
        return a.protocol.equals(b.protocol, true) && a.host.equals(b.host, true) && port(a) == port(b)
    }

    /** DETEL is one page. Another one of the server in its place, such as a file, would leave the tablet without a way back. */
    fun page(base: String, url: String): Boolean = same(base, url) && runCatching { URL(url).path }.getOrNull() in listOf("", "/", "/index.html")
}
