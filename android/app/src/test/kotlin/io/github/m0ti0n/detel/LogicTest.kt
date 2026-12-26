package io.github.m0ti0n.detel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LogicTest {
    @Test fun anAddressIsMadeWhole() {
        for ((typed, want) in listOf(
            "192.168.1.10" to "http://192.168.1.10:8097", " 192.168.1.10 : 8097 " to "http://192.168.1.10:8097", "http://192.168.1.10" to "http://192.168.1.10:8097",
            "https://192.168.1.10" to "https://192.168.1.10:8445", "HTTPS://Server.local:8445/" to "https://server.local:8445", "server:80/x?y#z" to "http://server:80",
        )) assertEquals(typed, want, Address.of(typed))
        for (typed in listOf("", "  ", "ftp://server", "http://", "javascript:alert(1)", "http://a:b@server", "server:99999", "http://ser ver:x")) assertNull(typed, Address.of(typed))
    }

    @Test fun onlyTheServerBelongsToDetel() {
        val s = "http://192.168.1.10:8097"
        for (u in listOf("$s/", "$s/assets/a.js", "HTTP://192.168.1.10:8097/x")) assertTrue(u, Address.same(s, u))
        for (u in listOf("https://192.168.1.10:8097/", "http://192.168.1.10/", "http://192.168.1.11:8097/", "http://192.168.1.10:8097.evil.example/", "http://192.168.1.10:8097@evil.example/", "intent://x", "")) assertFalse(u, Address.same(s, u))
        assertTrue(Address.same("https://server:443", "https://server/"))
        assertTrue(Address.page(s, "$s/") && Address.page(s, s))
        assertFalse(Address.page(s, "$s/api/orders/1/file"))
    }

    private class Memory : Shelf {
        val m = mutableMapOf<String, String?>()
        override fun get(key: String) = m[key]
        override fun put(vararg pairs: Pair<String, String?>) = m.putAll(pairs)
    }

    @Test fun thePinIsNotKeptAndWrongTriesWait() {
        var now = 1_000_000L
        val shelf = Memory()
        fun pin() = Pin(shelf) { now }   // each time a new one, as after a restart
        assertFalse(pin().isSet)
        pin().set("2580")
        assertTrue(pin().isSet)
        assertFalse(shelf.m.values.any { it?.contains("2580") == true })
        val first = shelf.m["pin.hash"]
        pin().set("2580")
        assertNotEquals("the same PIN has another hash each time", first, shelf.m["pin.hash"])

        assertEquals(Pin.Answer.RIGHT, pin().check("2580"))
        repeat(4) { assertEquals(Pin.Answer.WRONG, pin().check("1111")) }
        assertEquals("a right one starts the count again", Pin.Answer.RIGHT, pin().check("2580"))
        repeat(4) { assertEquals(Pin.Answer.WRONG, pin().check("1111")) }
        assertEquals(Pin.Answer.WAIT, pin().check("1111"))
        assertEquals(60, pin().wait())
        assertEquals("the right one has to wait too", Pin.Answer.WAIT, pin().check("2580"))
        now += 59_500
        assertEquals(1, pin().wait())
        now -= 86_400_000   // the clock set back by a day
        assertEquals(60, pin().wait())
        now += 60_000
        assertEquals(0, pin().wait())
        assertEquals(Pin.Answer.RIGHT, pin().check("2580"))
        pin().forget()
        assertFalse(pin().isSet)
        assertEquals(Pin.Answer.WRONG, pin().check("2580"))
    }

    @Test fun sevenQuickTapsInTheCorner() {
        val c = Corner(72f)
        fun taps(n: Int, step: Long, x: Float = 10f, y: Float = 1070f, from: Long = 0) = (0 until n).map { c.tap(x, y, 1080f, from + it * step) }
        assertEquals(listOf(false, false, false, false, false, false, true), taps(7, 500))
        assertFalse("too slow", taps(9, 700, from = 100_000).any { it })
        c.reset()
        assertFalse("beside it", taps(9, 100, x = 80f, from = 200_000).any { it })
        assertFalse("above it", taps(9, 100, y = 1000f, from = 300_000).any { it })
        taps(6, 100, from = 400_000)
        c.tap(500f, 500f, 1080f, 400_650)
        assertFalse("one elsewhere starts again", c.tap(10f, 1070f, 1080f, 400_700))
    }
}
