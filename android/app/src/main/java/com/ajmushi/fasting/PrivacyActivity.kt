package com.ajmushi.fasting

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity

/**
 * Health Connect opens this to show why Funga asks for health data. It opens the privacy policy
 * on the Funga server in the browser.
 */
class PrivacyActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.APP_URL.trimEnd('/') + "/privacy"))) }
        finish()
    }
}
