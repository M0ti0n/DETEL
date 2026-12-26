package io.github.m0ti0n.detel

/** Seven taps in the bottom left corner within four seconds. It only watches: DETEL gets the taps too, and has nothing there. */
class Corner(private val size: Float) {
    private val taps = ArrayDeque<Long>()

    /** A finger went down at x, y (from the top left) at this time in ms. True: that was the seventh. */
    fun tap(x: Float, y: Float, height: Float, at: Long): Boolean {
        if (x > size || y < height - size) { taps.clear(); return false }
        taps.addLast(at)
        while (at - taps.first() > WITHIN) taps.removeFirst()
        if (taps.size < TAPS) return false
        taps.clear()
        return true
    }

    fun reset() = taps.clear()

    companion object {
        const val TAPS = 7
        const val WITHIN = 4000L
    }
}
