package io.github.m0ti0n.detel

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/** Where a few values are kept. put has to be on the disk when it returns: turning the tablet off must not give new tries. */
interface Shelf {
    fun get(key: String): String?
    fun put(vararg pairs: Pair<String, String?>)
}

/** The PIN for the settings: only its salted hash is kept. After five wrong tries nobody can try for a minute. */
class Pin(private val shelf: Shelf, private val now: () -> Long = System::currentTimeMillis) {
    enum class Answer { RIGHT, WRONG, WAIT }

    val isSet get() = shelf.get(HASH) != null

    fun set(pin: String) {
        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        shelf.put(SALT to Base64.getEncoder().encodeToString(salt), HASH to hash(pin, salt), WRONG to null, UNTIL to null)
    }

    fun forget() = shelf.put(SALT to null, HASH to null, WRONG to null, UNTIL to null)

    /** So many seconds until the next try; 0: now. */
    fun wait(): Int {
        val left = (shelf.get(UNTIL)?.toLongOrNull() ?: return 0) - now()
        // the clock was set back in the meantime: never longer than a minute from now
        if (left > PAUSE) shelf.put(UNTIL to (now() + PAUSE).toString())
        return ((left.coerceAtMost(PAUSE) + 999) / 1000).toInt().coerceAtLeast(0)
    }

    fun check(pin: String): Answer {
        if (wait() > 0) return Answer.WAIT
        val salt = shelf.get(SALT) ?: return Answer.WRONG
        val hash = shelf.get(HASH) ?: return Answer.WRONG
        // counted before it is looked at, so that pulling the plug does not help
        val wrong = (shelf.get(WRONG)?.toIntOrNull() ?: 0) + 1
        if (wrong >= TRIES) shelf.put(WRONG to null, UNTIL to (now() + PAUSE).toString()) else shelf.put(WRONG to wrong.toString(), UNTIL to null)
        if (!MessageDigest.isEqual(hash(pin, Base64.getDecoder().decode(salt)).toByteArray(), hash.toByteArray())) return if (wrong >= TRIES) Answer.WAIT else Answer.WRONG
        shelf.put(WRONG to null, UNTIL to null)
        return Answer.RIGHT
    }

    private fun hash(pin: String, salt: ByteArray) =
        Base64.getEncoder().encodeToString(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(PBEKeySpec(pin.toCharArray(), salt, 120_000, 256)).encoded)

    companion object {
        const val SHORTEST = 4
        const val LONGEST = 8
        const val TRIES = 5
        const val PAUSE = 60_000L
        private const val SALT = "pin.salt"
        private const val HASH = "pin.hash"
        private const val WRONG = "pin.wrong"
        private const val UNTIL = "pin.until"
    }
}
