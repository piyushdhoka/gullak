package expo.modules.receiptreader

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ReceiptReaderModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ReceiptReader")

    // Text of the photo at `uri`, read on the phone. ML Kit returns blocks by column, so a bill's
    // "Grand Total" and its "441.00" can land far apart; the lines are rebuilt by height on the page instead,
    // which is what the receipt parser (packages/core/src/receipt.ts) expects.
    AsyncFunction("readText") { uri: String, promise: Promise ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val image = try {
        InputImage.fromFilePath(context, Uri.parse(uri))
      } catch (e: Exception) {
        promise.reject(CodedException("ERR_RECEIPT_PHOTO", "That photo couldn’t be opened. Try another one.", e))
        return@AsyncFunction
      }
      TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        .process(image)
        .addOnSuccessListener { promise.resolve(rows(it)) }
        .addOnFailureListener { promise.reject(CodedException("ERR_RECEIPT_READ", "Couldn’t read that photo.", it)) }
    }
  }

  private fun rows(text: Text): String {
    val lines = text.textBlocks.flatMap { it.lines }.filter { it.boundingBox != null }
    if (lines.isEmpty()) return text.text
    val sorted = lines.sortedBy { it.boundingBox!!.centerY() }
    val rows = mutableListOf<MutableList<Text.Line>>()
    for (line in sorted) {
      val box = line.boundingBox!!
      val row = rows.lastOrNull()
      val rowBox = row?.first()?.boundingBox
      // Same printed row when the vertical centres are within half a line height.
      if (row != null && rowBox != null && Math.abs(box.centerY() - rowBox.centerY()) < maxOf(box.height(), rowBox.height()) / 2) {
        row.add(line)
      } else {
        rows.add(mutableListOf(line))
      }
    }
    return rows.joinToString("\n") { row -> row.sortedBy { it.boundingBox!!.left }.joinToString("   ") { it.text } }
  }
}
