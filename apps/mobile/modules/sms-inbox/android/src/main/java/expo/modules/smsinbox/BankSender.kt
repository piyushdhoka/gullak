package expo.modules.smsinbox

// Same rule as isBankSender in packages/core/src/ingest-core.ts: registered sender IDs ("VM-HDFCBK",
// "AD-AXISBK-S", or "HDFCBK" on phones that drop the prefix) and bank short codes ("56767"). Phone numbers,
// that is people, never match, so their messages are never read.
object BankSender {
  private val phone = Regex("""^\+?\d{7,}$""")
  private val shortCode = Regex("""^\d{5,6}$""")
  private val bare = Regex("""^[A-Z0-9]{6}$""")
  private val letter = Regex("[A-Z]")
  private val prefixed = Regex("""^[A-Z]{2}-[A-Z0-9]{3,9}(-[A-Z])?$""")

  fun matches(address: String?): Boolean {
    val id = address?.trim()?.uppercase() ?: return false
    if (phone.matches(id.replace(Regex("""[\s-]"""), ""))) return false
    if (shortCode.matches(id)) return true
    if (bare.matches(id)) return letter.containsMatchIn(id)
    return prefixed.matches(id)
  }
}
